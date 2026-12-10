"""Capability 4 — the policy engine.

The policy is tested against a **fake thermostat** rather than a core instance:
what it consumes is the published runtime contract (facts read on demand, one
demand submitted per decision), and a fake states those facts explicitly. That
keeps the tests honest about what the plugin actually relies on, and lets each
rule of the spec be driven in isolation.

Two conventions are used throughout:

* the clock is injected — ``FakeThermostat.now`` is a field — so the post-off
  window is tested without sleeping;
* the debounce is never awaited — ``async_call_later`` is the stub of the suite,
  which records the delay and runs the callback when the test decides.
"""

from __future__ import annotations

import inspect
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Callable

import pytest
from vtherm_api import (
    ExternalCommandInfo,
    ExternalCommandKind,
    ExternalCommandSource,
    ExternalDemand,
    ExternalDemandResult,
    ExternalDemandStatus,
    UnderlyingCommandKind,
    UnderlyingCommandOutcome,
    UnderlyingCommandReport,
    UnderlyingObservation,
    UnderlyingObservationKind,
)

from custom_components.vtherm_follow_device_changes import factory, registry
from custom_components.vtherm_follow_device_changes.const import (
    ATTR_BUDGET,
    CONF_AMBIGUITY_STEP_RATIO,
    CONF_BUDGET_RESET_DELAY_SEC,
    CONF_CANDIDATE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_RESTART_CANDIDATE_ON_DUPLICATE,
    DEFAULT_OPTIONS,
    DEMAND_ORIGIN,
    DOMAIN,
    VERDICT_AMBIGUOUS,
    VERDICT_APPLIED,
    VERDICT_BUDGET_EXHAUSTED,
    VERDICT_DISABLED,
    VERDICT_DROPPED,
    VERDICT_ECHO,
    VERDICT_IGNORED,
    VERDICT_NOT_ACCEPTING,
    VERDICT_NOT_ALIGNED,
    VERDICT_OUT_OF_BOUNDS,
    VERDICT_SETTLING,
)
from custom_components.vtherm_follow_device_changes.manager import FollowManager

MANAGER_SOURCE = (
    Path(__file__).resolve().parents[1]
    / "custom_components"
    / "vtherm_follow_device_changes"
    / "manager.py"
)


# ---------------------------------------------------------------------------
# The thermostat the policy sees
# ---------------------------------------------------------------------------


class FakeThermostat:
    """The published runtime surface the policy reads, with explicit facts.

    Every attribute is a plain field so a test states the situation it wants
    instead of arranging a core instance to produce it.
    """

    def __init__(self, unique_id: str = "vtherm-uid-1") -> None:
        self.unique_id = unique_id
        self.name = "Thermostat"
        self.entity_id = "climate.thermostat"
        self.entry_infos: dict[str, Any] = {
            "thermostat_type": "thermostat_over_climate"
        }
        self.vtherm_hvac_mode: str | None = "heat"
        self.requested_hvac_mode: str | None = "heat"
        self.vtherm_hvac_modes: list[str] = ["heat", "cool", "off", "auto"]
        self.intention_revision = 1
        self.target_temperature_step = 0.5
        self.accepts_external_demands = True
        self.underlying_diagnostics: tuple[Any, ...] = ()
        self.now = datetime(2026, 12, 3, 12, 0, 0, tzinfo=UTC)

        #: Every demand the policy submitted, in order.
        self.demands: list[ExternalDemand] = []
        #: Answers handed back, consumed in order; the last one repeats.
        self.answers: list[ExternalDemandResult] = []
        self.raise_on_demand: BaseException | None = None
        #: Holds taken and released, as ``(origin, seconds)`` and tokens.
        self.holds: list[tuple[str, float]] = []
        self.released: list[str] = []
        self.hold_raises = False
        self._hold_counter = 0
        #: How many times the policy asked the thermostat to republish its state.
        self.state_refresh_requests = 0

    # -- facts -------------------------------------------------------------

    def __str__(self) -> str:  # pragma: no cover - logging convenience only
        return f"FakeThermostat({self.unique_id})"

    # -- demand ------------------------------------------------------------

    async def async_request_external_demand(
        self, demand: ExternalDemand
    ) -> ExternalDemandResult:
        """Record the demand and answer with the next scripted result."""
        self.demands.append(demand)
        if self.raise_on_demand is not None:
            raise self.raise_on_demand
        if not self.answers:
            return ExternalDemandResult(
                status=ExternalDemandStatus.APPLIED,
                reason="applied",
                adopted_hvac_mode=demand.hvac_mode,
                adopted_target_temperature=demand.target_temperature,
                intention_revision=self.intention_revision + 1,
                demand_id="demand-1",
            )
        return self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]

    # -- preset expiration hold -------------------------------------------

    async def async_hold_preset_expiration(
        self, origin: str, max_hold_sec: float
    ) -> str:
        """Record the request and return a distinct token."""
        if self.hold_raises:
            raise RuntimeError("hold refused")
        self.holds.append((origin, max_hold_sec))
        self._hold_counter += 1
        return f"token-{self._hold_counter}"

    async def async_release_preset_expiration(self, token: str) -> None:
        """Record the release; releasing twice is harmless."""
        self.released.append(token)

    async def async_request_state_refresh(self) -> None:
        """Record that the policy asked for a republish of the thermostat state."""
        self.state_refresh_requests += 1


class Underlying:
    """One equipment fact, as ``UnderlyingDiagnosticState`` would state it."""

    def __init__(self, entity_id: str, observed_hvac_mode: str | None = "heat") -> None:
        self.entity_id = entity_id
        self.observed_hvac_mode = observed_hvac_mode


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def _reset_vtherm_api() -> Any:
    """Give each test a fresh shared registry.

    ``VThermAPI`` keeps its instance on a class attribute, so the registry would
    otherwise outlive a test and make a registration assertion depend on the
    order the tests ran in.
    """
    from vtherm_api import VThermAPI

    yield
    VThermAPI._hass = None  # pylint: disable=protected-access


def _observation(
    *,
    kind: UnderlyingObservationKind = UnderlyingObservationKind.TARGET_TEMPERATURE,
    new_value: Any = 20.0,
    old_value: Any = 19.0,
    equipment: str = "climate.device",
    hvac_mode: str | None = "heat",
    target: float | None = None,
    step: float | None = 0.5,
    minimum: float | None = 7.0,
    maximum: float | None = 35.0,
    last_sent: float | None = None,
    last_off: datetime | None = None,
    initialized: bool = True,
    revision: int = 1,
) -> UnderlyingObservation:
    """Build one observation of the contract, with the defaults of a real report."""
    return UnderlyingObservation(
        climate_entity_id=equipment,
        kind=kind,
        old_value=old_value,
        new_value=new_value,
        observed_hvac_mode=hvac_mode,
        observed_target_temperature=(
            target
            if target is not None
            else (
                new_value
                if kind is UnderlyingObservationKind.TARGET_TEMPERATURE
                else None
            )
        ),
        target_temperature_step=step,
        min_temp=minimum,
        max_temp=maximum,
        last_sent_temperature=last_sent,
        last_off_sent_at=last_off,
        is_initialized=initialized,
        intention_revision=revision,
        monotonic=0.0,
    )


class FakeSwitch:
    """The only thing the policy reads from its switch: whether it is on."""

    def __init__(self, is_on: bool = True) -> None:
        self.is_on = is_on


def _publish_switch(hass: Any, vtherm_uid: str, is_on: bool = True) -> FakeSwitch:
    """Publish a live switch for a thermostat, as the switch platform would.

    The policy reads its gate from the published entities rather than from a
    cached field, so a policy without a switch is inactive by construction. A test
    that expects it to act therefore has to publish one.
    """
    switch = FakeSwitch(is_on)
    hass.data.setdefault(DOMAIN, {}).setdefault(registry.DATA_ENTITIES, {})[
        vtherm_uid
    ] = switch
    return switch


def _build_manager(
    hass: Any, thermostat: FakeThermostat, *, switch_on: bool = True
) -> tuple[FollowManager, FakeThermostat]:
    """Create an attached policy for a thermostat, with its switch published."""
    from vtherm_api import VThermAPI

    VThermAPI.get_vtherm_api(hass)
    _publish_switch(hass, thermostat.unique_id, switch_on)
    manager = FollowManager(thermostat, hass)
    manager.post_init({})
    registry.register_manager(hass, thermostat.unique_id, manager)
    return manager, thermostat


@pytest.fixture
def policy(hass: Any) -> Any:
    """A policy over a thermostat whose switch is on and whose values are default."""

    def _build(
        values: dict[str, Any] | None = None,
        unique_id: str = "vtherm-uid-1",
    ) -> tuple[FollowManager, FakeThermostat]:
        from custom_components.vtherm_follow_device_changes import config_store
        from custom_components.vtherm_follow_device_changes.const import DEFAULT_OPTIONS

        data = config_store.build_entry_data(
            {**DEFAULT_OPTIONS, **(values or {})}, unique_id
        )
        entry = hass.config_entries.async_add(
            type(
                "Entry",
                (),
                {
                    "domain": DOMAIN,
                    "unique_id": f"{config_store.DEDICATED_UNIQUE_ID_PREFIX}{unique_id}",
                    "data": data,
                    "options": {},
                    "title": "Thermostat",
                    "entry_id": None,
                },
            )()
        )
        del entry

        thermostat = FakeThermostat(unique_id)
        manager, _ = _build_manager(hass, thermostat)
        manager._refresh_values()  # pylint: disable=protected-access
        return manager, thermostat

    return _build


def _scheduled(hass: Any) -> list[dict[str, Any]]:
    """Return the scheduled callbacks recorded by the suite's ``async_call_later``."""
    return list(hass.data.get("__scheduled__", []))


async def _fire(hass: Any) -> None:
    """Run every pending scheduled callback, then drain the created tasks.

    The drain happens first so the debounce has acquired its hold before the
    deadline fires, which is the order a real instance produces.
    """
    await hass.async_drain()
    for record in list(hass.data.get("__scheduled__", [])):
        if record["cancelled"]:
            hass.data["__scheduled__"].remove(record)
            continue
        hass.data["__scheduled__"].remove(record)
        result = record["action"](None)
        if hasattr(result, "__await__"):
            await result
    await hass.async_drain()


# ---------------------------------------------------------------------------
# 4.1 — factory and manager lifecycle
# ---------------------------------------------------------------------------


def test_factory_registers_once_across_a_reload(hass: Any) -> None:
    """Registering twice must not replace the factory already in the registry."""
    from vtherm_api import VThermAPI

    factory.register_factory(hass)
    first = VThermAPI.get_vtherm_api(hass).get_feature_manager(factory.MANAGER_NAME)
    assert first is not None, "the factory was not registered"

    factory.unregister_factory(hass)
    factory.register_factory(hass)
    second = VThermAPI.get_vtherm_api(hass).get_feature_manager(factory.MANAGER_NAME)

    assert second is not None
    assert second is not first, "an unload must let the reload register a new factory"

    factory.register_factory(hass)
    third = VThermAPI.get_vtherm_api(hass).get_feature_manager(factory.MANAGER_NAME)
    assert third is second, "a second registration overwrote the registered factory"


def test_only_a_thermostat_over_a_climate_is_supported(hass: Any) -> None:
    """A valve- or switch-driven thermostat gets no policy."""
    factory.register_factory(hass)
    registered = factory.FollowManagerFactory(hass)

    over_climate = FakeThermostat("uid-climate")
    assert registered.supports(over_climate) is True

    over_switch = FakeThermostat("uid-switch")
    over_switch.entry_infos = {"thermostat_type": "thermostat_over_switch"}
    assert registered.supports(over_switch) is False

    over_valve = FakeThermostat("uid-valve")
    over_valve.entry_infos = {"thermostat_type": "thermostat_over_valve"}
    assert registered.supports(over_valve) is False


def test_valve_regulation_is_still_supported(hass: Any) -> None:
    """Valve regulation is a mode of an over-climate thermostat, not another type."""
    registered = factory.FollowManagerFactory(hass)
    thermostat = FakeThermostat("uid-climate")
    thermostat.has_valve_regulation = True
    assert registered.supports(thermostat) is True


def test_created_manager_is_attached_to_the_thermostat(hass: Any) -> None:
    """``create`` returns a configured policy bound to its thermostat."""
    created = factory.FollowManagerFactory(hass).create(FakeThermostat("uid-1"))
    created.post_init({})

    assert created.is_configured is True
    assert created.name == factory.MANAGER_NAME


# ---------------------------------------------------------------------------
# 4.2 — observation intake
# ---------------------------------------------------------------------------


async def test_a_first_usable_state_is_not_a_change(policy: Any) -> None:
    """The state completing the initialization is ignored, and nothing is armed."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(_observation(initialized=False))

    assert manager.pending is None
    assert thermostat.demands == []
    assert manager.last_decision["verdict"] == VERDICT_IGNORED


async def test_a_restored_state_is_not_a_change(policy: Any) -> None:
    """A report with no previous usable value is a restore, not a transition."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(_observation(old_value=None))

    assert manager.pending is None
    assert thermostat.demands == []


async def test_an_unavailable_state_is_not_a_change(policy: Any) -> None:
    """An unavailability report must not become a candidate."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.AVAILABILITY,
            new_value="unavailable",
            old_value="heat",
        )
    )

    assert manager.pending is None
    assert thermostat.demands == []


async def test_a_disappearance_discards_the_pending_candidate(policy: Any) -> None:
    """The value a vanished equipment reported can no longer be confirmed."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    assert manager.pending is not None, "the candidate was not armed"

    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.REMOVED,
            new_value=None,
            old_value=21.0,
        )
    )

    assert manager.pending is None, "the pending decision survived the disappearance"
    await _fire(hass_of(thermostat, manager))
    assert thermostat.demands == [], "a command was sent for a vanished equipment"


async def test_a_real_transition_is_evaluated(policy: Any) -> None:
    """A delivered change between two usable states becomes a candidate."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    assert manager.pending is not None
    assert manager.pending.value == 21.0
    assert thermostat.demands == []


def hass_of(thermostat: Any, manager: FollowManager) -> Any:
    """Return the hass of the policy, for the rare call that needs it."""
    del thermostat
    return manager.hass


# ---------------------------------------------------------------------------
# 4.3 — echo and ambiguity
# ---------------------------------------------------------------------------


async def test_an_equal_setpoint_is_an_echo(policy: Any) -> None:
    """The value the thermostat last sent is reported back by the device."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(
        _observation(new_value=21.0, last_sent=21.0)
    )

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_ECHO
    assert thermostat.demands == []


async def test_half_a_step_is_ambiguous(policy: Any) -> None:
    """A setpoint inside the configured tolerance of the last sent one is ignored."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(
        _observation(new_value=21.5, last_sent=21.0, step=0.5)
    )

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_AMBIGUOUS
    assert thermostat.demands == []


async def test_a_ratio_of_zero_keeps_only_the_exact_echo(policy: Any) -> None:
    """With no tolerance, a distinct setpoint inside one step is a candidate."""
    manager, thermostat = policy({CONF_AMBIGUITY_STEP_RATIO: 0})
    await manager.async_on_underlying_observed(
        _observation(new_value=21.4, last_sent=21.0, step=0.5)
    )

    assert manager.pending is not None
    assert manager.pending.value == pytest.approx(21.4)


async def test_the_thermostat_step_is_the_fallback(policy: Any) -> None:
    """An equipment publishing no step falls back to the thermostat's step."""
    manager, thermostat = policy()
    thermostat.target_temperature_step = 1.0
    await manager.async_on_underlying_observed(
        _observation(new_value=22.0, last_sent=21.0, step=None)
    )

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_AMBIGUOUS


async def test_a_first_report_without_reference_is_admissible(policy: Any) -> None:
    """With no last sent value, a distinct setpoint is a candidate."""
    manager, _ = policy()
    await manager.async_on_underlying_observed(
        _observation(new_value=23.0, last_sent=None)
    )

    assert manager.pending is not None
    assert manager.pending.value == 23.0


# ---------------------------------------------------------------------------
# 4.4 — candidate validation
# ---------------------------------------------------------------------------


async def test_a_non_finite_setpoint_is_refused(policy: Any) -> None:
    """A non-numeric report is refused and arms nothing."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(
        _observation(new_value="hot", target=None)
    )

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_OUT_OF_BOUNDS
    assert thermostat.demands == []


async def test_a_setpoint_outside_the_bounds_is_refused(policy: Any) -> None:
    """A value outside the thermostat bounds is refused."""
    manager, _ = policy()
    await manager.async_on_underlying_observed(
        _observation(new_value=45.0, target=45.0, minimum=7.0, maximum=35.0)
    )

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_OUT_OF_BOUNDS


async def test_a_refusal_leaves_the_pending_candidate_untouched(policy: Any) -> None:
    """A refused report must not cancel the candidate already waiting."""
    manager, _ = policy()
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    pending = manager.pending
    assert pending is not None

    await manager.async_on_underlying_observed(
        _observation(new_value=999.0, target=999.0)
    )

    assert (
        manager.pending is pending
    ), "a refused report disturbed the pending candidate"


# ---------------------------------------------------------------------------
# 4.5 — post-off window
# ---------------------------------------------------------------------------


async def test_a_setpoint_reported_after_off_is_ignored(policy: Any) -> None:
    """The device moving its own setpoint right after an OFF is not a gesture."""
    manager, thermostat = policy({CONF_OFF_SETTLE_DELAY_SEC: 15})
    asked_at = thermostat.now - timedelta(seconds=5)
    await manager.async_on_underlying_observed(
        _observation(new_value=18.0, last_off=asked_at)
    )

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_SETTLING


async def test_a_setpoint_after_the_window_is_followed(policy: Any) -> None:
    """Once the window has elapsed, a distinct setpoint becomes a candidate."""
    manager, thermostat = policy({CONF_OFF_SETTLE_DELAY_SEC: 15})
    asked_at = thermostat.now - timedelta(seconds=30)
    await manager.async_on_underlying_observed(
        _observation(new_value=18.0, last_off=asked_at)
    )

    assert manager.pending is not None


async def test_a_zero_delay_disables_the_window(policy: Any) -> None:
    """A configured delay of zero means the window does not exist."""
    manager, thermostat = policy({CONF_OFF_SETTLE_DELAY_SEC: 0})
    asked_at = thermostat.now - timedelta(seconds=1)
    await manager.async_on_underlying_observed(
        _observation(new_value=18.0, last_off=asked_at)
    )

    assert manager.pending is not None


async def test_an_off_thermostat_does_not_block_a_setpoint(policy: Any) -> None:
    """Being off is not the window: only a recent OFF command is."""
    manager, thermostat = policy({CONF_OFF_SETTLE_DELAY_SEC: 15})
    thermostat.vtherm_hvac_mode = "off"
    thermostat.requested_hvac_mode = "off"
    await manager.async_on_underlying_observed(
        _observation(new_value=18.0, hvac_mode="off", last_off=None)
    )

    assert manager.pending is not None, "an off thermostat wrongly blocked the setpoint"


# ---------------------------------------------------------------------------
# 4.6 — debounce
# ---------------------------------------------------------------------------


async def test_a_candidate_is_applied_after_the_delay(policy: Any) -> None:
    """The deadline is the configured delay, and applying it submits a demand."""
    manager, thermostat = policy({CONF_CANDIDATE_DELAY_SEC: 7})
    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    scheduled = _scheduled(manager.hass)
    assert [record["delay"] for record in scheduled if not record["cancelled"]] == [7.0]

    await _fire(manager.hass)

    assert len(thermostat.demands) == 1
    demand = thermostat.demands[0]
    assert demand.target_temperature == 21.0
    assert demand.as_manual_gesture is True
    assert demand.echo_of_device_state is True
    assert demand.expected_revision == 1
    assert demand.origin == DEMAND_ORIGIN
    assert manager.last_decision["verdict"] == VERDICT_APPLIED


async def test_a_repeated_identical_report_does_not_restart_the_delay(
    policy: Any,
) -> None:
    """The device repeating itself must not postpone the decision forever."""
    manager, _ = policy({CONF_CANDIDATE_DELAY_SEC: 5})
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    armed = [record for record in _scheduled(manager.hass) if not record["cancelled"]]
    assert len(armed) == 1

    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    still_armed = [
        record for record in _scheduled(manager.hass) if not record["cancelled"]
    ]
    assert still_armed == armed, "the identical report restarted the deadline"


async def test_a_different_value_replaces_the_candidate(policy: Any) -> None:
    """A new setpoint replaces the pending one and restarts the delay."""
    manager, thermostat = policy({CONF_CANDIDATE_DELAY_SEC: 5})
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await manager.async_on_underlying_observed(_observation(new_value=22.0))

    assert manager.pending is not None
    assert manager.pending.value == 22.0

    await _fire(manager.hass)

    assert [demand.target_temperature for demand in thermostat.demands] == [22.0]


async def test_a_moved_intention_drops_the_candidate(policy: Any) -> None:
    """A candidate the user made obsolete is never applied."""
    manager, thermostat = policy({CONF_CANDIDATE_DELAY_SEC: 5})
    await manager.async_on_underlying_observed(_observation(new_value=21.0, revision=1))

    thermostat.intention_revision = 2
    await _fire(manager.hass)

    assert thermostat.demands == []
    assert manager.last_decision["verdict"] == VERDICT_DROPPED


async def test_the_duplicate_restart_is_configurable(policy: Any) -> None:
    """When configured, an identical report restarts the deadline."""
    manager, _ = policy(
        {CONF_CANDIDATE_DELAY_SEC: 5, CONF_RESTART_CANDIDATE_ON_DUPLICATE: True}
    )
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    first = manager.pending
    assert first is not None

    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    armed = [record for record in _scheduled(manager.hass) if not record["cancelled"]]
    assert len(armed) == 1, "the previous timer was not replaced"
    assert manager.pending is not first


# ---------------------------------------------------------------------------
# 4.7 — timed-preset hold around the debounce
# ---------------------------------------------------------------------------


async def test_the_hold_is_taken_while_the_candidate_waits(policy: Any) -> None:
    """The expiration is suspended for the duration of the debounce."""
    manager, thermostat = policy({CONF_CANDIDATE_DELAY_SEC: 9})
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await manager.hass.async_drain()

    assert thermostat.holds == [(DEMAND_ORIGIN, 9.0)]
    assert manager.pending is not None and manager.pending.hold_token is not None


async def test_the_hold_is_released_when_the_candidate_is_applied(policy: Any) -> None:
    """A decided candidate releases the suspension it took."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await manager.hass.async_drain()
    token = manager.pending.hold_token

    await _fire(manager.hass)

    assert token in thermostat.released


async def test_the_hold_is_released_when_the_candidate_is_dropped(policy: Any) -> None:
    """A discarded candidate cannot leave an expiration suspended."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await manager.hass.async_drain()
    token = manager.pending.hold_token

    await manager.async_on_underlying_observed(
        _observation(kind=UnderlyingObservationKind.REMOVED, new_value=None)
    )
    await manager.hass.async_drain()

    assert token in thermostat.released


async def test_the_hold_is_released_when_the_candidate_is_replaced(policy: Any) -> None:
    """Replacing the candidate releases the hold of the previous one."""
    manager, thermostat = policy()
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await manager.hass.async_drain()
    token = manager.pending.hold_token

    await manager.async_on_underlying_observed(_observation(new_value=22.0))
    await manager.hass.async_drain()

    assert token in thermostat.released


async def test_the_debounce_proceeds_without_an_available_hold(policy: Any) -> None:
    """A refused hold is not a blocker: the candidate is still applied."""
    manager, thermostat = policy()
    thermostat.hold_raises = True
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await manager.hass.async_drain()

    assert manager.pending is not None and manager.pending.hold_token is None

    await _fire(manager.hass)
    assert len(thermostat.demands) == 1


# ---------------------------------------------------------------------------
# 4.8 — HVAC mode adoption
# ---------------------------------------------------------------------------


async def test_a_mode_offered_by_the_thermostat_is_adopted(policy: Any) -> None:
    """A real transition towards an offered mode becomes the requested mode."""
    manager, thermostat = policy()
    thermostat.underlying_diagnostics = (Underlying("climate.device"),)
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE,
            new_value="cool",
            old_value="heat",
        )
    )

    assert len(thermostat.demands) == 1
    assert thermostat.demands[0].hvac_mode == "cool"
    assert manager.last_decision["verdict"] == VERDICT_APPLIED


async def test_a_mode_forced_by_a_protection_is_an_echo(policy: Any) -> None:
    """A mode equal to the effective one must not overwrite the requested one."""
    manager, thermostat = policy()
    thermostat.vtherm_hvac_mode = "off"
    thermostat.requested_hvac_mode = "heat"
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE, new_value="off", old_value="heat"
        )
    )

    assert thermostat.demands == []
    assert thermostat.requested_hvac_mode == "heat"
    assert manager.last_decision["verdict"] == VERDICT_ECHO


@pytest.mark.parametrize(
    ("requested_mode", "window_state", "auto_state"),
    [("off", "on", "off"), ("heat", "on", "off"), ("off", "off", "on")],
)
async def test_active_window_off_discards_a_device_start(
    policy: Any, requested_mode: str, window_state: str, auto_state: str
) -> None:
    """An external restart must leave the previous request untouched."""
    manager, thermostat = policy()
    thermostat.vtherm_hvac_mode = "off"
    thermostat.requested_hvac_mode = requested_mode
    manager.hass.states.set(
        thermostat.entity_id,
        "off",
        window_manager={
            "window_action": "window_turn_off",
            "window_state": window_state,
            "window_auto_state": auto_state,
            "is_window_bypass": False,
        },
    )

    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE,
            new_value="cool",
            old_value="off",
            target=23,
        )
    )
    await manager.hass.async_drain()

    assert not thermostat.demands
    assert thermostat.requested_hvac_mode == requested_mode
    assert manager.pending is None
    assert manager.last_decision["reason"] == "window_turn_off_active"


@pytest.mark.parametrize(
    ("window_state", "bypass", "action"),
    [
        ("off", False, "window_turn_off"),
        ("on", True, "window_turn_off"),
        ("on", False, "window_eco_temp"),
    ],
)
async def test_device_start_is_followed_without_an_effective_window_off(
    policy: Any, window_state: str, bypass: bool, action: str
) -> None:
    """Closing the window, using a bypass or selecting Eco permits normal follow."""
    manager, thermostat = policy()
    thermostat.vtherm_hvac_mode = "off"
    thermostat.requested_hvac_mode = "off"
    manager.hass.states.set(
        thermostat.entity_id,
        "off",
        window_manager={
            "window_action": action,
            "window_state": window_state,
            "is_window_bypass": bypass,
        },
    )

    await manager.async_on_underlying_observed(
        _observation(kind=UnderlyingObservationKind.HVAC_MODE, new_value="cool", old_value="off")
    )

    assert [demand.hvac_mode for demand in thermostat.demands] == ["cool"]


async def test_manual_off_is_still_followed(policy: Any) -> None:
    """A device switched off while cooling still requests off in VTherm."""
    manager, thermostat = policy()
    thermostat.vtherm_hvac_mode = "cool"
    thermostat.requested_hvac_mode = "cool"
    await manager.async_on_underlying_observed(
        _observation(kind=UnderlyingObservationKind.HVAC_MODE, new_value="off", old_value="cool")
    )

    assert [demand.hvac_mode for demand in thermostat.demands] == ["off"]


async def test_a_mode_not_offered_is_ignored(policy: Any) -> None:
    """A mode the thermostat does not offer creates no intention."""
    manager, thermostat = policy()
    thermostat.vtherm_hvac_modes = ["heat", "off"]
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE, new_value="cool", old_value="heat"
        )
    )

    assert thermostat.demands == []
    assert manager.last_decision["verdict"] == VERDICT_NOT_ALIGNED


async def test_a_misaligned_equipment_blocks_the_mode(policy: Any) -> None:
    """One equipment out of line is enough to refuse the mode."""
    manager, thermostat = policy()
    thermostat.underlying_diagnostics = (
        Underlying("climate.device"),
        Underlying("climate.other", observed_hvac_mode="cool"),
    )
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE,
            new_value="cool",
            old_value="heat",
            equipment="climate.device",
        )
    )

    assert thermostat.demands == []
    assert manager.last_decision["reason"] == "equipment_not_aligned"


async def test_a_single_equipment_needs_no_alignment(policy: Any) -> None:
    """With one equipment the alignment check is skipped."""
    manager, thermostat = policy()
    thermostat.underlying_diagnostics = (Underlying("climate.device"),)
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE, new_value="cool", old_value="heat"
        )
    )

    assert len(thermostat.demands) == 1


async def test_a_mode_adoption_cancels_a_pending_setpoint(policy: Any) -> None:
    """The setpoint of the previous mode is meaningless once the mode changes."""
    manager, thermostat = policy()
    thermostat.underlying_diagnostics = (Underlying("climate.device"),)
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    assert manager.pending is not None

    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE,
            new_value="cool",
            old_value="heat",
            target=None,
        )
    )

    assert manager.pending is None, "the pending setpoint survived the mode change"


# ---------------------------------------------------------------------------
# 4.9 — mixed report ordering
# ---------------------------------------------------------------------------


async def test_a_mixed_report_applies_its_mode_before_its_setpoint(policy: Any) -> None:
    """The mode is evaluated first, then the setpoint of the same report."""
    manager, thermostat = policy()
    thermostat.underlying_diagnostics = (Underlying("climate.device"),)
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE,
            new_value="cool",
            old_value="heat",
            target=21.0,
        )
    )

    assert len(thermostat.demands) == 1
    assert thermostat.demands[0].hvac_mode == "cool"
    assert manager.pending is not None and manager.pending.value == 21.0


async def test_a_refused_mode_does_not_block_the_setpoint(policy: Any) -> None:
    """A mode the thermostat does not offer leaves the setpoint evaluated."""
    manager, thermostat = policy()
    thermostat.vtherm_hvac_modes = ["heat", "off"]
    await manager.async_on_underlying_observed(
        _observation(
            kind=UnderlyingObservationKind.HVAC_MODE,
            new_value="cool",
            old_value="heat",
            target=21.0,
        )
    )

    assert thermostat.demands == []
    assert manager.pending is not None and manager.pending.value == 21.0


# ---------------------------------------------------------------------------
# 4.10 — after-send budget
# ---------------------------------------------------------------------------


def _report(
    *,
    origin: str = DEMAND_ORIGIN,
    outcome: UnderlyingCommandOutcome = UnderlyingCommandOutcome.SENT,
    equipment: str = "climate.device",
    demand_id: str | None = "demand-1",
) -> UnderlyingCommandReport:
    """Build one command report of the contract.

    ``demand_id`` defaults to one demand: two reports built without overriding it
    describe two commands of the same demand, so they are charged to one unit.
    Pass a distinct identifier to describe another demand.
    """
    return UnderlyingCommandReport(
        climate_entity_id=equipment,
        kind=UnderlyingCommandKind.TARGET_TEMPERATURE,
        hvac_mode="heat",
        target_temperature=21.0,
        origin=origin,
        outcome=outcome,
        is_deferred=False,
        demand_id=demand_id,
        monotonic=0.0,
    )


async def test_a_budget_of_one_bounds_the_induced_commands(policy: Any) -> None:
    """Once the budget is consumed, a further admissible change is not induced."""
    manager, thermostat = policy({CONF_MAX_INDUCED_COMMANDS: 1})
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await _fire(manager.hass)
    assert len(thermostat.demands) == 1

    await manager.async_on_underlying_command_sent(_report())
    assert manager.budget.consumed == 1

    await manager.async_on_underlying_observed(_observation(new_value=22.0))

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_BUDGET_EXHAUSTED


async def test_a_budget_of_zero_suspends_the_induced_commands(policy: Any) -> None:
    """A budget of zero is a legitimate setting, not a missing value."""
    manager, thermostat = policy({CONF_MAX_INDUCED_COMMANDS: 0})
    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_BUDGET_EXHAUSTED
    assert thermostat.demands == []


async def test_an_unsent_command_consumes_nothing(policy: Any) -> None:
    """Only a command that really left costs one unit."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 3})
    for outcome in (
        UnderlyingCommandOutcome.ALREADY_IN_PLACE,
        UnderlyingCommandOutcome.BLOCKED,
        UnderlyingCommandOutcome.SHED,
        UnderlyingCommandOutcome.FAILED,
    ):
        await manager.async_on_underlying_command_sent(_report(outcome=outcome))

    assert manager.budget.consumed == 0


async def test_an_ordinary_command_is_not_counted(policy: Any) -> None:
    """A command of the thermostat produces no report with this policy's origin."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 3})
    await manager.async_on_underlying_command_sent(_report(origin=""))

    assert manager.budget.consumed == 0


async def test_a_user_command_is_not_blocked_by_an_exhausted_budget(
    policy: Any,
) -> None:
    """An exhausted budget only stops what the *policy* induces."""
    manager, thermostat = policy({CONF_MAX_INDUCED_COMMANDS: 1})
    await manager.async_on_underlying_command_sent(_report())
    assert manager.budget.exhausted is True

    # A user gesture rearms the policy: the next change is admissible again.
    await manager.async_on_external_command(
        ExternalCommandInfo(
            kind=ExternalCommandKind.TEMPERATURE,
            source=ExternalCommandSource.USER,
            origin=None,
            intention_revision=2,
            monotonic=0.0,
        )
    )

    assert manager.budget.consumed == 0
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    assert manager.pending is not None


async def test_the_ceiling_reason_is_reported(policy: Any) -> None:
    """The trace says the budget stopped the policy, not that nothing happened."""
    manager, thermostat = policy({CONF_MAX_INDUCED_COMMANDS: 1})
    await manager.async_on_underlying_command_sent(_report())

    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    assert manager.last_decision["reason"] == manager.budget.reason
    assert thermostat.demands == []


# ---------------------------------------------------------------------------
# 4.11 — intention rearming
# ---------------------------------------------------------------------------


async def test_a_user_command_discards_pending_and_restores_the_budget(
    policy: Any,
) -> None:
    """A gesture on the thermostat forgets what the policy was about to do."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 2})
    await manager.async_on_underlying_command_sent(_report())
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    assert manager.pending is not None

    await manager.async_on_external_command(
        ExternalCommandInfo(
            kind=ExternalCommandKind.HVAC_MODE,
            source=ExternalCommandSource.USER,
            origin=None,
            intention_revision=2,
            monotonic=0.0,
        )
    )

    assert manager.pending is None
    assert manager.budget.consumed == 0


async def test_an_internal_operation_does_not_rearm(policy: Any) -> None:
    """A valve recalibration must not grant a fresh budget."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 1})
    await manager.async_on_underlying_command_sent(_report())
    assert manager.budget.exhausted is True

    await manager.async_on_external_command(
        ExternalCommandInfo(
            kind=ExternalCommandKind.RECALIBRATION,
            source=ExternalCommandSource.INTERNAL,
            origin=None,
            intention_revision=2,
            monotonic=0.0,
        )
    )

    assert manager.budget.consumed == 1
    assert manager.budget.exhausted is True


async def test_a_plugin_demand_does_not_rearm(policy: Any) -> None:
    """Rearming on our own demand would remove the loop protection entirely."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 1})
    await manager.async_on_underlying_command_sent(_report())

    await manager.async_on_external_command(
        ExternalCommandInfo(
            kind=ExternalCommandKind.TEMPERATURE,
            source=ExternalCommandSource.USER,
            origin=DEMAND_ORIGIN,
            intention_revision=2,
            monotonic=0.0,
        )
    )

    assert manager.budget.consumed == 1


async def test_the_switch_does_not_restore_the_budget(policy: Any) -> None:
    """An off/on cycle is a pause, not a rearm."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 1})
    await manager.async_on_underlying_command_sent(_report())

    await manager.async_on_enabled_changed(False)
    await manager.async_on_enabled_changed(True)

    assert manager.budget.consumed == 1, "the switch restored the budget"


# ---------------------------------------------------------------------------
# 10.4 — the inactivity reset of the budget
# ---------------------------------------------------------------------------


def _arm_budget_reset(manager: FollowManager, delay: int = 300) -> dict[str, Any]:
    """Return the budget-reset timer the last induced command armed.

    The timer is identified by its delay, which is the configured period: the
    debounce timer of a pending candidate is the only other one, and the default
    period is far longer than the debounce ceiling.
    """
    armed = [r for r in _scheduled(manager.hass) if r["delay"] == delay]
    assert armed, "no budget-reset timer was armed"
    return armed[-1]


async def test_the_period_restores_the_budget(policy: Any) -> None:
    """A period without an induced command gives the budget back."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    assert manager.budget.exhausted is True

    timer = _arm_budget_reset(manager)
    timer["action"](None)

    assert manager.budget.consumed == 0
    assert manager.budget.exhausted is False
    assert manager.budget.counted_demands == set()


async def test_the_period_bounds_the_next_change_again(policy: Any) -> None:
    """The reset makes the next admissible change followable, not forever free."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    assert manager.pending is None, "an exhausted budget let a candidate through"

    await manager.async_on_underlying_command_sent(_report())  # reuse the timer
    _arm_budget_reset(manager)["action"](None)

    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    assert manager.pending is not None
    await _fire(manager.hass)
    assert len(thermostat.demands) >= 1


async def test_further_commands_postpone_the_period(policy: Any) -> None:
    """The window measures the time since the last induced command."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 5, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    first = _arm_budget_reset(manager)
    assert first["cancelled"] is False

    await manager.async_on_underlying_command_sent(_report(demand_id="demand-2"))

    assert first["cancelled"] is True, "the previous window was left armed"
    armed = [r for r in _scheduled(manager.hass) if r["delay"] == 300]
    live = [r for r in armed if not r["cancelled"]]
    assert len(live) == 1, f"expected exactly one armed window, got {len(live)}"


async def test_a_pending_decision_survives_the_reset(policy: Any) -> None:
    """The reset only ever touches the budget counters."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    assert manager.pending is not None
    before = manager.last_decision

    _arm_budget_reset(manager)["action"](None)

    assert manager.pending is not None, "the reset dropped the pending decision"
    assert manager.last_decision == before, "the reset recorded a verdict"
    assert thermostat.demands == [], "the reset sent a command"


async def test_a_user_gesture_cancels_the_armed_window(policy: Any) -> None:
    """A stale window firing inside the next period would cut it short."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 2, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    timer = _arm_budget_reset(manager)

    await manager.async_on_external_command(
        ExternalCommandInfo(
            kind=ExternalCommandKind.TEMPERATURE,
            source=ExternalCommandSource.USER,
            origin=None,
            intention_revision=2,
            monotonic=0.0,
        )
    )

    assert timer["cancelled"] is True, "the gesture left the window armed"
    assert manager.budget.consumed == 0

    # The next consumed budget is restored by a full period again.
    await manager.async_on_underlying_command_sent(_report())
    armed = [r for r in _scheduled(manager.hass) if r["delay"] == 300]
    live = [r for r in armed if not r["cancelled"]]
    assert len(live) == 1, "the next period was not armed from scratch"


async def test_a_zero_period_disables_the_reset(policy: Any) -> None:
    """Zero restores the core's behaviour: only a gesture gives the budget back."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 0})
    await manager.async_on_underlying_command_sent(_report())

    assert manager._budget_reset_cancel is None  # pylint: disable=protected-access
    assert [r for r in _scheduled(manager.hass) if r["delay"] == 0] == []
    assert manager.budget.consumed == 1


async def test_the_switch_off_does_not_postpone_the_period(policy: Any) -> None:
    """A suspended policy induces nothing, so time keeps running."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    timer = _arm_budget_reset(manager)
    assert manager.budget.consumed == 1

    await manager.async_on_enabled_changed(False)
    assert timer["cancelled"] is False, "turning the switch off stopped the window"
    assert manager.budget.consumed == 1

    await manager.async_on_enabled_changed(True)
    assert timer["cancelled"] is False, "turning the switch on restarted the window"

    timer["action"](None)
    assert manager.budget.consumed == 0


async def test_another_setting_change_does_not_restart_the_window(policy: Any) -> None:
    """Only a change of the period itself re-arms it."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    timer = _arm_budget_reset(manager)

    await manager.async_on_configuration_changed()

    assert timer["cancelled"] is False, "an unrelated setting restarted the window"


async def test_changing_the_period_rearms_the_window(policy: Any) -> None:
    """The armed window carries the delay it was armed with.

    The new value is written through the store, which is the only supported
    writer, so the test also proves the re-arm reads the configuration rather
    than a value a caller happened to keep in memory.
    """
    from custom_components.vtherm_follow_device_changes import config_store

    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    timer = _arm_budget_reset(manager, delay=300)

    entry = config_store.get_dedicated_entry(manager.hass, thermostat.unique_id)
    assert entry is not None, "the fixture did not create a dedicated entry"
    config_store.apply_values(manager.hass, entry, {CONF_BUDGET_RESET_DELAY_SEC: 60})
    await manager.async_on_configuration_changed()

    assert timer["cancelled"] is True, "the old window outlived the new period"
    armed = [r for r in _scheduled(manager.hass) if r["delay"] == 60]
    assert len([r for r in armed if not r["cancelled"]]) == 1


async def test_switching_to_a_zero_period_disarms_the_window(policy: Any) -> None:
    """A reset switched off must not keep the window it already armed."""
    from custom_components.vtherm_follow_device_changes import config_store

    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    timer = _arm_budget_reset(manager)

    entry = config_store.get_dedicated_entry(manager.hass, thermostat.unique_id)
    config_store.apply_values(manager.hass, entry, {CONF_BUDGET_RESET_DELAY_SEC: 0})
    await manager.async_on_configuration_changed()

    assert timer["cancelled"] is True, "the disabled reset kept a window armed"
    assert manager._budget_reset_cancel is None  # pylint: disable=protected-access
    assert manager.budget.consumed == 1


# ---------------------------------------------------------------------------
# 13.2 — the budget is republished on the paths that take no decision
# ---------------------------------------------------------------------------


async def test_the_inactivity_reset_republishes_the_budget(policy: Any) -> None:
    """The reset changes no decision, so it must nudge a republish itself."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 5, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    assert manager.budget.consumed == 1
    await manager.hass.async_drain()
    before = thermostat.state_refresh_requests

    _arm_budget_reset(manager)["action"](None)
    await manager.hass.async_drain()

    assert manager.budget.consumed == 0
    assert thermostat.state_refresh_requests == before + 1, (
        "the restored budget stays invisible until the next verdict"
    )


async def test_the_rearm_republishes_the_budget(policy: Any) -> None:
    """A gesture restores the budget without recording an entry of its own."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 0}
    )
    await manager.async_on_underlying_command_sent(_report())
    assert manager.budget.exhausted is True
    await manager.hass.async_drain()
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
    await manager.hass.async_drain()

    assert manager.budget.consumed == 0
    assert thermostat.state_refresh_requests >= before + 1


async def test_a_maximum_change_republishes_the_budget(policy: Any) -> None:
    """The maximum moves the published budget with no decision taken."""
    from custom_components.vtherm_follow_device_changes import config_store

    manager, thermostat = policy({CONF_MAX_INDUCED_COMMANDS: 3})
    await manager.hass.async_drain()
    before = thermostat.state_refresh_requests

    entry = config_store.get_dedicated_entry(manager.hass, thermostat.unique_id)
    config_store.apply_values(manager.hass, entry, {CONF_MAX_INDUCED_COMMANDS: 7})
    await manager.async_on_configuration_changed()
    await manager.hass.async_drain()

    assert manager.budget.maximum == 7
    assert thermostat.state_refresh_requests == before + 1


async def test_an_unchanged_maximum_costs_no_state_write(policy: Any) -> None:
    """A configuration change with no effect on the budget republishes nothing."""
    manager, thermostat = policy({CONF_MAX_INDUCED_COMMANDS: 3})
    await manager.hass.async_drain()
    before = thermostat.state_refresh_requests

    await manager.async_on_configuration_changed()
    await manager.hass.async_drain()

    assert thermostat.state_refresh_requests == before


async def test_unloading_the_policy_cancels_the_window(policy: Any) -> None:
    """A surviving timer would call into a manager the core has unloaded."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    timer = _arm_budget_reset(manager)

    manager.stop_listening()

    assert timer["cancelled"] is True
    assert manager._budget_reset_cancel is None  # pylint: disable=protected-access


async def test_an_unsent_command_does_not_arm_the_window(policy: Any) -> None:
    """Nothing was induced, so no period starts."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 3})
    await manager.async_on_underlying_command_sent(
        _report(outcome=UnderlyingCommandOutcome.BLOCKED)
    )

    assert [r for r in _scheduled(manager.hass) if r["delay"] == 300] == []
    assert manager.budget.consumed == 0


# ---------------------------------------------------------------------------
# 14.1 — the instant of the next restore, remembered for publication
# ---------------------------------------------------------------------------


async def test_arming_the_window_states_when_it_ends(policy: Any) -> None:
    """The published instant is the clock plus the period, not a duration."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())

    _arm_budget_reset(manager)
    assert manager.budget.restore_at == thermostat.now + timedelta(seconds=300)


async def test_a_further_command_moves_the_instant(policy: Any) -> None:
    """The window measures the time since the last induced command."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 5, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    first = manager.budget.restore_at
    assert first is not None

    thermostat.now += timedelta(seconds=60)
    await manager.async_on_underlying_command_sent(_report(demand_id="demand-2"))

    assert manager.budget.restore_at == first + timedelta(seconds=60)


async def test_restoring_and_firing_leave_no_instant(policy: Any) -> None:
    """A deadline that outlived its window would count down to nothing."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    timer = _arm_budget_reset(manager)
    assert manager.budget.restore_at is not None

    timer["action"](None)

    assert manager.budget.restore_at is None


async def test_a_cancelled_window_leaves_no_instant(policy: Any) -> None:
    """The gesture restores the budget, so nothing is counted down to."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 2, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())
    _arm_budget_reset(manager)
    assert manager.budget.restore_at is not None

    await manager.async_on_external_command(
        ExternalCommandInfo(
            kind=ExternalCommandKind.TEMPERATURE,
            source=ExternalCommandSource.USER,
            origin=None,
            intention_revision=2,
            monotonic=0.0,
        )
    )

    assert manager.budget.restore_at is None


async def test_a_zero_period_states_no_instant(policy: Any) -> None:
    """No window is armed, so there is nothing to wait for."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 0})
    await manager.async_on_underlying_command_sent(_report())

    assert manager.budget.consumed == 1
    assert manager.budget.restore_at is None


async def test_a_naive_clock_withholds_the_instant(policy: Any) -> None:
    """A naive ISO string would be read as local time by every browser."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    thermostat.now = datetime(2026, 12, 3, 12, 0, 0)  # noqa: DTZ001 — the point

    await manager.async_on_underlying_command_sent(_report())

    assert _arm_budget_reset(manager)
    assert manager.budget.restore_at is None


async def test_an_unusable_clock_withholds_the_instant(policy: Any) -> None:
    """A thermostat publishing no clock cannot state a deadline either."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    thermostat.now = None

    await manager.async_on_underlying_command_sent(_report())

    assert _arm_budget_reset(manager)
    assert manager.budget.restore_at is None


async def test_the_published_budget_states_the_instant_as_iso(policy: Any) -> None:
    """The attribute carries an ISO instant, and ``null`` while nothing is armed."""
    manager, thermostat = policy(
        {CONF_MAX_INDUCED_COMMANDS: 3, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    published = attributes[ATTR_BUDGET]
    assert published["restore_at"] == (
        thermostat.now + timedelta(seconds=300)
    ).isoformat()
    assert "restore_at" in published


async def test_no_armed_window_publishes_a_null_instant(policy: Any) -> None:
    """``None``, never a zero a reader would take for "already expired"."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 3})
    await manager.hass.async_drain()

    attributes: dict[str, Any] = {}
    manager.add_custom_attributes(attributes)

    assert attributes[ATTR_BUDGET]["restore_at"] is None


async def test_a_budget_of_ten_allows_ten_commands(policy: Any) -> None:
    """The default budget is ten, and the eleventh is the one that is refused."""
    manager, _ = policy()
    assert manager.budget.maximum == DEFAULT_OPTIONS[CONF_MAX_INDUCED_COMMANDS] == 10

    for _ in range(10):
        await manager.async_on_underlying_command_sent(
            _report(demand_id=f"demand-{_}")
        )

    assert manager.budget.exhausted is True
    assert manager.budget.consumed == 10


# ---------------------------------------------------------------------------
# 4.12 — failure containment
# ---------------------------------------------------------------------------


async def test_a_failing_evaluation_is_contained(policy: Any) -> None:
    """An exception in the policy is logged and never escapes to the thermostat."""
    manager, thermostat = policy()

    async def _boom(observation: UnderlyingObservation) -> None:
        raise RuntimeError("boom")

    manager._async_evaluate = _boom  # type: ignore[method-assign]  # pylint: disable=protected-access

    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    assert thermostat.demands == []


async def test_a_refusing_thermostat_is_contained(policy: Any) -> None:
    """A core that raises while applying a demand leaves the policy consistent."""
    manager, thermostat = policy()
    thermostat.raise_on_demand = RuntimeError("core exploded")

    await manager.async_on_underlying_observed(_observation(new_value=21.0))
    await _fire(manager.hass)

    assert manager.pending is None
    assert manager.last_decision["verdict"] != VERDICT_APPLIED


# ---------------------------------------------------------------------------
# 4.13 — no decision while the thermostat refuses demands
# ---------------------------------------------------------------------------


async def test_no_decision_while_demands_are_refused(policy: Any) -> None:
    """A thermostat running an exclusive operation is left alone."""
    manager, thermostat = policy()
    thermostat.accepts_external_demands = False

    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_NOT_ACCEPTING
    assert thermostat.demands == []


async def test_the_policy_never_reads_a_recalibration_flag() -> None:
    """The blind window is accepted, not compensated by reading core-private state.

    The check is made on the **code** of the module, not its prose: the docstring
    explains the accepted blind window on purpose, and a grep would confuse that
    explanation with an access. What matters is that no identifier — attribute or
    call — of the policy names a recalibration.
    """
    import ast

    tree = ast.parse(MANAGER_SOURCE.read_text(encoding="utf-8"))
    identifiers = (
        {node.attr for node in ast.walk(tree) if isinstance(node, ast.Attribute)}
        | {node.id for node in ast.walk(tree) if isinstance(node, ast.Name)}
        | {
            node.func.id
            for node in ast.walk(tree)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
        }
    )

    offenders = sorted(name for name in identifiers if "recalibr" in name.lower())
    assert (
        offenders == []
    ), f"the policy reads core-private recalibration state: {offenders}"


# ---------------------------------------------------------------------------
# The gate and the verdict vocabulary
# ---------------------------------------------------------------------------


async def test_a_switch_off_takes_no_decision(policy: Any) -> None:
    """With the switch off the policy is inactive, whatever the change is."""
    manager, thermostat = policy()
    # The gate is the switch itself, so turning the policy off is turning the
    # published switch off; the transition is only a notification of that.
    manager._gate_entity().is_on = False  # pylint: disable=protected-access
    await manager.async_on_enabled_changed(False)

    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    assert manager.pending is None
    assert manager.last_decision["verdict"] == VERDICT_DISABLED
    assert thermostat.demands == []


# ---------------------------------------------------------------------------
# 12.2 — the budget counts demands, not the commands a demand sends
# ---------------------------------------------------------------------------


async def test_one_demand_over_four_equipments_consumes_one_unit(policy: Any) -> None:
    """A thermostat over four underlyings spends one unit per followed change."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 10})

    for equipment in (
        "climate.underlying_4_1",
        "climate.underlying_4_2",
        "climate.underlying_4_3",
        "climate.underlying_4_4",
    ):
        await manager.async_on_underlying_command_sent(
            _report(equipment=equipment, demand_id="demand-1")
        )

    assert manager.budget.consumed == 1, "one demand was charged per equipment"
    assert manager.budget.exhausted is False
    # Nine further demands are still admitted: the ceiling did not move.
    assert manager.budget.maximum - manager.budget.consumed == 9


async def test_a_demand_reaching_ten_equipments_is_executed_whole(
    policy: Any,
) -> None:
    """A budget of one does not truncate a demand that reaches ten equipments."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 1})

    for index in range(10):
        await manager.async_on_underlying_command_sent(
            _report(equipment=f"climate.underlying_10_{index}", demand_id="demand-1")
        )
        # The whole demand is executed: exhaustion never reduces the fan-out.
        assert manager.budget.consumed == 1

    assert manager.budget.exhausted is True, "the budget was not spent afterwards"


async def test_each_further_demand_consumes_its_own_unit(policy: Any) -> None:
    """Charging one demand once must not make the next demand free."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 10})

    await manager.async_on_underlying_command_sent(_report(demand_id="demand-1"))
    await manager.async_on_underlying_command_sent(_report(demand_id="demand-2"))

    assert manager.budget.consumed == 2


async def test_the_rate_of_exhaustion_ignores_the_number_of_equipments(
    policy: Any,
) -> None:
    """Three followed changes cost three units, over four equipments or one."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 10})

    for demand in range(1, 4):
        for equipment in (
            f"climate.underlying_4_{demand}_1",
            f"climate.underlying_4_{demand}_2",
            f"climate.underlying_4_{demand}_3",
            f"climate.underlying_4_{demand}_4",
        ):
            await manager.async_on_underlying_command_sent(
                _report(equipment=equipment, demand_id=f"demand-{demand}")
            )

    assert manager.budget.consumed == 3
    assert manager.budget.maximum - manager.budget.consumed == 7


async def test_a_report_without_a_demand_identifier_is_charged_alone(
    policy: Any,
) -> None:
    """An unattributable command errs towards protection, never towards free."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 10})

    await manager.async_on_underlying_command_sent(
        _report(equipment="climate.a", demand_id=None)
    )
    await manager.async_on_underlying_command_sent(
        _report(equipment="climate.b", demand_id=None)
    )

    assert manager.budget.consumed == 2, "unidentified commands were merged"


async def test_the_charged_demands_stay_bounded_by_the_counter(policy: Any) -> None:
    """The invariant ``len(counted_demands) <= consumed`` holds on every path."""
    manager, _ = policy({CONF_MAX_INDUCED_COMMANDS: 2})

    for demand in range(1, 6):
        for equipment in ("climate.a", "climate.b", "climate.c"):
            await manager.async_on_underlying_command_sent(
                _report(equipment=equipment, demand_id=f"demand-{demand}")
            )
        assert len(manager.budget.counted_demands) <= manager.budget.consumed

    # Each demand was charged exactly once, whatever its three equipments: the
    # set and the counter agree, which is what makes the set safe to clear.
    assert len(manager.budget.counted_demands) == 5
    assert manager.budget.consumed == 5
    # The overshoot of the README: three demands were already in flight when the
    # ceiling of two was reached, and a demand past the ceiling still completes.
    assert manager.budget.consumed > manager.budget.maximum
    assert manager.budget.exhausted is True


async def test_a_new_demand_is_counted_again_after_the_period(policy: Any) -> None:
    """The reset drops the charged set, so the next demand is not mistaken for it."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report(demand_id="demand-1"))
    assert manager.budget.exhausted is True

    _arm_budget_reset(manager)["action"](None)
    assert manager.budget.counted_demands == set()

    await manager.async_on_underlying_command_sent(_report(demand_id="demand-1"))
    assert manager.budget.consumed == 1, "the same identifier was still charged"
    assert manager.budget.exhausted is True


def test_every_verdict_used_by_the_policy_is_declared() -> None:
    """A verdict outside the closed vocabulary would make the trace incomparable."""
    from custom_components.vtherm_follow_device_changes import const

    source = MANAGER_SOURCE.read_text(encoding="utf-8")
    declared = set(const.VERDICTS)

    for name in dir(const):
        if not name.startswith("VERDICT_"):
            continue
        value = getattr(const, name)
        assert value in declared, f"{name} is not part of the closed vocabulary"
        if name == "VERDICT_REFUSED":
            continue
        assert f"VERDICT_{value.upper()}" in source or value in source


def test_the_manager_implements_only_the_hooks_it_needs() -> None:
    """The policy satisfies the optional contracts by *having* the method."""
    for method in (
        "async_on_underlying_observed",
        "async_on_underlying_command_sent",
        "async_on_external_command",
    ):
        assert inspect.iscoroutinefunction(
            getattr(FollowManager, method)
        ), f"{method} must be a coroutine"


# ---------------------------------------------------------------------------
# thread safety — every timer callback runs on the event loop
# ---------------------------------------------------------------------------


def _runs_on_the_event_loop(action: Callable) -> bool:
    """Whether Home Assistant runs ``action`` on the loop rather than in a thread.

    A timer action is handed to an executor thread unless Home Assistant can tell
    it belongs to the loop: either it is a coroutine function, which the job
    awaits, or it carries the ``@callback`` marker. Anything else runs off-loop,
    where the policy cannot call ``hass.async_create_task``.
    """
    return inspect.iscoroutinefunction(action) or bool(
        getattr(action, "_hass_callback", False)
    )


async def test_the_debounce_timer_runs_on_the_event_loop(policy: Any) -> None:
    """The deadline callback must not be handed to an executor thread.

    From an executor thread the policy cannot schedule the application it needs —
    ``hass.async_create_task`` is reserved for the loop — so a custom integration
    gets a ``RuntimeError`` instead of a debounce. The deadline therefore stays a
    plain function marked with ``@callback``, which also keeps the hook budget
    from being spent waiting for the debounce.
    """
    manager, _ = policy({CONF_CANDIDATE_DELAY_SEC: 5})
    await manager.async_on_underlying_observed(_observation(new_value=21.0))

    armed = [r for r in _scheduled(manager.hass) if r["delay"] == 5]
    assert armed, "no debounce timer was armed"
    action = armed[-1]["action"]
    assert _runs_on_the_event_loop(action), (
        "the debounce callback is neither a coroutine nor marked with @callback, "
        "so Home Assistant runs it in an executor thread where "
        "hass.async_create_task raises"
    )


async def test_the_budget_reset_timer_runs_on_the_event_loop(policy: Any) -> None:
    """The inactivity reset touches loop-owned state, so it runs on the loop too."""
    manager, _ = policy(
        {CONF_MAX_INDUCED_COMMANDS: 1, CONF_BUDGET_RESET_DELAY_SEC: 300}
    )
    await manager.async_on_underlying_command_sent(_report())

    action = _arm_budget_reset(manager)["action"]
    assert _runs_on_the_event_loop(action), (
        "the budget-reset callback is neither a coroutine nor marked with "
        "@callback, so Home Assistant runs it in an executor thread"
    )
