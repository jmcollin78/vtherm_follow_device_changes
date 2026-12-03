"""Probe: the stubs must let the real ``vtherm_api`` import and behave.

This file is deleted once ``tests/test_*.py`` cover the same surface; it exists
to prove the bootstrap in ``conftest.py`` is load-bearing rather than decorative.
"""

from __future__ import annotations

import pytest


def test_real_vtherm_api_imports():
    import vtherm_api

    assert vtherm_api.__file__ is not None
    assert "vtherm_api" in vtherm_api.__file__
    assert not vtherm_api.__file__.endswith("conftest.py")


def test_public_contracts_present():
    from vtherm_api import (
        UNDERLYING_HOOK_TIMEOUT_SEC,
        ExternalDemand,
        InterfaceExternalCommandHook,
        InterfacePresetExpirationHold,
        InterfaceUnderlyingCommandSentHook,
        InterfaceUnderlyingObservationHook,
    )

    assert UNDERLYING_HOOK_TIMEOUT_SEC == 10

    demand = ExternalDemand(
        origin="follow_device_changes",
        target_temperature=21.0,
        as_manual_gesture=True,
        echo_of_device_state=True,
        expected_revision=7,
    )
    assert demand.origin == "follow_device_changes"
    assert demand.echo_of_device_state is True
    assert demand.expected_revision == 7


def test_runtime_checkable_protocols():
    """A handler must satisfy the real protocol, with the real method names."""
    from vtherm_api import (
        InterfaceExternalCommandHook,
        InterfaceUnderlyingCommandSentHook,
        InterfaceUnderlyingObservationHook,
    )

    class Handler:
        async def async_on_underlying_observed(self, observation):
            return None

        async def async_on_underlying_command_sent(self, report):
            return None

        async def async_on_external_command(self, command):
            return None

    handler = Handler()
    assert isinstance(handler, InterfaceUnderlyingObservationHook)
    assert isinstance(handler, InterfaceUnderlyingCommandSentHook)
    assert isinstance(handler, InterfaceExternalCommandHook)


def test_observed_hook_name_matches_the_real_contract():
    """The published method is ``async_on_underlying_observed``.

    Guards against reintroducing the name ``async_on_underlying_observation``
    that an earlier design draft used.
    """
    from vtherm_api import InterfaceUnderlyingObservationHook

    assert hasattr(InterfaceUnderlyingObservationHook, "async_on_underlying_observed")
    assert not hasattr(
        InterfaceUnderlyingObservationHook, "async_on_underlying_observation"
    )


def test_dt_stub_is_usable():
    from homeassistant.util import dt as dt_util

    now = dt_util.utcnow()
    assert now.tzinfo is not None
    assert dt_util.as_utc(now).tzinfo is not None


def test_underlying_observation_carries_the_timing_fields():
    """The observation contract exposes what the policy reads."""
    from vtherm_api import UnderlyingObservation

    fields = set(UnderlyingObservation.__dataclass_fields__)
    for expected in (
        "last_off_sent_at",
        "is_initialized",
        "intention_revision",
        "monotonic",
    ):
        assert expected in fields, f"{expected} missing from UnderlyingObservation"


@pytest.mark.parametrize(
    "module_name",
    [
        "homeassistant.core",
        "homeassistant.const",
        "homeassistant.util.dt",
        "homeassistant.helpers.entity_registry",
        "homeassistant.helpers.device_registry",
        "homeassistant.config_entries",
        "homeassistant.components.climate",
        "homeassistant.components.websocket_api",
    ],
)
def test_expected_stub_modules_are_importable(module_name):
    import importlib

    assert importlib.import_module(module_name) is not None
