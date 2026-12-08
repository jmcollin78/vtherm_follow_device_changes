"""Field table and configuration store: the single declaration, and the resolution.

Four families of assertions, one per rule of the ``follow-configuration`` spec:

1. **The declaration is complete and self-consistent** (task 2.1): every field
   carries bounds that contain its own default, the order is stable, and the
   debounce ceiling really is the thermostat's hold limit — read from the core
   source, so a divergence fails instead of drifting.
2. **Resolution is flat** (task 2.2): ``dedicated`` → ``global`` → defaults, with
   no per-key inheritance. A dedicated entry is complete, so a later global edit
   cannot change a thermostat that has its own entry.
3. **Validation reports every fault at once** (task 2.2): two bad values name two
   keys, an unknown key is refused, and ``bool``/``int`` are not interchangeable.
4. **``data`` beats ``options``** (task 2.5): the obsolete options mapping can
   never resurrect a superseded value.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from custom_components.vtherm_follow_device_changes import config_store
from custom_components.vtherm_follow_device_changes.const import (
    CONF_AMBIGUITY_STEP_RATIO,
    CONF_BUDGET_RESET_DELAY_SEC,
    CONF_CANDIDATE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_RESTART_CANDIDATE_ON_DUPLICATE,
    CONF_TARGET_VTHERM,
    CONFIG_FIELDS,
    DEFAULT_OPTIONS,
    ERR_INVALID_TYPE,
    ERR_OUT_OF_RANGE,
    ERR_UNKNOWN_FIELD,
    KIND_BOOLEAN,
    KIND_INTEGER,
    PRESET_EXPIRATION_HOLD_LIMIT_SEC,
    SCOPE_DEDICATED,
    SCOPE_DEFAULTS,
    SCOPE_GLOBAL,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]

#: Where the core declares the ceiling the debounce must respect.
CORE_HOLD_LIMIT_SOURCE = (
    PROJECT_ROOT.parent
    / "versatile_thermostat"
    / "custom_components"
    / "versatile_thermostat"
    / "feature_timed_preset_manager.py"
)


# ---------------------------------------------------------------------------
# Task 2.1 — the declared field table
# ---------------------------------------------------------------------------


def test_declared_fields_are_the_six_settings_in_contract_order() -> None:
    """The order is the display order, and it is part of the contract."""
    assert [field.key for field in CONFIG_FIELDS] == [
        CONF_CANDIDATE_DELAY_SEC,
        CONF_OFF_SETTLE_DELAY_SEC,
        CONF_MAX_INDUCED_COMMANDS,
        CONF_BUDGET_RESET_DELAY_SEC,
        CONF_AMBIGUITY_STEP_RATIO,
        CONF_RESTART_CANDIDATE_ON_DUPLICATE,
    ]


def test_duplicate_report_setting_is_the_only_boolean() -> None:
    """A boolean field must not carry numeric bounds; a numeric one must."""
    for field in CONFIG_FIELDS:
        if field.kind == KIND_BOOLEAN:
            assert field.key == CONF_RESTART_CANDIDATE_ON_DUPLICATE
            assert field.min is None and field.max is None
        else:
            assert field.kind == KIND_INTEGER
            assert field.min is not None and field.max is not None
            assert field.min <= field.max


def test_every_default_satisfies_its_own_bounds() -> None:
    """A built-in default that its own validator refuses is a contradiction."""
    errors = config_store.validate_values(DEFAULT_OPTIONS)
    assert errors == {}, f"the built-in defaults do not validate: {errors}"

    for field in CONFIG_FIELDS:
        value = DEFAULT_OPTIONS[field.key]
        assert config_store.value_matches_field(
            field.kind, value
        ), f"{field.key} default has the wrong type"


def test_defaults_depart_from_the_core_on_two_values_only() -> None:
    """The plugin keeps the core's behaviour except where the change asks for more.

    The budget is ten instead of three, and the budget is restored after five
    minutes without an induced command — a period the core does not have at all,
    since it only ever restores the budget on a user gesture. Every other value is
    the one the core hard-coded.
    """
    assert DEFAULT_OPTIONS == {
        CONF_CANDIDATE_DELAY_SEC: 5,
        CONF_OFF_SETTLE_DELAY_SEC: 15,
        CONF_MAX_INDUCED_COMMANDS: 10,
        CONF_BUDGET_RESET_DELAY_SEC: 300,
        CONF_AMBIGUITY_STEP_RATIO: 1,
        CONF_RESTART_CANDIDATE_ON_DUPLICATE: False,
    }


def test_debounce_bound_matches_the_core_hold_limit() -> None:
    """The declared ceiling is the thermostat's, so it cannot outlive its promise.

    The number is declared in the plugin rather than imported (the core module
    must stay optional), so this test reads the core source and fails if the two
    ever diverge. It is skipped when the sibling checkout is absent, because the
    number then has no local evidence to compare against.
    """
    if not CORE_HOLD_LIMIT_SOURCE.is_file():  # pragma: no cover - optional checkout
        pytest.skip(f"{CORE_HOLD_LIMIT_SOURCE} not available")

    match = re.search(
        r"MAX_PRESET_EXPIRATION_HOLD_SEC\s*=\s*([0-9]+(?:\.[0-9]+)?)",
        CORE_HOLD_LIMIT_SOURCE.read_text(encoding="utf-8"),
    )
    assert match, "the core no longer declares MAX_PRESET_EXPIRATION_HOLD_SEC"

    core_limit = float(match.group(1))
    assert PRESET_EXPIRATION_HOLD_LIMIT_SEC == core_limit, (
        "the debounce ceiling diverged from the core hold limit: "
        f"{PRESET_EXPIRATION_HOLD_LIMIT_SEC} != {core_limit}"
    )

    delay_field = next(
        field for field in CONFIG_FIELDS if field.key == CONF_CANDIDATE_DELAY_SEC
    )
    assert delay_field.max == PRESET_EXPIRATION_HOLD_LIMIT_SEC


def test_debounce_bound_accepts_exactly_the_hold_limit() -> None:
    """At the limit is accepted; one second more is refused."""
    limit = PRESET_EXPIRATION_HOLD_LIMIT_SEC
    assert config_store.validate_values({CONF_CANDIDATE_DELAY_SEC: limit}) == {}
    assert config_store.validate_values({CONF_CANDIDATE_DELAY_SEC: limit + 1}) == {
        CONF_CANDIDATE_DELAY_SEC: ERR_OUT_OF_RANGE
    }


# ---------------------------------------------------------------------------
# Task 2.2 — resolution
# ---------------------------------------------------------------------------


def test_no_entry_resolves_to_the_defaults_and_reports_no_owner(hass) -> None:
    """The last step of the resolution always produces a value."""
    effective = config_store.resolve_effective(hass, "vtherm-uid-1")

    assert effective.values == DEFAULT_OPTIONS
    assert effective.scope == SCOPE_DEFAULTS
    assert effective.entry_id is None
    assert effective.has_entry is False


def test_global_entry_supplies_every_value(hass, add_global_entry) -> None:
    """A global entry owns the values and reports itself as the scope."""
    entry = add_global_entry({CONF_CANDIDATE_DELAY_SEC: 9})

    effective = config_store.resolve_effective(hass, "vtherm-uid-1")

    assert effective.values[CONF_CANDIDATE_DELAY_SEC] == 9
    assert effective.values[CONF_OFF_SETTLE_DELAY_SEC] == (
        DEFAULT_OPTIONS[CONF_OFF_SETTLE_DELAY_SEC]
    )
    assert effective.scope == SCOPE_GLOBAL
    assert effective.entry_id == entry.entry_id


def test_dedicated_entry_fully_replaces_the_global_values(
    hass, add_global_entry, add_dedicated_entry
) -> None:
    """No key inherits from the global entry: the override is complete.

    This is the anti-inheritance guard. The dedicated entry keeps every value at
    its default except one, and the global entry changes a *different* key: if a
    single value leaked across, this assertion would see it.
    """
    add_global_entry(
        {
            CONF_CANDIDATE_DELAY_SEC: 12,
            CONF_MAX_INDUCED_COMMANDS: 7,
            CONF_AMBIGUITY_STEP_RATIO: 4,
        }
    )
    dedicated = add_dedicated_entry("vtherm-uid-1", {CONF_OFF_SETTLE_DELAY_SEC: 30})

    effective = config_store.resolve_effective(hass, "vtherm-uid-1")

    assert effective.scope == SCOPE_DEDICATED
    assert effective.entry_id == dedicated.entry_id
    # The edited value comes from the dedicated entry.
    assert effective.values[CONF_OFF_SETTLE_DELAY_SEC] == 30
    # The values the global entry changed are back to their defaults.
    assert effective.values[CONF_CANDIDATE_DELAY_SEC] == (
        DEFAULT_OPTIONS[CONF_CANDIDATE_DELAY_SEC]
    )
    assert effective.values[CONF_MAX_INDUCED_COMMANDS] == (
        DEFAULT_OPTIONS[CONF_MAX_INDUCED_COMMANDS]
    )
    assert effective.values[CONF_AMBIGUITY_STEP_RATIO] == (
        DEFAULT_OPTIONS[CONF_AMBIGUITY_STEP_RATIO]
    )


def test_dedicated_entry_wins_over_the_global_for_the_same_key(
    hass, add_global_entry, add_dedicated_entry
) -> None:
    """Same key on both entries: the dedicated one is the answer."""
    add_global_entry({CONF_MAX_INDUCED_COMMANDS: 9})
    add_dedicated_entry("vtherm-uid-1", {CONF_MAX_INDUCED_COMMANDS: 1})

    assert (
        config_store.resolve_effective(hass, "vtherm-uid-1").values[
            CONF_MAX_INDUCED_COMMANDS
        ]
        == 1
    )
    # Another thermostat still sees the global value.
    assert (
        config_store.resolve_effective(hass, "vtherm-uid-2").values[
            CONF_MAX_INDUCED_COMMANDS
        ]
        == 9
    )


def test_global_entry_is_found_by_unique_id_not_by_title(hass, make_entry) -> None:
    """A renamed global entry stays the global entry."""
    entry = make_entry(
        unique_id=config_store.GLOBAL_ENTRY_UNIQUE_ID,
        data=config_store.build_entry_data(DEFAULT_OPTIONS),
        title="Renamed by the user",
    )
    hass.config_entries.async_add(entry)

    assert config_store.get_global_entry(hass) is entry
    assert config_store.is_global_entry(entry) is True


def test_a_dedicated_entry_is_not_the_global_entry(hass, add_dedicated_entry) -> None:
    """A dedicated entry carries a target, so it is never the global one."""
    dedicated = add_dedicated_entry("vtherm-uid-1")

    assert config_store.is_global_entry(dedicated) is False
    assert config_store.is_dedicated_entry(dedicated) is True
    assert config_store.get_global_entry(hass) is None


# ---------------------------------------------------------------------------
# Task 2.2 — validation
# ---------------------------------------------------------------------------


def test_two_faulty_keys_are_both_reported() -> None:
    """One round trip names every faulty field, so the card can mark them all."""
    errors = config_store.validate_values(
        {
            CONF_CANDIDATE_DELAY_SEC: 0,  # below the minimum
            CONF_OFF_SETTLE_DELAY_SEC: 121,  # above the maximum
            CONF_MAX_INDUCED_COMMANDS: 4,  # valid, must not be reported
        }
    )

    assert errors == {
        CONF_CANDIDATE_DELAY_SEC: ERR_OUT_OF_RANGE,
        CONF_OFF_SETTLE_DELAY_SEC: ERR_OUT_OF_RANGE,
    }


def test_unknown_key_is_refused_and_named() -> None:
    """A key outside the declaration is refused, and the refusal names it."""
    errors = config_store.validate_values({"not_a_setting": 1})

    assert errors == {"not_a_setting": ERR_UNKNOWN_FIELD}


def test_bool_is_not_accepted_as_an_integer() -> None:
    """``True`` is an ``int`` in Python; the declared kind must still refuse it."""
    assert config_store.validate_values({CONF_MAX_INDUCED_COMMANDS: True}) == {
        CONF_MAX_INDUCED_COMMANDS: ERR_INVALID_TYPE
    }


def test_int_is_not_accepted_as_a_boolean() -> None:
    """``0``/``1`` must not stand in for ``False``/``True``."""
    assert config_store.validate_values({CONF_RESTART_CANDIDATE_ON_DUPLICATE: 1}) == {
        CONF_RESTART_CANDIDATE_ON_DUPLICATE: ERR_INVALID_TYPE
    }


def test_a_whole_number_is_accepted_whatever_type_carries_it() -> None:
    """A declared ``KIND_INTEGER`` accepts ``5`` and ``5.0`` alike.

    The options and reconfigure forms build their schema with a
    ``NumberSelector``, which Home Assistant coerces to ``float`` before the step
    handler runs, while the dashboard write path keeps the JSON ``int``. Both are
    the same whole number the user typed, so both must be accepted.
    """
    assert config_store.validate_values({CONF_CANDIDATE_DELAY_SEC: 5}) == {}
    assert config_store.validate_values({CONF_CANDIDATE_DELAY_SEC: 5.0}) == {}


def test_a_fractional_value_is_refused() -> None:
    """Integration is required: the declared kind is a count, not a measure.

    Rounding here would change what the user asked for, so the value is refused
    rather than silently truncated.
    """
    assert config_store.validate_values({CONF_CANDIDATE_DELAY_SEC: 5.5}) == {
        CONF_CANDIDATE_DELAY_SEC: ERR_INVALID_TYPE
    }


def test_nan_and_infinity_are_refused() -> None:
    """Neither is a whole number, and neither is inside any declared bound.

    ``float.is_integer()`` is ``False`` for both, so the type rule refuses them
    before the bound check has to.
    """
    for value in (float("nan"), float("inf"), float("-inf")):
        assert config_store.validate_values({CONF_CANDIDATE_DELAY_SEC: value}) == {
            CONF_CANDIDATE_DELAY_SEC: ERR_INVALID_TYPE
        }, f"{value!r} must not be accepted as a whole number"


def test_a_valid_batch_reports_nothing() -> None:
    """The accepted path is silent."""
    assert (
        config_store.validate_values(
            {
                CONF_CANDIDATE_DELAY_SEC: 1,
                CONF_OFF_SETTLE_DELAY_SEC: 0,
                CONF_MAX_INDUCED_COMMANDS: 0,
                CONF_AMBIGUITY_STEP_RATIO: 0,
                CONF_RESTART_CANDIDATE_ON_DUPLICATE: True,
            }
        )
        == {}
    )


# ---------------------------------------------------------------------------
# Normalisation — what an accepted batch is stored as
# ---------------------------------------------------------------------------


def test_a_decimal_whole_number_is_narrowed_to_int() -> None:
    """``5.0`` is stored as ``5``, so the stored shape never depends on the path."""
    normalised = config_store.normalise_values({CONF_CANDIDATE_DELAY_SEC: 5.0})

    assert normalised == {CONF_CANDIDATE_DELAY_SEC: 5}
    assert type(normalised[CONF_CANDIDATE_DELAY_SEC]) is int, "not a bool, not float"


def test_an_int_is_left_unchanged() -> None:
    """Normalisation is idempotent: a batch already narrowed is not touched."""
    assert config_store.normalise_values({CONF_CANDIDATE_DELAY_SEC: 5}) == {
        CONF_CANDIDATE_DELAY_SEC: 5
    }


def test_normalisation_passes_booleans_and_unknown_keys_through() -> None:
    """Only numeric fields are narrowed; the rest is the caller's business.

    ``True`` must not become ``1``: the declaration says the field is a boolean,
    and a boolean is not a number.
    """
    normalised = config_store.normalise_values(
        {
            CONF_RESTART_CANDIDATE_ON_DUPLICATE: True,
            "not_a_setting": 5.0,
        }
    )

    assert normalised[CONF_RESTART_CANDIDATE_ON_DUPLICATE] is True
    assert normalised["not_a_setting"] == 5.0


def test_normalisation_is_total_over_validated_input() -> None:
    """Every batch ``validate_values`` accepts narrows to ``int`` on every integer key.

    This is the invariant that makes the fix durable: ``normalise_values`` can
    never refuse, so it cannot drift into a second validator, and no future field
    can bypass the rule without failing here.
    """
    candidates = [
        DEFAULT_OPTIONS,
        {field.key: field.min for field in CONFIG_FIELDS if field.numeric},
        {field.key: field.max for field in CONFIG_FIELDS if field.numeric},
        {
            field.key: float(field.min)
            for field in CONFIG_FIELDS
            if field.kind == KIND_INTEGER
        },
    ]

    for batch in candidates:
        assert config_store.validate_values(batch) == {}, f"batch not accepted: {batch}"
        normalised = config_store.normalise_values(batch)
        for field in CONFIG_FIELDS:
            if field.kind != KIND_INTEGER or field.key not in normalised:
                continue
            value = normalised[field.key]
            assert type(value) is int, f"{field.key} was stored as {type(value)}"


# ---------------------------------------------------------------------------
# Task 2.2 — seeding a dedicated entry
# ---------------------------------------------------------------------------


def test_seeding_copies_the_effective_values(hass, add_global_entry) -> None:
    """Creating an override must not change behaviour before the first edit."""
    add_global_entry(
        {
            CONF_CANDIDATE_DELAY_SEC: 11,
            CONF_OFF_SETTLE_DELAY_SEC: 40,
            CONF_MAX_INDUCED_COMMANDS: 2,
        }
    )

    seed = config_store.make_dedicated_entry(hass, "vtherm-uid-1", "Living room")

    assert seed.data[CONF_CANDIDATE_DELAY_SEC] == 11
    assert seed.data[CONF_OFF_SETTLE_DELAY_SEC] == 40
    assert seed.data[CONF_MAX_INDUCED_COMMANDS] == 2
    assert seed.data[CONF_AMBIGUITY_STEP_RATIO] == (
        DEFAULT_OPTIONS[CONF_AMBIGUITY_STEP_RATIO]
    )
    assert seed.data[CONF_TARGET_VTHERM] == "vtherm-uid-1"
    assert seed.unique_id == f"{config_store.DEDICATED_UNIQUE_ID_PREFIX}vtherm-uid-1"
    assert "Living room" in seed.title


def test_seeding_works_without_a_global_entry(hass) -> None:
    """A thermostat can be personalised without one: the defaults are the seed."""
    seed = config_store.make_dedicated_entry(hass, "vtherm-uid-1", "Living room")

    assert seed.data[CONF_TARGET_VTHERM] == "vtherm-uid-1"
    for field in CONFIG_FIELDS:
        assert seed.data[field.key] == DEFAULT_OPTIONS[field.key]
    assert seed.unique_id == f"{config_store.DEDICATED_UNIQUE_ID_PREFIX}vtherm-uid-1"


def test_a_seeded_entry_is_complete() -> None:
    """Every declared field is written: a dedicated entry inherits nothing."""
    data = config_store.build_entry_data({CONF_CANDIDATE_DELAY_SEC: 7}, "vtherm-uid-1")

    assert set(DEFAULT_OPTIONS) <= set(data)
    assert data[CONF_CANDIDATE_DELAY_SEC] == 7
    assert data[CONF_OFF_SETTLE_DELAY_SEC] == DEFAULT_OPTIONS[CONF_OFF_SETTLE_DELAY_SEC]
    assert data[CONF_TARGET_VTHERM] == "vtherm-uid-1"


def test_a_stray_key_is_not_carried_into_a_new_entry() -> None:
    """An unknown key left by an older release is not propagated."""
    data = config_store.build_entry_data(
        {CONF_CANDIDATE_DELAY_SEC: 7, "legacy_key": "junk"}, "vtherm-uid-1"
    )

    assert "legacy_key" not in data


def test_a_seeded_entry_narrows_a_decimal_source() -> None:
    """A seeded entry holds a whole number even when the source carries a decimal."""
    data = config_store.build_entry_data(
        {CONF_CANDIDATE_DELAY_SEC: 7.0}, "vtherm-uid-1"
    )

    assert data[CONF_CANDIDATE_DELAY_SEC] == 7
    assert type(data[CONF_CANDIDATE_DELAY_SEC]) is int


# ---------------------------------------------------------------------------
# Task 2.5 — data wins over the obsolete options
# ---------------------------------------------------------------------------


def test_data_wins_over_obsolete_options(hass, make_entry) -> None:
    """The obsolete options mapping can never override a stored data value."""
    entry = make_entry(
        unique_id=config_store.GLOBAL_ENTRY_UNIQUE_ID,
        data=config_store.build_entry_data(
            {**DEFAULT_OPTIONS, CONF_CANDIDATE_DELAY_SEC: 8}
        ),
        options={CONF_CANDIDATE_DELAY_SEC: 25},
    )
    hass.config_entries.async_add(entry)

    effective = config_store.resolve_effective(hass, "vtherm-uid-1")

    assert effective.values[CONF_CANDIDATE_DELAY_SEC] == 8


def test_a_refused_write_leaves_the_entry_untouched(hass, add_global_entry) -> None:
    """A batch with one bad value writes nothing at all, not even the good one."""
    entry = add_global_entry({CONF_CANDIDATE_DELAY_SEC: 6})
    before = dict(entry.data)

    with pytest.raises(config_store.ConfigStoreError) as raised:
        config_store.apply_values(
            hass,
            entry,
            {CONF_CANDIDATE_DELAY_SEC: 7, CONF_OFF_SETTLE_DELAY_SEC: 999},
        )

    assert raised.value.errors == {CONF_OFF_SETTLE_DELAY_SEC: ERR_OUT_OF_RANGE}
    assert entry.data == before


def test_an_accepted_write_lands_in_data_and_clears_options(hass, make_entry) -> None:
    """The write path uses ``data``; the obsolete ``options`` is emptied."""
    entry = make_entry(
        unique_id=config_store.GLOBAL_ENTRY_UNIQUE_ID,
        data=config_store.build_entry_data(DEFAULT_OPTIONS),
        options={CONF_CANDIDATE_DELAY_SEC: 25},
    )
    hass.config_entries.async_add(entry)

    config_store.apply_values(hass, entry, {CONF_CANDIDATE_DELAY_SEC: 3})

    assert entry.data[CONF_CANDIDATE_DELAY_SEC] == 3
    assert entry.options == {}


def test_an_accepted_decimal_write_is_stored_as_a_whole_number(hass, make_entry) -> None:
    """``apply_values`` stores ``5`` when handed ``5.0``.

    This is the write the options and reconfigure forms perform, because Home
    Assistant coerces their ``NumberSelector`` to ``float`` before the step
    handler runs. The refusal the issue reports is gone, and what is stored is
    still the whole number the user typed.
    """
    entry = make_entry(
        unique_id=config_store.GLOBAL_ENTRY_UNIQUE_ID,
        data=config_store.build_entry_data(DEFAULT_OPTIONS),
    )
    hass.config_entries.async_add(entry)

    config_store.apply_values(hass, entry, {CONF_CANDIDATE_DELAY_SEC: 5.0})

    assert entry.data[CONF_CANDIDATE_DELAY_SEC] == 5
    assert type(entry.data[CONF_CANDIDATE_DELAY_SEC]) is int
