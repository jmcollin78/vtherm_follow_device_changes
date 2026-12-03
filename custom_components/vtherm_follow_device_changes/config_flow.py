"""Config flow of the follow-device-changes plugin.

Two branches share one integration, both reached from ``async_step_user``:

* the **global** branch — ``async_step_default_settings``. Its unique id is the
  domain itself, a fixed installation-wide identifier, so a second global
  instance is refused and a rename cannot orphan it;
* the **dedicated** branch — ``async_step_thermostat``, one entry per
  thermostat, selected through a climate entity selector filtered on the
  thermostat integration. The selector is a UI hint only: the flow refuses a
  thermostat the policy cannot drive (a thermostat over a switch or over a
  valve) whatever way the target was submitted.

The routing step is what makes the second branch reachable: the global entry is
created automatically at setup (:func:`config_store.ensure_global_entry`), so a
flow that could only create it would abort on every "Add integration" click and
no dedicated entry could ever be added from the UI. While the global entry is
missing, the step shows a menu offering both branches; once it exists the choice
is gone and the thermostat form opens directly, so no click ever leads to an
abort. The global step keeps its own refusal anyway, since a flow started
before a change would otherwise slip through.

Every form is built from :data:`const.CONFIG_FIELDS`, never from a hand-written
list of keys, so the bounds, steps, units and order a user sees are exactly the
ones :func:`config_store.validate_values` enforces. The options form of an
existing entry uses the same builder, which is what makes the form and the
validator impossible to drift apart.

The entry **data** is the single source of a stored value. The options flow
therefore writes into ``data`` (and clears the obsolete ``options`` mapping)
instead of letting Home Assistant park the submitted values in ``options``,
where the resolution would ignore them by design.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components.climate.const import DOMAIN as CLIMATE_DOMAIN
from homeassistant.config_entries import ConfigEntry, ConfigFlow, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import selector

from . import config_store, registry
from .const import (
    CONF_TARGET_ENTITY,
    CONF_TARGET_VTHERM,
    CONF_THERMOSTAT_TYPE,
    CONFIG_FIELDS,
    DEFAULT_OPTIONS,
    DEDICATED_UNIQUE_ID_PREFIX,
    DOMAIN,
    GLOBAL_ENTRY_TITLE,
    GLOBAL_ENTRY_UNIQUE_ID,
    KIND_BOOLEAN,
    THERMOSTAT_TYPE_CLIMATE,
    THERMOSTAT_TYPE_UNKNOWN,
    VT_DOMAIN,
)

#: Error raised at the target field when the entity is not a thermostat of the
#: thermostat integration.
ERROR_NOT_A_THERMOSTAT = "not_a_thermostat"

#: Error raised at the target field when the thermostat is of a type the policy
#: cannot drive — a thermostat over a switch or over a valve.
ERROR_UNSUPPORTED_THERMOSTAT_TYPE = "unsupported_thermostat_type"

#: Error raised at the target field when the entity no longer exists.
ERROR_INVALID_ENTITY = "invalid_entity"

#: Menu option, and step id, of the installation-wide default settings.
STEP_DEFAULT_SETTINGS = "default_settings"

#: Menu option, and form step id, of a dedicated entry.
STEP_THERMOSTAT = "thermostat"


# ---------------------------------------------------------------------------
# Schema builders, driven by the declared table
# ---------------------------------------------------------------------------


def field_selector(field: Any) -> Any:
    """Return the Home Assistant selector drawing one declared field.

    The selector is built from the declaration, not from a form-local copy: its
    bounds, step and unit *are* ``field.min``, ``field.max``, ``field.step`` and
    ``field.unit``. Changing the table therefore changes the form, which is what
    task 2.4 asserts.
    """
    if field.kind == KIND_BOOLEAN:
        return selector.BooleanSelector()
    return selector.NumberSelector(
        selector.NumberSelectorConfig(
            min=field.min,
            max=field.max,
            step=field.step,
            unit_of_measurement=field.unit,
            mode=selector.NumberSelectorMode.BOX,
        )
    )


def build_options_schema(defaults: dict[str, Any]) -> vol.Schema:
    """Build the settings schema, in declaration order.

    The keys, order, bounds, steps and units all come from
    :data:`const.CONFIG_FIELDS`; ``defaults`` only supplies the initial value of
    each field, completed by the built-in default.
    """
    return vol.Schema(
        {
            vol.Optional(
                field.key,
                default=defaults.get(field.key, DEFAULT_OPTIONS[field.key]),
            ): field_selector(field)
            for field in CONFIG_FIELDS
        }
    )


def build_target_schema() -> vol.Schema:
    """Build the thermostat selector schema.

    The selector offers climate entities of the thermostat integration only.
    The flow still validates the submitted entity: a selector is a UI hint, not
    an authorization, and a service call can submit anything.
    """
    return vol.Schema(
        {
            vol.Required(CONF_TARGET_ENTITY): selector.EntitySelector(
                selector.EntitySelectorConfig(
                    domain=CLIMATE_DOMAIN,
                    integration=VT_DOMAIN,
                )
            )
        }
    )


# ---------------------------------------------------------------------------
# Config flow
# ---------------------------------------------------------------------------


class FollowDeviceChangesConfigFlow(ConfigFlow, domain=DOMAIN):
    """Create the global entry, or one dedicated entry per thermostat."""

    VERSION = 1

    def is_matching(self, other_flow: "ConfigFlow") -> bool:
        """Return whether another flow targets the same entry.

        Home Assistant calls this to merge flows started from different sources
        for the same unique id. A flow still on its entry point has no unique id
        yet; comparing two of those would report every pair as a match, so an
        unassigned id never matches anything.
        """
        return self.unique_id is not None and other_flow.unique_id == self.unique_id

    # -- entry point --------------------------------------------------------

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Route to the branch that can succeed.

        The global entry is created by setup itself
        (:func:`config_store.ensure_global_entry`), so by the time the user
        clicks "Add integration" the only action usually left is adding an
        override for one thermostat. A menu is shown only while both branches are
        genuinely available; afterwards a menu would be, at best, a single option
        that only costs a click, and at worst the one-click abort this step
        exists to remove.
        """
        # A routing step: its only input is the menu's choice, which Home
        # Assistant consumes before re-entering the chosen step.
        del user_input
        if config_store.get_global_entry(self.hass) is None:
            return self.async_show_menu(
                step_id="user",
                menu_options=[STEP_DEFAULT_SETTINGS, STEP_THERMOSTAT],
            )
        return await self.async_step_thermostat(None)

    # -- global branch ------------------------------------------------------

    async def async_step_default_settings(
        self, user_input: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Create the global entry on first install; refuse on any later one.

        The global entry holds the installation-wide defaults and is created
        automatically, with the built-in values: the user has nothing to fill in,
        and turning setup into a form would let an installation start with a
        half-configured entry.

        The existence of the entry is checked explicitly *and* the unique id is
        registered, so the refusal does not depend on which of the two guards
        Home Assistant applies first.
        """
        del user_input
        if config_store.get_global_entry(self.hass) is not None:
            return self.async_abort(reason="global_already_configured")

        await self.async_set_unique_id(GLOBAL_ENTRY_UNIQUE_ID)
        self._abort_if_unique_id_configured()
        return self.async_create_entry(
            title=GLOBAL_ENTRY_TITLE,
            data=config_store.build_entry_data(DEFAULT_OPTIONS),
        )

    # -- dedicated branch ---------------------------------------------------

    async def async_step_thermostat(
        self, user_input: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Create the dedicated entry of one thermostat.

        The entry is seeded with the effective values in force for that
        thermostat: creating an override must not change behaviour before the
        user edits a value.

        The submitted thermostat must be one the policy can drive. The selector
        already narrows the list to climate entities of the thermostat
        integration, but it is a UI hint: a service call can submit any entity,
        so the type is checked here, against the thermostat's own config entry.
        """
        errors: dict[str, str] = {}
        placeholders: dict[str, str] = {}
        if user_input is not None:
            entity_id = user_input.get(CONF_TARGET_ENTITY)
            registry_entry = (
                er.async_get(self.hass).async_get(entity_id)
                if isinstance(entity_id, str)
                else None
            )
            thermostat_type = (
                registry.declared_type(self.hass, registry_entry.unique_id)
                if registry_entry is not None and registry_entry.unique_id
                else None
            )

            if registry_entry is None or not registry_entry.unique_id:
                errors[CONF_TARGET_ENTITY] = ERROR_INVALID_ENTITY
            elif not self._is_thermostat(registry_entry):
                errors[CONF_TARGET_ENTITY] = ERROR_NOT_A_THERMOSTAT
            elif thermostat_type != THERMOSTAT_TYPE_CLIMATE:
                errors[CONF_TARGET_ENTITY] = ERROR_UNSUPPORTED_THERMOSTAT_TYPE
                placeholders[CONF_THERMOSTAT_TYPE] = (
                    thermostat_type or THERMOSTAT_TYPE_UNKNOWN
                )
            elif (
                config_store.get_dedicated_entry(self.hass, registry_entry.unique_id)
                is not None
            ):
                return self.async_abort(reason="already_configured")
            else:
                return await self._async_create_dedicated(entity_id, registry_entry)

        return self.async_show_form(
            step_id="thermostat",
            data_schema=build_target_schema(),
            errors=errors,
            description_placeholders=placeholders,
        )

    async def _async_create_dedicated(
        self, entity_id: str, registry_entry: Any
    ) -> dict[str, Any]:
        """Register the unique id, then create the seeded entry."""
        try:
            seed = config_store.make_dedicated_entry(
                self.hass, registry_entry.unique_id, self._thermostat_name(entity_id)
            )
        except config_store.ConfigStoreError:
            return self.async_abort(reason="global_not_configured")

        # The unique id is set only once the seed exists: a flow that cannot be
        # seeded must not reserve an identifier it will never use, or the real
        # creation would later be refused as already configured.
        await self.async_set_unique_id(seed.unique_id)
        self._abort_if_unique_id_configured()

        return self.async_create_entry(title=seed.title, data=seed.data)

    # -- reconfigure --------------------------------------------------------

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Edit an existing entry, preserving its target thermostat.

        The target is never a form field here: it is what the entry *is*. It is
        carried over from the stored data, so submitting the form can only
        replace the values, never re-point the entry at another thermostat.
        """
        entry = self._reconfigure_entry()
        if entry is None:
            return self.async_abort(reason="unknown_entry")

        if user_input is not None:
            errors = config_store.validate_values(user_input)
            if errors:
                return self.async_show_form(
                    step_id="reconfigure",
                    data_schema=build_options_schema({**user_input}),
                    errors=errors,
                )
            new_data = {**entry.data, **user_input}
            if CONF_TARGET_VTHERM in entry.data:
                new_data[CONF_TARGET_VTHERM] = entry.data[CONF_TARGET_VTHERM]
            return self.async_update_reload_and_abort(entry, data=new_data, options={})

        return self.async_show_form(
            step_id="reconfigure",
            data_schema=build_options_schema(config_store.entry_values(entry)),
        )

    # -- helpers ------------------------------------------------------------

    @staticmethod
    def _is_thermostat(registry_entry: Any) -> bool:
        """Return whether a registry entry is a thermostat of the integration.

        Both facts are checked: the entity must be a climate entity, and it must
        be provided by the thermostat integration. A climate entity of another
        integration has no follow policy to configure.
        """
        return (
            getattr(registry_entry, "domain", None) == CLIMATE_DOMAIN
            and getattr(registry_entry, "platform", None) == VT_DOMAIN
        )

    def _thermostat_name(self, entity_id: str) -> str:
        """Return the display name of a thermostat, falling back to its id."""
        state = self.hass.states.get(entity_id)
        name = getattr(state, "name", None) if state is not None else None
        return name or entity_id

    def _reconfigure_entry(self) -> ConfigEntry | None:
        """Return the entry this reconfigure flow edits.

        Home Assistant starts a reconfigure flow with the entry id in its
        context; reading it there keeps the flow independent of the internal
        attribute the core stores it in.
        """
        entry_id = self.context.get("entry_id")
        if entry_id is None:
            return None
        return self.hass.config_entries.async_get_entry(entry_id)

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> "OptionsFlow":
        """Return the options flow of an entry."""
        return FollowDeviceChangesOptionsFlow(config_entry)


# ---------------------------------------------------------------------------
# Options flow
# ---------------------------------------------------------------------------


class FollowDeviceChangesOptionsFlow(OptionsFlow):
    """Edit the values of an existing entry, from the same declaration.

    The form is the one :func:`build_options_schema` builds, so its bounds, step,
    unit and order cannot drift from the validator.

    The submitted values are written into the entry **data**, which is the only
    source the resolution reads, and the obsolete ``options`` mapping is cleared.
    The flow result therefore carries an empty payload: letting Home Assistant
    store the values in ``options`` would make this form silently ineffective.
    """

    def __init__(self, config_entry: ConfigEntry | None = None) -> None:
        # Home Assistant constructs the options flow through
        # ``async_get_options_flow(entry)`` but assigns ``hass`` and ``handler``
        # afterwards, so the entry may legitimately be absent at this point; see
        # :meth:`_entry`.
        self._entry = config_entry

    @property
    def _config_entry(self) -> ConfigEntry:
        """Return the entry being edited, whenever it was attached."""
        if self._entry is not None:
            return self._entry
        return self.hass.config_entries.async_get_known_entry(self.handler)

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Edit the settings of the entry."""
        entry = self._config_entry

        if user_input is not None:
            errors = config_store.validate_values(user_input)
            if errors:
                return self.async_show_form(
                    step_id="init",
                    data_schema=build_options_schema({**user_input}),
                    errors=errors,
                )
            config_store.apply_values(self.hass, entry, user_input)
            return self.async_create_entry(title="", data={})

        return self.async_show_form(
            step_id="init",
            data_schema=build_options_schema(config_store.entry_values(entry)),
        )
