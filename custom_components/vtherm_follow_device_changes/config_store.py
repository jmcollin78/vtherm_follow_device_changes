"""Resolution, validation and seeding of the follow configuration.

This module is the single place that knows how a thermostat resolves its
effective values, which entry owns them, and how a batch of values is validated.
Both write paths — the Home Assistant forms and, later, the dashboard commands —
end in this module, and both validate against :data:`const.CONFIG_FIELDS`, so a
value accepted by one is accepted by the other.

Semantics, fixed by the ``follow-configuration`` spec and not redefined here:

* resolution is ``dedicated`` → ``global`` → built-in defaults, and it is
  **complete**: a dedicated entry inherits nothing from the global entry, so a
  later global edit cannot silently change a thermostat that has its own entry;
* the entry **data** is the only source of a stored value: ``options`` is
  obsolete storage kept by older releases, and it can never override ``data``;
* every faulty key of a batch is reported in one pass, and a refused batch writes
  nothing at all.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from homeassistant.config_entries import ConfigEntry
from vtherm_api.log_collector import get_vtherm_logger

from . import registry
from .const import (
    CONF_TARGET_VTHERM,
    CONFIG_FIELD_BY_KEY,
    CONFIG_FIELDS,
    DEFAULT_OPTIONS,
    DEDICATED_UNIQUE_ID_PREFIX,
    DOMAIN,
    ERR_INVALID_TYPE,
    ERR_INVALID_VALUES,
    ERR_NO_GLOBAL_ENTRY,
    ERR_OUT_OF_RANGE,
    ERR_UNKNOWN_FIELD,
    GLOBAL_ENTRY_TITLE,
    GLOBAL_ENTRY_UNIQUE_ID,
    KIND_BOOLEAN,
    KIND_INTEGER,
    SCOPE_DEDICATED,
    SCOPE_DEFAULTS,
    SCOPE_GLOBAL,
)

_LOGGER = get_vtherm_logger(__name__)

#: Title of a dedicated entry, completed with the thermostat name.
DEDICATED_TITLE = "Follow device changes — {}"


# ---------------------------------------------------------------------------
# Errors
# ---------------------------------------------------------------------------


class ConfigStoreError(Exception):
    """A refused operation carrying a stable code.

    The code is one of the ``ERR_*`` constants of :mod:`const`, so a caller —
    the config flow, a WebSocket handler, the tests — reacts to a value rather
    than to a message. ``errors`` carries the per-key map of
    :func:`validate_values` when the refusal comes from a batch.
    """

    def __init__(
        self,
        code: str,
        message: str,
        *,
        errors: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.errors: dict[str, str] = dict(errors or {})


# ---------------------------------------------------------------------------
# Effective configuration
# ---------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class EffectiveConfig:
    """The values a thermostat runs with, and where they come from.

    Attributes:
        values: The effective values, defaults filled in, in table order.
        scope: :data:`const.SCOPE_DEDICATED`, :data:`const.SCOPE_GLOBAL` or
            :data:`const.SCOPE_DEFAULTS` when no entry owns the values.
        entry_id: The id of the entry that owns the values, or ``None`` when no
            entry exists at all and the values are the built-in defaults.
    """

    values: dict[str, Any]
    scope: str
    entry_id: str | None

    @property
    def has_entry(self) -> bool:
        """Whether a config entry owns the values."""
        return self.entry_id is not None


# ---------------------------------------------------------------------------
# Entry lookup
# ---------------------------------------------------------------------------


def is_global_entry(entry: ConfigEntry) -> bool:
    """Return True for the installation-wide defaults entry.

    Identity is the **fixed unique id**, never the title: the title is a display
    string the user may rename, and a target key alone would also match a
    dedicated entry whose target was cleared.
    """
    return entry.unique_id == GLOBAL_ENTRY_UNIQUE_ID


def is_dedicated_entry(entry: ConfigEntry, vtherm_uid: str | None = None) -> bool:
    """Return True for a dedicated entry, optionally targeting ``vtherm_uid``.

    A dedicated entry is any non-global entry of this integration: it carries a
    target and a unique id built from that target.
    """
    if is_global_entry(entry):
        return False
    target = entry.data.get(CONF_TARGET_VTHERM)
    if vtherm_uid is None:
        return target is not None
    return target == vtherm_uid


def find_entries(
    hass: Any, vtherm_uid: str | None = None
) -> tuple[ConfigEntry | None, ConfigEntry | None]:
    """Return the global entry and the entry dedicated to ``vtherm_uid``.

    Args:
        hass: The Home Assistant instance holding the config entries.
        vtherm_uid: The unique id of the thermostat, or ``None`` to look only
            for the global entry.

    Returns:
        A ``(global_entry, dedicated_entry)`` pair; either member is ``None``
        when the entry does not exist.
    """
    global_entry: ConfigEntry | None = None
    dedicated_entry: ConfigEntry | None = None
    for entry in hass.config_entries.async_entries(DOMAIN):
        if is_global_entry(entry):
            if global_entry is None:
                global_entry = entry
        elif vtherm_uid is not None and is_dedicated_entry(entry, vtherm_uid):
            if dedicated_entry is None:
                dedicated_entry = entry
    return global_entry, dedicated_entry


def get_global_entry(hass: Any) -> ConfigEntry | None:
    """Return the installation-wide defaults entry, when it exists."""
    global_entry, _ = find_entries(hass)
    return global_entry


def get_dedicated_entry(hass: Any, vtherm_uid: str) -> ConfigEntry | None:
    """Return the entry dedicated to one thermostat, when it exists."""
    _, dedicated_entry = find_entries(hass, vtherm_uid)
    return dedicated_entry


async def ensure_global_entry(hass: Any) -> ConfigEntry | None:
    """Create the installation-wide defaults entry when it is missing.

    The switch is created at install time and hosted by the global entry, so the
    entry must exist as soon as the integration is set up: without it no switch
    could be hosted, and the policy would have nowhere to resolve its defaults
    from. The form of ``async_step_default_settings`` and this function create
    the same entry, so an installation begun through the UI and one begun by a
    setup are indistinguishable afterwards.

    An existing entry is returned untouched: creating a second one is impossible
    (the unique id is fixed), and merging values into an existing entry would
    silently rewrite an installation the user configured.

    Returns:
        The global entry, the pre-existing one or the one just created, or
        ``None`` when Home Assistant refused to add it — a refusal is logged and
        does not fail the setup, because the switch and the policy can still be
        served from the built-in defaults while the entry is missing.
    """
    existing = get_global_entry(hass)
    if existing is not None:
        return existing

    entry = _build_global_entry()
    try:
        # ``ConfigEntries.async_add`` is a coroutine on a real core and a plain
        # call in the test stub. Awaiting only an awaitable keeps one code path
        # for both instead of a test-only branch.
        result = hass.config_entries.async_add(entry)
        if hasattr(result, "__await__"):
            await result
    except Exception:  # pylint: disable=broad-except
        # Home Assistant may refuse the add (a concurrent creation, an entry
        # already present under the same id). Setup must not fail for that: the
        # next setup retries, and the defaults keep the policy working meanwhile.
        _LOGGER.exception(
            "%s - the global entry could not be created; "
            "the built-in defaults stay in force",
            DOMAIN,
        )
        return get_global_entry(hass)
    _LOGGER.debug("%s - global entry created", DOMAIN)
    return entry


def _build_global_entry() -> ConfigEntry:
    """Build the global entry, with the arguments the real constructor requires.

    ``ConfigEntry`` takes its fields as keyword-only arguments, several of which
    have no default (``data``, ``domain``, ``minor_version``, ``source``,
    ``title``, ``unique_id``, ``version``, ``discovery_keys``, ``subentries_data``)
    and turns ``data`` into an immutable mapping. Every argument is supplied here
    so the construction works on a real core and on the test stub alike.
    """
    return _build_entry(GLOBAL_ENTRY_TITLE, GLOBAL_ENTRY_UNIQUE_ID, build_entry_data(DEFAULT_OPTIONS))


def _build_entry(title: str, unique_id: str, data: dict[str, Any]) -> ConfigEntry:
    return ConfigEntry(
        domain=DOMAIN,
        data=data,
        options={},
        title=title,
        unique_id=unique_id,
        source="user",
        minor_version=1,
        version=1,
        discovery_keys={},
        subentries_data=None,
    )


def build_dedicated_entry(hass: Any, vtherm_uid: str, title: str) -> ConfigEntry:
    """Construct the same entry that the interactive config flow creates."""
    seed = make_dedicated_entry(hass, vtherm_uid, title)
    return _build_entry(seed.title, seed.unique_id, seed.data)


async def async_refresh_managers(hass: Any, changed_entry: ConfigEntry) -> bool:
    """Refresh only managers whose settings the changed entry can affect."""
    target = changed_entry.data.get(CONF_TARGET_VTHERM)
    global_entry = is_global_entry(changed_entry)
    if not global_entry and not isinstance(target, str):
        return True

    applied = True
    for uid, manager in list(registry.managers(hass).items()):
        if global_entry:
            if get_dedicated_entry(hass, uid) is not None:
                continue
        elif uid != target:
            continue
        try:
            await manager.async_on_configuration_changed()
        except Exception:  # Bound failures to this manager and report partial application.
            applied = False
            _LOGGER.exception("%s: settings could not be applied to VTherm %s", DOMAIN, uid)
    return applied


# ---------------------------------------------------------------------------
# Resolution
# ---------------------------------------------------------------------------


def entry_values(entry: ConfigEntry) -> dict[str, Any]:
    """Return the declared values stored in an entry's **data**.

    ``entry.options`` is deliberately not read: it is obsolete storage, and the
    spec requires the data to be the only source, so an old options mapping left
    behind by a previous release can never resurrect a superseded value.
    """
    return {
        field.key: entry.data[field.key]
        for field in CONFIG_FIELDS
        if field.key in entry.data
    }


def resolve_effective(hass: Any, vtherm_uid: str | None = None) -> EffectiveConfig:
    """Resolve the effective values of a thermostat and their provenance.

    The resolution is ``dedicated`` → ``global`` → built-in defaults. It is
    complete: when a dedicated entry exists, its values are layered over the
    **defaults**, never over the global entry, so no value of a dedicated
    configuration can come from the global one.

    Args:
        hass: The Home Assistant instance holding the config entries.
        vtherm_uid: The unique id of the thermostat, or ``None`` for the
            installation-wide resolution.

    Returns:
        The effective values and the entry that owns them; a resolution with no
        entry reports :data:`const.SCOPE_DEFAULTS` and ``entry_id = None``.
    """
    values: dict[str, Any] = dict(DEFAULT_OPTIONS)

    global_entry, dedicated_entry = find_entries(hass, vtherm_uid)
    owner = dedicated_entry if dedicated_entry is not None else global_entry
    if owner is None:
        return EffectiveConfig(values=values, scope=SCOPE_DEFAULTS, entry_id=None)

    values.update(entry_values(owner))
    scope = SCOPE_DEDICATED if dedicated_entry is not None else SCOPE_GLOBAL
    return EffectiveConfig(values=values, scope=scope, entry_id=owner.entry_id)


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------


def value_matches_field(field_kind: str, value: Any) -> bool:
    """Return True when ``value`` has the type the declared kind requires.

    The two kinds need explicit refusals because Python conflates them:
    ``bool`` is a subclass of ``int``, so ``True`` would pass an ``int`` check,
    and ``0``/``1`` would pass a truthiness check for booleans. Both are refused
    here rather than silently accepted.
    """
    if field_kind == KIND_BOOLEAN:
        return isinstance(value, bool)
    if field_kind == KIND_INTEGER:
        return isinstance(value, int) and not isinstance(value, bool)
    return False


def validate_values(changes: Mapping[str, Any]) -> dict[str, str]:
    """Validate a batch of values against the declared field table.

    Every faulty key is reported, not just the first: the card marks the
    offending field, so a batch with two bad values must name both in one round
    trip. Nothing is written — this function is pure.

    Args:
        changes: The values to validate, by config key.

    Returns:
        An error code by config key; empty when every value is accepted.
    """
    errors: dict[str, str] = {}
    for key, value in changes.items():
        field = CONFIG_FIELD_BY_KEY.get(key)
        if field is None:
            errors[key] = ERR_UNKNOWN_FIELD
            continue
        if not value_matches_field(field.kind, value):
            errors[key] = ERR_INVALID_TYPE
            continue
        if field.numeric:
            assert field.min is not None and field.max is not None
            if not field.min <= value <= field.max:
                errors[key] = ERR_OUT_OF_RANGE
    return errors


# ---------------------------------------------------------------------------
# Writes
# ---------------------------------------------------------------------------


def build_entry_data(
    effective: Mapping[str, Any], target: str | None = None
) -> dict[str, Any]:
    """Build the complete data of an entry from effective values.

    A dedicated entry is complete — it inherits nothing — so every declared
    field is written, filled from the built-in default when the source does not
    carry it. Only declared fields are copied: a stray key read from an older
    entry must not be carried into a new one. The target is added for a
    dedicated entry and omitted for the global entry.
    """
    data: dict[str, Any] = {
        field.key: (
            effective[field.key]
            if field.key in effective
            else DEFAULT_OPTIONS[field.key]
        )
        for field in CONFIG_FIELDS
    }
    if target is not None:
        data[CONF_TARGET_VTHERM] = target
    return data


def apply_values(hass: Any, entry: ConfigEntry, changes: Mapping[str, Any]) -> None:
    """Write a validated batch into an entry's data, clearing options.

    Validation happens first, and a refused batch raises before anything is
    written: the spec requires a non-conforming write to leave the entry
    untouched, so there is no partial write. The write lands in ``data`` and
    clears ``options`` — the obsolete storage must not shadow the new values.

    Raises:
        ConfigStoreError: ``invalid_values``, carrying the per-key error map,
            when any value does not conform to the declaration.
    """
    errors = validate_values(changes)
    if errors:
        raise ConfigStoreError(
            ERR_INVALID_VALUES,
            f"refused batch: {sorted(errors)}",
            errors=errors,
        )
    new_data = {**entry.data, **dict(changes)}
    hass.config_entries.async_update_entry(entry, data=new_data, options={})


@dataclass(frozen=True, slots=True)
class DedicatedSeed:
    """Everything a config flow needs to create a dedicated entry.

    A :class:`~homeassistant.config_entries.ConfigEntry` cannot be built here:
    its real constructor takes a dozen keyword-only arguments, turns ``data``
    into an immutable ``MappingProxyType`` and allocates the entry id itself.
    The store therefore hands the flow the three values it owns — title, data
    and unique id — and the flow calls ``async_create_entry``, which is the only
    supported writer. This also keeps the store free of Home Assistant
    construction details.

    Attributes:
        title: Display title of the entry.
        data: Complete entry data, every declared field plus the target.
        unique_id: ``<domain>-<thermostat unique id>``.
    """

    title: str
    data: dict[str, Any]
    unique_id: str


def make_dedicated_entry(
    hass: Any,
    vtherm_uid: str,
    title: str,
) -> DedicatedSeed:
    """Build the seed of a dedicated entry for one thermostat.

    Creating an override must not change behaviour before the user edits
    anything, so the seed is the **effective** configuration in force at that
    moment, not the built-in defaults.

    Args:
        hass: The Home Assistant instance holding the config entries.
        vtherm_uid: The unique id of the thermostat the entry targets.
        title: The display title, normally the thermostat's name.

    Returns:
        The title, the complete data and the unique id of the entry to create.

    Raises:
        ConfigStoreError: ``no_global_entry`` when the global entry is absent:
            without it there is nothing to personalise, and seeding defaults
            into a fresh entry would silently change an installation the user
            never configured.
    """
    if get_global_entry(hass) is None:
        raise ConfigStoreError(
            ERR_NO_GLOBAL_ENTRY,
            "a dedicated entry is seeded from the global entry, which does not exist",
        )

    effective = resolve_effective(hass, vtherm_uid)
    return DedicatedSeed(
        title=DEDICATED_TITLE.format(title),
        data=build_entry_data(effective.values, vtherm_uid),
        unique_id=f"{DEDICATED_UNIQUE_ID_PREFIX}{vtherm_uid}",
    )
