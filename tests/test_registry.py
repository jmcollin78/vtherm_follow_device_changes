"""Eligibility, identity adoption and the switch lifecycle.

Four things are guarded here, all belonging to the ``follow-activation`` spec:

1. **Eligibility** (task 3.5) — only a thermostat over a climate gets a switch.
   Valve regulation is a regulation mode of that type, not another type, so it
   must be *included*. A thermostat over a switch or over a valve gets none.
2. **Identity adoption** (task 3.1) — the switch takes over the identifier the
   core feature published, so existing automations keep working. The adoption is
   idempotent and never undoes a rename the user made afterwards.
3. **The three outcomes** (tasks 3.2, 3.3) — adopt, defer, refuse. A deferral
   schedules a bounded retry and never creates a suffixed duplicate; a conflict
   names the offending entity and leaves the others alone.
4. **The switch itself** (task 3.4) — attached to the thermostat device, off when
   new, restored from its own payload, and never attached to the integration.

The switch's wiring to the policy gate (task 3.6) is covered in
``test_switch_gate.py``, which needs the manager introduced by the policy engine.
"""

from __future__ import annotations

import pytest

from custom_components.vtherm_follow_device_changes.const import (
    ADOPTION_RETRY_DELAY_SEC,
    CONF_ENTITY_IDS_ADOPTED,
    DOMAIN,
    ENTITY_SWITCH_SUFFIX,
    HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX,
)

VT_DOMAIN = "versatile_thermostat"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _register_entity(registry: object, **kwargs: object) -> object:
    """Add an entity to the fake registry directly, with explicit attributes."""
    entry = pytest.importorskip("types").SimpleNamespace(**kwargs)
    registry.entities[entry.entity_id] = entry
    return entry


def _switch_entry(entity_id: str, device_id: str | None, **overrides: object) -> dict:
    """Describe a switch registry entry, ours or the core one."""
    values = {
        "entity_id": entity_id,
        "domain": "switch",
        "platform": VT_DOMAIN,
        "unique_id": f"core_{HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX.lstrip('_')}",
        "config_entry_id": None,
        "device_id": device_id,
        "disabled_by": None,
        "original_name": None,
        "options": {},
    }
    values.update(overrides)
    return values


# ---------------------------------------------------------------------------
# Task 3.5 — eligibility
# ---------------------------------------------------------------------------


async def test_a_thermostat_over_a_climate_is_eligible(
    hass, register_thermostat_entry
) -> None:
    """The only supported type is a thermostat over underlying climates."""
    from custom_components.vtherm_follow_device_changes import registry

    entry = register_thermostat_entry("vtherm-uid-1", "thermostat_over_climate")

    assert registry.is_eligible(hass, "vtherm-uid-1") is True
    # The eligible set is keyed by config entry id: that is the unique id the
    # core gives its climate entity, and therefore the reference the plugin is
    # handed by ``vtherm_api`` at runtime.
    assert registry.eligible_thermostats(hass) == [entry.entry_id]


async def test_valve_regulation_does_not_exclude_a_thermostat(
    hass, register_thermostat_entry
) -> None:
    """Valve regulation is a mode of ``over_climate``, not another type.

    The core created the switch for those thermostats too, so excluding them
    would silently drop a feature for a large share of installations.
    """
    from custom_components.vtherm_follow_device_changes import registry

    entry = register_thermostat_entry("vtherm-uid-1", "thermostat_over_climate")
    # The regulation mode is a separate setting on the same thermostat.
    entry.data["regulation_type"] = "VALVE_REGULATION"

    assert registry.is_eligible(hass, "vtherm-uid-1") is True


@pytest.mark.parametrize(
    "thermostat_type",
    ["thermostat_over_switch", "thermostat_over_valve"],
)
async def test_other_thermostat_types_are_not_eligible(
    hass, register_thermostat_entry, thermostat_type: str
) -> None:
    """A thermostat over a switch or a valve does not drive a climate."""
    from custom_components.vtherm_follow_device_changes import registry

    register_thermostat_entry("vtherm-uid-1", thermostat_type)

    assert registry.is_eligible(hass, "vtherm-uid-1") is False
    assert registry.eligible_thermostats(hass) == []


async def test_entry_data_wins_over_obsolete_options(
    hass, register_thermostat_entry
) -> None:
    """The declared type is read from ``data``, never shadowed by ``options``.

    An installation migrated from an older schema may still carry a type in its
    options. Trusting it would make eligibility depend on stale data.
    """
    from custom_components.vtherm_follow_device_changes import registry

    entry = register_thermostat_entry("vtherm-uid-1", "thermostat_over_climate")
    entry.options = {"thermostat_type": "thermostat_over_switch"}

    assert registry.thermostat_type(entry) == "thermostat_over_climate"
    assert registry.is_eligible(hass, "vtherm-uid-1") is True


async def test_a_thermostat_added_later_becomes_eligible(
    hass, register_thermostat_entry
) -> None:
    """Eligibility is computed from the entries, not from a cached list.

    A thermostat created while the integration runs must be picked up by the next
    pass, without reinstalling anything.
    """
    from custom_components.vtherm_follow_device_changes import registry

    first = register_thermostat_entry("vtherm-uid-1", "thermostat_over_climate")
    assert registry.eligible_thermostats(hass) == [first.entry_id]

    second = register_thermostat_entry("vtherm-uid-2", "thermostat_over_climate")

    assert registry.eligible_thermostats(hass) == [first.entry_id, second.entry_id]


async def test_a_deleted_thermostat_stops_being_eligible(
    hass, register_thermostat_entry
) -> None:
    """Deleting a thermostat removes it from the eligible set, and only it."""
    from custom_components.vtherm_follow_device_changes import registry

    first = register_thermostat_entry("vtherm-uid-1", "thermostat_over_climate")
    second = register_thermostat_entry("vtherm-uid-2", "thermostat_over_climate")

    hass.config_entries.async_remove(first.entry_id)

    assert registry.eligible_thermostats(hass) == [second.entry_id]


async def test_a_thermostat_reconfigured_to_an_unsupported_type_is_dropped(
    hass, register_thermostat_entry
) -> None:
    """Changing the type is a reconfiguration, not a new thermostat."""
    from custom_components.vtherm_follow_device_changes import registry

    entry = register_thermostat_entry("vtherm-uid-1", "thermostat_over_climate")
    assert registry.eligible_thermostats(hass) == [entry.entry_id]

    entry.data = {"thermostat_type": "thermostat_over_switch"}

    assert registry.eligible_thermostats(hass) == []


async def test_a_thermostat_without_entry_is_not_eligible(hass) -> None:
    """An unknown unique id is never served."""
    from custom_components.vtherm_follow_device_changes import registry

    assert registry.is_eligible(hass, "unknown-uid") is False


# ---------------------------------------------------------------------------
# Task 3.1 — identity adoption
# ---------------------------------------------------------------------------


async def test_the_historical_identifier_is_adopted(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """The identifier the core published is taken over, not replaced.

    Existing automations reference that identifier: adopting it is what makes the
    plugin a drop-in replacement instead of a migration.
    """
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    entry_registry = er.async_get(hass)
    er.async_get(hass).async_get_or_create(
        "switch", DOMAIN, "unused", suggested_object_id="unused"
    )
    entry_registry.entities.pop("switch.unused")
    # The core switch is gone but remembered, which is the common case.
    historical = _historical_entry(hass, "switch.living_room", thermostat)
    entry_registry.deleted_entities[historical.entity_id] = historical

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")

    entity = _created_entity(hass, "vtherm-uid-1")
    assert entity.entity_id == "switch.living_room"


async def test_a_renamed_identifier_is_preserved(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """Once adopted, the identifier belongs to the user.

    Re-running the adoption must not undo a rename: the flag records that the
    decision was taken, and the registry is not touched again.
    """
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    registry_module_uid = registry.switch_unique_id("vtherm-uid-1")

    entry_registry = er.async_get(hass)
    current = entry_registry.async_get_entity_id("switch", DOMAIN, registry_module_uid)
    assert current is not None
    entry_registry.async_update_entity(current, new_entity_id="switch.my_own_name")

    registry.reset_entities(hass, "vtherm-uid-1")
    registry.ensure_entities(hass, "vtherm-uid-1")

    renamed = entry_registry.async_get_entity_id("switch", DOMAIN, registry_module_uid)
    assert renamed == "switch.my_own_name"


async def test_the_adoption_flag_makes_the_path_idempotent(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """A second run changes nothing and does not create a duplicate."""
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    entry_registry = er.async_get(hass)
    unique_id = registry.switch_unique_id("vtherm-uid-1")
    adopted = entry_registry.async_get_entity_id("switch", DOMAIN, unique_id)
    assert adopted is not None

    assert entry_registry.entities[adopted].options[DOMAIN][CONF_ENTITY_IDS_ADOPTED]

    registry.reset_entities(hass, "vtherm-uid-1")
    registry.ensure_entities(hass, "vtherm-uid-1")
    registry.reset_entities(hass, "vtherm-uid-1")
    registry.ensure_entities(hass, "vtherm-uid-1")

    switches = [
        entry.entity_id
        for entry in entry_registry.entities.values()
        if entry.domain == "switch" and entry.platform == DOMAIN
    ]
    assert switches == [adopted]


async def test_an_identifier_suffixed_by_the_platform_is_never_accepted(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """A ``_2`` suffix is a silent duplicate: it is deferred, never adopted.

    The registry disambiguates a collision by appending a counter. Accepting that
    identifier would create a switch no automation references while looking fine
    in the UI, so it is treated as a deferral instead.
    """
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    historical = _historical_entry(hass, "switch.living_room", thermostat)
    er.async_get(hass).deleted_entities[historical.entity_id] = historical

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")

    created = _created_entity(hass, "vtherm-uid-1")
    assert not created.entity_id.endswith("_2")
    assert created.entity_id == "switch.living_room"


# ---------------------------------------------------------------------------
# Task 3.2 — the deferral path
# ---------------------------------------------------------------------------


async def test_a_still_owned_identifier_defers_instead_of_suffixing(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """No entity is created while the previous implementation holds the id."""
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    live = _live_core_switch(hass, "switch.living_room", thermostat)
    er.async_get(hass).entities[live.entity_id] = live

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")

    assert "vtherm-uid-1" not in hass.data.get("__created_entities_uid__", {})
    assert _added_entities(hass) == []
    assert hass.data["vtherm_follow_device_changes"]["adoption_retries"]
    scheduled = hass.data.get("__scheduled__", [])
    assert [record["delay"] for record in scheduled] == [ADOPTION_RETRY_DELAY_SEC]


async def test_the_retry_creates_the_switch_once_the_identifier_is_free(
    hass, register_thermostat_entry, add_switch_callback, run_scheduled
) -> None:
    """When the core releases the identifier, the deferred switch takes it over.

    The exact identifier matters: a suffixed one would have been created
    immediately and would have worked visually while breaking every automation.
    """
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    live = _live_core_switch(hass, "switch.living_room", thermostat)
    entry_registry = er.async_get(hass)
    entry_registry.entities[live.entity_id] = live

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    assert _added_entities(hass) == []

    # The core implementation unloads and releases its identifier.
    entry_registry.async_remove("switch.living_room")

    ran = await run_scheduled(ADOPTION_RETRY_DELAY_SEC)

    assert ran == 1
    created = _created_entity(hass, "vtherm-uid-1")
    assert created.entity_id == "switch.living_room"
    identifiers = [entity.entity_id for entity in _added_entities(hass)]
    assert identifiers == ["switch.living_room"]


async def test_a_deferral_is_not_scheduled_twice(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """Repeated passes over the same thermostat stack no timer.

    Two timers could fire in the same pass and try to create the entity twice,
    which the registry would turn into a suffixed duplicate.
    """
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    live = _live_core_switch(hass, "switch.living_room", thermostat)
    er.async_get(hass).entities[live.entity_id] = live

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    registry.ensure_entities(hass, "vtherm-uid-1")
    registry.ensure_entities(hass, "vtherm-uid-1")

    scheduled = hass.data.get("__scheduled__", [])
    assert len(scheduled) == 1


async def test_retries_stop_at_the_bound(
    hass, register_thermostat_entry, add_switch_callback, run_scheduled
) -> None:
    """An identifier taken forever stops being retried, until a registry change.

    Without the bound, an identifier held by an unrelated entity would schedule a
    timer for the lifetime of the installation.
    """
    from homeassistant.helpers import entity_registry as er

    from custom_components.vtherm_follow_device_changes.const import (
        ADOPTION_RETRY_MAX_ATTEMPTS,
    )

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    live = _live_core_switch(hass, "switch.living_room", thermostat)
    er.async_get(hass).entities[live.entity_id] = live

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")

    for _ in range(ADOPTION_RETRY_MAX_ATTEMPTS + 3):
        await run_scheduled(ADOPTION_RETRY_DELAY_SEC)

    assert _added_entities(hass) == []
    retries = hass.data["vtherm_follow_device_changes"]["adoption_retries"]
    assert retries, "the exhaustion marker is kept, so a retry is not restarted"


async def test_a_successful_adoption_cancels_the_retry(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """A retry that became useless must not fire later and create a duplicate."""
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    live = _live_core_switch(hass, "switch.living_room", thermostat)
    entry_registry = er.async_get(hass)
    entry_registry.entities[live.entity_id] = live

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    scheduled = hass.data["__scheduled__"]
    assert len(scheduled) == 1

    entry_registry.async_remove("switch.living_room")
    registry.ensure_entities(hass, "vtherm-uid-1")

    assert scheduled[0]["cancelled"] is True
    assert hass.data["vtherm_follow_device_changes"]["adoption_retries"] == {}


async def test_an_unload_cancels_the_pending_retries(
    hass, register_thermostat_entry, add_switch_callback, run_scheduled
) -> None:
    """No retry may recreate an entity after the integration was unloaded."""
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    live = _live_core_switch(hass, "switch.living_room", thermostat)
    entry_registry = er.async_get(hass)
    entry_registry.entities[live.entity_id] = live

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    assert hass.data[DOMAIN]["adoption_retries"]

    registry.cancel_all_adoption_retries(hass)

    assert hass.data[DOMAIN]["adoption_retries"] == {}
    assert await run_scheduled(ADOPTION_RETRY_DELAY_SEC) == 0
    assert _added_entities(hass) == []


# ---------------------------------------------------------------------------
# Task 3.3 — the conflict path
# ---------------------------------------------------------------------------


async def test_an_unrelated_owner_is_a_conflict(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """The refusal names the conflicting entity, so the user can act on it."""
    from homeassistant.exceptions import ConfigEntryError
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    device_id = _device_id(hass, "vtherm-uid-1")
    historical = _historical_entry(hass, "switch.living_room", thermostat)
    entry_registry = er.async_get(hass)
    entry_registry.deleted_entities[historical.entity_id] = historical
    # The identifier was re-taken by an unrelated integration.
    entry_registry.entities["switch.living_room"] = _unrelated_entity(
        "switch.living_room", "other_integration"
    )

    from custom_components.vtherm_follow_device_changes import registry

    with pytest.raises(ConfigEntryError) as excinfo:
        registry.ensure_entities(hass, "vtherm-uid-1")

    error = excinfo.value
    assert error.translation_key == "entity_id_conflict"
    assert error.translation_placeholders == {"entity_id": "switch.living_room"}
    assert _added_entities(hass) == []


async def test_a_conflict_leaves_the_other_entities_untouched(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """One thermostat's failure never stops the others from getting a switch."""
    from homeassistant.exceptions import ConfigEntryError
    from homeassistant.helpers import entity_registry as er

    thermostat = register_thermostat_entry("vtherm-uid-1")
    register_thermostat_entry("vtherm-uid-2")
    add_switch_callback()

    device_id_1 = _device_id(hass, "vtherm-uid-1")
    historical = _historical_entry(hass, "switch.one", thermostat)
    entry_registry = er.async_get(hass)
    entry_registry.deleted_entities[historical.entity_id] = historical
    entry_registry.entities["switch.one"] = _unrelated_entity(
        "switch.one", "other_integration"
    )

    from custom_components.vtherm_follow_device_changes import registry

    assert registry.ensure_entities(hass, "vtherm-uid-2") is None
    with pytest.raises(ConfigEntryError):
        registry.ensure_entities(hass, "vtherm-uid-1")

    created = _created_entity(hass, "vtherm-uid-2")
    assert created is not None
    assert created.entity_id.startswith("switch.")


# ---------------------------------------------------------------------------
# Task 3.4 — the switch itself
# ---------------------------------------------------------------------------


async def test_a_fresh_switch_is_off_and_attached_to_the_thermostat_device(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """Two facts: it starts disabled, and it belongs to the thermostat device."""
    register_thermostat_entry("vtherm-uid-1", name="Living room")
    add_switch_callback()

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")

    switch = _created_entity(hass, "vtherm-uid-1")
    await switch.async_added_to_hass()

    assert switch.is_on is False

    thermostat_device = registry.thermostat_device(hass, "vtherm-uid-1")
    assert thermostat_device is not None
    # The switch declares ``device_entry`` rather than a ``DeviceInfo``: a
    # ``DeviceInfo`` would make the plugin config entry the owner of a device it
    # does not own, whereas naming the thermostat's device attaches the entity to
    # the device the thermostat already published.
    assert switch.device_entry is thermostat_device
    identifiers = switch.device_entry.identifiers
    assert identifiers == set(thermostat_device.identifiers)
    assert ("versatile_thermostat", "vtherm-uid-1") in identifiers
    assert (DOMAIN, "vtherm-uid-1") not in identifiers


async def test_a_restored_switch_stays_on(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """A stored value wins: the user's choice survives a restart."""
    from custom_components.vtherm_follow_device_changes.entity import (
        SwitchRestoreData,
    )

    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    switch = _created_entity(hass, "vtherm-uid-1")
    switch._last_extra_data = SwitchRestoreData(True)

    await switch.async_added_to_hass()

    assert switch.is_on is True


async def test_the_last_state_of_the_adopted_identifier_is_restored(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """With no payload of its own, the adopted switch inherits the core's state.

    This is what makes the takeover seamless: an installation that had the core
    switch on does not have to turn the plugin's switch on again.
    """
    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    switch = _created_entity(hass, "vtherm-uid-1")
    switch._last_state = pytest.importorskip("types").SimpleNamespace(state="on")

    await switch.async_added_to_hass()

    assert switch.is_on is True


async def test_a_dedicated_seed_wins_over_the_last_state(
    hass, register_thermostat_entry, add_switch_callback, add_global_entry, make_entry
) -> None:
    """The cascade order is stored data, then seed, then last state, then off."""
    from custom_components.vtherm_follow_device_changes import config_store
    from custom_components.vtherm_follow_device_changes.const import DEFAULT_OPTIONS
    from custom_components.vtherm_follow_device_changes.entity import (
        CONF_ENABLED_SEED,
    )

    add_global_entry()
    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    data = config_store.build_entry_data({**DEFAULT_OPTIONS}, "vtherm-uid-1")
    data[CONF_ENABLED_SEED] = True
    dedicated = make_entry(
        unique_id=f"{config_store.DEDICATED_UNIQUE_ID_PREFIX}vtherm-uid-1", data=data
    )
    hass.config_entries.async_add(dedicated)

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    switch = _created_entity(hass, "vtherm-uid-1")
    switch._last_state = pytest.importorskip("types").SimpleNamespace(state="off")

    await switch.async_added_to_hass()

    assert switch.is_on is True


async def test_the_switch_has_the_config_entity_category(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """It is a setting of the thermostat, so it is filed as a config entity."""
    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")

    switch = _created_entity(hass, "vtherm-uid-1")
    assert switch._attr_entity_category == "CONFIG"


async def test_the_switch_unique_id_is_derived_from_the_thermostat(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """The name never participates in the identity.

    Renaming the thermostat or its device must not change the identity of the
    switch, so the unique id is built from the stable thermostat unique id.
    """
    thermostat = register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, "vtherm-uid-1")
    switch = _created_entity(hass, "vtherm-uid-1")

    assert switch.unique_id == f"vtherm-uid-1_{ENTITY_SWITCH_SUFFIX}"


# ---------------------------------------------------------------------------
# Inspection helpers
# ---------------------------------------------------------------------------


def _device_id(hass: object, vtherm_uid: str) -> str:
    """Return the device id of a registered thermostat."""
    from custom_components.vtherm_follow_device_changes import registry

    device_id = registry.thermostat_device_id(hass, vtherm_uid)
    assert device_id is not None
    return device_id


def _historical_entry(hass: object, entity_id: str, thermostat: object) -> object:
    """Describe the core switch entry as Home Assistant remembers it.

    A deleted registry entry no longer carries a device: Home Assistant keeps the
    config entry that owned it instead, and that is what the plugin matches on.
    """
    types = pytest.importorskip("types")
    return types.SimpleNamespace(
        entity_id=entity_id,
        domain="switch",
        platform=VT_DOMAIN,
        unique_id=f"{thermostat.unique_id}{HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX}",
        config_entry_id=thermostat.entry_id,
        device_id=None,
        disabled_by=None,
        original_name=None,
        options={},
    )


def _live_core_switch(hass: object, entity_id: str, thermostat: object) -> object:
    """Describe the core switch entry while the previous implementation owns it.

    The entry is live, so it still carries its device and Home Assistant lists it
    among the entity sources. That is what distinguishes "the core still runs this
    entity" from "the core is gone but left its registry row behind", and it is
    what makes the plugin wait instead of migrating a running entity.
    """
    entry = _historical_entry(hass, entity_id, thermostat)
    entry.device_id = _device_id(hass, thermostat.unique_id)
    hass.data.setdefault("entity_sources", {})[entity_id] = entry
    return entry


def _unrelated_entity(entity_id: str, platform: str) -> object:
    """Describe an entity of another integration that took the identifier."""
    types = pytest.importorskip("types")
    return types.SimpleNamespace(
        entity_id=entity_id,
        domain="switch",
        platform=platform,
        unique_id="some-other-unique-id",
        config_entry_id="other-entry",
        device_id=None,
        disabled_by=None,
        original_name=None,
        options={},
    )


def _added_entities(hass: object) -> list:
    """Return the entities the platform callback was given."""
    return list(hass.data.get("__added_entities__", []))


def _created_entity(hass: object, vtherm_uid: str) -> object:
    """Return the switch instance the plugin created for a thermostat."""
    entities = hass.data.get(DOMAIN, {}).get("entities", {})
    assert vtherm_uid in entities, f"no switch created for {vtherm_uid}"
    return entities[vtherm_uid]
