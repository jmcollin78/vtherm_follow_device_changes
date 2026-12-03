"""Config flow, reconfigure, and options form.

Three things are guarded here:

1. **Entry shapes** (task 2.3) — the global entry is created once and never
   twice; a dedicated entry is per-thermostat, seeded, and refused on a
   duplicate or an invalid target; reconfigure preserves the target.
2. **The form cannot drift from the validator** (task 2.4) — the rendered form
   is inspected and every field must carry the declared bound, step, unit and
   order. This test fails if a bound in ``CONFIG_FIELDS`` changes without the
   form following, because the form is built *from* the table.
3. **The options flow writes to ``data``** — the values end up where the
   resolution reads them, and the obsolete options mapping is cleared.
"""

from __future__ import annotations

import pytest
import voluptuous as vol

from custom_components.vtherm_follow_device_changes import config_flow, config_store
from custom_components.vtherm_follow_device_changes.const import (
    CONF_CANDIDATE_DELAY_SEC,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_TARGET_ENTITY,
    CONF_TARGET_VTHERM,
    CONFIG_FIELDS,
    DEFAULT_OPTIONS,
    KIND_BOOLEAN,
    GLOBAL_ENTRY_UNIQUE_ID,
)

VT_DOMAIN = "versatile_thermostat"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _build_flow(hass):
    """Build a config flow attached to the fake Home Assistant."""
    flow = config_flow.FollowDeviceChangesConfigFlow()
    flow.hass = hass
    flow.context = {}
    return flow


def _selector_configs(schema: vol.Schema) -> dict[str, object]:
    """Return the ``config`` of each field's selector, keyed by field key.

    ``vol.Schema.schema`` is keyed by ``Marker`` objects: the field key lives in
    ``marker.schema`` (the wrapped key), not in ``marker.default``, which holds
    the default *value*.
    """
    configs: dict[str, object] = {}
    for marker, selector in schema.schema.items():
        configs[marker.schema] = getattr(selector, "config", None)
    return configs


# ---------------------------------------------------------------------------
# Task 2.3 — the global entry
# ---------------------------------------------------------------------------


async def test_first_install_creates_the_global_entry(hass) -> None:
    """The global entry is created with the built-in defaults, and alone."""
    flow = _build_flow(hass)

    result = await flow.async_step_user()

    assert result["type"] == "create_entry"
    assert result["title"] == config_flow.GLOBAL_ENTRY_TITLE
    assert result["data"] == config_store.build_entry_data(DEFAULT_OPTIONS)
    assert result["data"][CONF_CANDIDATE_DELAY_SEC] == (
        DEFAULT_OPTIONS[CONF_CANDIDATE_DELAY_SEC]
    )
    assert CONF_TARGET_VTHERM not in result["data"], "the global entry has no target"


async def test_global_entry_is_not_duplicated(hass, add_global_entry) -> None:
    """A second global entry is refused, and the existing one keeps its values."""
    existing = add_global_entry({CONF_CANDIDATE_DELAY_SEC: 17})

    flow = _build_flow(hass)
    result = await flow.async_step_user()

    assert result == {"type": "abort", "reason": "global_already_configured"}
    assert existing.data[CONF_CANDIDATE_DELAY_SEC] == 17


# ---------------------------------------------------------------------------
# Task 2.3 — the dedicated entry
# ---------------------------------------------------------------------------


async def test_dedicated_entry_is_seeded_from_the_effective_values(
    hass, add_global_entry, register_thermostat
) -> None:
    """The override starts as a copy of what the thermostat runs with today."""
    add_global_entry({CONF_CANDIDATE_DELAY_SEC: 12})
    register_thermostat("climate.living_room", "vtherm-uid-1", name="Living room")

    flow = _build_flow(hass)
    flow.context = {"source": "user"}

    form = await flow.async_step_thermostat()
    assert form["type"] == "form"

    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: "climate.living_room"}
    )

    assert result["type"] == "create_entry"
    assert result["data"][CONF_CANDIDATE_DELAY_SEC] == 12
    assert result["data"][CONF_TARGET_VTHERM] == "vtherm-uid-1"
    assert "Living room" in result["title"]


async def test_duplicate_dedicated_entry_is_aborted(
    hass, add_global_entry, add_dedicated_entry, register_thermostat
) -> None:
    """One dedicated entry per thermostat, and the existing one keeps its values."""
    add_global_entry()
    existing = add_dedicated_entry("vtherm-uid-1", {CONF_CANDIDATE_DELAY_SEC: 21})
    register_thermostat("climate.living_room", "vtherm-uid-1")

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: "climate.living_room"}
    )

    assert result == {"type": "abort", "reason": "already_configured"}
    assert existing.data[CONF_CANDIDATE_DELAY_SEC] == 21


async def test_an_unknown_entity_is_refused_at_the_target_field(hass) -> None:
    """A missing registry entry is an error on the field, not an abort."""
    flow = _build_flow(hass)

    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: "climate.does_not_exist"}
    )

    assert result["type"] == "form"
    assert result["errors"] == {CONF_TARGET_ENTITY: config_flow.ERROR_INVALID_ENTITY}


async def test_a_climate_of_another_integration_is_refused(
    hass, register_thermostat
) -> None:
    """A climate entity is not enough: it must come from the thermostat integration."""
    register_thermostat("climate.other", "other-uid", platform="other_integration")

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat({CONF_TARGET_ENTITY: "climate.other"})

    assert result["type"] == "form"
    assert result["errors"] == {CONF_TARGET_ENTITY: config_flow.ERROR_NOT_A_THERMOSTAT}


async def test_a_thermostat_without_a_global_entry_is_refused(
    hass, register_thermostat
) -> None:
    """There is nothing to seed a dedicated entry from."""
    register_thermostat("climate.living_room", "vtherm-uid-1")

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: "climate.living_room"}
    )

    assert result == {"type": "abort", "reason": "global_not_configured"}


# ---------------------------------------------------------------------------
# Task 2.3 — reconfigure preserves the target
# ---------------------------------------------------------------------------


async def test_reconfigure_preserves_the_target(
    hass, add_global_entry, add_dedicated_entry
) -> None:
    """The target is what the entry *is*: the form cannot re-point it."""
    add_global_entry()
    entry = add_dedicated_entry("vtherm-uid-1", {CONF_CANDIDATE_DELAY_SEC: 6})

    flow = _build_flow(hass)
    flow.context = {"entry_id": entry.entry_id}

    form = await flow.async_step_reconfigure()
    assert form["type"] == "form"

    result = await flow.async_step_reconfigure({CONF_CANDIDATE_DELAY_SEC: 19})

    assert result["type"] == "abort"
    assert result["reason"] == "reconfigure_successful"
    assert entry.data[CONF_CANDIDATE_DELAY_SEC] == 19
    assert entry.data[CONF_TARGET_VTHERM] == "vtherm-uid-1"


async def test_reconfigure_keeps_the_other_values(
    hass, add_global_entry, add_dedicated_entry
) -> None:
    """Submitting one field replaces that field only."""
    add_global_entry()
    entry = add_dedicated_entry(
        "vtherm-uid-1",
        {CONF_CANDIDATE_DELAY_SEC: 6, CONF_OFF_SETTLE_DELAY_SEC: 45},
    )

    flow = _build_flow(hass)
    flow.context = {"entry_id": entry.entry_id}
    await flow.async_step_reconfigure({CONF_CANDIDATE_DELAY_SEC: 19})

    assert entry.data[CONF_OFF_SETTLE_DELAY_SEC] == 45


# ---------------------------------------------------------------------------
# Task 2.4 — the form carries the declaration
# ---------------------------------------------------------------------------


def test_the_form_follows_the_declared_order_and_bounds() -> None:
    """Every rendered field carries its declared bound, step, unit and order.

    This is the anti-drift test: the form is built from ``CONFIG_FIELDS``, so a
    bound changed in the table must appear in the form. If a hand-written schema
    ever replaced the builder, this assertion would fail on the first field.
    """
    schema = config_flow.build_options_schema(DEFAULT_OPTIONS)
    keys = [marker.schema for marker in schema.schema]

    assert keys == [
        field.key for field in CONFIG_FIELDS
    ], "the form order must be the declared order"

    configs = _selector_configs(schema)
    for field in CONFIG_FIELDS:
        config = configs[field.key]
        if field.kind == KIND_BOOLEAN:
            assert (
                getattr(config, "config", config) is None
            ), "a boolean field must not carry numeric bounds"
            continue
        assert config is not None, f"{field.key} lost its configuration"
        assert config["min"] == field.min
        assert config["max"] == field.max
        assert config["step"] == field.step
        assert config["unit_of_measurement"] == field.unit


def test_the_form_defaults_to_the_effective_values() -> None:
    """The field default is the effective value, not always the built-in one.

    ``vol.Optional(key, default=...)`` stores the default in a factory, so the
    value is read by calling it — that is also what voluptuous does when it
    validates an empty submission.
    """
    schema = config_flow.build_options_schema({CONF_CANDIDATE_DELAY_SEC: 23})
    defaults = {
        marker.schema: marker.default()
        for marker in schema.schema
        if marker.default is not vol.UNDEFINED
    }

    assert defaults[CONF_CANDIDATE_DELAY_SEC] == 23
    assert defaults[CONF_OFF_SETTLE_DELAY_SEC] == (
        DEFAULT_OPTIONS[CONF_OFF_SETTLE_DELAY_SEC]
    )


def test_changing_a_bound_in_the_table_changes_the_form(monkeypatch) -> None:
    """Proof the form reads the table: patch the declaration, see the form move.

    The bound is patched on the module-level table entry, which is what both the
    form and the validator read, so the assertion cannot pass on a coincidence.
    """
    delay_field = next(
        field for field in CONFIG_FIELDS if field.key == CONF_CANDIDATE_DELAY_SEC
    )
    patched = type(delay_field)(
        delay_field.key,
        delay_field.kind,
        min=delay_field.min,
        max=2,
        step=delay_field.step,
        unit=delay_field.unit,
    )
    monkeypatch.setattr(
        config_flow,
        "CONFIG_FIELDS",
        tuple(patched if f.key == delay_field.key else f for f in CONFIG_FIELDS),
    )

    schema = config_flow.build_options_schema(DEFAULT_OPTIONS)
    config = _selector_configs(schema)[CONF_CANDIDATE_DELAY_SEC]

    assert config["max"] == 2


# ---------------------------------------------------------------------------
# Options flow
# ---------------------------------------------------------------------------


async def test_options_flow_writes_the_values_into_data(hass, add_global_entry) -> None:
    """The submitted values land where the resolution reads them."""
    entry = add_global_entry({CONF_CANDIDATE_DELAY_SEC: 5})

    flow = config_flow.FollowDeviceChangesOptionsFlow(entry)
    flow.hass = hass

    form = await flow.async_step_init()
    assert form["type"] == "form"

    result = await flow.async_step_init({CONF_CANDIDATE_DELAY_SEC: 9})

    assert result == {"type": "create_entry", "title": "", "data": {}}
    assert entry.data[CONF_CANDIDATE_DELAY_SEC] == 9
    assert entry.options == {}, "the obsolete options must be cleared"


async def test_options_flow_reports_a_faulty_value_without_writing(
    hass, add_global_entry
) -> None:
    """A refused form keeps the user's input and writes nothing."""
    entry = add_global_entry({CONF_CANDIDATE_DELAY_SEC: 5})

    flow = config_flow.FollowDeviceChangesOptionsFlow(entry)
    flow.hass = hass

    result = await flow.async_step_init({CONF_CANDIDATE_DELAY_SEC: 99})

    assert result["type"] == "form"
    assert result["errors"] == {CONF_CANDIDATE_DELAY_SEC: "out_of_range"}
    assert entry.data[CONF_CANDIDATE_DELAY_SEC] == 5


async def test_options_flow_is_reachable_from_the_entry(hass, add_global_entry) -> None:
    """Home Assistant reaches the flow through the entry's static hook."""
    entry = add_global_entry()

    flow = config_flow.FollowDeviceChangesConfigFlow.async_get_options_flow(entry)

    assert isinstance(flow, config_flow.FollowDeviceChangesOptionsFlow)
