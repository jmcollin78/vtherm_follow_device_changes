"""The VTherm follow-device-changes integration.

One integration, two entry shapes: a single **global** entry holding
installation-wide default settings, and per-thermostat **dedicated** overrides.
The integration publishes one follow switch per eligible thermostat and registers
a feature-manager factory through ``vtherm_api``; the core then instantiates one
manager per thermostat and resolves it as the follow-policy decision owner.

The switch is the part of this module that runs first: it is created at install
time, before any dedicated entry exists, and it is hosted by the global entry.
Everything that creates, reconciles or removes a switch is therefore driven from
here, and the platform itself only publishes its add-callback.

``vtherm_dashboard`` is an ``after_dependencies`` entry, never a required
dependency: the switch and the policy work without it, and its absence is not an
error. Every dashboard touch point is conditional on :func:`dashboard_available`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er
from vtherm_api import VThermAPI
from vtherm_api.log_collector import get_vtherm_logger

from . import config_store, factory, registry
from .const import (
    DASHBOARD_DOMAIN,
    DASHBOARD_VERSION,
    DATA_STATIC_PATH_REGISTERED,
    DATA_UI_PLUGIN_REGISTERED,
    DOMAIN,
    PLATFORM_SWITCH,
    STATIC_URL,
    UI_BUNDLE_NAME,
    WWW_DIR,
)
from .websocket import async_register_commands

__all__ = [
    "DOMAIN",
    "CONFIG_SCHEMA",
    "MANIFEST_VERSION",
    "async_setup",
    "async_setup_entry",
    "async_unload_entry",
    "dashboard_available",
]

_LOGGER = get_vtherm_logger(__name__)

#: Platforms set up for an entry. Only the switch exists today; the value is a
#: tuple so a second platform joins it without touching the call sites.
PLATFORMS: tuple[str, ...] = (PLATFORM_SWITCH,)

#: The integration is configured exclusively through config entries: it takes no
#: ``configuration.yaml`` section. Declaring the empty schema is what Home
#: Assistant expects from an integration defining ``async_setup``.
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


def dashboard_available(hass: HomeAssistant) -> bool:
    """Return True when the optional dashboard integration is loaded.

    Reads the loaded-components set defensively: ``async_setup`` may run before
    the dashboard is loaded, and the attribute is absent on a minimal core
    object. A missing dashboard must never raise here, so every access is
    guarded and the answer defaults to ``False``.
    """
    config = getattr(hass, "config", None)
    components = getattr(config, "components", None)
    if components is None:
        return False
    return DASHBOARD_DOMAIN in components


async def async_setup(hass: HomeAssistant, config: dict[str, Any]) -> bool:
    """Set up the integration itself, without the dashboard.

    Nothing is configured from ``configuration.yaml``. Setup registers what is
    shared by the whole installation and has nothing to do with a thermostat: the
    feature-manager factory, the configuration WebSocket commands, and the
    dashboard contribution when the dashboard is present. It must succeed with
    ``vtherm_dashboard`` absent — which is the case when the component set does
    not contain it, and also when the set is not readable at all.
    """
    del config
    factory.register_factory(hass)
    async_register_commands(hass)
    await _async_register_ui_plugin(hass)
    return True


# ---------------------------------------------------------------------------
# Dashboard contribution
# ---------------------------------------------------------------------------


def _read_manifest_version() -> str:
    """Read the integration version from the shipped manifest.

    Called once, at import time, and never from the event loop: reading a file is
    a blocking operation, and Home Assistant reports a module-level import for
    doing it inside a coroutine. The import of a custom component runs off the
    loop precisely so that this kind of work belongs there.

    The version is part of the module URL, so the browser loads the new bundle
    after an update instead of a cached one. A missing or unreadable manifest
    yields ``"0"``: it only weakens the cache busting, never the setup.
    """
    try:
        manifest = Path(__file__).parent / "manifest.json"
        return str(json.loads(manifest.read_text(encoding="utf-8"))["version"])
    except (OSError, KeyError, ValueError):
        return "0"


#: The version of the shipped manifest, read once when the module is imported.
MANIFEST_VERSION: str = _read_manifest_version()


async def _async_register_ui_plugin(hass: HomeAssistant) -> None:
    """Serve and declare the UI module, only when the dashboard is loaded.

    The dashboard is an optional companion, never a requirement: when it is
    absent nothing is served, nothing is declared, and no error nor warning is
    logged. A dashboard installed later is picked up on the next reload of this
    integration, which is the documented behaviour.

    Both the static path and the declaration are guarded, because Home Assistant
    calls ``async_setup`` and ``async_setup_entry`` on the same instance and a
    reload runs the declaration again.
    """
    if not dashboard_available(hass):
        return

    data = registry.domain_data(hass)
    if data.get(DATA_UI_PLUGIN_REGISTERED) is True:
        return

    if data.get(DATA_STATIC_PATH_REGISTERED) is not True:
        try:
            await hass.http.async_register_static_paths(
                [StaticPathConfig(STATIC_URL, str(WWW_DIR), cache_headers=False)]
            )
        except RuntimeError:
            # The path is already served: registering it again is what a reload
            # would do, and it must not fail the setup.
            _LOGGER.debug("%s - static path %s already registered", DOMAIN, STATIC_URL)
        data[DATA_STATIC_PATH_REGISTERED] = True

    api = VThermAPI.get_vtherm_api(hass)
    if api is None:
        # The dashboard is loaded but the shared API is not: declaring through a
        # missing API would raise, and the contribution can only be declared
        # through it. Not declaring it is not an error of this plugin.
        return
    api.register_ui_plugin(
        DOMAIN,
        f"{STATIC_URL}/{UI_BUNDLE_NAME}?v={MANIFEST_VERSION}",
        DASHBOARD_VERSION,
    )
    data[DATA_UI_PLUGIN_REGISTERED] = True
    _LOGGER.debug("%s - UI contribution declared to the dashboard", DOMAIN)


def _async_unregister_ui_plugin(hass: HomeAssistant) -> None:
    """Withdraw the dashboard declaration, so a reload declares it again.

    Only the declaration is withdrawn: Home Assistant has no API to unregister a
    static path, so the served file stays reachable until the process ends. That
    is harmless — the module is inert until the dashboard imports it, and the
    dashboard only imports what it was told about.

    The declaration is withdrawn only if this instance made it, which is what the
    flag records: unregistering a declaration another instance owns would remove
    a plugin the user still sees.
    """
    data = registry.domain_data(hass)
    if data.pop(DATA_UI_PLUGIN_REGISTERED, None) is None:
        return
    api = VThermAPI.get_vtherm_api(hass)
    if api is not None:
        api.unregister_ui_plugin(DOMAIN)
    _LOGGER.debug("%s - UI contribution withdrawn", DOMAIN)


# ---------------------------------------------------------------------------
# Entry lifecycle
# ---------------------------------------------------------------------------


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up one entry and reconcile the set of switches it hosts.

    The order matters, and it is the order the switch depends on: the global
    entry is created first (the switch is hosted by it), then the platform is set
    up (it publishes the add-entities callback the reconciliation uses), and only
    then are the missing switches created. A thermostat whose historical
    identifier is still held by the previous implementation is skipped without
    error — its creation is deferred, never suffixed.
    """
    registry.domain_data(hass).setdefault(registry.DATA_ENTRIES, {})[
        entry.entry_id
    ] = entry

    # The entry the user configured may be a dedicated one created before the
    # global entry existed in a test, or an installation whose global entry was
    # removed. Either way the switch needs a host, so the global entry is ensured
    # before anything is forwarded.
    await config_store.ensure_global_entry(hass)

    # The configuration API is served by this integration, not by an entry: the
    # commands must answer for a thermostat whose entry does not exist yet, which
    # is exactly what the card does before the user saves anything. Registration is
    # guarded inside, so a reload does not duplicate it.
    async_register_commands(hass)

    # The factory is normally registered by ``async_setup``. It is registered
    # here too because Home Assistant may load the entry without having run the
    # integration setup in a test, and because an unload removes it.
    factory.register_factory(hass)
    await _async_register_ui_plugin(hass)

    @callback
    def _registry_changed(event: Event) -> None:
        """React to a thermostat appearing, disappearing or changing type."""
        del event
        hass.async_create_task(_async_reconcile(hass))

    entry.async_on_unload(
        hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, _registry_changed)
    )
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await _async_reconcile(hass)
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Absorb a value change without reloading any thermostat.

    The entry only stores values: nothing about the switch or the policy is
    rebuilt, so a reload of the entry would remove and recreate an entity for no
    reason. The manager is asked to re-read its effective configuration.
    """
    for manager in list(registry.managers(hass).values()):
        refresh = getattr(manager, "async_on_configuration_changed", None)
        if refresh is None:
            continue
        try:
            result = refresh()
            if hasattr(result, "__await__"):
                await result
        except Exception:  # pylint: disable=broad-except
            _LOGGER.exception(
                "%s: the policy could not re-read its configuration", entry.title
            )


async def _async_reconcile(hass: HomeAssistant) -> None:
    """Create the missing switches and remove the obsolete ones.

    The eligible set is computed from the thermostat entries, so this pass is
    idempotent: it creates what is missing, removes what is no longer eligible,
    and leaves the rest alone. An adoption that must wait, or that conflicts, is
    handled per thermostat: one thermostat's failure never stops the others.
    """
    eligible = set(registry.eligible_thermostats(hass))
    for vtherm_uid in sorted(eligible):
        try:
            registry.ensure_entities(hass, vtherm_uid)
        except ConfigEntryError as err:
            _LOGGER.error(
                "Follow device changes: %s cannot get its switch: %s",
                registry.thermostat_name(hass, vtherm_uid),
                _describe(err),
            )
        except Exception:  # pylint: disable=broad-except
            _LOGGER.exception(
                "Follow device changes: unexpected failure while creating the switch "
                "of %s",
                registry.thermostat_name(hass, vtherm_uid),
            )

    created = registry.domain_data(hass).get(registry.DATA_CREATED, {})
    for vtherm_uid in [uid for uid in created if uid not in eligible]:
        await registry.async_remove_controls(hass, vtherm_uid)


def _describe(err: ConfigEntryError) -> str:
    """Return a readable reason from a translation-aware config entry error."""
    placeholders = getattr(err, "translation_placeholders", None) or {}
    key = getattr(err, "translation_key", None) or str(err)
    return f"{key}: {placeholders}" if placeholders else str(key)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload an entry, releasing what this integration put in place.

    Two cases, and they differ:

    * a **dedicated entry** hosts no entity and only carries values. A thermostat's
      switch lives on the global entry, so unloading a dedicated entry must leave
      every switch alone — a reload of that entry would otherwise remove and
      recreate a switch for no reason;
    * the **last** entry going away withdraws everything this integration owns:
      the switches, the pending adoption retries, the factory and the dashboard
      declaration. A reload then starts from a clean state instead of duplicating
      a declaration the registry would refuse.
    """
    data = registry.domain_data(hass)
    entries = data.setdefault(registry.DATA_ENTRIES, {})
    unloading = data.setdefault(registry.DATA_UNLOADING, set())
    unloading.add(entry.entry_id)
    try:
        if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
            return False
        entries.pop(entry.entry_id, None)
        if entries:
            # Another entry is still loaded and still hosts the switches.
            return True

        # A retry scheduled for a thermostat outlives nothing: after the unload
        # it would recreate an entity of an integration that is going away.
        registry.cancel_all_adoption_retries(hass)
        for vtherm_uid in list(data.get(registry.DATA_CREATED, {})):
            await registry.async_remove_controls(hass, vtherm_uid)
        _async_unregister_ui_plugin(hass)
        # The factory is withdrawn so a reload registers a fresh one: a thermostat
        # built meanwhile must not keep a factory belonging to an unloaded setup.
        factory.unregister_factory(hass)
        for transient in (
            registry.DATA_CREATED,
            registry.DATA_ENTITIES,
            registry.DATA_MANAGERS,
            registry.DATA_ADOPTION_RETRIES,
            registry.DATA_INELIGIBLE,
            registry.DATA_ADD_ENTITIES,
            DATA_STATIC_PATH_REGISTERED,
        ):
            data.pop(transient, None)
        return True
    finally:
        unloading.discard(entry.entry_id)
