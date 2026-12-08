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
    CONF_THERMOSTAT_TYPE,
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


def _thermostat_entity_id(vtherm_uid: str) -> str:
    """Return the climate entity id ``register_thermostat_entry`` creates.

    The flow targets the entity, but the type it refuses is read from the
    thermostat's config entry: a test that expects a type decision has to create
    the entry, not only the entity.
    """
    return f"climate.thermostat_{vtherm_uid}"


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
# The entry point — one path, no menu
# ---------------------------------------------------------------------------


async def test_the_first_add_creates_the_global_entry_and_stops(hass) -> None:
    """On a bare installation the entry point creates the global entry and ends.

    There is no menu and no thermostat form: the global entry is the baseline every dedicated
    entry is seeded from, and it carries the built-in values until the user edits them from the
    options. Continuing to a thermostat form in the same run would mean creating the entry
    imperatively, past the ``create_entry`` result that ends a flow.
    """
    flow = _build_flow(hass)

    result = await flow.async_step_user()

    assert result["type"] == "create_entry"
    assert result["title"] == config_flow.GLOBAL_ENTRY_TITLE
    assert result["data"] == config_store.build_entry_data(DEFAULT_OPTIONS)
    assert config_store.find_entries(hass)[1] is None, "no dedicated entry is created"


async def test_the_entry_point_opens_the_thermostat_form_once_configured(
    hass, add_global_entry
) -> None:
    """The global entry exists: the only action left is configuring one thermostat."""
    add_global_entry()

    result = await _build_flow(hass).async_step_user()

    assert result["type"] == "form"
    assert result["step_id"] == config_flow.STEP_THERMOSTAT


async def test_the_entry_point_never_returns_a_menu(hass, add_global_entry) -> None:
    """The menu is gone from both branches, and no outcome replaces it.

    The old menu offered two choices where, on a bare installation, "add the default settings"
    ended the flow immediately: the only real choice was the thermostat branch. A flow that
    only ever has one possible answer has nothing to ask.
    """
    bare = await _build_flow(hass).async_step_user()
    assert bare["type"] != "menu"

    add_global_entry()
    configured = await _build_flow(hass).async_step_user()
    assert configured["type"] != "menu"
    assert configured["type"] == "form"


async def test_a_dedicated_entry_can_be_added_while_the_global_one_exists(
    hass, add_global_entry, register_thermostat_entry
) -> None:
    """The entry point reaches the dedicated branch and creates the entry.

    This is the regression this test exists for: with the global entry created automatically,
    "Add integration" used to abort with ``global_already_configured`` and the thermostat form
    was unreachable.
    """
    add_global_entry()
    register_thermostat_entry(name="Living room")
    entity_id = _thermostat_entity_id("vtherm-uid-1")

    flow = _build_flow(hass)

    form = await flow.async_step_user()
    assert form["type"] == "form"
    assert form["step_id"] == config_flow.STEP_THERMOSTAT

    result = await flow.async_step_thermostat({CONF_TARGET_ENTITY: entity_id})

    assert result["type"] == "create_entry"
    assert result["data"][CONF_TARGET_VTHERM] == "vtherm-uid-1"


async def test_two_flows_without_a_unique_id_do_not_match(hass) -> None:
    """A flow that has not set a unique id matches nothing.

    ``is_matching`` compares unique ids; while both are ``None`` every pair would
    look like the same entry, and Home Assistant would merge unrelated flows.
    """
    first = _build_flow(hass)
    second = _build_flow(hass)

    assert first.is_matching(second) is False

    await first.async_set_unique_id(GLOBAL_ENTRY_UNIQUE_ID)
    assert first.is_matching(second) is False

    await second.async_set_unique_id(GLOBAL_ENTRY_UNIQUE_ID)
    assert first.is_matching(second) is True


# ---------------------------------------------------------------------------
# The global entry — created by the flow, never duplicated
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
    """A second global entry is impossible, and the existing one keeps its values.

    The entry point no longer routes to a step that could create a second one: it creates the
    global entry only when none exists, and the ``already_configured`` abort of the unique id
    covers a flow that raced another. What is asserted here is the outcome the user sees — the
    thermostat form, never a second global entry.
    """
    existing = add_global_entry({CONF_CANDIDATE_DELAY_SEC: 17})

    result = await _build_flow(hass).async_step_user()

    assert result["type"] == "form"
    assert result["step_id"] == config_flow.STEP_THERMOSTAT
    assert existing.data[CONF_CANDIDATE_DELAY_SEC] == 17
    assert len(config_store.find_entries(hass)) >= 1


# ---------------------------------------------------------------------------
# Task 2.3 — the dedicated entry
# ---------------------------------------------------------------------------


async def test_dedicated_entry_is_seeded_from_the_effective_values(
    hass, add_global_entry, register_thermostat_entry
) -> None:
    """The override starts as a copy of what the thermostat runs with today."""
    add_global_entry({CONF_CANDIDATE_DELAY_SEC: 12})
    register_thermostat_entry(name="Living room")
    entity_id = _thermostat_entity_id("vtherm-uid-1")

    flow = _build_flow(hass)
    flow.context = {"source": "user"}

    form = await flow.async_step_thermostat()
    assert form["type"] == "form"

    result = await flow.async_step_thermostat({CONF_TARGET_ENTITY: entity_id})

    assert result["type"] == "create_entry"
    assert result["data"][CONF_CANDIDATE_DELAY_SEC] == 12
    assert result["data"][CONF_TARGET_VTHERM] == "vtherm-uid-1"
    assert "Living room" in result["title"]


async def test_duplicate_dedicated_entry_is_aborted(
    hass, add_global_entry, add_dedicated_entry, register_thermostat_entry
) -> None:
    """One dedicated entry per thermostat, and the existing one keeps its values."""
    add_global_entry()
    existing = add_dedicated_entry("vtherm-uid-1", {CONF_CANDIDATE_DELAY_SEC: 21})
    register_thermostat_entry()

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: _thermostat_entity_id("vtherm-uid-1")}
    )

    assert result == {"type": "abort", "reason": "already_configured"}
    assert existing.data[CONF_CANDIDATE_DELAY_SEC] == 21


async def test_an_unknown_entity_is_refused_at_the_target_field(
    hass, add_global_entry
) -> None:
    """A missing registry entry is an error on the field, not an abort."""
    add_global_entry()
    flow = _build_flow(hass)

    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: "climate.does_not_exist"}
    )

    assert result["type"] == "form"
    assert result["errors"] == {CONF_TARGET_ENTITY: config_flow.ERROR_INVALID_ENTITY}


async def test_a_climate_of_another_integration_is_refused(
    hass, add_global_entry, register_thermostat
) -> None:
    """A climate entity is not enough: it must come from the thermostat integration."""
    add_global_entry()
    register_thermostat("climate.other", "other-uid", platform="other_integration")

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat({CONF_TARGET_ENTITY: "climate.other"})

    assert result["type"] == "form"
    assert result["errors"] == {CONF_TARGET_ENTITY: config_flow.ERROR_NOT_A_THERMOSTAT}


async def test_a_thermostat_without_a_global_entry_is_refused(
    hass, register_thermostat_entry
) -> None:
    """A dedicated entry requires the global one: it is seeded from it.

    The entry point never reaches this step without a global entry. Reaching it directly used to
    succeed, seeding the override from the built-in defaults — values no entry holds, and the
    values the override is meant to depart from deliberately. The step now does what the entry
    point would have done and creates the global entry instead.
    """
    register_thermostat_entry()

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: _thermostat_entity_id("vtherm-uid-1")}
    )

    assert result["type"] == "create_entry"
    assert result["title"] == config_flow.GLOBAL_ENTRY_TITLE
    assert result["data"] == config_store.build_entry_data(DEFAULT_OPTIONS)
    assert CONF_TARGET_VTHERM not in result["data"], "no dedicated entry is created"
    assert config_store.find_entries(hass) == (None, None)


# ---------------------------------------------------------------------------
# Task 2.6 — the target must be a thermostat the policy can drive
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "thermostat_type",
    ["thermostat_over_switch", "thermostat_over_valve"],
)
async def test_an_unsupported_thermostat_type_is_refused(
    hass, add_global_entry, register_thermostat_entry, thermostat_type
) -> None:
    """A thermostat over a switch or over a valve drives no underlying climate.

    Following a change made on the equipment means commanding the underlying
    ``climate`` entities, which those two types do not have. The refusal is made
    on the field, and the message names the type that was refused.
    """
    add_global_entry()
    register_thermostat_entry(thermostat_type=thermostat_type)

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: _thermostat_entity_id("vtherm-uid-1")}
    )

    assert result["type"] == "form"
    assert result["step_id"] == config_flow.STEP_THERMOSTAT
    assert result["errors"] == {
        CONF_TARGET_ENTITY: config_flow.ERROR_UNSUPPORTED_THERMOSTAT_TYPE
    }
    assert result["description_placeholders"] == {CONF_THERMOSTAT_TYPE: thermostat_type}
    assert config_store.get_dedicated_entry(hass, "vtherm-uid-1") is None


async def test_an_unsupported_thermostat_type_is_refused_before_the_duplicate(
    hass, add_global_entry, add_dedicated_entry, register_thermostat_entry
) -> None:
    """The type is refused even when an entry already exists for that thermostat.

    A thermostat whose type changed after its entry was created must be reported
    as unsupported rather than as a duplicate: the duplicate aborts the flow with
    no explanation, while the type error says what to do.
    """
    add_global_entry()
    add_dedicated_entry("vtherm-uid-1")
    register_thermostat_entry(thermostat_type="thermostat_over_switch")

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: _thermostat_entity_id("vtherm-uid-1")}
    )

    assert result["errors"] == {
        CONF_TARGET_ENTITY: config_flow.ERROR_UNSUPPORTED_THERMOSTAT_TYPE
    }


async def test_a_thermostat_declaring_no_type_is_refused(
    hass, add_global_entry, register_thermostat
) -> None:
    """An entity alone states no type, and an untyped thermostat is not supported.

    Eligibility is a fact of the thermostat's config entry. Without one there is
    nothing to prove the policy can drive it, so it is refused rather than
    admitted on the strength of its integration alone.
    """
    add_global_entry()
    register_thermostat("climate.living_room", "vtherm-uid-1")

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: "climate.living_room"}
    )

    assert result["errors"] == {
        CONF_TARGET_ENTITY: config_flow.ERROR_UNSUPPORTED_THERMOSTAT_TYPE
    }
    assert result["description_placeholders"] == {
        CONF_THERMOSTAT_TYPE: config_flow.THERMOSTAT_TYPE_UNKNOWN
    }


async def test_a_valve_regulated_thermostat_over_a_climate_is_accepted(
    hass, add_global_entry, register_thermostat_entry
) -> None:
    """Valve regulation is a regulation mode, not a fourth type.

    A valve-regulated thermostat is ``thermostat_over_climate`` with
    ``auto_regulation_mode: auto_regulation_valve``: it drives an underlying
    climate entity, so it must keep getting a switch rather than be excluded by
    a rule that reads the regulation mode.
    """
    add_global_entry()
    entry = register_thermostat_entry(thermostat_type="thermostat_over_climate")
    entry.data["auto_regulation_mode"] = "auto_regulation_valve"

    flow = _build_flow(hass)
    result = await flow.async_step_thermostat(
        {CONF_TARGET_ENTITY: _thermostat_entity_id("vtherm-uid-1")}
    )

    assert result["type"] == "create_entry"
    assert result["data"][CONF_TARGET_VTHERM] == "vtherm-uid-1"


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


def test_the_form_coerces_every_declared_field_the_way_core_does() -> None:
    """Submitting the defaults yields the types core really sends per kind.

    Home Assistant pushes the submission through the step schema before the
    handler sees it, so driving the schema from ``CONFIG_FIELDS`` is what keeps
    this suite honest: a new numeric field is covered the day it is declared,
    and a stub that stops coercing is caught here rather than in production.
    """
    schema = config_flow.build_options_schema(DEFAULT_OPTIONS)
    payload = schema({})

    for field in CONFIG_FIELDS:
        value = payload[field.key]
        if field.kind == KIND_BOOLEAN:
            assert type(value) is bool, (
                f"{field.key} ({field.kind}) arrived as {type(value).__name__}, "
                "not bool"
            )
        else:
            assert type(value) is float, (
                f"{field.key} ({field.kind}) arrived as {type(value).__name__}, "
                "not float"
            )
            assert value.is_integer(), f"{field.key} default is not a whole number"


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


# ---------------------------------------------------------------------------
# The pipeline reproduces Home Assistant
# ---------------------------------------------------------------------------


def test_the_selector_stub_coerces_the_way_core_does() -> None:
    """The test double must not accept what core turns into another type.

    Home Assistant applies the step's ``data_schema`` to ``user_input`` before
    the handler runs, and ``NumberSelector.__call__`` is ``vol.Coerce(float)``.
    A stub that passed values through unchanged made the whole suite blind to a
    ``5.0`` reaching a validator that demanded an ``int``, which is exactly the
    defect this change fixes.
    """
    from homeassistant.helpers import selector

    number = selector.NumberSelector(
        selector.NumberSelectorConfig(min=0, max=3600, step=1)
    )
    boolean = selector.BooleanSelector()

    assert number(5) == 5.0
    assert isinstance(number(5), float), "a NumberSelector must yield a float"
    assert isinstance(boolean(0), bool), "a BooleanSelector must yield a bool"
    assert boolean(0) is False


def _coerced(schema: vol.Schema, values: dict[str, object]) -> dict[str, object]:
    """Return ``values`` after the step schema, as ``async_configure`` does."""
    return schema(values)


async def test_options_flow_accepts_the_payload_core_hands_it(
    hass, add_global_entry
) -> None:
    """Saving an untouched form stores whole numbers, not the floats core sends.

    The payload is built by applying the step's own ``data_schema``, so it is
    what Home Assistant would really submit: every numeric field arrives as a
    ``float``. Before the fix this form was refused as ``invalid_type``, which
    is the reported bug.
    """
    entry = add_global_entry({CONF_CANDIDATE_DELAY_SEC: 5})

    flow = config_flow.FollowDeviceChangesOptionsFlow(entry)
    flow.hass = hass

    form = await flow.async_step_init()
    payload = _coerced(form["data_schema"], dict(DEFAULT_OPTIONS))

    assert all(
        isinstance(payload[field.key], float)
        for field in CONFIG_FIELDS
        if field.kind != KIND_BOOLEAN
    ), "the payload must arrive as floats, or this test proves nothing"

    result = await flow.async_step_init(payload)

    assert result["type"] == "create_entry", result
    for field in CONFIG_FIELDS:
        if field.kind == KIND_BOOLEAN:
            continue
        stored = entry.data[field.key]
        assert type(stored) is int, f"{field.key} stored as {type(stored).__name__}"
        assert stored == DEFAULT_OPTIONS[field.key], field.key


async def test_reconfigure_accepts_the_payload_core_hands_it(
    hass, add_global_entry, add_dedicated_entry
) -> None:
    """The reconfigure form survives core's float coercion the same way."""
    add_global_entry()
    entry = add_dedicated_entry("vtherm-uid-1", {CONF_CANDIDATE_DELAY_SEC: 6})

    flow = _build_flow(hass)
    flow.context = {"entry_id": entry.entry_id}

    form = await flow.async_step_reconfigure()
    # An untouched form submits its defaults; the target is not a form field.
    payload = _coerced(form["data_schema"], {})

    result = await flow.async_step_reconfigure(payload)

    assert result["type"] == "abort", result
    assert result["reason"] == "reconfigure_successful"
    for field in CONFIG_FIELDS:
        if field.kind == KIND_BOOLEAN:
            continue
        assert type(entry.data[field.key]) is int, field.key
    assert entry.data[CONF_CANDIDATE_DELAY_SEC] == 6
    assert entry.data[CONF_TARGET_VTHERM] == "vtherm-uid-1"
