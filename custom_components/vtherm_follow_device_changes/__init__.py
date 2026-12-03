"""The VTherm follow-device-changes integration.

One integration, two entry shapes: a single **global** entry holding
installation-wide default settings, and per-thermostat **dedicated** overrides
that fully replace them. The integration publishes one follow switch per
eligible thermostat and registers a feature-manager factory through
``vtherm_api``; the core then instantiates one manager per thermostat and
resolves it as the follow-policy decision owner.

This module is the integration skeleton: it declares the identity and a setup
entry point that tolerates an absent dashboard. The entry wiring — factory
registration, static path, entity reconciliation, platform forwarding — is
deliberately **not** implemented here yet, so that the package imports and the
manifest can be validated on their own; ``async_setup_entry`` lands with the
platform work and is intentionally absent rather than raising.

``vtherm_dashboard`` is an ``after_dependencies`` entry, never a required
dependency: the switch and the policy work without it, and its absence is not an
error. Every dashboard touch point below is therefore conditional on
:func:`dashboard_available`.
"""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv

from .const import DOMAIN

__all__ = ["DOMAIN", "CONFIG_SCHEMA", "async_setup", "dashboard_available"]

#: Domain of the optional VTherm Dashboard. It is an ``after_dependencies``
#: entry and is never imported, so the literal stays local until a module
#: actually consumes it.
_DASHBOARD_DOMAIN = "vtherm_dashboard"

#: The integration is configured exclusively through config entries: it takes no
#: ``configuration.yaml`` section. Declaring the empty schema is what Home
#: Assistant expects from an integration defining ``async_setup``.
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


def dashboard_available(hass: HomeAssistant) -> bool:
    """Return True when the optional dashboard integration is loaded.

    Reads the loaded-components set defensively: ``async_setup`` may run before
    the dashboard is loaded, and the attribute is absent on a minimal core
    object. A missing dashboard must never raise here, so every access is
    guarded and the answer defaults to ``False``.
    """
    config = getattr(hass, "config", None)
    components = getattr(config, "components", None)
    if components is None:
        return False
    return _DASHBOARD_DOMAIN in components


async def async_setup(hass: HomeAssistant, config: dict[str, Any]) -> bool:
    """Set up the integration itself, without the dashboard.

    Nothing is configured from ``configuration.yaml`` and nothing is declared to
    the dashboard here yet: the factory registration and the static path are
    added by the entry wiring. Setup only has to succeed, and it must succeed
    with ``vtherm_dashboard`` absent — which is the case when the component set
    does not contain it, and also when the set is not readable at all.
    """
    del hass, config
    return True
