"""Task 7.1 and 7.2 — the integration wiring, and the optional dashboard.

Task 7.1 is about **ordering**, and the order is the whole point: the platform
setup publishes the add-entities callback before the switches are created, the
factory is in the shared registry before a thermostat can be built, and the UI
contribution is declared last. A test that only asserted "everything happened"
would pass on a wiring that created the switch before its host could carry it,
which cannot work on a real core. Setup creates no configuration entry of its
own: a switch is hosted by whichever applicable entry is loaded, so the global
entry is a user choice, not a prerequisite.

Task 7.2 is about **absence**: the dashboard is an ``after_dependencies`` entry,
so the integration must install, create switches and drive the policy without it,
and log nothing at error level for its absence alone. Both halves are tested here
because they share the same setup path: the guard is the branch, and a guard that
is never entered is indistinguishable from no guard at all.

Each test names the task it covers, so a failure points at the wiring decision
that regressed rather than at "setup".
"""

from __future__ import annotations

import importlib
from typing import Any

import pytest

from custom_components.vtherm_follow_device_changes import config_store
from custom_components.vtherm_follow_device_changes.const import (
    DASHBOARD_DOMAIN,
    DATA_STATIC_PATH_REGISTERED,
    DATA_UI_PLUGIN_REGISTERED,
    DEDICATED_UNIQUE_ID_PREFIX,
    DOMAIN,
    GLOBAL_ENTRY_UNIQUE_ID,
    PLATFORM_SWITCH,
    STATIC_URL,
    UI_BUNDLE_NAME,
    WWW_DIR,
)

INTEGRATION = "custom_components.vtherm_follow_device_changes"


@pytest.fixture(autouse=True)
def _reset_vtherm_api() -> Any:
    """Give each test a fresh shared registry.

    ``VThermAPI`` keeps its instance on a **class** attribute, so without this
    the UI-plugin registry would outlive a test and make "declared exactly once"
    depend on the order the tests ran in.
    """
    from vtherm_api import VThermAPI

    yield
    VThermAPI._hass = None  # pylint: disable=protected-access


@pytest.fixture
def module() -> Any:
    """Return the integration package, imported once per test."""
    return importlib.import_module(INTEGRATION)


def _plugins(hass: Any) -> list[Any]:
    """Return the UI plugins the shared API holds right now."""
    from vtherm_api import VThermAPI

    api = VThermAPI.get_vtherm_api(hass)
    if api is None:
        return []
    return api.get_ui_plugins()


def _ui_plugin_ids(hass: Any) -> list[str]:
    return [plugin.id for plugin in _plugins(hass)]


def _dedicated_entry(hass: Any, make_entry: Any, uid: str = "vtherm-uid-1") -> Any:
    """Register a dedicated entry carrying nothing but the built-in defaults.

    The entry is built by the production factory, so the fixture cannot drift from
    the entry the config flow creates. It is added through
    ``config_entries.async_add`` because the plugin resolves entries by reading the
    entry registry: an entry built and returned without being added has no usable
    identifier and is invisible to ``config_store.find_entries``, so nothing would
    ever be hosted by it.

    The returned setup handle is deliberately **not** awaited: these tests drive
    ``async_setup_entry`` themselves, and awaiting it here would load the entry
    first and make the tested path run twice.
    """
    entry = config_store.build_dedicated_entry(hass, uid, "A thermostat")
    return hass.config_entries.async_add(entry)


# ---------------------------------------------------------------------------
# 7.1 — the setup creates no entry: the global one is created on demand
# ---------------------------------------------------------------------------


async def test_setup_creates_no_entry_of_its_own(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """A dedicated-only installation gains no global entry during setup.

    The global entry holds defaults, not a requirement: a switch finds a host in
    the dedicated entry, so creating a global entry here would install a
    configuration the user never asked for. The values are the declared
    defaults, because a setup must not invent settings either.
    """
    assert config_store.get_global_entry(hass) is None

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    assert (
        config_store.get_global_entry(hass) is None
    ), "the setup created a global entry nobody asked for"
    assert [entry.unique_id for entry in hass.config_entries.async_entries(module.DOMAIN)] == [
        f"{DEDICATED_UNIQUE_ID_PREFIX}vtherm-uid-1"
    ]
    assert config_store.resolve_effective(hass, None).values == dict(
        config_store.DEFAULT_OPTIONS
    )


async def test_setup_does_not_create_a_second_global_entry(
    hass: Any, make_entry: Any, add_global_entry: Any, module: Any
) -> None:
    """An existing global entry is reused, keeping the values it carries.

    The unique id already makes a second entry impossible; the assertion below
    is about the *values*: a setup that recreated the entry would silently reset
    an installation the user configured.
    """
    existing = add_global_entry({"candidate_delay_sec": 45})
    existing_id = existing.entry_id

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    entries = [
        entry
        for entry in hass.config_entries.async_entries(config_store.DOMAIN)
        if entry.unique_id == GLOBAL_ENTRY_UNIQUE_ID
    ]
    assert len(entries) == 1, "the setup created a second global entry"
    assert entries[0].entry_id == existing_id
    assert (
        config_store.resolve_effective(hass, None).values["candidate_delay_sec"] == 45
    )


async def test_setup_forwards_the_switch_platform(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """The switch platform is set up, which is what publishes the callback.

    Creating the switches before the platform is forwarded would find no
    callback and skip every thermostat — silently, since a missing callback is
    reported as "nothing to do here". The forwarded platform is therefore the
    precondition asserted first.
    """
    entry = _dedicated_entry(hass, make_entry)
    assert await module.async_setup_entry(hass, entry) is True

    forwarded = hass.config_entries.forwarded
    assert forwarded, "no platform was forwarded"
    assert PLATFORM_SWITCH in forwarded[entry.entry_id]


async def test_setup_registers_the_manager_factory(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """The factory is in the shared registry after a setup, and only once.

    The core resolves a manager through this registry: a setup that created
    switches but no factory would leave every switch driving nothing. The
    count asserts there is exactly one entry, which a duplicated registration
    would break.
    """
    from custom_components.vtherm_follow_device_changes import factory

    assert not factory.has_factory(hass)
    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    assert factory.has_factory(hass), "the manager factory was not registered"

    from vtherm_api import VThermAPI

    names = [
        registered.name
        for registered in VThermAPI.get_vtherm_api(hass).get_feature_manager_factories()
    ]
    assert names.count(factory.MANAGER_NAME) == 1


async def test_setup_serves_the_bundle_and_declares_the_contribution(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """The static path and the UI declaration are both put in place.

    The path is asserted with its **fields**, not just its presence: a
    registration pointing at the wrong folder would serve a 404 and the
    dashboard would silently show nothing, which no "something was registered"
    assertion would catch.
    """
    hass.config.components = {DASHBOARD_DOMAIN}

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    paths = hass.http.static_paths
    assert len(paths) == 1, "the bundle path was not registered exactly once"
    assert paths[0].url_path == STATIC_URL
    assert paths[0].path == str(WWW_DIR)
    # The bundle must be the file the build writes, or the declaration points at
    # a 404 and the dashboard loads nothing.
    assert (WWW_DIR / UI_BUNDLE_NAME).is_file(), "the committed bundle is missing"

    declarations = _plugins(hass)
    assert len(declarations) == 1, "the contribution was not declared exactly once"
    assert declarations[0].id == module.DOMAIN
    assert declarations[0].js_url.startswith(f"{STATIC_URL}/{UI_BUNDLE_NAME}")


async def test_a_reload_declares_the_contribution_once(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """Two setups on the same instance declare once and register the path once.

    Counting the **calls** is what makes this test real. The shared
    ``VThermAPI.register_ui_plugin`` already ignores a declaration identical to
    the registered one, so asserting the registry size alone would pass on a
    wiring that called it twice — the duplicate would be absorbed downstream and
    the assertion would say nothing about this integration. A relocation after an
    in-place update is what makes the call count matter: the bundle URL carries
    the manifest version, so a second call with a bumped version would raise
    ``ValueError`` instead of being absorbed.

    A real core would also refuse the second static-path registration. The
    assertion covers both, because they are two halves of the same reload.
    """
    hass.config.components = {DASHBOARD_DOMAIN}
    entry = _dedicated_entry(hass, make_entry)

    from vtherm_api import VThermAPI

    calls: list[str] = []
    original = VThermAPI.register_ui_plugin

    def _counting(
        self: Any, plugin_id: str, js_url: str, *args: Any, **kwargs: Any
    ) -> None:
        calls.append(plugin_id)
        original(self, plugin_id, js_url, *args, **kwargs)

    VThermAPI.register_ui_plugin = _counting  # type: ignore[method-assign]
    try:
        assert await module.async_setup_entry(hass, entry) is True
        assert await module.async_setup_entry(hass, entry) is True
    finally:
        VThermAPI.register_ui_plugin = original  # type: ignore[method-assign]

    assert calls == [module.DOMAIN], f"the declaration was attempted {len(calls)} times"
    assert len(hass.http.static_paths) == 1, "the path was registered twice"
    assert _ui_plugin_ids(hass) == [module.DOMAIN], "the declaration was duplicated"


async def test_a_failed_static_path_does_not_publish_a_broken_plugin(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """Keep policy setup working, and retry UI registration on the next setup."""
    hass.config.components = {DASHBOARD_DOMAIN}
    hass.http.raise_on_register = RuntimeError("Cannot serve this route")

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    assert _ui_plugin_ids(hass) == []
    assert hass.data[config_store.DOMAIN].get(DATA_STATIC_PATH_REGISTERED) is None
    hass.http.raise_on_register = None
    assert await module.async_setup(hass, {}) is True
    assert _ui_plugin_ids(hass) == [module.DOMAIN]
    # The setup owns no entry: the global one is created on demand, by the card,
    # never by a retry of the UI registration.
    assert config_store.get_global_entry(hass) is None


# ---------------------------------------------------------------------------
# 7.1 — unload withdraws what the setup put in place
# ---------------------------------------------------------------------------


async def test_unload_withdraws_the_contribution(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """The declaration is gone after the last entry is unloaded.

    Withdrawing is what lets a reload declare again: a contribution left in the
    registry would make the reload a duplicate instead of a fresh declaration.
    """
    hass.config.components = {DASHBOARD_DOMAIN}
    entry = _dedicated_entry(hass, make_entry)
    assert await module.async_setup_entry(hass, entry) is True
    assert _ui_plugin_ids(hass) == [module.DOMAIN]

    # The dedicated entry is the only entry: unloading it empties the set, so the
    # integration owns nothing again and must withdraw everything.
    global_entry = config_store.get_global_entry(hass)
    assert global_entry is None
    assert await module.async_unload_entry(hass, entry) is True

    assert _ui_plugin_ids(hass) == [], "the declaration survived the unload"


async def test_unload_withdraws_the_factory(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """The factory is unregistered, so a reload registers a fresh one.

    A thermostat built while the integration is unloaded must not find a factory
    of an integration that is no longer set up.
    """
    from custom_components.vtherm_follow_device_changes import factory

    entry = _dedicated_entry(hass, make_entry)
    assert await module.async_setup_entry(hass, entry) is True
    assert factory.has_factory(hass)

    global_entry = config_store.get_global_entry(hass)
    assert global_entry is None
    assert await module.async_unload_entry(hass, entry) is True

    assert not factory.has_factory(hass), "the factory survived the unload"


async def test_a_dedicated_unload_keeps_the_contribution_alive(
    hass: Any, make_entry: Any, add_global_entry: Any, module: Any
) -> None:
    """Unloading one dedicated entry leaves the switches and the declaration.

    A dedicated entry carries values only; a thermostat whose switch is hosted by
    the global entry keeps it, and withdrawing the contribution on the dedicated
    unload would remove the card of a thermostat that is still followed.
    """
    hass.config.components = {DASHBOARD_DOMAIN}
    entry = _dedicated_entry(hass, make_entry)
    global_entry = add_global_entry()
    assert await module.async_setup_entry(hass, entry) is True
    assert await module.async_setup_entry(hass, global_entry) is True

    assert await module.async_unload_entry(hass, entry) is True

    assert _ui_plugin_ids(hass) == [
        module.DOMAIN
    ], "the declaration was withdrawn too early"
    assert hass.data[config_store.DOMAIN].get(DATA_UI_PLUGIN_REGISTERED) is True


async def test_unload_preserves_the_registered_static_path(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """The route survives unload and is not registered again."""
    hass.config.components = {DASHBOARD_DOMAIN}
    entry = _dedicated_entry(hass, make_entry)
    assert await module.async_setup_entry(hass, entry) is True

    global_entry = config_store.get_global_entry(hass)
    assert global_entry is None
    assert await module.async_unload_entry(hass, entry) is True

    assert hass.data[config_store.DOMAIN].get(DATA_STATIC_PATH_REGISTERED) is True


async def test_a_reload_declares_the_contribution_again(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """Setup → unload → setup declares the contribution exactly once.

    This is the whole of 7.1 in one assertion: the declaration is not lost by
    the unload, and it is not duplicated by the second setup.
    """
    hass.config.components = {DASHBOARD_DOMAIN}
    entry = _dedicated_entry(hass, make_entry)

    assert await module.async_setup_entry(hass, entry) is True
    global_entry = config_store.get_global_entry(hass)
    assert global_entry is None
    assert await module.async_unload_entry(hass, entry) is True
    assert _ui_plugin_ids(hass) == []

    assert await module.async_setup_entry(hass, entry) is True

    assert _ui_plugin_ids(hass) == [
        module.DOMAIN
    ], "the reload duplicated the declaration"


# ---------------------------------------------------------------------------
# 7.2 — the dashboard is optional
# ---------------------------------------------------------------------------


async def test_setup_without_the_dashboard_declares_nothing(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """No dashboard, no declaration, and no static path served.

    Serving an unused bundle would be harmless in itself; declaring a plugin to
    an integration that is not loaded would raise. The assertion covers both,
    because "works without the dashboard" must mean the guard was taken.
    """
    hass.config.components = {"versatile_thermostat"}
    assert module.dashboard_available(hass) is False

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    assert (
        _ui_plugin_ids(hass) == []
    ), "a contribution was declared without the dashboard"
    assert hass.http.static_paths == [], "the bundle was served without the dashboard"
    assert hass.data[config_store.DOMAIN].get(DATA_UI_PLUGIN_REGISTERED) is None


async def test_setup_without_the_dashboard_logs_no_error(
    hass: Any, make_entry: Any, module: Any, caplog: pytest.LogCaptureFixture
) -> None:
    """The absence of the dashboard alone produces no error-level record.

    The distinction matters: a user without the dashboard must not read a log
    that suggests their installation is broken. Warnings from anything else are
    not filtered — only records that both are errors and mention the dashboard.
    """
    hass.config.components = set()

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    offending = [
        record
        for record in caplog.records
        if record.levelname in {"ERROR", "CRITICAL"}
        and "dashboard" in record.getMessage().lower()
    ]
    assert not offending, offending


async def test_the_switch_is_created_without_the_dashboard(
    hass: Any,
    make_entry: Any,
    module: Any,
    register_thermostat_entry: Any,
    add_switch_callback: Any,
) -> None:
    """The switch exists and works with the dashboard absent.

    This is the part of 7.2 that actually matters to a user: the widget is a
    convenience, the switch is the feature. A setup that silently skipped the
    switch when the dashboard was missing would pass every declaration test and
    leave the integration doing nothing.
    """
    hass.config.components = set()
    thermostat = register_thermostat_entry("vtherm-uid-1")
    dedicated = _dedicated_entry(hass, make_entry, thermostat.entry_id)
    add_switch_callback(dedicated)

    assert await module.async_setup_entry(hass, dedicated) is True

    switch = hass.data[config_store.DOMAIN]["entities"].get(thermostat.entry_id)
    assert switch is not None, "no switch was created without the dashboard"
    assert switch.is_on is False, "a freshly created switch must be off"


async def test_the_policy_factory_is_registered_without_the_dashboard(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """The policy is registered with the dashboard absent.

    The switch without a policy would be a control that does nothing. The two
    are guarded separately in the code, so they are asserted separately here.
    """
    from custom_components.vtherm_follow_device_changes import factory

    hass.config.components = set()

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    assert factory.has_factory(
        hass
    ), "the policy was not registered without the dashboard"


async def test_a_dashboard_installed_later_is_picked_up_on_reload(
    hass: Any, make_entry: Any, module: Any
) -> None:
    """A dashboard absent at first setup is declared at the next setup.

    The spec allows declaring the contribution on the next setup rather than
    detecting the installation live. This test fixes that interpretation, so a
    later change cannot quietly promise more than the code delivers.
    """
    hass.config.components = set()
    entry = _dedicated_entry(hass, make_entry)
    assert await module.async_setup_entry(hass, entry) is True
    assert _ui_plugin_ids(hass) == []

    # The dashboard is installed and the integration is set up again.
    hass.config.components = {DASHBOARD_DOMAIN}
    assert await module.async_setup_entry(hass, entry) is True

    assert _ui_plugin_ids(hass) == [
        module.DOMAIN
    ], "the late dashboard was not declared"


# ---------------------------------------------------------------------------
# 8.3 — the core Follow feature's data is absent
# ---------------------------------------------------------------------------


async def test_the_switch_is_created_with_no_core_follow_data(
    hass: Any,
    make_entry: Any,
    module: Any,
    register_thermostat_entry: Any,
    add_switch_callback: Any,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A thermostat without the core switch still gets a working switch.

    The absence is total here: no ``*_follow_underlying_temp_change`` entity in
    the state machine, none in the live registry, none in the deleted entries,
    and no tracking block anywhere. This is what a thermostat reaches once the
    core Follow feature is removed, and also what a core that never had the
    feature installed looks like.

    Three properties are asserted together, because they fail for different
    reasons. Setup returning ``True`` catches a dependency on the core data at
    load time. The empty read log catches a lookup done *during* setup — a
    lookup that would return ``None`` and be silently tolerated by any test that
    only checked the outcome, while still coupling us to the core. The empty
    error log catches a refusal that was logged rather than raised. A test that
    only asserted "the switch exists" would pass on all three.

    The switch identifier is read from :func:`registry.fresh_entity_id` and not
    from the entity instance: the instance's ``entity_id`` is filled in by the
    platform callback *after* the registry prepared the identifiers, so asserting
    on it here would assert on the fixture, not on the integration.
    """
    from homeassistant.helpers import entity_registry as er

    from custom_components.vtherm_follow_device_changes import registry
    from custom_components.vtherm_follow_device_changes.const import (
        HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX,
    )

    hass.config.components = set()
    register_thermostat_entry("vtherm-uid-1", name="Living room")
    add_switch_callback()

    entity_registry = er.async_get(hass)
    assert not [
        entry
        for entry in entity_registry.entities.values()
        if entry.unique_id.endswith(HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX)
    ], "the fixture must not provide any core Follow entity"
    assert not [
        state
        for state in hass.states.async_all()
        if state.entity_id.endswith(HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX)
    ], "the fixture must not provide any core Follow state"

    reads: list[str] = []
    original_get = hass.states.get

    def _spy(entity_id: str) -> Any:
        reads.append(entity_id)
        return original_get(entity_id)

    hass.states.get = _spy

    assert await module.async_setup_entry(hass, _dedicated_entry(hass, make_entry)) is True

    expected = registry.fresh_entity_id(hass, "vtherm-uid-1")
    assert (
        entity_registry.async_get(expected) is not None
    ), "the switch was not registered without the core Follow data"
    # Reading the identifier the switch is about to take is how the conflict check
    # proves no unrelated entity already answers to it. What must never happen is a
    # read of the core Follow entity, on which the switch used to depend.
    follow_reads = [
        entity_id for entity_id in reads if entity_id.endswith(HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX)
    ]
    assert not follow_reads, f"the setup read a core Follow state it must not need: {follow_reads}"

    offending = [
        record for record in caplog.records if record.levelname in {"ERROR", "CRITICAL"}
    ]
    assert not offending, [record.getMessage() for record in offending]
