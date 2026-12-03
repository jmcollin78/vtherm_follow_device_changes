"""Eligibility of the thermostats and identity adoption for their switch.

Two responsibilities, both about *identity* and neither about the policy:

1. **Eligibility** — which thermostats get a switch. The answer is a fact of the
   thermostat integration (its ``thermostat_type``), read from the config entry
   of the thermostat, never guessed from the entity identifier or from the name.
2. **``entity_id`` adoption** — the switch must take over the identifier the core
   feature used to publish, so that existing automations keep working. The
   identifier cannot be *derived*: the core built it from the thermostat **device
   name**, which the user may rename, while this plugin identifies a thermostat by
   its stable unique id. It is therefore *discovered* in the entity registry and
   adopted, and the adoption is idempotent.

Three outcomes of the adoption, and each is deliberate:

* **adopt** — the historical identifier is free, or already ours. The registry
  entry is renamed to it and an adoption flag is stored, so later runs skip the
  whole path.
* **defer** — the historical identifier is still held by the previous
  implementation. No entity is created: creating one under a suffixed identifier
  would be a silent duplicate that no automation references.
* **refuse** — the identifier is held by an unrelated entity. Setup fails for that
  thermostat with an explicit error naming the conflicting entity, and the other
  entity keeps its identifier untouched.
"""

from __future__ import annotations

from itertools import chain
from typing import TYPE_CHECKING, Any

from homeassistant.components.climate.const import DOMAIN as CLIMATE_DOMAIN
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_call_later
from homeassistant.util import slugify as _slugify
from vtherm_api.log_collector import get_vtherm_logger

from .const import (
    ADOPTION_RETRY_DELAY_SEC,
    ADOPTION_RETRY_MAX_ATTEMPTS,
    CONF_ENTITY_IDS_ADOPTED,
    CONF_THERMOSTAT_TYPE,
    DATA_ADD_ENTITIES,
    DATA_ADOPTION_RETRIES,
    DATA_CREATED,
    DATA_ENTITIES,
    DATA_ENTRIES,
    DATA_INELIGIBLE,
    DATA_MANAGERS,
    DATA_UNLOADING,
    DOMAIN,
    ENTITY_SWITCH_SUFFIX,
    HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX,
    PLATFORM_SWITCH,
    THERMOSTAT_TYPE_CLIMATE,
    VT_DOMAIN,
)

if TYPE_CHECKING:
    from homeassistant.helpers.entity_platform import AddEntitiesCallback

    from .manager import FollowManager


_LOGGER = get_vtherm_logger(__name__)


# ---------------------------------------------------------------------------
# Per-installation state
# ---------------------------------------------------------------------------


def domain_data(hass: HomeAssistant) -> dict[str, Any]:
    """Return the ``hass.data`` namespace of this integration."""
    return hass.data.setdefault(DOMAIN, {})


def managers(hass: HomeAssistant) -> dict[str, "FollowManager"]:
    """Return the live managers, keyed by thermostat unique id."""
    return domain_data(hass).setdefault(DATA_MANAGERS, {})


def get_manager(hass: HomeAssistant, vtherm_uid: str) -> "FollowManager | None":
    """Return the policy of a thermostat, or ``None`` while it is not attached."""
    return managers(hass).get(vtherm_uid)


def register_manager(hass: HomeAssistant, vtherm_uid: str, manager: Any) -> None:
    """Register the policy of a thermostat."""
    managers(hass)[vtherm_uid] = manager


def unregister_manager(hass: HomeAssistant, vtherm_uid: str) -> None:
    """Forget the policy of a thermostat."""
    managers(hass).pop(vtherm_uid, None)


def ineligible(hass: HomeAssistant) -> set[str]:
    """Return the thermostats known to be ineligible."""
    return domain_data(hass).setdefault(DATA_INELIGIBLE, set())


def register_callback(
    hass: HomeAssistant, platform: str, entry_id: str, cb: "AddEntitiesCallback"
) -> None:
    """Remember the platform callback of one loaded entry.

    The switch is created at install time and is hosted by the global entry, but
    the *set of thermostats* changes while the integration runs. The platform
    callback is therefore kept so that a switch created later can still be added.
    """
    domain_data(hass).setdefault(DATA_ADD_ENTITIES, {}).setdefault(entry_id, {})[
        platform
    ] = cb


def unregister_callback(hass: HomeAssistant, platform: str, entry_id: str) -> None:
    """Forget the platform callback of an entry being unloaded."""
    callbacks = domain_data(hass).get(DATA_ADD_ENTITIES, {})
    platforms = callbacks.get(entry_id, {})
    platforms.pop(platform, None)
    if not platforms:
        callbacks.pop(entry_id, None)


# ---------------------------------------------------------------------------
# Eligibility
# ---------------------------------------------------------------------------


def thermostat_entry(hass: HomeAssistant, vtherm_uid: str) -> ConfigEntry | None:
    """Return the config entry of a thermostat, matched on its unique id.

    The core thermostat entity is identified by its **config entry id**, so both
    spellings are accepted: the entry's own unique id and, for an installation
    where they differ, the entity registry linkage.
    """
    for entry in hass.config_entries.async_entries(VT_DOMAIN):
        if entry.unique_id == vtherm_uid or entry.entry_id == vtherm_uid:
            return entry
    registry = er.async_get(hass)
    entity_id = registry.async_get_entity_id(CLIMATE_DOMAIN, VT_DOMAIN, vtherm_uid)
    entity = registry.async_get(entity_id) if entity_id else None
    if entity is not None and entity.config_entry_id is not None:
        entry = hass.config_entries.async_get_entry(entity.config_entry_id)
        if entry is not None and entry.domain == VT_DOMAIN:
            return entry
    return None


def thermostat_type(entry: ConfigEntry) -> str | None:
    """Return the declared type of a thermostat.

    ``data`` wins over ``options``: the thermostat integration stores its type in
    the entry data, and an obsolete options mapping must not shadow it.
    """
    value = entry.data.get(CONF_THERMOSTAT_TYPE)
    if value is None:
        value = entry.options.get(CONF_THERMOSTAT_TYPE)
    return value if isinstance(value, str) else None


def declared_type(hass: HomeAssistant, vtherm_uid: str) -> str | None:
    """Return the type a thermostat declares, or ``None`` when it states none.

    The single way to go from a thermostat unique id to its declared type: both
    the eligibility decision and the config flow's refusal read it here, so a
    thermostat cannot be admitted by one surface and refused by the other.
    """
    entry = thermostat_entry(hass, vtherm_uid)
    return thermostat_type(entry) if entry is not None else None


def is_eligible(hass: HomeAssistant, vtherm_uid: str) -> bool:
    """Return whether a thermostat drives underlying ``climate`` entities.

    Only ``thermostat_over_climate`` qualifies. Valve regulation is a regulation
    mode of an ``over_climate`` thermostat, not another type, so it is **not** a
    reason for exclusion — the core created the switch for those thermostats too.
    """
    if vtherm_uid in ineligible(hass):
        return False
    return declared_type(hass, vtherm_uid) == THERMOSTAT_TYPE_CLIMATE


def eligible_thermostats(hass: HomeAssistant) -> list[str]:
    """Return the unique ids of every thermostat that gets a switch, sorted.

    The answer is computed from the thermostat entries, not from the switches
    already created: a thermostat added while the integration runs is picked up
    by the next pass, and one deleted stops being listed.
    """
    result = []
    for entry in hass.config_entries.async_entries(VT_DOMAIN):
        if thermostat_type(entry) != THERMOSTAT_TYPE_CLIMATE:
            continue
        unique_id = entry.unique_id or entry.entry_id
        if unique_id in ineligible(hass):
            continue
        result.append(unique_id)
    return sorted(set(result))


# ---------------------------------------------------------------------------
# Identity
# ---------------------------------------------------------------------------


def switch_unique_id(vtherm_uid: str) -> str:
    """Return the stable unique id of the switch of a thermostat.

    It is derived from the thermostat unique id, which never changes when the
    thermostat or its device is renamed, so the identity of the entity is stable
    by construction.
    """
    return f"{vtherm_uid}_{ENTITY_SWITCH_SUFFIX}"


def thermostat_device_id(hass: HomeAssistant, vtherm_uid: str) -> str | None:
    """Return the device id of a thermostat, or ``None`` when it has none."""
    registry = er.async_get(hass)
    entity_id = registry.async_get_entity_id(CLIMATE_DOMAIN, VT_DOMAIN, vtherm_uid)
    entity = registry.async_get(entity_id) if entity_id else None
    if entity is None or not entity.device_id:
        return None
    return entity.device_id


def thermostat_device(hass: HomeAssistant, vtherm_uid: str) -> dr.DeviceEntry | None:
    """Return the device of a thermostat, or ``None`` when it has none."""
    device_id = thermostat_device_id(hass, vtherm_uid)
    if device_id is None:
        return None
    return dr.async_get(hass).async_get(device_id)


def thermostat_name(hass: HomeAssistant, vtherm_uid: str) -> str:
    """Return the display name of a thermostat, falling back to its unique id.

    The name is used for the **suggested** object id of a fresh identifier only:
    nothing stable — no identity, no matching — depends on it.
    """
    device = thermostat_device(hass, vtherm_uid)
    if device is not None and getattr(device, "name_by_user", None):
        return str(device.name_by_user)
    if device is not None and getattr(device, "name", None):
        return str(device.name)
    registry = er.async_get(hass)
    entity_id = registry.async_get_entity_id(CLIMATE_DOMAIN, VT_DOMAIN, vtherm_uid)
    state = hass.states.get(entity_id) if entity_id else None
    name = getattr(state, "name", None) if state is not None else None
    return name or vtherm_uid


def fresh_entity_id(hass: HomeAssistant, vtherm_uid: str) -> str:
    """Return the identifier a switch gets when there is nothing to adopt."""
    return f"{PLATFORM_SWITCH}.{slugify(thermostat_name(hass, vtherm_uid))}_{ENTITY_SWITCH_SUFFIX}"


def slugify(value: str) -> str:
    """Slugify an object id the way Home Assistant does, defensively.

    Home Assistant's ``slugify`` keeps underscores and lower-cases the rest; an
    empty result is not a usable object id, so the domain is used rather than
    producing ``switch._follow_device_changes``.
    """
    result = str(_slugify(value) or "").strip("_")
    return result or DOMAIN


def historical_entity_id(hass: HomeAssistant, device_id: str | None) -> str | None:
    """Return the identifier the previous implementation published, if known.

    Every registry entry of the thermostat device is inspected — live **and**
    deleted — and the one whose unique id ends with the historical suffix is the
    switch to adopt. Only the suffix is matched: the prefix is a device name the
    user may have renamed, so it is not a discriminator.
    """
    if device_id is None:
        return None
    registry = er.async_get(hass)
    for entity in chain(registry.entities.values(), registry.deleted_entities.values()):
        if getattr(entity, "device_id", None) != device_id:
            continue
        if getattr(entity, "domain", None) != PLATFORM_SWITCH:
            continue
        if not str(getattr(entity, "unique_id", "")).endswith(
            HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX
        ):
            continue
        return str(entity.entity_id)
    return None


def _is_historical_owner(entity: Any, device_id: str | None) -> bool:
    """Return whether an entity is the previous implementation's own switch.

    Three facts together: it is a switch of the thermostat integration, its unique
    id carries the historical suffix, and it belongs to this thermostat's device.
    A thermostat integration switch of *another* device is not ours to wait for.
    """
    if device_id is not None and getattr(entity, "device_id", None) != device_id:
        return False
    return (
        getattr(entity, "domain", None) == PLATFORM_SWITCH
        and getattr(entity, "platform", None) == VT_DOMAIN
        and str(getattr(entity, "unique_id", "")).endswith(
            HISTORICAL_SWITCH_UNIQUE_ID_SUFFIX
        )
    )


def _conflict(entity_id: str) -> ConfigEntryError:
    """Build the explicit refusal naming the conflicting entity."""
    return ConfigEntryError(
        translation_domain=DOMAIN,
        translation_key="entity_id_conflict",
        translation_placeholders={"entity_id": entity_id},
    )


def prepare_entity_ids(
    hass: HomeAssistant, entry: ConfigEntry, vtherm_uid: str
) -> bool:
    """Give the switch its final identifier, or report that it must wait.

    The whole decision is taken before the registry is changed, so a refusal or a
    deferral leaves the registry exactly as it was.

    Args:
        hass: The Home Assistant instance holding the registries.
        entry: The entry hosting the switch — the global one.
        vtherm_uid: The unique id of the thermostat.

    Returns:
        ``True`` when the switch may be created (its identifier is settled),
        ``False`` when the previous implementation still holds the identifier and
        the creation must be retried later.

    Raises:
        ConfigEntryError: ``entity_id_conflict`` when the target identifier is
            held by an unrelated entity.
    """
    registry = er.async_get(hass)
    unique_id = switch_unique_id(vtherm_uid)
    own_id = registry.async_get_entity_id(PLATFORM_SWITCH, DOMAIN, unique_id)
    own = registry.async_get(own_id) if own_id else None

    if own is not None and own.options.get(DOMAIN, {}).get(
        CONF_ENTITY_IDS_ADOPTED, False
    ):
        # The path already ran: the identifier is final. Renaming is the user's
        # business from now on, and re-running must not undo it.
        return True

    device_id = thermostat_device_id(hass, vtherm_uid)
    historical = historical_entity_id(hass, device_id)
    target = own.entity_id if own is not None else historical
    if target is None:
        target = fresh_entity_id(hass, vtherm_uid)

    occupied = registry.async_get(target)
    if occupied is not None and (own is None or occupied.entity_id != own.entity_id):
        if _is_historical_owner(occupied, device_id):
            # Still owned by the previous implementation: wait, never suffix.
            return False
        raise _conflict(target)
    if (
        occupied is None
        and own is not None
        and own.entity_id != target
        and hass.states.get(target) is not None
    ):
        raise _conflict(target)

    if own is None:
        own = registry.async_get_or_create(
            PLATFORM_SWITCH,
            DOMAIN,
            unique_id,
            config_entry=entry,
            suggested_object_id=target.split(".", 1)[1],
        )

    changes: dict[str, Any] = {}
    if own.entity_id != target:
        changes["new_entity_id"] = target
    if getattr(own, "config_entry_id", None) != entry.entry_id:
        changes["config_entry_id"] = entry.entry_id
    if changes:
        own = registry.async_update_entity(own.entity_id, **changes)

    options = dict(getattr(own, "options", None) or {})
    if not options.get(DOMAIN, {}).get(CONF_ENTITY_IDS_ADOPTED, False):
        registry.async_update_entity_options(
            own.entity_id,
            DOMAIN,
            {**options.get(DOMAIN, {}), CONF_ENTITY_IDS_ADOPTED: True},
        )
    return True


# ---------------------------------------------------------------------------
# Entity lifecycle
# ---------------------------------------------------------------------------


def _hosting_entry(hass: HomeAssistant, vtherm_uid: str) -> ConfigEntry | None:
    """Return the entry hosting the switch of a thermostat.

    The switch is created at install time, before any dedicated entry exists, so
    it is hosted by the **global** entry. A thermostat whose dedicated entry is
    added later keeps its switch on the global entry: a dedicated entry carries
    values only, and deleting it must not delete a switch.
    """
    from .config_store import get_global_entry

    del vtherm_uid
    return get_global_entry(hass)


def _callbacks_for(hass: HomeAssistant, entry_id: str) -> dict[str, Any]:
    return domain_data(hass).get(DATA_ADD_ENTITIES, {}).get(entry_id, {})


def ensure_entities(hass: HomeAssistant, vtherm_uid: str) -> None:
    """Create the switch of one thermostat, once.

    Called when the platform is set up and on every registry change, so a
    thermostat added after installation still gets its switch without reloading
    anything.

    A thermostat whose historical identifier is still held by the previous
    implementation is **not** created here: a retry is scheduled instead, so the
    switch appears later with the exact target identifier rather than now with a
    suffixed one.
    """
    outcome = _create_entity(hass, vtherm_uid)
    if outcome is _CREATED:
        cancel_adoption_retry(hass, vtherm_uid)
    elif outcome is _DEFERRED:
        schedule_adoption_retry(hass, vtherm_uid)


def _create_entity(hass: HomeAssistant, vtherm_uid: str) -> str:
    """Bring the switch of a thermostat into existence, reporting the outcome.

    Returns:
        :data:`_CREATED` when the switch exists after the call, either because it
        was just created or because it already was; :data:`_DEFERRED` when the
        previous implementation still holds the identifier and the creation must
        be retried; :data:`_SKIPPED` when nothing can be done for this thermostat
        right now and no retry would help.

    Raises:
        ConfigEntryError: ``entity_id_conflict`` when the target identifier is
            owned by an unrelated entity.
    """
    if vtherm_uid in ineligible(hass):
        return _SKIPPED
    entry = _hosting_entry(hass, vtherm_uid)
    if entry is None:
        return _SKIPPED
    created = domain_data(hass).setdefault(DATA_CREATED, {})
    if created.get(vtherm_uid):
        return _CREATED
    callback = _callbacks_for(hass, entry.entry_id).get(PLATFORM_SWITCH)
    if callback is None:
        return _SKIPPED
    if not prepare_entity_ids(hass, entry, vtherm_uid):
        return _DEFERRED

    created[vtherm_uid] = entry.entry_id

    # Imported here: the platform imports this module to register its callback,
    # so a module-level import would be circular.
    from .switch import FollowDeviceChangesSwitch

    entity = FollowDeviceChangesSwitch(hass, entry, vtherm_uid)
    domain_data(hass).setdefault(DATA_ENTITIES, {})[vtherm_uid] = entity
    callback([entity])
    return _CREATED


# ---------------------------------------------------------------------------
# Deferred adoption
# ---------------------------------------------------------------------------

#: Outcome of one creation attempt: the switch exists afterwards.
_CREATED = "created"

#: Outcome of one creation attempt: the previous implementation still holds the
#: identifier, so the creation must be retried rather than suffixed.
_DEFERRED = "deferred"

#: Outcome of one creation attempt: nothing to do, and a retry would not help.
_SKIPPED = "skipped"


def _retry_exhausted_key(vtherm_uid: str) -> str:
    """Return the key marking that a thermostat's retries are exhausted.

    It lives in the same mapping as the pending retries so an unload clears both
    with one call, but it is a distinct key: a pending retry and an exhausted one
    are different states, and merging them would let a fresh registry event be
    swallowed by the bound.
    """
    return f"{vtherm_uid}#exhausted"


def _adoption_retries(hass: HomeAssistant) -> dict[str, dict[str, Any]]:
    """Return the pending adoption retries, keyed by thermostat unique id."""
    return domain_data(hass).setdefault(DATA_ADOPTION_RETRIES, {})


def schedule_adoption_retry(
    hass: HomeAssistant, vtherm_uid: str, *, attempts: int = 0
) -> None:
    """Retry a deferred adoption later, without reloading the integration.

    The previous implementation may still own the historical identifier until its
    own setup finishes. Waiting for the next registry change would leave the
    switch missing for an unpredictable time, so a bounded timer is used.

    The retry is registered per thermostat, so a repeated pass over the same
    thermostat does not stack timers, and it stops after
    :data:`ADOPTION_RETRY_MAX_ATTEMPTS`: an identifier that stays taken belongs to
    somebody else, and the next genuine registry event will try again anyway.

    Args:
        hass: The Home Assistant instance.
        vtherm_uid: The unique id of the thermostat to retry.
        attempts: How many attempts were already made. Carried explicitly by the
            retry itself, so the count cannot be reset by a nested call to
            :func:`ensure_entities` while an attempt is in flight.
    """
    retries = _adoption_retries(hass)
    if retries.get(vtherm_uid) is not None:
        # Already waiting: a second timer would double the registry reads and
        # could create the entity twice if both fired.
        return
    if retries.get(_retry_exhausted_key(vtherm_uid)) is not None:
        # The bound was already reached; only a genuine registry change retries.
        return
    if attempts >= ADOPTION_RETRY_MAX_ATTEMPTS:
        _LOGGER.warning(
            "Follow device changes: the identifier of thermostat %s is still held "
            "after %s attempts; waiting for the next registry change",
            vtherm_uid,
            attempts,
        )
        retries[_retry_exhausted_key(vtherm_uid)] = {"attempts": attempts}
        return

    record: dict[str, Any] = {"attempts": attempts, "cancel": lambda: None}
    retries[vtherm_uid] = record

    @callback
    def _retry(_now: Any) -> None:
        """Run one attempt, then reschedule or give up.

        Marked with ``@callback`` because it must run on the event loop: it reads
        and writes the entity registry, and it may re-arm a timer through
        :func:`async_call_later`, which passes the loop's own ``call_at``. Without
        the mark Home Assistant hands a plain function to an executor thread, and
        the timer re-arming then raises ``RuntimeError: Non-thread-safe operation
        invoked on an event loop other than the current one``.
        """
        retries.pop(vtherm_uid, None)
        done = attempts + 1
        try:
            outcome = _create_entity(hass, vtherm_uid)
        except ConfigEntryError:
            # A conflict is a definitive answer, not a transient state: retrying
            # would log the same error forever.
            return
        except Exception:  # pylint: disable=broad-except
            _LOGGER.exception(
                "Follow device changes: retry failed for thermostat %s", vtherm_uid
            )
            return
        if outcome is not _DEFERRED:
            return
        schedule_adoption_retry(hass, vtherm_uid, attempts=done)

    record["cancel"] = async_call_later(hass, ADOPTION_RETRY_DELAY_SEC, _retry)


def cancel_adoption_retry(hass: HomeAssistant, vtherm_uid: str) -> None:
    """Forget a pending retry, cancelling the timer when one exists."""
    retries = _adoption_retries(hass)
    record = retries.pop(vtherm_uid, None)
    # An exhaustion marker must not survive a successful adoption either, or a
    # later deletion and recreation of the switch would never be retried.
    retries.pop(_retry_exhausted_key(vtherm_uid), None)
    if record is None:
        return
    cancel = record.get("cancel")
    if callable(cancel):
        cancel()


def cancel_all_adoption_retries(hass: HomeAssistant) -> None:
    """Cancel every pending retry, as an unload must."""
    retries = _adoption_retries(hass)
    for record in list(retries.values()):
        cancel = record.get("cancel")
        if callable(cancel):
            cancel()
    retries.clear()


def ensure_all_entities(hass: HomeAssistant) -> None:
    """Create every missing switch.

    One thermostat's failure never stops the others: a conflict is reported and
    the pass continues, because the remaining thermostats are independent.
    """
    for vtherm_uid in eligible_thermostats(hass):
        try:
            ensure_entities(hass, vtherm_uid)
        except ConfigEntryError:
            # Reported by the caller that owns the user-facing message; a single
            # conflicting thermostat must not abort the whole pass.
            continue


async def async_remove_controls(
    hass: HomeAssistant, vtherm_uid: str, *, remove_registry: bool = False
) -> None:
    """Remove the switch of a thermostat that stopped being eligible.

    The other switches are untouched: the removal is scoped to one thermostat's
    unique id, never to the whole platform.
    """
    cancel_adoption_retry(hass, vtherm_uid)
    entity = domain_data(hass).get(DATA_ENTITIES, {}).pop(vtherm_uid, None)
    if entity is not None and getattr(entity, "hass", None) is not None:
        remove = getattr(entity, "async_remove", None)
        if remove is not None:
            await remove(force_remove=True)
    reset_entities(hass, vtherm_uid)
    if remove_registry:
        registry = er.async_get(hass)
        entity_id = registry.async_get_entity_id(
            PLATFORM_SWITCH, DOMAIN, switch_unique_id(vtherm_uid)
        )
        if entity_id is not None:
            registry.async_remove(entity_id)


def reset_entities(hass: HomeAssistant, vtherm_uid: str) -> None:
    """Forget that the switch of a thermostat was created.

    Used by a reload, which must recreate the entity rather than leave the
    previous instance registered.
    """
    domain_data(hass).get(DATA_CREATED, {}).pop(vtherm_uid, None)


def mark_ineligible(hass: HomeAssistant, vtherm_uid: str) -> None:
    """Record that a thermostat cannot be served, so a retry is not attempted."""
    ineligible(hass).add(vtherm_uid)


def clear_ineligible(hass: HomeAssistant, vtherm_uid: str) -> None:
    """Forget an ineligibility, so the thermostat is re-evaluated."""
    ineligible(hass).discard(vtherm_uid)
