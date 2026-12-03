"""Bootstrap for the standalone test suite.

The plugin's business logic (the field table, the configuration store, the
policy engine, the trace) is pure enough to run without a Home Assistant
install: it only touches ``hass.data``, the config-entry registry, the entity
registry, the dispatcher and the thermostat object.

This module therefore provides the minimal Home Assistant surface those modules
import, and it loads the **real** ``vtherm_api`` package whenever it can. That
last point matters: the policy consumes published protocols, and the tests must
exercise the real contracts — including their ``runtime_checkable`` behaviour,
which a hand-written stub would hide.

Nothing here replaces Home Assistant when the real package is importable: every
stub is skipped in that case, so the same suite runs under
``pytest-homeassistant-custom-component`` unchanged.
"""

from __future__ import annotations

import importlib
import sys
import types
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Callable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import pytest

# ---------------------------------------------------------------------------
# Path setup
# ---------------------------------------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[1]
CUSTOM_COMPONENTS_ROOT = PROJECT_ROOT / "custom_components"
INTEGRATION_NAME = "vtherm_follow_device_changes"
INTEGRATION_ROOT = CUSTOM_COMPONENTS_ROOT / INTEGRATION_NAME

#: Sibling checkouts that may hold the real packages, nearest first.
SIBLING_ROOTS = (
    PROJECT_ROOT.parent / "vtherm_api" / "src",
    PROJECT_ROOT.parent / "versatile_thermostat" / "custom_components",
)


def _ensure_project_on_path() -> None:
    """Make the repository importable for pytest."""
    project_root_str = str(PROJECT_ROOT)
    if project_root_str not in sys.path:
        sys.path.insert(0, project_root_str)


def _ensure_sibling_on_path() -> None:
    """Add sibling source trees that exist on this machine, without failing."""
    for root in SIBLING_ROOTS:
        if not root.is_dir():
            continue
        root_str = str(root)
        if root_str not in sys.path:
            sys.path.append(root_str)


def _module(name: str, **attributes: Any) -> types.ModuleType:
    """Create (or extend) a module and register it in ``sys.modules``."""
    module = sys.modules.get(name)
    if module is None:
        module = types.ModuleType(name)
        sys.modules[name] = module
    for key, value in attributes.items():
        setattr(module, key, value)
    return module


def _ensure_package(name: str, path: Path | None = None) -> types.ModuleType:
    """Register a package stub without importing its ``__init__``.

    Used for ``custom_components`` so that relative imports inside the
    integration resolve, and for sibling integrations the plugin only names.
    """
    module = sys.modules.get(name)
    if module is None:
        module = types.ModuleType(name)
        module.__path__ = [str(path)] if path else []  # type: ignore[attr-defined]
        sys.modules[name] = module
    elif path is not None:
        module.__path__ = [str(path)]  # type: ignore[attr-defined]
    return module


# ---------------------------------------------------------------------------
# Home Assistant stubs
# ---------------------------------------------------------------------------


def _homeassistant_is_real() -> bool:
    """Return True when a real Home Assistant is importable."""
    try:
        module = importlib.import_module("homeassistant.const")
    except ImportError:
        return False
    return hasattr(module, "MAJOR_VERSION")


class _Placeholder:
    """A permissive stand-in for an enum-like Home Assistant symbol.

    Attribute access returns a lower-case string of the attribute name, which is
    what the tests compare against, and equality follows that string value. It
    is deliberately small: anything the plugin really depends on is stubbed
    explicitly below.
    """

    def __init__(self, name: str = "placeholder") -> None:
        self._placeholder_name = name

    def __getattr__(self, item: str) -> str:
        if item.startswith("_"):
            raise AttributeError(item)
        return item.lower()

    def __repr__(self) -> str:
        return f"<{self._placeholder_name}>"


class _EnumLike:
    """Minimal enum replacement: members compare by their string value."""

    def __init__(self, name: str) -> None:
        self.name = name

    @property
    def value(self) -> str:
        return self.name.lower()

    def __eq__(self, other: object) -> bool:
        if isinstance(other, _EnumLike):
            return self.name == other.name
        return self.name == other

    def __hash__(self) -> int:
        return hash(self.name)

    def __repr__(self) -> str:
        return f"<{type(self).__name__}.{self.name}>"


def _enum(name: str, *members: str) -> type:
    """Build an enum-like class exposing the given members."""
    namespace = {member: _EnumLike(member) for member in members}
    return type(name, (), namespace)


class _CallableEnumLike(str):
    """A string constant that also lists related members, like HA's constants."""

    members: tuple[str, ...] = ()


def _install_homeassistant_stubs() -> None:
    """Provide the Home Assistant surface imported by the plugin and the API."""
    if _homeassistant_is_real():
        return
    if "homeassistant" in sys.modules and hasattr(
        sys.modules["homeassistant"], "__stub_ready__"
    ):
        return

    # -- homeassistant.util.dt -------------------------------------------
    dt_module = _module("homeassistant.util.dt")

    def utcnow() -> datetime:
        return datetime.now(UTC)

    def now(time_zone: Any = None) -> datetime:
        if time_zone is None:
            return utcnow()
        if isinstance(time_zone, str):
            time_zone = _resolve_time_zone(time_zone)
        return datetime.now(time_zone)

    def _resolve_time_zone(name: str) -> Any:
        try:
            return ZoneInfo(name)
        except (ZoneInfoNotFoundError, ValueError):
            return UTC

    def get_time_zone(name: str) -> Any:
        return _resolve_time_zone(name)

    def as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)

    def utc_from_timestamp(timestamp: float) -> datetime:
        return datetime.fromtimestamp(timestamp, UTC)

    def parse_datetime(value: str) -> datetime | None:
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except (TypeError, ValueError):
            return None
        return as_utc(parsed)

    def parse_duration(value: str) -> Any:
        raise NotImplementedError("duration parsing is not stubbed")

    dt_module.utcnow = utcnow
    dt_module.now = now
    dt_module.get_time_zone = get_time_zone
    dt_module.as_utc = as_utc
    dt_module.utc_from_timestamp = utc_from_timestamp
    dt_module.parse_datetime = parse_datetime
    dt_module.parse_duration = parse_duration
    dt_module.UTC = UTC
    dt_module.DEFAULT_TIME_ZONE = UTC

    util_module = _module("homeassistant.util")
    util_module.dt = dt_module
    util_module.slugify = lambda value: str(value).lower().replace(" ", "_")

    # -- homeassistant.core ----------------------------------------------
    CALLBACK_TYPE = Callable[[], None]

    class _ObjectState:
        """Minimal state object: entity id, state and attributes."""

        def __init__(
            self,
            entity_id: str,
            state: str = "unknown",
            attributes: dict | None = None,
            name: str | None = None,
        ) -> None:
            self.entity_id = entity_id
            self.state = state
            self.attributes = attributes or {}
            self.name = name or entity_id

    class _StatesStub:
        """In-memory stand-in for ``hass.states``."""

        def __init__(self) -> None:
            self._states: dict[str, _ObjectState] = {}

        def async_all(self, domain: str | None = None) -> list[_ObjectState]:
            if domain is None:
                return list(self._states.values())
            prefix = f"{domain}."
            return [s for s in self._states.values() if s.entity_id.startswith(prefix)]

        def get(self, entity_id: str) -> _ObjectState | None:
            return self._states.get(entity_id)

        def set(self, entity_id: str, state: str, **attributes: Any) -> _ObjectState:
            """Register a state, keeping the ``name`` attribute out of the map."""
            name = attributes.pop("name", None)
            obj = _ObjectState(entity_id, state, attributes, name)
            self._states[entity_id] = obj
            return obj

        def remove(self, entity_id: str) -> None:
            self._states.pop(entity_id, None)

    class _ConfigEntriesManager:
        """In-memory stand-in for ``hass.config_entries``.

        Only the surface the plugin touches is provided: listing the entries of
        a domain, fetching one by id, adding one, and updating one. Adding an
        entry allocates a deterministic id, so a test can name an entry it did
        not create without depending on the order of creation.
        """

        def __init__(self) -> None:
            self._entries: dict[str, Any] = {}
            self._next_id = 1

        def async_entries(self, domain: str | None = None) -> list[Any]:
            entries = list(self._entries.values())
            if domain is None:
                return entries
            return [entry for entry in entries if entry.domain == domain]

        def async_get_entry(self, entry_id: str) -> Any:
            return self._entries.get(entry_id)

        def async_get_known_entry(self, entry_id: str) -> Any:
            """Return an entry by id, raising when it does not exist.

            Home Assistant uses this from the options flow, where a missing
            entry is a programming error rather than a case to handle.
            """
            entry = self._entries.get(entry_id)
            if entry is None:
                raise KeyError(f"unknown config entry: {entry_id}")
            return entry

        def async_add(self, entry: Any) -> Any:
            entry.entry_id = f"entry-{self._next_id}"
            self._next_id += 1
            self._entries[entry.entry_id] = entry
            return entry

        def async_entries_for_unique_id(self, domain: str, unique_id: str) -> list[Any]:
            return [
                entry
                for entry in self._entries.values()
                if entry.domain == domain and entry.unique_id == unique_id
            ]

        def async_update_entry(
            self,
            entry: Any,
            *,
            data: dict | None = None,
            options: dict | None = None,
            **changes: Any,
        ) -> Any:
            if data is not None:
                entry.data = dict(data)
            if options is not None:
                entry.options = dict(options)
            for key, value in changes.items():
                setattr(entry, key, value)
            return entry

        def async_remove(self, entry_id: str) -> Any:
            return self._entries.pop(entry_id, None)

    class HomeAssistant:
        """The slice of the core object the plugin reads while imported."""

        def __init__(self) -> None:
            self.data: dict[str, Any] = {}
            self.config = types.SimpleNamespace(time_zone="UTC", units=None)
            self.states = _StatesStub()
            self.services = _Placeholder("services")
            self.bus = _Placeholder("bus")
            self.http = _Placeholder("http")
            self.loop = None
            self.config_entries = _ConfigEntriesManager()

        def async_create_task(self, coro: Any) -> Any:
            return coro

        def add_job(self, target: Any, *args: Any, **kwargs: Any) -> Any:
            return None

        def async_run_hass_job(self, job: Any, *args: Any) -> Any:
            return None

    class Event:
        """Event stub: carries its data and its context."""

        def __init__(self, event_type: str, data: dict | None = None) -> None:
            self.event_type = event_type
            self.data = data or {}
            self.context = Context()

    class Context:
        """Context stub carrying an optional user id."""

        def __init__(self, user_id: str | None = None) -> None:
            self.id = "context-id"
            self.user_id = user_id

    class ServiceResponse:
        """Service response stub."""

        def __init__(self, data: dict | None = None) -> None:
            self.data = data or {}

    def callback(func: Callable) -> Callable:
        return func

    core_module = _module(
        "homeassistant.core",
        HomeAssistant=HomeAssistant,
        Event=Event,
        Context=Context,
        ServiceResponse=ServiceResponse,
        CALLBACK_TYPE=CALLBACK_TYPE,
        callback=callback,
    )

    # -- homeassistant.const ---------------------------------------------
    _module(
        "homeassistant.const",
        ATTR_ENTITY_ID="entity_id",
        ATTR_NAME="name",
        CONF_NAME="name",
        MAJOR_VERSION=0,
        MINOR_VERSION=0,
        PATCH_VERSION="stub",
    )

    # -- homeassistant.exceptions ----------------------------------------
    class HomeAssistantError(Exception):
        """Home Assistant error stub."""

    class ConfigEntryError(HomeAssistantError):
        """Config entry error stub."""

    class ConfigEntryNotReady(HomeAssistantError):
        """Config entry not ready stub."""

    class ServiceValidationError(HomeAssistantError):
        """Service validation error stub."""

    _module(
        "homeassistant.exceptions",
        HomeAssistantError=HomeAssistantError,
        ConfigEntryError=ConfigEntryError,
        ConfigEntryNotReady=ConfigEntryNotReady,
        ServiceValidationError=ServiceValidationError,
    )

    # -- homeassistant.helpers -------------------------------------------
    helpers_module = _module("homeassistant.helpers")

    class DeviceInfo(dict):
        """Device registry info stub: a plain dict with attribute access."""

        def __getattr__(self, item: str) -> Any:
            try:
                return self[item]
            except KeyError as err:
                raise AttributeError(item) from err

    class _FakeRegistry:
        """Shared shape of the entity and device registry stubs."""

        def __init__(self) -> None:
            self.entities: dict[str, Any] = {}
            self.deleted_entities: dict[str, Any] = {}
            self.devices: dict[str, Any] = {}

        def async_get(self, entity_id: str) -> Any:
            return self.entities.get(entity_id)

        def async_get_entity_id(
            self, domain: str, platform: str, unique_id: str
        ) -> str | None:
            for entity_id, entry in self.entities.items():
                if (
                    entry.domain == domain
                    and entry.platform == platform
                    and entry.unique_id == unique_id
                ):
                    return entity_id
            return None

        def async_get_or_create(
            self,
            domain: str,
            platform: str,
            unique_id: str,
            *,
            suggested_object_id: str | None = None,
            config_entry: Any = None,
            **kwargs: Any,
        ) -> Any:
            existing = self.async_get_entity_id(domain, platform, unique_id)
            if existing is not None:
                return self.entities[existing]
            entity_id = f"{domain}.{suggested_object_id or unique_id}"
            entry = types.SimpleNamespace(
                entity_id=entity_id,
                domain=domain,
                platform=platform,
                unique_id=unique_id,
                config_entry_id=getattr(config_entry, "entry_id", None),
                device_id=kwargs.get("device_id"),
                disabled_by=None,
                original_name=kwargs.get("original_name"),
            )
            self.entities[entity_id] = entry
            return entry

        def async_update_entity(self, entity_id: str, **changes: Any) -> Any:
            entry = self.entities.pop(entity_id, None)
            if entry is None:
                return None
            new_entity_id = changes.pop("new_entity_id", entity_id)
            for key, value in changes.items():
                setattr(entry, key, value)
            entry.entity_id = new_entity_id
            self.entities[new_entity_id] = entry
            return entry

    entity_registry_module = _module(
        "homeassistant.helpers.entity_registry",
        async_get=lambda hass: hass.data.setdefault("entity_registry", _FakeRegistry()),
        RegistryEntry=types.SimpleNamespace,
        RegistryEntryDisabler=types.SimpleNamespace,
        RegistryEntryHider=types.SimpleNamespace,
        async_entries_for_device=lambda registry, device_id, **kw: [
            e for e in registry.entities.values() if e.device_id == device_id
        ],
        async_entries_for_config_entry=lambda registry, config_entry_id: [
            e
            for e in registry.entities.values()
            if e.config_entry_id == config_entry_id
        ],
    )

    device_registry_module = _module(
        "homeassistant.helpers.device_registry",
        DeviceInfo=DeviceInfo,
        async_get=lambda hass: hass.data.setdefault("device_registry", _FakeRegistry()),
        async_entries_for_config_entry=lambda registry, config_entry_id: [],
    )

    storage_module = _module("homeassistant.helpers.storage")

    class Store:
        """Storage stub kept in memory, per store key."""

        _data: dict[str, Any] = {}

        def __init__(self, hass: Any, version: int, key: str) -> None:
            self.hass = hass
            self.version = version
            self.key = key

        async def async_load(self) -> Any:
            return Store._data.get(self.key)

        async def async_save(self, data: Any) -> None:
            Store._data[self.key] = data

        async def async_delay_save(self, data_func: Callable, delay: float) -> None:
            Store._data[self.key] = data_func()

        async def async_remove(self) -> None:
            Store._data.pop(self.key, None)

    storage_module.Store = Store

    dispatcher_module = _module("homeassistant.helpers.dispatcher")

    def async_dispatcher_send(hass: Any, signal: str, *args: Any) -> None:
        hass.data.setdefault("__dispatcher__", {})
        for listener in hass.data["__dispatcher__"].get(signal, []):
            listener(*args)

    def async_dispatcher_connect(
        hass: Any, signal: str, target: Callable
    ) -> Callable[[], None]:
        hass.data.setdefault("__dispatcher__", {}).setdefault(signal, []).append(target)

        def _unsub() -> None:
            hass.data["__dispatcher__"][signal].remove(target)

        return _unsub

    dispatcher_module.async_dispatcher_send = async_dispatcher_send
    dispatcher_module.async_dispatcher_connect = async_dispatcher_connect

    class Entity:
        """Entity stub with the attribute surface subclasses rely on."""

        registry_entry = None
        entity_id: str | None = None
        hass: Any = None
        unique_id: str | None = None
        _attr_device_info = None
        _attr_name = None
        _attr_unique_id = None
        _attr_entity_category = None
        _attr_should_poll = False

        def async_write_ha_state(self) -> None:
            return None

        def async_on_remove(self, func: Callable) -> None:
            self._on_remove = getattr(self, "_on_remove", [])
            self._on_remove.append(func)

        @property
        def device_info(self) -> Any:
            return self._attr_device_info

        @property
        def unique_id(self) -> str | None:  # type: ignore[override]
            return self._attr_unique_id

        @property
        def name(self) -> Any:
            return self._attr_name

    entity_module = _module(
        "homeassistant.helpers.entity",
        Entity=Entity,
        EntityCategory=_enum("EntityCategory", "CONFIG", "DIAGNOSTIC"),
        DeviceInfo=DeviceInfo,
    )

    restore_state_module = _module("homeassistant.helpers.restore_state")

    class RestoreEntity:
        """Restore stub: returns whatever the fake hass was told to return."""

        async def async_get_last_state(self) -> Any:
            return getattr(self, "_last_state", None)

        def async_get_last_extra_data(self) -> Any:
            return getattr(self, "_last_extra_data", None)

    restore_state_module.RestoreEntity = RestoreEntity
    restore_state_module.RestoreStateData = types.SimpleNamespace
    restore_state_module.async_get = lambda hass: hass.data.setdefault(
        "restore_state", types.SimpleNamespace(last_states={}, extra_data={})
    )

    entity_platform_module = _module(
        "homeassistant.helpers.entity_platform",
        AddEntitiesCallback=Callable,
    )

    entity_component_module = _module(
        "homeassistant.helpers.entity_component",
        EntityComponent=_Placeholder("EntityComponent"),
    )

    network_module = _module(
        "homeassistant.helpers.network",
        get_url=lambda hass, **kwargs: "http://127.0.0.1:8123",
    )

    class _Selector:
        """Selector stub: keeps the configuration it was built with.

        In Home Assistant a selector is a **callable** whose ``__call__``
        validates the submitted value; that is what makes ``vol.Schema`` accept
        it as a scalar validator. Le stub garde la même forme, sinon
        la construction d'un schéma génère une erreur ``SchemaError: type de données de schéma non pris en charge``.
        """

        def __init__(self, config: Any = None) -> None:
            self.config = config

        def __call__(self, data: Any) -> Any:
            """Accepter la valeur, comme un sélecteur sans contrainte le ferait."""
            return data

        def __repr__(self) -> str:
            return f"<{type(self).__name__} {self.config!r}>"

    def _selector_factory(config: Any = None) -> _Selector:
        return _Selector(config)

    selector_module = _module(
        "homeassistant.helpers.selector",
        EntitySelector=_selector_factory,
        EntitySelectorConfig=dict,
        NumberSelector=_selector_factory,
        NumberSelectorConfig=dict,
        NumberSelectorMode=_enum("NumberSelectorMode", "BOX", "SLIDER"),
        BooleanSelector=_selector_factory,
        SelectSelector=_selector_factory,
        SelectSelectorConfig=dict,
        SelectOption=dict,
        SelectSelectorMode=_enum("SelectSelectorMode", "LIST", "DROPDOWN"),
    )

    config_validation_module = _module(
        "homeassistant.helpers.config_validation",
        config_entry_only_config_schema=lambda domain: {},
    )

    issue_registry_module = _module(
        "homeassistant.helpers.issue_registry",
        async_create_issue=lambda *a, **k: None,
        async_delete_issue=lambda *a, **k: None,
    )

    typing_module = _module("homeassistant.helpers.typing")
    typing_module.ConfigType = dict
    typing_module.StateType = Any

    helpers_module.storage = storage_module
    helpers_module.dispatcher = dispatcher_module
    helpers_module.entity = entity_module
    helpers_module.entity_registry = entity_registry_module
    helpers_module.device_registry = device_registry_module
    helpers_module.restore_state = restore_state_module
    helpers_module.entity_platform = entity_platform_module
    helpers_module.entity_component = entity_component_module
    helpers_module.network = network_module
    helpers_module.selector = selector_module
    helpers_module.config_validation = config_validation_module
    helpers_module.issue_registry = issue_registry_module
    helpers_module.typing = typing_module

    # -- homeassistant.components ----------------------------------------
    components_module = _module("homeassistant.components")

    class HomeAssistantView:
        """HTTP view stub: only the class identity is used at import time."""

        url = ""
        name = ""
        requires_auth = True

    http_module = _module(
        "homeassistant.components.http",
        HomeAssistantView=HomeAssistantView,
        StaticPathConfig=_Placeholder("StaticPathConfig"),
        async_register_static_paths=lambda hass, configs: None,
    )
    http_auth_module = _module(
        "homeassistant.components.http.auth",
        async_sign_path=lambda hass, path, expiration: path,
    )
    http_module.auth = http_auth_module

    climate_module = _module(
        "homeassistant.components.climate",
        ClimateEntity=Entity,
        DOMAIN="climate",
        ATTR_TEMPERATURE="temperature",
        ATTR_HVAC_MODE="hvac_mode",
        ATTR_TARGET_TEMP_HIGH="target_temp_high",
        ATTR_TARGET_TEMP_LOW="target_temp_low",
        ClimateEntityFeature=_enum(
            "ClimateEntityFeature",
            "TARGET_TEMPERATURE",
            "TARGET_TEMPERATURE_RANGE",
            "TURN_ON",
            "TURN_OFF",
            "PRESET_MODE",
            "FAN_MODE",
            "SWING_MODE",
            "SWING_HORIZONTAL_MODE",
        ),
        HVACMode=_enum(
            "HVACMode",
            "OFF",
            "HEAT",
            "COOL",
            "HEAT_COOL",
            "AUTO",
            "DRY",
            "FAN_ONLY",
        ),
    )

    switch_module = _module("homeassistant.components.switch", SwitchEntity=Entity)

    # ``homeassistant.components.climate`` is a package in Home Assistant: the
    # constants live in ``climate.const`` and the entity in ``climate.__init__``.
    # The stub must expose the same shape, or an import of the submodule fails.
    climate_module.__path__ = []  # type: ignore[attr-defined]
    climate_const_module = _module(
        "homeassistant.components.climate.const",
        DOMAIN="climate",
        ATTR_TEMPERATURE="temperature",
        ATTR_HVAC_MODE="hvac_mode",
        ATTR_TARGET_TEMP_HIGH="target_temp_high",
        ATTR_TARGET_TEMP_LOW="target_temp_low",
        ATTR_PRESET_MODE="preset_mode",
        HVACMode=climate_module.HVACMode,
        ClimateEntityFeature=climate_module.ClimateEntityFeature,
    )
    climate_module.const = climate_const_module

    websocket_api_module = _module("homeassistant.components.websocket_api")

    class _WebsocketDecorator:
        """Decorator stub recording the commands registered by the plugin."""

        def __init__(self) -> None:
            self.commands: dict[str, Callable] = {}

        def websocket_command(self, schema: dict) -> Callable:
            def _decorator(func: Callable) -> Callable:
                func._ws_schema = schema  # type: ignore[attr-defined]
                self.commands[schema.get("type", "unknown")] = func
                return func

            return _decorator

        @staticmethod
        def require_admin(func: Callable) -> Callable:
            return func

        def async_register_command(self, hass: Any, handler: Callable) -> None:
            schema = getattr(handler, "_ws_schema", {})
            self.commands[schema.get("type", "unknown")] = handler

    _ws = _WebsocketDecorator()
    websocket_api_module.websocket_command = _ws.websocket_command
    websocket_api_module.require_admin = _ws.require_admin
    websocket_api_module.async_register_command = _ws.async_register_command
    websocket_api_module.ActiveConnection = _Placeholder("ActiveConnection")
    websocket_api_module.async_response = lambda *a, **k: None
    websocket_api_module.async_handle_exception = lambda *a, **k: None
    websocket_api_module.async_respond = lambda *a, **k: None
    websocket_api_module.connection_class = lambda cls: cls
    websocket_api_module.event_message = lambda *a, **k: None

    components_module.climate = climate_module
    components_module.switch = switch_module
    components_module.http = http_module
    components_module.websocket_api = websocket_api_module

    # -- homeassistant.config_entries ------------------------------------
    config_entries_module = _module("homeassistant.config_entries")

    class ConfigEntry:
        """Config entry stub: data, options and state only."""

        def __init__(
            self,
            domain: str = INTEGRATION_NAME,
            entry_id: str = "entry-id",
            unique_id: str | None = None,
            data: dict | None = None,
            options: dict | None = None,
            title: str = "Instance",
        ) -> None:
            self.domain = domain
            self.entry_id = entry_id
            self.unique_id = unique_id
            self.data = dict(data or {})
            self.options = dict(options or {})
            self.title = title
            self.state = _EnumLike("LOADED")
            self.runtime_data = None

        def __repr__(self) -> str:
            return f"<ConfigEntry {self.domain}/{self.entry_id}>"

    class AbortFlow(Exception):
        """Raised by a flow to end itself with a reason, as Home Assistant does."""

        def __init__(self, reason: str) -> None:
            super().__init__(reason)
            self.reason = reason

    class ConfigFlow:
        """Config flow stub: records the steps and aborts of a flow."""

        domain: str | None = None

        def __init_subclass__(cls, *, domain: str | None = None, **kwargs: Any) -> None:
            """Accept the ``domain=`` keyword Home Assistant allows on subclasses.

            Home Assistant declares a flow as ``class X(ConfigFlow, domain="y")``,
            so the keyword arrives at class creation and must be consumed here
            rather than forwarded to ``object.__init__subclass__``.
            """
            super().__init_subclass__(**kwargs)
            if domain is not None:
                cls.domain = domain
            elif getattr(cls, "domain", None) is None:
                cls.domain = INTEGRATION_NAME

        def __init__(self, *args: Any, **kwargs: Any) -> None:
            self.hass = kwargs.get("hass")
            self.context: dict[str, Any] = {}
            self.unique_id: str | None = None
            self.aborted = False

        async def async_set_unique_id(self, unique_id: str, **kwargs: Any) -> None:
            self.unique_id = unique_id

        def _abort_if_unique_id_configured(self, **kwargs: Any) -> None:
            """Raise when an entry already holds this flow's unique id.

            Home Assistant raises ``AbortFlow`` here; the stub raises the
            equivalent, so a flow that relies on this guard cannot pass while
            the real one would refuse it.
            """
            del kwargs
            if self.unique_id is None or self.hass is None:
                return
            domain = type(self).domain
            existing = self.hass.config_entries.async_entries(domain)
            if any(entry.unique_id == self.unique_id for entry in existing):
                raise AbortFlow("already_configured")

        def async_abort(self, reason: str, **kwargs: Any) -> dict[str, Any]:
            self.aborted = True
            return {"type": "abort", "reason": reason}

        def async_create_entry(
            self, title: str = "", data: dict | None = None, **kwargs: Any
        ) -> dict[str, Any]:
            return {"type": "create_entry", "title": title, "data": data or {}}

        def async_show_form(self, step_id: str = "", **kwargs: Any) -> dict[str, Any]:
            return {"type": "form", "step_id": step_id, **kwargs}

        def async_update_reload_and_abort(
            self, entry: Any, **kwargs: Any
        ) -> dict[str, Any]:
            """Apply the update, as Home Assistant does before aborting.

            The real implementation updates the entry (data/options/title) and
            then aborts the flow. A stub that only aborted would let a broken
            reconfigure pass its test, so the update is really applied here.
            """
            if self.hass is not None:
                self.hass.config_entries.async_update_entry(entry, **kwargs)
            return {
                "type": "abort",
                "reason": kwargs.get("reason", "reconfigure_successful"),
            }

    class OptionsFlow:
        """Options flow stub carrying the entry being edited."""

        def __init__(self, *args: Any, **kwargs: Any) -> None:
            self.config_entry = args[0] if args else kwargs.get("config_entry")
            self.hass = kwargs.get("hass")

        def async_create_entry(
            self, title: str = "", data: dict | None = None
        ) -> dict[str, Any]:
            return {"type": "create_entry", "title": title, "data": data or {}}

        def async_show_form(self, step_id: str = "", **kwargs: Any) -> dict[str, Any]:
            return {"type": "form", "step_id": step_id, **kwargs}

    config_entries_module.ConfigEntry = ConfigEntry
    config_entries_module.ConfigFlow = ConfigFlow
    config_entries_module.OptionsFlow = OptionsFlow
    config_entries_module.AbortFlow = AbortFlow

    data_entry_flow_module = _module("homeassistant.data_entry_flow")
    data_entry_flow_module.FlowResultType = _enum(
        "FlowResultType", "FORM", "CREATE_ENTRY", "ABORT", "MENU", "SHOW_PROGRESS"
    )
    data_entry_flow_module.FlowHandler = _Placeholder("FlowHandler")

    loader_module = _module("homeassistant.loader")

    class _Integration:
        """Integration manifest stub."""

        def __init__(self, version: str = "0.0.0") -> None:
            self.version = version
            self.domain = INTEGRATION_NAME

    async def async_get_integration(hass: Any, domain: str) -> _Integration:
        return _Integration()

    loader_module.async_get_integration = async_get_integration
    loader_module.Integration = _Integration

    setup_module = _module(
        "homeassistant.setup",
        async_setup_component=lambda hass, domain, config: True,
    )

    # -- homeassistant root ----------------------------------------------
    homeassistant_module = _module("homeassistant")
    homeassistant_module.core = core_module
    homeassistant_module.const = sys.modules["homeassistant.const"]
    homeassistant_module.exceptions = sys.modules["homeassistant.exceptions"]
    homeassistant_module.helpers = helpers_module
    homeassistant_module.components = components_module
    homeassistant_module.config_entries = config_entries_module
    homeassistant_module.data_entry_flow = data_entry_flow_module
    homeassistant_module.loader = loader_module
    homeassistant_module.setup = setup_module
    homeassistant_module.util = util_module
    homeassistant_module.__stub_ready__ = True  # type: ignore[attr-defined]


# ---------------------------------------------------------------------------
# Third-party packages
# ---------------------------------------------------------------------------


def _ensure_vtherm_api() -> None:
    """Load the real ``vtherm_api`` package, never a stub.

    The policy consumes published protocols; a stub would let a test pass while
    the real contract differs. When the package cannot be imported the suite
    stops here with an explicit message instead of silently degrading.
    """
    try:
        importlib.import_module("vtherm_api")
        return
    except ImportError:
        pass

    _ensure_sibling_on_path()

    try:
        importlib.import_module("vtherm_api")
    except ImportError as err:  # pragma: no cover - environment problem
        raise RuntimeError(
            "vtherm_api is required by the test suite. Install it with "
            "`pip install -e ../vtherm_api` or keep the sibling checkout at "
            f"{SIBLING_ROOTS[0]}."
        ) from err


# ---------------------------------------------------------------------------
# Bootstrap
# ---------------------------------------------------------------------------

_ensure_project_on_path()
_install_homeassistant_stubs()

# ``custom_components`` is a namespace package in Home Assistant: register it
# so that relative imports inside the integration resolve without an __init__.
_ensure_package("custom_components", CUSTOM_COMPONENTS_ROOT)
_ensure_vtherm_api()


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def hass() -> Any:
    """A fresh Home Assistant stand-in for one test.

    A new instance per test is what makes ``hass.data`` isolation real: the
    config-entry manager, the entity registry and the state machine all start
    empty, so a test cannot pass on state left by a previous one.
    """
    from homeassistant.core import HomeAssistant

    return HomeAssistant()


@pytest.fixture
def make_entry() -> Any:
    """Build a config entry of this integration without a home assistant."""
    from homeassistant.config_entries import ConfigEntry

    def _make(
        *,
        unique_id: str | None = None,
        data: dict[str, Any] | None = None,
        options: dict[str, Any] | None = None,
        title: str = "Instance",
        domain: str = "vtherm_follow_device_changes",
    ) -> Any:
        return ConfigEntry(
            domain=domain,
            unique_id=unique_id,
            data=data,
            options=options,
            title=title,
        )

    return _make


@pytest.fixture
def add_global_entry(hass: Any, make_entry: Any) -> Any:
    """Add the global entry, with optional overrides of the built-in values."""
    from custom_components.vtherm_follow_device_changes import config_store
    from custom_components.vtherm_follow_device_changes.const import DEFAULT_OPTIONS

    def _add(values: dict[str, Any] | None = None) -> Any:
        data = config_store.build_entry_data({**DEFAULT_OPTIONS, **(values or {})})
        entry = make_entry(unique_id=config_store.GLOBAL_ENTRY_UNIQUE_ID, data=data)
        return hass.config_entries.async_add(entry)

    return _add


@pytest.fixture
def add_dedicated_entry(hass: Any, make_entry: Any) -> Any:
    """Add a dedicated entry for one thermostat, completed from the defaults."""
    from custom_components.vtherm_follow_device_changes import config_store
    from custom_components.vtherm_follow_device_changes.const import DEFAULT_OPTIONS

    def _add(
        vtherm_uid: str = "vtherm-uid-1",
        values: dict[str, Any] | None = None,
    ) -> Any:
        data = config_store.build_entry_data(
            {**DEFAULT_OPTIONS, **(values or {})}, vtherm_uid
        )
        entry = make_entry(
            unique_id=f"{config_store.DEDICATED_UNIQUE_ID_PREFIX}{vtherm_uid}",
            data=data,
        )
        return hass.config_entries.async_add(entry)

    return _add


@pytest.fixture
def register_thermostat(hass: Any) -> Any:
    """Register a thermostat entity in the registry and its state machine.

    Both are needed by the config flow: the registry tells which integration
    provides the entity, and the state supplies the display name used in the
    entry title.
    """
    from homeassistant.helpers import entity_registry as er

    def _register(
        entity_id: str = "climate.thermostat",
        unique_id: str = "vtherm-uid-1",
        platform: str = "versatile_thermostat",
        name: str | None = None,
    ) -> Any:
        registry = er.async_get(hass)
        entry = registry.async_get_or_create(
            "climate",
            platform,
            unique_id,
            suggested_object_id=entity_id.split(".", 1)[1],
        )
        # Force the identifier: tests name it, and the platform suffix the stub
        # may have appended is not what the flow is expected to see.
        if entry.entity_id != entity_id:
            registry.async_update_entity(entry.entity_id, new_entity_id=entity_id)
        hass.states.set(entity_id, "heat", name=name or "Thermostat")
        return entry

    return _register
