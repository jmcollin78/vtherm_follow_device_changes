"""Task 3.6 — the switch is the gate of the policy, and nothing more.

The switch decides *whether* the policy acts on a thermostat. It never carries a
setting, so switching it off must be a pure runtime operation: the pending
decision of the policy is discarded, and the stored configuration is left exactly
as it was. Switching it back on resumes with the values already in force, which
is what makes the off/on cycle safe instead of a reset.

The policy engine is built by a later capability, so these tests drive the switch
with a **stub manager** that records what the gate told it. That keeps the test
honest: it verifies the contract the switch publishes, without pretending the
decision engine exists.
"""

from __future__ import annotations

from typing import Any

from custom_components.vtherm_follow_device_changes.const import (
    CONF_CANDIDATE_DELAY_SEC,
    DEFAULT_OPTIONS,
)


class _StubManager:
    """Minimal policy standing in for the engine, recording gate transitions."""

    def __init__(self) -> None:
        self.calls: list[bool] = []
        self.pending: str | None = "a candidate value"

    async def async_on_enabled_changed(self, enabled: bool) -> None:
        """Record the transition, discarding the pending decision when stopped."""
        self.calls.append(enabled)
        if not enabled:
            self.pending = None


def _build_switch(hass: Any, vtherm_uid: str = "vtherm-uid-1") -> Any:
    """Create the switch of a thermostat and add it to the instance."""
    from custom_components.vtherm_follow_device_changes import registry

    registry.ensure_entities(hass, vtherm_uid)
    entity = hass.data[registry.DOMAIN]["entities"][vtherm_uid]
    return entity


async def test_turning_the_switch_off_stops_the_policy(
    hass, register_thermostat_entry, add_switch_callback, add_dedicated_entry
) -> None:
    """Off suspends the policy and discards what it was about to decide."""
    from custom_components.vtherm_follow_device_changes import registry

    register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    add_dedicated_entry("vtherm-uid-1", {CONF_CANDIDATE_DELAY_SEC: 45})

    switch = _build_switch(hass)
    await switch.async_added_to_hass()
    await switch.async_turn_on()

    manager = _StubManager()
    registry.register_manager(hass, "vtherm-uid-1", manager)

    await switch.async_turn_off()

    assert manager.calls == [False], "the policy was not told to stop"
    assert manager.pending is None, "a pending decision survived the stop"
    assert switch.is_on is False


async def test_an_off_on_cycle_leaves_the_dedicated_entry_unchanged(
    hass, register_thermostat_entry, add_switch_callback, add_dedicated_entry
) -> None:
    """The gate is runtime state: the stored configuration must not move.

    A switch that rewrote the entry would silently reset the user's settings on a
    pause, which is the difference between a gate and a reset.
    """
    from custom_components.vtherm_follow_device_changes import registry

    register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()
    dedicated = add_dedicated_entry("vtherm-uid-1", {CONF_CANDIDATE_DELAY_SEC: 45})
    before = dict(dedicated.data)

    switch = _build_switch(hass)
    await switch.async_added_to_hass()

    manager = _StubManager()
    registry.register_manager(hass, "vtherm-uid-1", manager)

    await switch.async_turn_on()
    await switch.async_turn_off()
    await switch.async_turn_on()

    assert manager.calls == [True, False, True]
    assert dedicated.data == before, "the off/on cycle modified the configuration"
    assert dedicated.data[CONF_CANDIDATE_DELAY_SEC] == 45
    assert switch.is_on is True


async def test_turning_the_switch_on_resumes_with_the_effective_values(
    hass, register_thermostat_entry, add_switch_callback, add_global_entry
) -> None:
    """On resumes from the effective configuration, never from a blank default."""
    from custom_components.vtherm_follow_device_changes import config_store, registry

    add_global_entry({CONF_CANDIDATE_DELAY_SEC: 90})
    register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    switch = _build_switch(hass)
    await switch.async_added_to_hass()

    manager = _StubManager()
    registry.register_manager(hass, "vtherm-uid-1", manager)

    await switch.async_turn_off()
    await switch.async_turn_on()

    assert manager.calls == [False, True]
    effective = config_store.resolve_effective(hass, "vtherm-uid-1")
    assert effective.values[CONF_CANDIDATE_DELAY_SEC] == 90
    assert effective.values[CONF_CANDIDATE_DELAY_SEC] != (
        DEFAULT_OPTIONS[CONF_CANDIDATE_DELAY_SEC]
    ), "the resumed values fell back to the built-in default"


async def test_a_failing_policy_does_not_break_the_switch(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """A raising policy must not leave the switch showing a value it refused.

    The gate is the user's intent. An exception in the engine is logged, and the
    switch keeps the value the user asked for rather than reverting.
    """
    from custom_components.vtherm_follow_device_changes import registry

    register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    switch = _build_switch(hass)
    await switch.async_added_to_hass()

    class _Exploding:
        async def async_on_enabled_changed(self, enabled: bool) -> None:
            raise RuntimeError("boom")

    registry.register_manager(hass, "vtherm-uid-1", _Exploding())

    await switch.async_turn_on()

    assert switch.is_on is True


async def test_no_manager_means_the_switch_still_works(
    hass, register_thermostat_entry, add_switch_callback
) -> None:
    """Before the policy attaches, the switch must not raise."""
    register_thermostat_entry("vtherm-uid-1")
    add_switch_callback()

    switch = _build_switch(hass)
    await switch.async_added_to_hass()

    await switch.async_turn_on()
    assert switch.is_on is True

    await switch.async_turn_off()
    assert switch.is_on is False
