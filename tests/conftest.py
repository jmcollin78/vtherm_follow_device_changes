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
from functools import wraps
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

    class _StaticPathConfig:
        """A static path registration, as Home Assistant stores it.

        The real class is a frozen dataclass whose fields are read by the HTTP
        component when it serves a request. A test that only checks "something
        was registered" would pass on a wrong path, so the fields are kept
        exactly as ``StaticPathConfig(url_path, path, cache_headers=...)``.
        """

        def __init__(
            self, url_path: str, path: str, cache_headers: bool = True
        ) -> None:
            self.url_path = url_path
            self.path = path
            self.cache_headers = cache_headers

        def __repr__(self) -> str:
            return f"<StaticPathConfig {self.url_path} -> {self.path}>"

    class _HttpStub:
        """The slice of ``hass.http`` the integration touches.

        Registering a static path is the only call: it is recorded, so a test can
        assert both the URL the bundle is served under and the folder it points
        at. ``raise_on_register`` lets a test reproduce the ``RuntimeError`` Home
        Assistant raises when the path is already served, which is what a reload
        must survive.
        """

        def __init__(self) -> None:
            self.static_paths: list[Any] = []
            self.raise_on_register: Exception | None = None

        async def async_register_static_paths(self, configs: list[Any]) -> None:
            """Register paths, refusing a duplicate like the real component.

            Home Assistant raises ``RuntimeError`` when a URL path is already
            served. Reproducing that refusal is what makes the integration's
            guard meaningful: without it a reload would silently register the
            same route twice and the test would still pass.
            """
            if self.raise_on_register is not None:
                raise self.raise_on_register
            for config in configs:
                if any(p.url_path == config.url_path for p in self.static_paths):
                    raise RuntimeError(
                        f"Static path already registered: {config.url_path}"
                    )
                self.static_paths.append(config)

    class _ConfigEntriesManager:
        """In-memory stand-in for ``hass.config_entries``.

        Only the surface the plugin touches is provided: listing the entries of
        a domain, fetching one by id, adding one, updating one, and the platform
        forwarding the entry setup drives. Adding an entry allocates a
        deterministic id, so a test can name an entry it did not create without
        depending on the order of creation.
        """

        def __init__(self) -> None:
            self._entries: dict[str, Any] = {}
            self._next_id = 1
            #: Platforms forwarded per entry id, as the plugin asked for them.
            self.forwarded: dict[str, list[str]] = {}
            #: Platforms unloaded per entry id.
            self.unloaded: dict[str, list[str]] = {}
            #: Unload result, so a test can make a platform refuse to unload.
            self.unload_result = True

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
            """Add an entry and expose its setup as an awaitable.

            ``ConfigEntries.async_add`` is a coroutine on a real core: it stores
            the entry and then sets it up. The stub stores the entry
            **synchronously** — the fixtures create entries that a test inspects
            without loading anything — and returns an object that performs the
            setup when awaited, and does nothing when it is not. That is
            deliberately not a coroutine: a coroutine a test never awaits would
            raise ``RuntimeWarning`` at collection, whereas an awaitable object
            that is ignored is simply an entry that stays unloaded, exactly like
            today's fixtures.
            """
            entry.entry_id = f"entry-{self._next_id}"
            self._next_id += 1
            self._entries[entry.entry_id] = entry
            async_dispatcher_send(self._hass, "config_entry_changed", "added", entry)
            return _EntrySetup(self._hass, entry)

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
            async_dispatcher_send(self._hass, "config_entry_changed", "updated", entry)
            return entry

        def async_remove(self, entry_id: str) -> Any:
            entry = self._entries.pop(entry_id)
            async_dispatcher_send(self._hass, "config_entry_changed", "removed", entry)

            class Removal:
                def __await__(self):
                    async def result():
                        return {"require_restart": False}
                    return result().__await__()

            return Removal()

        async def async_forward_entry_setups(
            self, entry: Any, platforms: tuple[str, ...] | list[str]
        ) -> None:
            """Run the platform setups, as Home Assistant does on entry load.

            The integration's own ``async_setup_entry`` is what the real core
            calls; the stub calls it so a test exercises the same path. Each
            platform module is **imported** first, exactly as the real component
            does: reading ``sys.modules`` alone would find the module only when
            something else happened to import it, so a platform that the
            integration never imports eagerly would silently never be set up —
            and the test would pass on a wiring that creates no entity.
            """
            self.forwarded[entry.entry_id] = list(platforms)
            for platform in platforms:
                module_name = f"custom_components.{entry.domain}.{platform}"
                try:
                    module = importlib.import_module(module_name)
                except ImportError:
                    continue
                setup = getattr(module, "async_setup_entry", None)
                if setup is None:
                    continue
                callback = self.platform_callback(entry)
                await setup(self._hass, entry, callback)

        async def async_unload_platforms(
            self, entry: Any, platforms: tuple[str, ...] | list[str]
        ) -> bool:
            """Record an unload and report the configured result."""
            self.unloaded[entry.entry_id] = list(platforms)
            return bool(self.unload_result)

        def platform_callback(self, entry: Any) -> Any:
            """Return the add-entities callback a platform setup receives.

            The callback records what each platform added, so a test can inspect
            the entities the plugin decided to create without a running core.
            """

            def _add(entities: list[Any]) -> None:
                self._hass.data.setdefault("__added_entities__", []).extend(entities)

            return _add

    class HomeAssistant:
        """The slice of the core object the plugin reads while imported."""

        def __init__(self) -> None:
            self.data: dict[str, Any] = {}
            self.config = types.SimpleNamespace(
                time_zone="UTC", units=None, components=set()
            )
            self.states = _StatesStub()
            self.services = _Placeholder("services")
            self.bus = _BusStub()
            self.http = _HttpStub()
            self.loop = None
            self.config_entries = _ConfigEntriesManager()
            self.config_entries._hass = self
            #: Tasks created through ``async_create_task``, awaited by
            #: :meth:`async_drain` so a test can observe their effect.
            self._pending_tasks: list[Any] = []

        def async_create_task(self, coro: Any, *args: Any, **kwargs: Any) -> Any:
            """Record the coroutine, so a test can await it deterministically.

            A real core schedules the task on the event loop. The stub keeps it
            instead of letting it run in an unpredictable order, and :meth:`async_drain`
            runs them when the test asks for the effect.
            """
            del args, kwargs
            self._pending_tasks.append(coro)
            return coro

        async def async_drain(self) -> None:
            """Run every pending task, newest last, until none is left."""
            while self._pending_tasks:
                coro = self._pending_tasks.pop(0)
                result = coro
                if hasattr(coro, "__await__"):
                    result = await coro
                if result is not None and hasattr(result, "__await__"):
                    await result

        def _discard_pending_tasks(self) -> None:
            """Close the coroutines a test never drained.

            :meth:`async_create_task` records instead of scheduling, so a test
            that only checks the immediate effect leaves its tasks pending. A
            real core always runs them; closing them here keeps that artefact of
            the stub out of the warnings summary without hiding a real defect.
            """
            while self._pending_tasks:
                coro = self._pending_tasks.pop()
                close = getattr(coro, "close", None)
                if close is not None:
                    close()

        def add_job(self, target: Any, *args: Any, **kwargs: Any) -> Any:
            return None

        def async_run_hass_job(self, job: Any, *args: Any) -> None:
            return None

    class _BusStub:
        """Minimal event bus: listeners are stored and can be fired by a test."""

        def __init__(self) -> None:
            self.listeners: dict[str, list[Any]] = {}
            self.events: list[Any] = []

        def async_listen(
            self, event_type: str, callback: Any, *args: Any, **kwargs: Any
        ) -> Any:
            del args, kwargs
            self.listeners.setdefault(event_type, []).append(callback)

            def _unsub() -> None:
                self.listeners[event_type].remove(callback)

            return _unsub

        def async_fire(self, event_type: str, data: dict | None = None) -> None:
            """Fire an event to the registered listeners."""
            event = Event(event_type, data)
            self.events.append(event)
            for listener in list(self.listeners.get(event_type, [])):
                listener(event)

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
        """Mark ``func`` as safe to run on the event loop.

        Home Assistant's own ``callback`` sets this marker and returns the function
        unchanged, so the stub does the same: a test can then assert that a
        callback handed to a Home Assistant API carries it.
        """
        setattr(func, "_hass_callback", True)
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
        EntityCategory=_enum("EntityCategory", "CONFIG", "DIAGNOSTIC"),
        STATE_ON="on",
        STATE_OFF="off",
        STATE_UNAVAILABLE="unavailable",
        STATE_UNKNOWN="unknown",
    )

    # -- homeassistant.exceptions ----------------------------------------
    class HomeAssistantError(Exception):
        """Home Assistant error stub.

        The real class accepts ``translation_domain``, ``translation_key`` and
        ``translation_placeholders``: a plugin raises errors that are translated
        by the frontend, and the attributes must survive so a test can assert
        what a refusal names. They are kept here instead of being swallowed.
        """

        def __init__(
            self,
            message: str = "",
            *,
            translation_domain: str | None = None,
            translation_key: str | None = None,
            translation_placeholders: dict[str, Any] | None = None,
        ) -> None:
            super().__init__(message)
            self.translation_domain = translation_domain
            self.translation_key = translation_key
            self.translation_placeholders = translation_placeholders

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

        def __init__(self, hass: Any = None) -> None:
            self.hass = hass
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
                options={},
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

        def async_update_entity_options(
            self, entity_id: str, domain: str, options: dict[str, Any]
        ) -> Any:
            """Store the per-integration options of a registry entry.

            Home Assistant keeps these in ``entry.options[domain]``; the plugin
            uses them for the adoption flag, which must survive a restart.
            """
            entry = self.entities.get(entity_id)
            if entry is None:
                return None
            entry.options = {
                **dict(getattr(entry, "options", None) or {}),
                domain: options,
            }
            return entry

        def async_update_entity_platform(
            self,
            entity_id: str,
            new_platform: str,
            *,
            new_unique_id: str | None = None,
            new_config_entry_id: str | None = None,
            **_ignored: Any,
        ) -> Any:
            """Move a registry entry to another integration, keeping its id.

            This is the operation the plugin uses to take over the switch the core
            left behind, so the stub refuses it under the same condition as Home
            Assistant: an entity that currently publishes a state cannot be
            migrated, and neither can one linked to a config entry unless the new
            one is named.
            """

            if entity_id in self.hass.data.get("entity_sources", {}):
                raise ValueError(
                    "Only entities that haven't been loaded can be migrated"
                )
            entry = self.entities.get(entity_id)
            if entry is None:
                raise KeyError(entity_id)
            if new_config_entry_id is None and getattr(
                entry, "config_entry_id", None
            ):
                raise ValueError(
                    f"new_config_entry_id required because {entity_id} is already "
                    "linked to a config entry"
                )
            entry.platform = new_platform
            if new_unique_id is not None:
                entry.unique_id = new_unique_id
            if new_config_entry_id is not None:
                entry.config_entry_id = new_config_entry_id
            return entry

        def async_remove(self, entity_id: str) -> None:
            """Remove a live entry, moving it to the deleted ones.

            Home Assistant keeps removed entries in ``deleted_entities`` so the
            identifier is not reused accidentally; the plugin relies on that to
            find the historical switch after its removal.
            """
            entry = self.entities.pop(entity_id, None)
            if entry is not None:
                self.deleted_entities[entity_id] = entry

    def _entity_registry_get(hass: Any) -> Any:
        """Return the shared entity registry of ``hass``.

        The stub keeps one registry per ``hass`` so a test that inserts a row
        before the plugin runs sees the same rows the plugin sees.
        """
        registry = hass.data.get("entity_registry")
        if registry is None:
            registry = _FakeRegistry(hass)
            hass.data["entity_registry"] = registry
        return registry

    entity_registry_module = _module(
        "homeassistant.helpers.entity_registry",
        async_get=_entity_registry_get,
        RegistryEntry=types.SimpleNamespace,
        RegistryEntryDisabler=types.SimpleNamespace,
        RegistryEntryHider=types.SimpleNamespace,
        EVENT_ENTITY_REGISTRY_UPDATED="entity_registry_updated",
        async_entries_for_device=lambda registry, device_id, **kw: [
            e for e in registry.entities.values() if e.device_id == device_id
        ],
        async_entries_for_config_entry=lambda registry, config_entry_id: [
            e
            for e in registry.entities.values()
            if e.config_entry_id == config_entry_id
        ],
    )

    class _DeviceRegistry(_FakeRegistry):
        """Device registry stub: devices are looked up by device id."""

        def async_get(self, device_id: str) -> Any:
            return self.devices.get(device_id)

        def async_get_or_create(
            self,
            *,
            config_entry_id: str | None = None,
            identifiers: Any = None,
            **kwargs: Any,
        ) -> Any:
            for device in self.devices.values():
                if identifiers and set(identifiers) & set(device.identifiers):
                    return device
            device_id = f"device-{len(self.devices) + 1}"
            device = types.SimpleNamespace(
                id=device_id,
                identifiers=set(identifiers or ()),
                name=kwargs.get("name"),
                name_by_user=None,
                config_entries={config_entry_id} if config_entry_id else set(),
            )
            self.devices[device_id] = device
            return device

    device_registry_module = _module(
        "homeassistant.helpers.device_registry",
        DeviceInfo=DeviceInfo,
        DeviceEntry=types.SimpleNamespace,
        async_get=lambda hass: hass.data.setdefault(
            "device_registry", _DeviceRegistry()
        ),
        async_entries_for_config_entry=lambda registry, config_entry_id: [
            device
            for device in getattr(registry, "devices", {}).values()
            if config_entry_id in getattr(device, "config_entries", set())
        ],
        EVENT_DEVICE_REGISTRY_UPDATED="device_registry_updated",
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

        async def async_added_to_hass(self) -> None:
            """Lifecycle hook, awaited by every entity on add."""
            return None

        async def async_will_remove_from_hass(self) -> None:
            """Lifecycle hook, awaited on removal."""
            return None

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
        # The real function reports the entities that currently publish a state,
        # keyed by entity_id. The stub reports none, so the "identifier is still
        # live" guard never blocks the tests unless one installs a mapping.
        entity_sources=lambda hass: dict(hass.data.get("entity_sources", {})),
    )

    restore_state_module = _module("homeassistant.helpers.restore_state")

    class ExtraStoredData:
        """Base class of a restorable payload, as the real API declares it.

        The real class is abstract with a single ``as_dict`` requirement; the
        stub keeps the same surface so a subclass declaring only ``as_dict``
        instantiates exactly as it does in Home Assistant.
        """

        def as_dict(self) -> dict[str, Any]:
            """Return the payload to persist."""
            raise NotImplementedError

    class RestoreEntity(Entity):
        """Restore stub: returns whatever the fake hass was told to return.

        It inherits :class:`Entity` like the real class does, so the
        ``super().async_added_to_hass()`` call of a restoring entity resolves
        instead of raising ``AttributeError``.
        """

        async def async_get_last_state(self) -> Any:
            return getattr(self, "_last_state", None)

        async def async_get_last_extra_data(self) -> Any:
            """Return the stored extra payload, as the real API does (async)."""
            return getattr(self, "_last_extra_data", None)

    restore_state_module.RestoreEntity = RestoreEntity
    restore_state_module.ExtraStoredData = ExtraStoredData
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
        it as a scalar validator. The stub keeps the same shape, otherwise
        building a schema raises ``SchemaError: unsupported schema data type``.

        ``__call__`` mirrors core's coercion rather than passing values through:
        a stub that accepted anything would hide the very defect this suite
        exists to catch, because core applies the step schema to ``user_input``
        before the handler runs.
        """

        #: Coercion applied by ``__call__``, as core's own selector applies it.
        coerce: Any = staticmethod(lambda value: value)

        def __init__(self, config: Any = None) -> None:
            self.config = config

        def __call__(self, data: Any) -> Any:
            """Coerce the value the way the real selector does."""
            return type(self).coerce(data)

        def __repr__(self) -> str:
            return f"<{type(self).__name__} {self.config!r}>"

    class _NumberSelector(_Selector):
        """``NumberSelector`` stub: core coerces the submitted value to ``float``."""

        coerce = staticmethod(float)

    class _BooleanSelector(_Selector):
        """``BooleanSelector`` stub: core coerces the submitted value to ``bool``."""

        coerce = staticmethod(bool)

    def _selector_factory(config: Any = None) -> _Selector:
        return _Selector(config)

    def _number_selector_factory(config: Any = None) -> _Selector:
        return _NumberSelector(config)

    def _boolean_selector_factory(config: Any = None) -> _Selector:
        return _BooleanSelector(config)

    selector_module = _module(
        "homeassistant.helpers.selector",
        EntitySelector=_selector_factory,
        EntitySelectorConfig=dict,
        NumberSelector=_number_selector_factory,
        NumberSelectorConfig=dict,
        NumberSelectorMode=_enum("NumberSelectorMode", "BOX", "SLIDER"),
        BooleanSelector=_boolean_selector_factory,
        SelectSelector=_selector_factory,
        SelectSelectorConfig=dict,
        SelectOption=dict,
        SelectSelectorMode=_enum("SelectSelectorMode", "LIST", "DROPDOWN"),
    )

    config_validation_module = _module(
        "homeassistant.helpers.config_validation",
        config_entry_only_config_schema=lambda domain: {},
        # ``cv.string`` is voluptuous' ``vol.Any(str, ...)`` marker: the WebSocket
        # schemas accept a thermostat identifier with it, and a stub without it
        # would refuse a schema the real core accepts.
        string=lambda value: (
            value
            if isinstance(value, str)
            else (_ for _ in ()).throw(ValueError("expected a string"))
        ),
    )

    issue_registry_module = _module(
        "homeassistant.helpers.issue_registry",
        async_create_issue=lambda *a, **k: None,
        async_delete_issue=lambda *a, **k: None,
    )

    # -- homeassistant.helpers.event -------------------------------------
    #: Delay callbacks scheduled through ``async_call_later``, per hass. A test
    #: fires them itself with :func:`run_scheduled`, so the timing of a retry is
    #: asserted rather than slept through.
    def async_call_later(
        hass: Any, delay: float, action: Callable
    ) -> Callable[[], None]:
        """Schedule ``action`` and return its canceller, without a real timer.

        Home Assistant runs ``action`` after ``delay`` seconds on the loop and
        returns a callable that cancels it. The stub records both, so a test can
        assert the delay and then decide when the callback runs.
        """
        scheduled = hass.data.setdefault("__scheduled__", [])
        record = {"delay": delay, "action": action, "cancelled": False}

        def _cancel() -> None:
            record["cancelled"] = True

        record["cancel"] = _cancel
        scheduled.append(record)
        return _cancel

    def async_track_time_interval(
        hass: Any, action: Callable, interval: Any
    ) -> Callable[[], None]:
        """Register a repeating callback without starting a timer."""
        listeners = hass.data.setdefault("__intervals__", [])
        listeners.append({"action": action, "interval": interval})

        def _unsub() -> None:
            listeners.remove({"action": action, "interval": interval})

        return _unsub

    def async_track_state_change_event(
        hass: Any, entity_ids: Any, action: Callable
    ) -> Callable[[], None]:
        """Register a state listener without a real event bus."""
        listeners = hass.data.setdefault("__state_listeners__", [])
        record = {"entity_ids": entity_ids, "action": action}
        listeners.append(record)

        def _unsub() -> None:
            listeners.remove(record)

        return _unsub

    event_module = _module(
        "homeassistant.helpers.event",
        async_call_later=async_call_later,
        async_track_time_interval=async_track_time_interval,
        async_track_state_change_event=async_track_state_change_event,
        EVENT_HOMEASSISTANT_STOP="homeassistant_stop",
    )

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
    helpers_module.event = event_module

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
        StaticPathConfig=_StaticPathConfig,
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
        """Decorator stub mirroring the real ``websocket_api`` module.

        The real decorators leave two attributes on the handler — ``_ws_command``
        and ``_ws_schema`` — and the registration reads exactly those. A stub that
        recorded commands by itself but never tagged the handler would let a plugin
        pass its tests while never being registrable on a real instance.
        """

        def __init__(self) -> None:
            self.commands: dict[str, Callable] = {}

        def websocket_command(self, schema: dict) -> Callable:
            """Tag a handler, as the real decorator does."""

            def _decorator(func: Callable) -> Callable:
                command = schema.get("type", "unknown")
                func._ws_schema = schema  # type: ignore[attr-defined]
                func._ws_command = command  # type: ignore[attr-defined]
                self.commands[command] = func
                return func

            return _decorator

        @staticmethod
        def require_admin(func: Callable) -> Callable:
            @wraps(func)
            def authorize(hass, connection, msg):
                if not getattr(getattr(connection, "user", None), "is_admin", False):
                    raise PermissionError("Administrator required")
                return func(hass, connection, msg)
            return authorize

        @staticmethod
        def async_response(func: Callable) -> Callable:
            """Return the handler unchanged, as the real decorator does.

            The real one wraps an async handler in a scheduler; the stub keeps the
            coroutine so a test can await it directly, which exercises the body
            the core would otherwise schedule.
            """
            return func

        def async_register_command(self, hass: Any, handler: Callable) -> None:
            """Record a command in ``hass.data``, where the real one keeps them."""
            command = getattr(handler, "_ws_command", None)
            if command is None:
                schema = getattr(handler, "_ws_schema", None) or {}
                command = schema.get("type", "unknown")
            self.commands[command] = handler
            hass.data.setdefault("websocket_api", {})[command] = (
                handler,
                getattr(handler, "_ws_schema", None),
            )

    _ws = _WebsocketDecorator()
    websocket_api_module.websocket_command = _ws.websocket_command
    websocket_api_module.require_admin = _ws.require_admin
    websocket_api_module.async_response = _ws.async_response
    websocket_api_module.async_register_command = _ws.async_register_command
    websocket_api_module.ActiveConnection = _Placeholder("ActiveConnection")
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

    class ConfigEntryState:
        LOADED = _EnumLike("LOADED")
        SETUP_ERROR = _EnumLike("SETUP_ERROR")
        NOT_LOADED = _EnumLike("NOT_LOADED")
        SETUP_RETRY = _EnumLike("SETUP_RETRY")
        #: The state the core integration is in while it sets itself up, which is
        #: exactly when its own switch may be about to publish the historical
        #: identifier: the plugin must wait rather than take a stale row over.
        SETUP_IN_PROGRESS = _EnumLike("SETUP_IN_PROGRESS")
        UNLOAD_IN_PROGRESS = _EnumLike("UNLOAD_IN_PROGRESS")

    config_entries_module.ConfigEntryState = ConfigEntryState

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
            **extra: Any,
        ) -> None:
            self.domain = domain
            self.entry_id = entry_id
            self.unique_id = unique_id
            self.data = dict(data or {})
            self.options = dict(options or {})
            self.title = title
            # The real constructor takes these keyword-only arguments and has no
            # default for most of them: an integration building an entry passes
            # them, so the stub must accept them rather than raise TypeError.
            self.source = extra.pop("source", "user")
            self.version = extra.pop("version", 1)
            self.minor_version = extra.pop("minor_version", 1)
            self.discovery_keys = extra.pop("discovery_keys", {})
            self.subentries_data = extra.pop("subentries_data", None)
            for key, value in extra.items():
                setattr(self, key, value)
            #: Callbacks run when the entry is unloaded, newest last.
            self._on_unload: list[Any] = []
            #: Update listeners registered through ``add_update_listener``.
            self.update_listeners: list[Any] = []
            self.state = ConfigEntryState.LOADED
            self.runtime_data = None

        def async_on_unload(self, func: Any) -> Any:
            """Record a callback to run on unload, as the real entry does."""
            self._on_unload.append(func)
            return func

        def add_update_listener(self, func: Any) -> Any:
            """Record an update listener and return its unsubscribe callback."""
            self.update_listeners.append(func)

            def _unsub() -> None:
                self.update_listeners.remove(func)

            return _unsub

        async def async_run_on_unload(self) -> None:
            """Run the recorded unload callbacks, newest first, once."""
            while self._on_unload:
                callback = self._on_unload.pop()
                result = callback()
                if hasattr(result, "__await__"):
                    await result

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

        def async_show_menu(
            self,
            *,
            step_id: str | None = None,
            menu_options: list | None = None,
            **kwargs,
        ) -> dict[str, Any]:
            """Show a menu, as Home Assistant does before dispatching an option.

            The real core returns ``menu_options`` back to the frontend and then
            re-enters the chosen step with ``user_input=None``; recording the
            options here lets a test walk the same route.
            """
            return {
                "type": "menu",
                "step_id": step_id,
                "menu_options": list(menu_options or []),
                **kwargs,
            }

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
    config_entries_module.ConfigEntryChange = types.SimpleNamespace(
        ADDED="added", UPDATED="updated", REMOVED="removed"
    )
    config_entries_module.SIGNAL_CONFIG_ENTRY_CHANGED = "config_entry_changed"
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

    instance = HomeAssistant()
    yield instance
    instance._discard_pending_tasks()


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
        # Built by the production factory, so the fixture cannot drift from the
        # entry the config flow creates: the thermostat lives under its config
        # entry id, which is the identity the reconcile path is keyed by.
        entry = config_store.build_dedicated_entry(hass, vtherm_uid, "Thermostat")
        if values:
            entry.data.update(config_store.build_entry_data(values, vtherm_uid))
        return hass.config_entries.async_add(entry)

    return _add


@pytest.fixture
def run_scheduled(hass: Any) -> Any:
    """Run the callbacks scheduled through ``async_call_later``.

    A retry is scheduled rather than slept through: the test asserts the delay it
    was given, then runs it explicitly once the world has changed, which makes the
    behaviour deterministic instead of timing-dependent.
    """

    async def _run(only_delay: float | None = None) -> int:
        records = list(hass.data.get("__scheduled__", []))
        ran = 0
        for record in records:
            if record["cancelled"]:
                continue
            if only_delay is not None and record["delay"] != only_delay:
                continue
            hass.data["__scheduled__"].remove(record)
            result = record["action"](None)
            await hass.async_drain()
            if hasattr(result, "__await__"):
                await result
            ran += 1
        return ran

    return _run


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


@pytest.fixture
def register_thermostat_entry(hass: Any) -> Any:
    """Register a thermostat integration entry and its climate entity.

    Eligibility is read from the thermostat **config entry** (its declared type),
    never guessed from the entity identifier. A test therefore has to create both:
    the entry that states the type, and the climate entity that ties the entry to a
    device, so the switch can be attached where Home Assistant would attach it.

    Args:
        vtherm_uid: The thermostat unique id, the plugin's stable reference.
        thermostat_type: The type stored in the entry data, e.g.
            ``thermostat_over_climate``.
        device: Whether to also create the device and link the entity to it.
        name: Display name of the thermostat device.

    Returns:
        The created config entry.
    """
    from homeassistant.config_entries import ConfigEntry
    from homeassistant.helpers import device_registry as dr
    from homeassistant.helpers import entity_registry as er

    def _register(
        vtherm_uid: str = "vtherm-uid-1",
        thermostat_type: str = "thermostat_over_climate",
        *,
        device: bool = True,
        name: str = "Thermostat",
    ) -> Any:
        entry = ConfigEntry(
            domain="versatile_thermostat",
            unique_id=vtherm_uid,
            data={"thermostat_type": thermostat_type},
            options={},
            title=name,
        )
        entry = hass.config_entries.async_add(entry)

        device_id = None
        if device:
            device_entry = dr.async_get(hass).async_get_or_create(
                config_entry_id=entry.entry_id,
                identifiers={("versatile_thermostat", vtherm_uid)},
                name=name,
            )
            device_id = device_entry.id

        entity_registry = er.async_get(hass)
        registry_entry = entity_registry.async_get_or_create(
            "climate",
            "versatile_thermostat",
            vtherm_uid,
            suggested_object_id=f"thermostat_{vtherm_uid}",
            config_entry=entry,
            device_id=device_id,
        )
        hass.states.set(registry_entry.entity_id, "heat", name=name)
        return entry

    return _register


@pytest.fixture
def add_switch_callback(hass: Any, add_global_entry: Any) -> Any:
    """Publish the switch platform callback, as a platform setup would.

    The switch is hosted by whichever applicable entry is loaded — its dedicated
    entry first, the global one otherwise — and its creation is driven by the
    thermostat lifecycle. A test that exercises that lifecycle must therefore make
    the platform callback available first, exactly like a real setup does.
    """
    from custom_components.vtherm_follow_device_changes import registry

    def _add(entry: Any | None = None) -> Any:
        from custom_components.vtherm_follow_device_changes import config_store
        from custom_components.vtherm_follow_device_changes.const import DOMAIN

        if entry is not None:
            hosting = entry
        else:
            # Reuse the global entry when the test already created one, exactly
            # as a real platform setup resolves its host: a second global entry
            # is impossible, so creating one would diverge from production.
            hosting = config_store.get_global_entry(hass) or add_global_entry()

        def _callback(entities: list[Any]) -> None:
            for entity in entities:
                # Home Assistant attaches the instance to the hass of the
                # platform and resolves its identifier from the registry before
                # the entity is added. Omitting either would let a test pass on
                # an entity that could never be published in a real instance.
                entity.hass = hass
                if getattr(entity, "entity_id", None) is None:
                    from homeassistant.helpers import entity_registry as er

                    entity.entity_id = er.async_get(hass).async_get_entity_id(
                        getattr(entity, "_platform", "switch"),
                        DOMAIN,
                        entity.unique_id,
                    )
            hass.data.setdefault("__added_entities__", []).extend(entities)

        registry.register_callback(
            hass, registry.PLATFORM_SWITCH, hosting.entry_id, _callback
        )
        return hosting

    return _add


@pytest.fixture
def registry_module() -> Any:
    """Return the plugin's registry module, the subject of these tests."""
    from custom_components.vtherm_follow_device_changes import registry

    return registry


#: Attributes stored on the wrapper itself rather than on the wrapped entry.
#: Everything else is written through, so a fixture that reconfigures the
#: returned object changes the entry the plugin actually reads.
_ENTRY_SETUP_OWN_ATTRIBUTES = frozenset({"_hass", "_entry"})


class _EntrySetup:
    """Awaitable returned by the stub ``async_add``.

    It performs what the real ``ConfigEntries.async_add`` does after storing
    the entry: it calls the integration's ``async_setup_entry``. Being an
    object rather than a coroutine is deliberate — a test that creates an
    entry without loading it ignores the value, and an ignored coroutine
    would warn at garbage collection while an ignored object does not.

    Attribute access is delegated to the wrapped entry, because several fixtures
    and tests use the return value *as* the entry (``entry = await add_global_entry()``
    then ``entry.data``). Both uses are legitimate: awaiting loads the entry,
    reading an attribute reads it, and neither has to know about the other.
    """

    def __init__(self, hass: Any, entry: Any) -> None:
        self._hass = hass
        self._entry = entry

    async def _run(self) -> None:
        module = sys.modules.get(f"custom_components.{self._entry.domain}")
        setup = getattr(module, "async_setup_entry", None)
        if setup is not None:
            await setup(self._hass, self._entry)

    def __await__(self) -> Any:
        return self._run().__await__()

    def __getattr__(self, item: str) -> Any:
        """Fall back to the wrapped entry for anything not defined here."""
        if item.startswith("__"):
            raise AttributeError(item)
        return getattr(self._entry, item)

    def __setattr__(self, item: str, value: Any) -> None:
        """Write through to the wrapped entry, for the same reason as reads.

        A test that receives this object as a fixture and reconfigures it
        (``entry.data = {...}``, ``entry.options = {...}``) must be changing the
        entry the plugin will read, not a wrapper the plugin never sees. Only the
        wrapper's own bookkeeping attributes stay on the wrapper.
        """
        if item in _ENTRY_SETUP_OWN_ATTRIBUTES:
            object.__setattr__(self, item, value)
            return
        setattr(object.__getattribute__(self, "_entry"), item, value)

    def __repr__(self) -> str:
        return f"<EntrySetup {self._entry!r}>"
