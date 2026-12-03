"""The WebSocket configuration API of the plugin.

The dashboard does not persist a third-party plugin's configuration and hands it no
value, so the configuration card of this plugin reads and writes through two
commands of its own:

* :data:`const.WS_GET_CONFIG` returns the values a thermostat actually runs with,
  where they come from (dedicated entry, global entry or built-in defaults) and the
  declared field table the card draws. The card therefore carries no copy of the
  settings: a bound changed in :mod:`const` reaches it without a rebuild;
* :data:`const.WS_SAVE_CONFIG` writes a batch of values and reports **every faulty
  field** in one answer, so the card marks all of them in a single round trip. A
  refused batch writes nothing at all.

Neither command holds the semantics of the configuration: both resolve, validate
and write through :mod:`config_store`, and both describe the fields from
:data:`const.CONFIG_FIELDS`, which the options form also consumes. One declaration,
one behaviour.

The commands are reserved to administrators. They write the configuration every
thermostat of the installation runs with, which is an administrative act.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from vtherm_api.log_collector import get_vtherm_logger

from . import config_store
from .config_store import EffectiveConfig
from .const import (
    ATTR_WS_ENTRY_ID,
    ATTR_WS_ERRORS,
    ATTR_WS_FIELDS,
    ATTR_WS_SAVED,
    ATTR_WS_SCOPE,
    ATTR_WS_THERMOSTAT,
    ATTR_WS_VALUES,
    CONF_TARGET_VTHERM,
    CONFIG_FIELDS,
    DATA_WS_REGISTERED,
    DOMAIN,
    ERR_NO_CONFIG_ENTRY,
    WS_GET_CONFIG,
    WS_SAVE_CONFIG,
    ConfigField,
)

_LOGGER = get_vtherm_logger(__name__)

#: Schema fragment shared by both commands: the thermostat being addressed is
#: optional, because the installation-wide scope has no thermostat at all.
THERMOSTAT_FIELD = vol.Optional(ATTR_WS_THERMOSTAT)


def _thermostat_schema() -> dict[Any, Any]:
    """Return the schema fragment addressing an optional thermostat.

    A function rather than a module-level dict: a dict shared between two
    ``websocket_command`` schemas would be extended in place by the decorator, and
    the two commands would end up with the same schema object.
    """
    return {THERMOSTAT_FIELD: vol.Any(None, cv.string)}


# ---------------------------------------------------------------------------
# Serialization
# ---------------------------------------------------------------------------


def field_payload(field: ConfigField) -> dict[str, Any]:
    """Describe one declared field for the card, which draws it from this.

    Only what the card needs is sent: the key, the kind, and for a bounded number
    its bounds, step and unit. A card that read these from a copy of the table
    would drift the day a bound changes; reading them from here cannot.
    """
    payload: dict[str, Any] = {"key": field.key, "kind": field.kind}
    if field.numeric:
        payload["min"] = field.min
        payload["max"] = field.max
        payload["step"] = field.step
    if field.unit is not None:
        payload["unit"] = field.unit
    return payload


def config_payload(
    effective: EffectiveConfig, thermostat: str | None
) -> dict[str, Any]:
    """Build the answer shared by the read and the write commands.

    The values travel with their scope and their owning entry, so the card can
    tell the user where a value comes from without a second call.
    """
    return {
        ATTR_WS_THERMOSTAT: thermostat,
        ATTR_WS_SCOPE: effective.scope,
        ATTR_WS_ENTRY_ID: effective.entry_id,
        ATTR_WS_VALUES: dict(effective.values),
        ATTR_WS_FIELDS: [field_payload(field) for field in CONFIG_FIELDS],
    }


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------


@websocket_api.websocket_command(
    {
        vol.Required("type"): WS_GET_CONFIG,
        **_thermostat_schema(),
    }
)
@websocket_api.async_response
async def ws_get_config(
    hass: HomeAssistant,
    connection: Any,
    msg: dict[str, Any],
) -> None:
    """Return the effective values of a thermostat and where they come from.

    A thermostat with no dedicated entry answers with the global values and
    ``scope: global``; an installation with no entry at all answers with the
    built-in defaults and ``scope: defaults``. The answer is never an error for a
    missing entry: a configuration is always resolvable, which is what lets the
    card show something before anything is written.
    """
    thermostat = msg.get(ATTR_WS_THERMOSTAT)
    effective = config_store.resolve_effective(hass, thermostat)
    connection.send_result(msg["id"], config_payload(effective, thermostat))


@websocket_api.websocket_command(
    {
        vol.Required("type"): WS_SAVE_CONFIG,
        **_thermostat_schema(),
        vol.Required(ATTR_WS_VALUES): dict,
    }
)
@websocket_api.async_response
async def ws_save_config(
    hass: HomeAssistant,
    connection: Any,
    msg: dict[str, Any],
) -> None:
    """Write a validated batch, reporting every faulty field at once.

    A refused batch is answered with a result carrying an ``errors`` map and
    ``saved: false``, not with an error frame: an error frame holds a single text,
    which the card could not place next to the field it belongs to. The answer also
    carries the effective state, so a card that drifted is redrawn from what the
    thermostat really uses.

    Nothing is written when any value is refused — no partial write exists, which
    is asserted by the tests on the entry's data.
    """
    thermostat = msg.get(ATTR_WS_THERMOSTAT)
    changes: dict[str, Any] = msg[ATTR_WS_VALUES]

    errors = config_store.validate_values(changes)
    if errors:
        effective = config_store.resolve_effective(hass, thermostat)
        connection.send_result(
            msg["id"],
            {
                **config_payload(effective, thermostat),
                ATTR_WS_ERRORS: errors,
                ATTR_WS_SAVED: False,
            },
        )
        return

    effective = config_store.resolve_effective(hass, thermostat)
    entry = _entry_of(hass, effective)
    if entry is None:
        # The card translates the code; this text only reaches a developer
        # reading the WebSocket traffic or the logs.
        connection.send_error(
            msg["id"],
            ERR_NO_CONFIG_ENTRY,
            "No configuration entry owns the settings of this thermostat",
        )
        return

    config_store.apply_values(hass, entry, changes)
    effective = config_store.resolve_effective(hass, thermostat)
    connection.send_result(
        msg["id"],
        {
            **config_payload(effective, thermostat),
            ATTR_WS_ERRORS: {},
            ATTR_WS_SAVED: True,
        },
    )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _entry_of(hass: HomeAssistant, effective: EffectiveConfig) -> Any:
    """Return the config entry that owns the effective values, if any."""
    entry_id = effective.entry_id
    if entry_id is None:
        return None
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.entry_id == entry_id:
            return entry
    return None


# ---------------------------------------------------------------------------
# Registration
# ---------------------------------------------------------------------------


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    """Register the commands, once per running instance.

    Registration is idempotent: the shared command registry survives the unload of
    this integration, so a reload must not register the same commands again. The
    guard lives in ``hass.data`` for exactly that reason, and the commands are
    registered there with no schema so that the flag reads back as a plain fact.
    """
    data = hass.data.setdefault(DOMAIN, {})
    if data.get(DATA_WS_REGISTERED):
        return
    websocket_api.async_register_command(hass, ws_get_config)
    websocket_api.async_register_command(hass, ws_save_config)
    data[DATA_WS_REGISTERED] = True
    _LOGGER.debug("follow device changes: WebSocket commands registered")


def targeted_thermostat(entry: Any) -> str | None:
    """Return the thermostat unique id a dedicated entry targets, if any.

    The global entry targets nothing: it holds the installation-wide defaults,
    which is why its ``data`` has no target key.
    """
    target = entry.data.get(CONF_TARGET_VTHERM)
    return target if isinstance(target, str) else None


__all__: list[str] = [
    "async_register_commands",
    "config_payload",
    "field_payload",
    "targeted_thermostat",
    "ws_get_config",
    "ws_save_config",
]
