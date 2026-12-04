"""The WebSocket configuration API.

Two commands serve the configuration card, and the tests pin the contract the card
relies on:

1. **The read command** (task 5.4) returns the effective values, their scope and
   the declared field table, for a thermostat, for the installation-wide scope,
   and for an installation with no entry at all.
2. **The write command** (task 5.4) writes a validated batch, reports **every**
   faulty key in one answer, and writes nothing when a single value is refused.
3. **Registration** is idempotent, so a reload does not duplicate the commands.

The handlers are awaited directly: the test stub's ``async_response`` returns the
coroutine the core would schedule, so the body — the part that matters — runs for
real rather than being recorded and never executed.
"""

from __future__ import annotations

from typing import Any

from types import SimpleNamespace

import pytest

from custom_components.vtherm_follow_device_changes import config_store
from custom_components.vtherm_follow_device_changes import async_setup, registry
from custom_components.vtherm_follow_device_changes.manager import FollowManager
from custom_components.vtherm_follow_device_changes.const import (
    ATTR_WS_ENTRY_ID,
    ATTR_WS_APPLIED,
    ATTR_WS_ERRORS,
    ATTR_WS_FIELDS,
    ATTR_WS_SAVED,
    ATTR_WS_SCOPE,
    ATTR_WS_TARGET_SCOPE,
    ATTR_WS_THERMOSTAT,
    ATTR_WS_VALUES,
    CONF_BUDGET_RESET_DELAY_SEC,
    CONF_CANDIDATE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_TARGET_VTHERM,
    CONFIG_FIELDS,
    DEFAULT_OPTIONS,
    DOMAIN,
    ERR_NO_CONFIG_ENTRY,
    ERR_INVALID_TARGET,
    ERR_STALE_CONFIG,
    ERR_OUT_OF_RANGE,
    ERR_UNKNOWN_FIELD,
    GLOBAL_ENTRY_UNIQUE_ID,
    SCOPE_DEDICATED,
    SCOPE_DEFAULTS,
    SCOPE_GLOBAL,
    WS_GET_CONFIG,
    WS_SAVE_CONFIG,
    WS_SET_SCOPE,
)
from custom_components.vtherm_follow_device_changes.websocket import (
    async_register_commands,
    ws_get_config,
    ws_save_config,
)

UID = "vtherm-uid-ws"


class FakeConnection:
    """Record what a handler sends back, as the real connection would."""

    def __init__(self) -> None:
        self.results: list[tuple[Any, Any]] = []
        self.errors: list[tuple[Any, str, str]] = []
        self.user = SimpleNamespace(is_admin=True)

    def send_result(self, msg_id: Any, result: Any) -> None:
        """Record a successful answer."""
        self.results.append((msg_id, result))

    def send_error(self, msg_id: Any, code: str, message: str) -> None:
        """Record a refused answer."""
        self.errors.append((msg_id, code, message))

    @property
    def last_result(self) -> Any:
        """Return the last result sent, asserting there is one."""
        assert self.results, "the handler sent no result"
        return self.results[-1][1]


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def connection() -> FakeConnection:
    """A fresh fake connection for one call."""
    return FakeConnection()


@pytest.fixture
def global_entry(hass: Any, make_entry: Any) -> Any:
    """The installation-wide entry, whose values the tests edit."""
    data = config_store.build_entry_data(dict(DEFAULT_OPTIONS))
    entry = make_entry(unique_id=GLOBAL_ENTRY_UNIQUE_ID, data=data)
    return hass.config_entries.async_add(entry)


@pytest.fixture
def vtherm_entry(register_thermostat_entry: Any) -> Any:
    return register_thermostat_entry(UID)


@pytest.fixture
def dedicated_entry(hass: Any, make_entry: Any, vtherm_entry: Any) -> Any:
    """A dedicated entry for ``UID``, with one value differing from its default."""
    values = {**DEFAULT_OPTIONS, CONF_CANDIDATE_DELAY_SEC: 9}
    data = config_store.build_entry_data(values, vtherm_entry.entry_id)
    entry = make_entry(
        unique_id=f"{config_store.DEDICATED_UNIQUE_ID_PREFIX}{vtherm_entry.entry_id}", data=data
    )
    return hass.config_entries.async_add(entry)


async def _get(hass: Any, connection: FakeConnection, thermostat: str | None) -> None:
    """Run the read command for one thermostat, or for the whole installation."""
    msg: dict[str, Any] = {"id": 1, "type": WS_GET_CONFIG}
    if thermostat is not None:
        msg[ATTR_WS_THERMOSTAT] = thermostat
    await ws_get_config(hass, connection, msg)


async def _save(
    hass: Any,
    connection: FakeConnection,
    values: dict[str, Any],
    thermostat: str | None = None,
    *,
    entry_id: str | None = None,
) -> None:
    """Run the write command with a batch of values."""
    msg: dict[str, Any] = {
        "id": 2, "type": WS_SAVE_CONFIG, ATTR_WS_VALUES: values,
        ATTR_WS_SCOPE: SCOPE_DEDICATED if thermostat else SCOPE_GLOBAL,
        ATTR_WS_ENTRY_ID: entry_id or config_store.resolve_effective(hass, thermostat).entry_id or "missing",
    }
    if thermostat is not None:
        msg[ATTR_WS_THERMOSTAT] = thermostat
    await ws_save_config(hass, connection, msg)


# ---------------------------------------------------------------------------
# Task 5.4 — the read command
# ---------------------------------------------------------------------------


async def test_the_read_command_returns_the_effective_values(
    hass: Any, connection: FakeConnection, dedicated_entry: Any, vtherm_entry: Any
) -> None:
    """A thermostat with its own entry answers with that entry's values."""
    await _get(hass, connection, vtherm_entry.entry_id)

    result = connection.last_result
    assert result[ATTR_WS_THERMOSTAT] == vtherm_entry.entry_id
    assert result[ATTR_WS_SCOPE] == SCOPE_DEDICATED
    assert result[ATTR_WS_ENTRY_ID] == dedicated_entry.entry_id
    assert result[ATTR_WS_VALUES][CONF_CANDIDATE_DELAY_SEC] == 9


async def test_the_read_command_reports_the_global_scope(
    hass: Any, connection: FakeConnection, global_entry: Any, vtherm_entry: Any
) -> None:
    """A thermostat with no entry of its own answers with the global values."""
    await _get(hass, connection, vtherm_entry.entry_id)

    result = connection.last_result
    assert result[ATTR_WS_SCOPE] == SCOPE_GLOBAL
    assert result[ATTR_WS_ENTRY_ID] == global_entry.entry_id
    assert result[ATTR_WS_VALUES] == {
        field.key: DEFAULT_OPTIONS[field.key] for field in CONFIG_FIELDS
    }


async def test_the_read_command_reports_the_defaults_with_no_entry(
    hass: Any, connection: FakeConnection, vtherm_entry: Any
) -> None:
    """An installation with no entry answers with the built-in values, not an error."""
    await _get(hass, connection, vtherm_entry.entry_id)

    result = connection.last_result
    assert result[ATTR_WS_SCOPE] == SCOPE_DEFAULTS
    assert result[ATTR_WS_ENTRY_ID] is None
    assert result[ATTR_WS_VALUES] == {
        field.key: DEFAULT_OPTIONS[field.key] for field in CONFIG_FIELDS
    }
    assert not connection.errors


async def test_the_read_command_describes_every_declared_field(
    hass: Any, connection: FakeConnection
) -> None:
    """The card draws its fields from the answer, so the table travels complete."""
    await _get(hass, connection, None)

    fields = connection.last_result[ATTR_WS_FIELDS]
    assert [field["key"] for field in fields] == [field.key for field in CONFIG_FIELDS]
    for described, declared in zip(fields, CONFIG_FIELDS, strict=True):
        assert described["kind"] == declared.kind
        if declared.numeric:
            assert described["min"] == declared.min
            assert described["max"] == declared.max
            assert described["step"] == declared.step
            assert described["unit"] == declared.unit


async def test_the_read_command_answers_for_the_installation_scope(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """Without a thermostat the answer is the installation-wide configuration."""
    await _get(hass, connection, None)

    result = connection.last_result
    assert result[ATTR_WS_THERMOSTAT] is None
    assert result[ATTR_WS_SCOPE] == SCOPE_GLOBAL


# ---------------------------------------------------------------------------
# Task 5.4 — the write command
# ---------------------------------------------------------------------------


async def test_a_valid_batch_is_written_and_reported(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """An accepted write lands in the entry and is reported as saved."""
    await _save(hass, connection, {CONF_OFF_SETTLE_DELAY_SEC: 30})

    result = connection.last_result
    assert result[ATTR_WS_SAVED] is True
    assert result[ATTR_WS_ERRORS] == {}
    assert result[ATTR_WS_VALUES][CONF_OFF_SETTLE_DELAY_SEC] == 30
    assert global_entry.data[CONF_OFF_SETTLE_DELAY_SEC] == 30


async def test_an_unknown_key_is_refused_without_writing(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """A key outside the declared table is refused and nothing lands."""
    before = dict(global_entry.data)
    await _save(hass, connection, {CONF_OFF_SETTLE_DELAY_SEC: 30, "not_a_setting": 1})

    result = connection.last_result
    assert result[ATTR_WS_SAVED] is False
    assert result[ATTR_WS_ERRORS] == {"not_a_setting": ERR_UNKNOWN_FIELD}
    assert global_entry.data == before


async def test_two_out_of_range_values_are_both_reported(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """Every faulty key is named in one answer, so one round trip marks all."""
    before = dict(global_entry.data)
    await _save(
        hass,
        connection,
        {
            CONF_CANDIDATE_DELAY_SEC: 999,
            CONF_MAX_INDUCED_COMMANDS: 999,
        },
    )

    result = connection.last_result
    assert result[ATTR_WS_SAVED] is False
    assert result[ATTR_WS_ERRORS] == {
        CONF_CANDIDATE_DELAY_SEC: ERR_OUT_OF_RANGE,
        CONF_MAX_INDUCED_COMMANDS: ERR_OUT_OF_RANGE,
    }
    assert global_entry.data == before


async def test_the_inactivity_period_round_trips(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """The sixth declared setting is readable and writable like the other five."""
    await _get(hass, connection, None)
    assert connection.last_result[ATTR_WS_VALUES][CONF_BUDGET_RESET_DELAY_SEC] == (
        DEFAULT_OPTIONS[CONF_BUDGET_RESET_DELAY_SEC]
    )

    await _save(hass, connection, {CONF_BUDGET_RESET_DELAY_SEC: 600})

    result = connection.last_result
    assert result[ATTR_WS_SAVED] is True
    assert result[ATTR_WS_ERRORS] == {}
    assert result[ATTR_WS_VALUES][CONF_BUDGET_RESET_DELAY_SEC] == 600
    assert global_entry.data[CONF_BUDGET_RESET_DELAY_SEC] == 600


async def test_the_inactivity_period_refuses_an_out_of_range_value(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """The declared ceiling is enforced, and the refusal writes nothing."""
    before = dict(global_entry.data)
    await _save(hass, connection, {CONF_BUDGET_RESET_DELAY_SEC: 3601})

    result = connection.last_result
    assert result[ATTR_WS_SAVED] is False
    assert result[ATTR_WS_ERRORS] == {CONF_BUDGET_RESET_DELAY_SEC: ERR_OUT_OF_RANGE}
    assert global_entry.data == before


async def test_a_zero_inactivity_period_is_accepted(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """Zero is a legitimate value — it disables the reset — not a missing one."""
    await _save(hass, connection, {CONF_BUDGET_RESET_DELAY_SEC: 0})

    result = connection.last_result
    assert result[ATTR_WS_SAVED] is True
    assert global_entry.data[CONF_BUDGET_RESET_DELAY_SEC] == 0


async def test_a_refused_batch_still_carries_the_current_values(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """The card is redrawn from what the thermostat really uses, even on refusal."""
    await _save(hass, connection, {CONF_OFF_SETTLE_DELAY_SEC: 999})

    result = connection.last_result
    assert result[ATTR_WS_VALUES] == {
        field.key: DEFAULT_OPTIONS[field.key] for field in CONFIG_FIELDS
    }
    assert result[ATTR_WS_SCOPE] == SCOPE_GLOBAL


async def test_a_write_targets_the_dedicated_entry(
    hass: Any, connection: FakeConnection, dedicated_entry: Any, vtherm_entry: Any
) -> None:
    """A thermostat with its own entry has that entry written, not the global one."""
    await _save(hass, connection, {CONF_OFF_SETTLE_DELAY_SEC: 40}, vtherm_entry.entry_id)

    result = connection.last_result
    assert result[ATTR_WS_SAVED] is True
    assert result[ATTR_WS_SCOPE] == SCOPE_DEDICATED
    assert dedicated_entry.data[CONF_OFF_SETTLE_DELAY_SEC] == 40


@pytest.mark.parametrize("command", [WS_GET_CONFIG, WS_SAVE_CONFIG, WS_SET_SCOPE])
def test_dispatcher_refuses_non_admin(hass, connection, command):
    async_register_commands(hass)
    handler, _schema = hass.data["websocket_api"][command]
    connection.user.is_admin = False
    with pytest.raises(PermissionError):
        handler(hass, connection, {"id": 1})
    assert not connection.results


async def test_invalid_or_stale_target_never_writes_central(
    hass, connection, global_entry, vtherm_entry
):
    changes = {CONF_CANDIDATE_DELAY_SEC: 20}
    await _save(hass, connection, changes, "unknown")
    assert connection.errors[-1][1] == ERR_INVALID_TARGET
    await _save(hass, connection, changes, vtherm_entry.entry_id, entry_id="removed-entry")
    assert connection.errors[-1][1] == ERR_STALE_CONFIG
    assert global_entry.data[CONF_CANDIDATE_DELAY_SEC] == 5


@pytest.mark.parametrize("external_removal", [True, False])
async def test_scope_and_runtime_after_removal(
    hass, connection, global_entry, vtherm_entry, register_thermostat_entry, external_removal
):
    await async_setup(hass, {})
    uid = vtherm_entry.entry_id
    other_uid = register_thermostat_entry("other").entry_id
    first = FollowManager(SimpleNamespace(unique_id=uid), hass)
    second = FollowManager(SimpleNamespace(unique_id=other_uid), hass)
    first.post_init({})
    second.post_init({})
    handler, _schema = hass.data["websocket_api"][WS_SET_SCOPE]
    await handler(hass, connection, {
        "id": 3, ATTR_WS_THERMOSTAT: uid, ATTR_WS_ENTRY_ID: global_entry.entry_id,
        ATTR_WS_SCOPE: SCOPE_GLOBAL, ATTR_WS_TARGET_SCOPE: SCOPE_DEDICATED,
    })
    dedicated = connection.last_result
    assert dedicated[ATTR_WS_SCOPE] == SCOPE_DEDICATED
    assert dedicated[ATTR_WS_VALUES] == dict(DEFAULT_OPTIONS)
    assert dedicated[ATTR_WS_APPLIED] is True
    await _save(hass, connection, {CONF_CANDIDATE_DELAY_SEC: 10}, uid)
    await _save(hass, connection, {CONF_CANDIDATE_DELAY_SEC: 15})
    assert first.values[CONF_CANDIDATE_DELAY_SEC] == 10
    assert second.values[CONF_CANDIDATE_DELAY_SEC] == 15
    if external_removal:
        await hass.config_entries.async_remove(dedicated[ATTR_WS_ENTRY_ID])
    else:
        await handler(hass, connection, {
            "id": 4, ATTR_WS_THERMOSTAT: uid, ATTR_WS_ENTRY_ID: dedicated[ATTR_WS_ENTRY_ID],
            ATTR_WS_SCOPE: SCOPE_DEDICATED, ATTR_WS_TARGET_SCOPE: SCOPE_GLOBAL,
        })
        assert connection.last_result[ATTR_WS_SCOPE] == SCOPE_GLOBAL
        assert connection.last_result[ATTR_WS_ENTRY_ID] == global_entry.entry_id
        assert connection.last_result[ATTR_WS_APPLIED] is True
    await hass.async_drain()
    assert first.values[CONF_CANDIDATE_DELAY_SEC] == 15
    assert second.values[CONF_CANDIDATE_DELAY_SEC] == 15
    assert hass.config_entries.async_get_entry(dedicated[ATTR_WS_ENTRY_ID]) is None
    await _save(hass, connection, {CONF_CANDIDATE_DELAY_SEC: 22}, uid,
                entry_id=dedicated[ATTR_WS_ENTRY_ID])
    assert connection.errors[-1][1] == ERR_STALE_CONFIG
    assert global_entry.data[CONF_CANDIDATE_DELAY_SEC] == 15


async def test_scope_reports_persisted_entry_that_failed_to_load(
    hass, connection, global_entry, vtherm_entry, monkeypatch
):
    from homeassistant.config_entries import ConfigEntryState

    await async_setup(hass, {})
    add = hass.config_entries.async_add

    async def fail_setup(entry):
        add(entry)
        entry.state = ConfigEntryState.SETUP_ERROR

    monkeypatch.setattr(hass.config_entries, "async_add", fail_setup)
    handler, _schema = hass.data["websocket_api"][WS_SET_SCOPE]
    await handler(hass, connection, {
        "id": 3, ATTR_WS_THERMOSTAT: vtherm_entry.entry_id,
        ATTR_WS_ENTRY_ID: global_entry.entry_id, ATTR_WS_SCOPE: SCOPE_GLOBAL,
        ATTR_WS_TARGET_SCOPE: SCOPE_DEDICATED,
    })
    result = connection.last_result
    assert result[ATTR_WS_SCOPE] == SCOPE_DEDICATED
    assert result[ATTR_WS_APPLIED] is False
    assert hass.config_entries.async_get_entry(result[ATTR_WS_ENTRY_ID]) is not None
    await hass.async_drain()


async def test_successful_storage_reports_runtime_failure(hass, connection, global_entry):
    async def fail():
        raise RuntimeError("runtime failure")

    registry.register_manager(hass, "vt-test", SimpleNamespace(async_on_configuration_changed=fail))
    await _save(hass, connection, {CONF_CANDIDATE_DELAY_SEC: 23})
    assert connection.last_result[ATTR_WS_SAVED] is True
    assert connection.last_result[ATTR_WS_APPLIED] is False
    assert global_entry.data[CONF_CANDIDATE_DELAY_SEC] == 23


async def test_a_write_with_no_owning_entry_is_refused(
    hass: Any, connection: FakeConnection
) -> None:
    """Without an entry there is nothing to write, and the card is told so."""
    await _save(hass, connection, {CONF_OFF_SETTLE_DELAY_SEC: 30})

    assert not connection.results
    msg_id, code, _message = connection.errors[0]
    assert msg_id == 2
    assert code == ERR_NO_CONFIG_ENTRY


async def test_a_write_clears_the_obsolete_options(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """The obsolete options storage must not shadow the freshly written values."""
    global_entry.options = {CONF_OFF_SETTLE_DELAY_SEC: 999}
    await _save(hass, connection, {CONF_OFF_SETTLE_DELAY_SEC: 20})

    assert global_entry.options == {}
    effective = config_store.resolve_effective(hass, None)
    assert effective.values[CONF_OFF_SETTLE_DELAY_SEC] == 20


async def test_the_write_command_delegates_validation_to_the_store(
    hass: Any, connection: FakeConnection, global_entry: Any
) -> None:
    """The command refuses a bad batch even if the handler's check were bypassed.

    The handler validates before calling the store, but the store is the single
    authority: this test writes through the store directly with a batch the handler
    would have refused, and asserts nothing lands. It is the defence-in-depth check
    the WebSocket API relies on, not a second implementation of it.
    """
    before = dict(global_entry.data)
    with pytest.raises(config_store.ConfigStoreError) as refusal:
        config_store.apply_values(hass, global_entry, {CONF_OFF_SETTLE_DELAY_SEC: 999})

    assert refusal.value.errors == {CONF_OFF_SETTLE_DELAY_SEC: ERR_OUT_OF_RANGE}
    assert global_entry.data == before


# ---------------------------------------------------------------------------
# Registration
# ---------------------------------------------------------------------------


def test_the_commands_are_registered_once(hass: Any) -> None:
    """A reload does not duplicate the commands."""
    async_register_commands(hass)
    first = dict(hass.data.get("websocket_api", {}))
    async_register_commands(hass)
    second = dict(hass.data.get("websocket_api", {}))

    assert set(first) == {WS_GET_CONFIG, WS_SAVE_CONFIG, WS_SET_SCOPE}
    assert second == first


def test_the_dedicated_entry_target_is_read_from_its_data(
    dedicated_entry: Any, global_entry: Any, vtherm_entry: Any
) -> None:
    """A dedicated entry names its thermostat; the global one names none."""
    from custom_components.vtherm_follow_device_changes.websocket import (
        targeted_thermostat,
    )

    assert targeted_thermostat(dedicated_entry) == vtherm_entry.entry_id
    assert dedicated_entry.data[CONF_TARGET_VTHERM] == vtherm_entry.entry_id
    assert targeted_thermostat(global_entry) is None


def test_the_module_is_part_of_the_integration(hass: Any) -> None:
    """The commands live in this integration's namespace."""
    assert WS_GET_CONFIG.startswith(DOMAIN)
    assert WS_SAVE_CONFIG.startswith(DOMAIN)
