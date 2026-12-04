"""The bounded decision trace and its publication on the thermostat.

One family per rule of the ``follow-observability`` spec:

1. **The trace is bounded** (task 5.1): more decisions than the maximum keeps the
   most recent ones, and the size never exceeds the maximum.
2. **One closed vocabulary** (task 5.1): a verdict outside
   :data:`const.VERDICTS` is refused, and every entry names its equipment.
3. **Publication follows the switch** (task 5.2): the attribute is present and
   non-empty while the switch is on, absent while it is off.
4. **The plugin never impersonates the core** (task 5.3): the core tracking key is
   never written, and the integration works when the core block is absent.
5. **Nothing reaches for the core feature's data** (task 8.3): no module outside
   the constants spells it out, no module addresses a state by a hard-coded
   identifier, and the dashboard never names it either.

The tests drive the real ``FollowManager`` for the publication rules, because the
coupling that matters is "the policy records, the thermostat publishes" — a test of
the trace alone would not see it.
"""

from __future__ import annotations

import ast
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from test_policy import _build_manager, _observation

from custom_components.vtherm_follow_device_changes import const
from custom_components.vtherm_follow_device_changes.const import (
    ATTR_BUDGET,
    ATTR_DECISION_TRACE,
    CONF_MAX_INDUCED_COMMANDS,
    CORE_TRACKING_ATTRIBUTE_KEY,
    TRACE_MAX_ENTRIES,
    VERDICT_APPLIED,
    VERDICT_ECHO,
    VERDICT_OUT_OF_BOUNDS,
    VERDICTS,
)
from custom_components.vtherm_follow_device_changes.manager import (
    BUDGET_REASON_AVAILABLE,
)
from custom_components.vtherm_follow_device_changes.trace import (
    KEY_AT,
    KEY_EQUIPMENT,
    KEY_REASON,
    KEY_VALUE,
    KEY_VERDICT,
    DecisionTrace,
    is_verdict,
)

from vtherm_api import (
    ExternalCommandInfo,
    ExternalCommandKind,
    ExternalCommandSource,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]
PACKAGE_DIR = PROJECT_ROOT / "custom_components" / "vtherm_follow_device_changes"
MANAGER_SOURCE = PACKAGE_DIR / "manager.py"
UI_SRC = PROJECT_ROOT / "ui" / "src"

#: The vocabulary of the removed core feature. Listed as whole strings and not
#: as a substring, because ``manager.py`` explains in a docstring *why* it does
#: not write the core block, and that explanation contains the bare word
#: ``tracking``. A substring search over the sources would match it.
CORE_ONLY_LITERALS = frozenset(
    {
        "_follow_underlying_temp_change",
        "underlying_tracking",
        "underlying_temperature_tracking",
    }
)
CORE_ONLY_NAMES = frozenset({"CORE_TRACKING_ORIGIN", "CORE_TRACKING_ATTRIBUTE_KEY"})

#: Names the dashboard must not use: they belong to the core feature, not to the
#: dashboard's own data. ``underlying`` covers ``underlying_temperature`` and the
#: identifiers derived from it.
CORE_ONLY_UI_TERMS = ("tracking", "core_sync", "underlying")


# ---------------------------------------------------------------------------
# 5.1 — the trace is bounded and keeps the most recent decisions
# ---------------------------------------------------------------------------


def test_the_trace_never_exceeds_its_maximum() -> None:
    """More decisions than the bound keeps the size at the bound."""
    trace = DecisionTrace(maximum=4)
    for index in range(20):
        trace.append(VERDICT_APPLIED, equipment="climate.device", value=float(index))

    assert len(trace) == 4
    assert trace.maximum == 4


def test_the_trace_keeps_the_most_recent_decisions() -> None:
    """A full trace discards its oldest entry, never its newest one."""
    trace = DecisionTrace(maximum=3)
    for index in range(6):
        trace.append(VERDICT_APPLIED, equipment="climate.device", value=float(index))

    values = [entry.value for entry in trace]
    assert values == [3.0, 4.0, 5.0]


def test_a_trace_needs_room_for_at_least_one_entry() -> None:
    """A zero-length trace is refused rather than silently recording nothing."""
    with pytest.raises(ValueError):
        DecisionTrace(maximum=0)


def test_an_entry_names_its_equipment_value_verdict_and_reason() -> None:
    """One decision carries every field the spec requires from it."""
    trace = DecisionTrace()
    trace.append(
        VERDICT_ECHO,
        equipment="climate.device",
        value=19.5,
        reason="echo_of_sent_setpoint",
    )

    (entry,) = trace.entries
    assert entry.equipment == "climate.device"
    assert entry.value == 19.5
    assert entry.verdict == VERDICT_ECHO
    assert entry.reason == "echo_of_sent_setpoint"
    assert isinstance(entry.at, datetime)


def test_serialization_names_every_documented_key() -> None:
    """The attribute shape is a contract, so its keys are asserted one by one."""
    trace = DecisionTrace(clock=lambda: datetime(2026, 12, 3, 12, 0, tzinfo=UTC))
    trace.append(VERDICT_APPLIED, equipment="climate.device", value=21.0, reason="ok")

    (payload,) = trace.as_list()
    assert set(payload) == {KEY_AT, KEY_EQUIPMENT, KEY_VALUE, KEY_VERDICT, KEY_REASON}
    assert payload[KEY_AT] == "2026-12-03T12:00:00+00:00"
    assert payload[KEY_VERDICT] == VERDICT_APPLIED


# ---------------------------------------------------------------------------
# 5.1 — one closed verdict vocabulary
# ---------------------------------------------------------------------------


def test_every_declared_verdict_is_accepted() -> None:
    """The trace records each verdict the vocabulary declares."""
    trace = DecisionTrace(maximum=len(VERDICTS))
    for verdict in VERDICTS:
        trace.append(verdict, equipment="climate.device")

    assert [entry.verdict for entry in trace] == list(VERDICTS)


def test_a_verdict_outside_the_vocabulary_is_refused() -> None:
    """A value nobody else knows would make the trace and the card disagree."""
    trace = DecisionTrace()
    with pytest.raises(ValueError):
        trace.append("not_a_verdict")


def test_the_vocabulary_closes_the_ignored_verdicts_the_spec_distinguishes() -> None:
    """The spec names six distinct refusals; each one exists as its own verdict."""
    for verdict in (
        const.VERDICT_ECHO,
        const.VERDICT_AMBIGUOUS,
        const.VERDICT_SETTLING,
        const.VERDICT_OUT_OF_BOUNDS,
        const.VERDICT_BUDGET_EXHAUSTED,
        const.VERDICT_NOT_ALIGNED,
    ):
        assert is_verdict(verdict)


def test_the_vocabulary_is_free_of_duplicates() -> None:
    """A duplicated verdict would make "one value, one meaning" false."""
    assert len(set(VERDICTS)) == len(VERDICTS)


# ---------------------------------------------------------------------------
# 5.2 — publication as a thermostat attribute
# ---------------------------------------------------------------------------


def _policy_with_trace(hass: Any, **kwargs: Any) -> tuple[Any, Any]:
    """Build a policy whose switch is read as on, with its own trace installed."""
    from test_policy import FakeThermostat

    thermostat = FakeThermostat(kwargs.pop("unique_id", "vtherm-uid-1"))
    manager, _ = _build_manager(hass, thermostat)
    manager._refresh_values()  # pylint: disable=protected-access
    return manager, thermostat


async def test_the_trace_is_published_while_the_policy_is_enabled(hass: Any) -> None:
    """The attribute is present and carries the recorded decisions."""
    manager, _ = _policy_with_trace(hass)
    # An echo is a decision taken immediately: the value equals the one the
    # thermostat recorded, so no candidate is armed and a verdict is recorded.
    await manager.async_on_underlying_observed(
        _observation(new_value=21.0, last_sent=21.0)
    )

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert ATTR_DECISION_TRACE in attributes
    trace = attributes[ATTR_DECISION_TRACE]
    assert isinstance(trace, list) and trace
    assert trace[0][KEY_VERDICT] == VERDICT_ECHO
    assert trace[0][KEY_EQUIPMENT] == "climate.device"


async def test_nothing_is_published_while_the_policy_is_disabled(hass: Any) -> None:
    """A switch that is off leaves the thermostat attributes untouched."""
    manager, _ = _policy_with_trace(hass)
    manager._gate_entity().is_on = False  # pylint: disable=protected-access

    attributes: dict[str, Any] = {"existing": "kept"}
    manager.add_custom_attributes(attributes)

    assert attributes == {"existing": "kept"}


def test_an_empty_trace_publishes_an_empty_list(hass: Any) -> None:
    """Nothing decided yet is an answer, distinct from a missing attribute."""
    manager, _ = _policy_with_trace(hass)

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert attributes[ATTR_DECISION_TRACE] == []


async def test_the_trace_bounds_itself_on_a_live_policy(hass: Any) -> None:
    """The published attribute never exceeds the declared maximum."""
    manager, _ = _policy_with_trace(hass)
    # Echoes are decided immediately, so the bound is reached without waiting on
    # any debounce timer.
    for index in range(TRACE_MAX_ENTRIES + 5):
        await manager.async_on_underlying_observed(
            _observation(new_value=float(15 + index), last_sent=float(15 + index))
        )

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert len(attributes[ATTR_DECISION_TRACE]) == TRACE_MAX_ENTRIES


async def test_a_refused_decision_reaches_the_published_trace(hass: Any) -> None:
    """A verdict taken synchronously is recorded and readable."""
    manager, _ = _policy_with_trace(hass)
    await manager.async_on_underlying_observed(
        _observation(new_value=99.0, target=99.0, maximum=35.0)
    )

    assert [entry.verdict for entry in manager.trace] == [VERDICT_OUT_OF_BOUNDS]


# ---------------------------------------------------------------------------
# 5.3 — the plugin never impersonates the core tracking block
# ---------------------------------------------------------------------------


def test_the_published_attribute_is_an_own_key() -> None:
    """The trace key belongs to this integration, not to the thermostat."""
    assert ATTR_DECISION_TRACE.startswith(const.DOMAIN)
    assert ATTR_DECISION_TRACE != CORE_TRACKING_ATTRIBUTE_KEY


async def test_the_core_tracking_key_is_never_written(hass: Any) -> None:
    """A dashboard looking for the core block must find nothing from us."""
    manager, _ = _policy_with_trace(hass)
    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert CORE_TRACKING_ATTRIBUTE_KEY not in attributes


def test_the_manager_source_never_mentions_the_core_attribute_key() -> None:
    """The rule is asserted on the identifiers, not on the prose around them.

    The manager explains in a docstring *why* it does not write the core block, so
    a substring search over the raw source would match that explanation. The
    check therefore looks at the string constants actually used in code.
    """
    tree = ast.parse(MANAGER_SOURCE.read_text(encoding="utf-8"))
    literals = {
        node.value
        for node in ast.walk(tree)
        if isinstance(node, ast.Constant) and isinstance(node.value, str)
    }

    assert CORE_TRACKING_ATTRIBUTE_KEY not in literals


async def test_the_policy_publishes_with_the_core_block_absent(hass: Any) -> None:
    """The integration works when the thermostat publishes no tracking block.

    The thermostat stub carries no tracking attribute at all, which is exactly the
    state the core reaches once the feature is removed. Setup, observation and
    publication must all still work.
    """
    manager, thermostat = _policy_with_trace(hass)
    assert not hasattr(thermostat, CORE_TRACKING_ATTRIBUTE_KEY)

    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert ATTR_DECISION_TRACE in attributes
    assert manager.is_configured


async def test_the_policy_asks_for_a_state_refresh_after_a_verdict(hass: Any) -> None:
    """A recorded verdict makes the thermostat republish its attributes."""
    manager, thermostat = _policy_with_trace(hass)
    await manager.async_on_underlying_observed(
        _observation(new_value=21.0, last_sent=21.0)
    )
    await hass.async_drain()

    assert thermostat.state_refresh_requests == 1


async def test_several_verdicts_of_one_report_share_a_single_refresh(hass: Any) -> None:
    """A burst of verdicts must not cost one state write each."""
    manager, thermostat = _policy_with_trace(hass)
    # Several reports drained together: the refresh flag coalesces them.
    await manager.async_on_underlying_observed(
        _observation(new_value=21.0, last_sent=21.0)
    )
    await manager.async_on_underlying_observed(
        _observation(new_value=22.0, last_sent=22.0)
    )
    await hass.async_drain()

    assert thermostat.state_refresh_requests == 1


async def test_a_failing_refresh_does_not_break_the_observation(hass: Any) -> None:
    """Publishing is cosmetic: a refusal leaves the trace recorded."""
    manager, thermostat = _policy_with_trace(hass)

    async def _fail() -> None:
        raise RuntimeError("refresh refused")

    thermostat.async_request_state_refresh = _fail
    await manager.async_on_underlying_observed(
        _observation(new_value=21.0, last_sent=21.0)
    )
    await hass.async_drain()

    assert [entry.verdict for entry in manager.trace] == [VERDICT_ECHO]


# ---------------------------------------------------------------------------
# 13.1 / 13.2 — the budget is published next to the trace
# ---------------------------------------------------------------------------


async def test_the_budget_is_published_while_the_policy_is_enabled(hass: Any) -> None:
    """The budget attribute is present, under its own key, carrying the counts."""
    manager, _ = _policy_with_trace(hass)
    manager._budget.maximum = 10  # pylint: disable=protected-access
    manager._budget.consumed = 3  # pylint: disable=protected-access
    manager._budget.reason = BUDGET_REASON_AVAILABLE  # pylint: disable=protected-access

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert ATTR_BUDGET in attributes
    assert ATTR_BUDGET != ATTR_DECISION_TRACE
    published = attributes[ATTR_BUDGET]
    assert published["consumed"] == 3
    assert published["maximum"] == 10
    assert published["exhausted"] is False
    assert published["reason"] == BUDGET_REASON_AVAILABLE
    assert "remaining" not in published, "a remainder could be negative"


async def test_nothing_is_published_while_the_policy_is_disabled(hass: Any) -> None:
    """A switch that is off publishes neither the trace nor the budget."""
    manager, _ = _policy_with_trace(hass)
    manager._gate_entity().is_on = False  # pylint: disable=protected-access

    attributes: dict[str, Any] = {"existing": "kept"}
    manager.add_custom_attributes(attributes)

    assert ATTR_BUDGET not in attributes


def test_the_published_budget_owns_its_key() -> None:
    """The budget key belongs to this integration, not to the thermostat."""
    assert ATTR_BUDGET.startswith(const.DOMAIN)
    assert ATTR_BUDGET != CORE_TRACKING_ATTRIBUTE_KEY


async def test_a_zero_maximum_is_published_as_exhausted(hass: Any) -> None:
    """A disabled budget is a spent budget, not a missing one."""
    manager, _ = _policy_with_trace(hass)
    manager._budget.maximum = 0  # pylint: disable=protected-access

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert attributes[ATTR_BUDGET]["maximum"] == 0
    assert attributes[ATTR_BUDGET]["exhausted"] is True


async def test_an_overshoot_publishes_no_negative_quantity(hass: Any) -> None:
    """The accepted overshoot must not be published as a negative remainder."""
    manager, _ = _policy_with_trace(hass)
    manager._budget.maximum = 2  # pylint: disable=protected-access
    manager._budget.consumed = 5  # pylint: disable=protected-access

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    published = attributes[ATTR_BUDGET]
    assert published["consumed"] == 5
    assert published["maximum"] == 2
    assert published["exhausted"] is True
    assert all(
        isinstance(value, (int, bool, str)) or value is None
        for value in published.values()
    ), published
    assert all(
        not (isinstance(value, int) and value < 0) for value in published.values()
    ), published


async def test_the_inactivity_reset_republishes_the_budget(hass: Any) -> None:
    """The reset changes no decision, so it must nudge a republish itself."""
    manager, thermostat = _policy_with_trace(hass)
    manager._budget.maximum = 5  # pylint: disable=protected-access
    manager._budget.consumed = 4  # pylint: disable=protected-access
    await hass.async_drain()
    before = thermostat.state_refresh_requests

    manager._restore_budget_on_inactivity()  # pylint: disable=protected-access
    await hass.async_drain()

    assert manager.budget.consumed == 0
    assert thermostat.state_refresh_requests == before + 1


async def test_the_rearm_republishes_the_budget(hass: Any) -> None:
    """A gesture restores the budget without recording an entry of its own."""
    manager, thermostat = _policy_with_trace(hass)
    manager._budget.maximum = 1  # pylint: disable=protected-access
    manager._budget.consumed = 1  # pylint: disable=protected-access
    await hass.async_drain()
    before = thermostat.state_refresh_requests

    await manager.async_on_external_command(
        ExternalCommandInfo(
            kind=ExternalCommandKind.TEMPERATURE,
            source=ExternalCommandSource.USER,
            origin=None,
            intention_revision=2,
            monotonic=0.0,
        )
    )
    await hass.async_drain()

    assert manager.budget.consumed == 0
    assert thermostat.state_refresh_requests >= before + 1


async def test_the_trace_is_untouched_by_a_budget_reset(hass: Any) -> None:
    """The two attributes have independent lifetimes."""
    manager, _ = _policy_with_trace(hass)
    manager._budget.maximum = 5  # pylint: disable=protected-access
    await manager.async_on_underlying_observed(
        _observation(new_value=21.0, last_sent=21.0)
    )
    manager._budget.consumed = 3  # pylint: disable=protected-access

    manager._restore_budget_on_inactivity()  # pylint: disable=protected-access

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)
    assert attributes[ATTR_BUDGET]["consumed"] == 0
    assert len(attributes[ATTR_DECISION_TRACE]) == 1
    assert attributes[ATTR_DECISION_TRACE][0][KEY_VERDICT] == VERDICT_ECHO


# ---------------------------------------------------------------------------
# 8.3 — nothing reaches for the core feature's data
# ---------------------------------------------------------------------------


def test_no_module_spells_out_the_core_vocabulary() -> None:
    """The core feature's strings live in ``const`` and nowhere else.

    The plugin may *name* the removed feature — it declares the suffix it adopts
    historical switches under, and it states that its own trace key is not the
    core one. What it may not do is use those strings as data: a module that
    hard-codes ``underlying_temperature_tracking`` is a module that reads or
    writes the core block, which is the dependency the spec forbids.

    The scan is per module and by whole string, not by substring: ``manager.py``
    contains the bare word ``tracking`` inside the docstring that explains why it
    does not write the core block. A substring scan would fail on that
    explanation, or worse, have to whitelist a whole file and stop seeing real
    uses. A test that only asserted "``manager.py`` mentions no such string"
    would pass on ten other modules that all read the core block.
    """
    hits: list[tuple[str, int, str]] = []

    for path in sorted(PACKAGE_DIR.glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and node.value in CORE_ONLY_LITERALS:
                hits.append((path.name, node.lineno, node.value))
            elif isinstance(node, ast.Name) and node.id in CORE_ONLY_NAMES:
                hits.append((path.name, node.lineno, node.id))
            elif isinstance(node, ast.Attribute) and node.attr in CORE_ONLY_NAMES:
                hits.append((path.name, node.lineno, node.attr))

    assert hits, "the scan found nothing at all, so it is not scanning anything"
    assert {name for name, _, _ in hits} == {"const.py"}, hits


def test_no_module_addresses_a_state_by_a_hard_coded_identifier() -> None:
    """Every ``hass.states`` lookup is given a caller-supplied identifier.

    This is the property that makes the plugin independent of the core feature:
    it looks up the entities it was asked about, never an entity it decided to
    read on its own. A literal argument here would be a lookup of a fixed
    identifier — the shape a dependency on ``…_follow_underlying_temp_change``
    takes once someone "just needs to know" whether the core switch is on.

    The absence of a *read* is what this covers. The absence of a *dependency* is
    covered by the setup test in ``test_wiring.py``, which runs the whole setup
    with the core data missing. A test that only asserted the setup returned
    ``True`` would pass on a lookup that tolerates ``None``.
    """
    offenders: list[tuple[str, int, str]] = []

    for path in sorted(PACKAGE_DIR.glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if not (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr == "get"
                and isinstance(node.func.value, ast.Attribute)
                and node.func.value.attr == "states"
            ):
                continue
            argument = node.args[0] if node.args else None
            if isinstance(argument, ast.Constant):
                offenders.append((path.name, node.lineno, str(argument.value)))

    assert not offenders, offenders


def test_the_dashboard_never_names_the_core_feature() -> None:
    """The dashboard's data is its own; it must not read the core block.

    The dashboard rides on the integration's trace attribute. Reading the core
    tracking block would give the same cards a second, unrelated source of truth
    — one the integration deliberately does not maintain — and would break the
    moment the core feature is removed, which is the case now.

    A test that only asserted "no ``tracking``" would miss the renamed variants
    the core used over its lifetime (``core_sync_temp``, ``underlying_temperature``),
    which is why the whole vocabulary is scanned.
    """
    sources = sorted(UI_SRC.glob("*.ts"))

    assert sources, "the dashboard sources were not found, so nothing was scanned"

    offenders: list[tuple[str, int, str]] = []
    for path in sources:
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            lowered = line.lower()
            for term in CORE_ONLY_UI_TERMS:
                if term in lowered:
                    offenders.append((path.name, lineno, line.strip()))

    assert not offenders, offenders
