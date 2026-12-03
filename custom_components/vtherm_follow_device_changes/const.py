"""Constants for the VTherm follow-device-changes plugin.

Three things are declared here, and each one exists once:

1. the integration identity (:data:`DOMAIN`), which is also the config-entry
   domain, the entity platform name and the ``hass.data`` namespace;
2. the **declared field table** (:data:`CONFIG_FIELDS`), the single ordered
   description of every setting — its kind, bounds, step and unit — consumed by
   the config flow, the options flow and, later, the dashboard write path, so
   that the form cannot drift from the validator;
3. the **built-in defaults** (:data:`DEFAULT_OPTIONS`), keyed by config key, so
   that a default is declared next to the bound that constrains it.

The entry shapes are declared here too, because the store, the flow and the
tests all have to agree on how a global entry is told apart from a dedicated
one: the global entry is identified by its **fixed unique id** (the domain
itself), never by its title, which the user can change.
"""

from __future__ import annotations

from dataclasses import dataclass

# ---------------------------------------------------------------------------
# Integration identity
# ---------------------------------------------------------------------------

#: Domain of the integration. It is the Home Assistant domain, the config-entry
#: domain, the entity platform name and the ``hass.data`` namespace: one value,
#: declared once, re-exported by ``__init__.py``.
DOMAIN = "vtherm_follow_device_changes"

#: Domain of the thermostat integration the plugin serves.
VT_DOMAIN = "versatile_thermostat"

# ---------------------------------------------------------------------------
# Config entry shapes
# ---------------------------------------------------------------------------

#: Unique id of the installation-wide **global** entry. It is the domain itself:
#: a fixed, installation-wide identifier, so the entry stays recognisable after
#: a rename and a second global instance is impossible.
GLOBAL_ENTRY_UNIQUE_ID = DOMAIN

#: Key holding the targeted thermostat's unique id on a **dedicated** entry.
#: It is not a setting; the field table never declares it.
CONF_TARGET_VTHERM = "target_vtherm_unique_id"

#: Key used by the config flow's thermostat selector.
CONF_TARGET_ENTITY = "target_entity"

#: Prefix of a dedicated entry's unique id: ``<domain>-<thermostat unique id>``.
DEDICATED_UNIQUE_ID_PREFIX = f"{DOMAIN}-"

#: Title of the global entry. Display only: the entry is identified by its
#: unique id, so renaming it changes nothing.
GLOBAL_ENTRY_TITLE = "Follow device changes defaults"

# ---------------------------------------------------------------------------
# Config keys
# ---------------------------------------------------------------------------

#: Debounce applied to an observed change before it becomes a demand.
CONF_CANDIDATE_DELAY_SEC = "candidate_delay_sec"

#: Window after an OFF was sent during which an observed setpoint is ignored.
CONF_OFF_SETTLE_DELAY_SEC = "off_settle_delay_sec"

#: Maximum number of commands the plugin may induce for one thermostat.
CONF_MAX_INDUCED_COMMANDS = "max_induced_commands"

#: Tolerance, in equipment steps, below which a setpoint is ambiguous.
CONF_AMBIGUITY_STEP_RATIO = "ambiguity_step_ratio"

#: Whether an identical repeated report restarts the debounce deadline.
CONF_RESTART_CANDIDATE_ON_DUPLICATE = "restart_candidate_on_duplicate"

# ---------------------------------------------------------------------------
# Field kinds
# ---------------------------------------------------------------------------

#: Field holding a whole number. ``bool`` is a subclass of ``int`` in Python, so
#: this kind explicitly refuses ``True``/``False``: see
#: :func:`config_store.validate_values`.
KIND_INTEGER = "integer"

#: Field holding a boolean. ``0``/``1`` are refused: the value must be a bool.
KIND_BOOLEAN = "boolean"

# ---------------------------------------------------------------------------
# Resolution scopes
# ---------------------------------------------------------------------------

#: The values come from the thermostat's dedicated entry.
SCOPE_DEDICATED = "dedicated"

#: The values come from the installation-wide global entry.
SCOPE_GLOBAL = "global"

#: No entry exists: the values are the built-in defaults, owned by nobody.
SCOPE_DEFAULTS = "defaults"

# ---------------------------------------------------------------------------
# Validation error codes
# ---------------------------------------------------------------------------

#: The key is not declared in :data:`CONFIG_FIELDS`.
ERR_UNKNOWN_FIELD = "unknown_field"

#: The value does not have the type its declared kind requires.
ERR_INVALID_TYPE = "invalid_type"

#: The value is outside the declared bounds.
ERR_OUT_OF_RANGE = "out_of_range"

#: A batch was refused because at least one value did not conform. The per-key
#: map travels with the refusal, so the caller can mark every faulty field.
ERR_INVALID_VALUES = "invalid_values"

#: A dedicated entry cannot be seeded: no global entry exists.
ERR_NO_GLOBAL_ENTRY = "no_global_entry"

# ---------------------------------------------------------------------------
# Provenance of the debounce upper bound
# ---------------------------------------------------------------------------

#: Largest debounce the thermostat accepts to hold a timed-preset expiration.
#:
#: Provenance: ``versatile_thermostat`` clamps every hold request with
#: ``MAX_PRESET_EXPIRATION_HOLD_SEC = 30.0`` in
#: ``custom_components/versatile_thermostat/feature_timed_preset_manager.py``
#: (``async_hold_preset_expiration`` applies ``min(request, limit)``). The
#: published contract in ``vtherm_api.timed_preset`` states the same rule without
#: the number: "``max_hold_sec`` is a request; the core applies its own limit".
#:
#: The value is therefore *the core's*, not the plugin's, and it is declared here
#: as a number rather than imported: ``vtherm_api`` does not export it (the
#: constant lives in the core integration, which the plugin only names, never
#: imports), and importing the core module at plugin-import time would couple
#: module loading to a package the plugin must tolerate being absent.
#: ``tests/test_config_store.py::test_debounce_bound_matches_the_core_hold_limit``
#: reads the core source and fails if the two values ever diverge.
PRESET_EXPIRATION_HOLD_LIMIT_SEC = 30

# ---------------------------------------------------------------------------
# Field table
# ---------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class ConfigField:
    """One declared setting, described once for every consumer.

    The config flow, the options form and the programmatic write path all read
    this description, so a value accepted by one is accepted by the others. The
    declaration order is the display order.

    Attributes:
        key: Key of the value in the config entry data.
        kind: :data:`KIND_INTEGER` or :data:`KIND_BOOLEAN`.
        min: Smallest accepted value, for a numeric field.
        max: Largest accepted value, for a numeric field.
        step: Input step, for a numeric field.
        unit: Unit shown next to a numeric value, for the form only.
    """

    key: str
    kind: str
    min: int | None = None
    max: int | None = None
    step: int | None = None
    unit: str | None = None

    @property
    def numeric(self) -> bool:
        """Whether the field holds a bounded number."""
        return self.kind == KIND_INTEGER


#: The declared settings, in display order. Every setting exists once here: a
#: second write path cannot validate against a different table.
CONFIG_FIELDS: tuple[ConfigField, ...] = (
    # 1–30 s: the 30 s ceiling is the core's preset-expiration hold limit, so a
    # configured debounce can never outlive the guarantee the thermostat gives.
    ConfigField(
        CONF_CANDIDATE_DELAY_SEC,
        KIND_INTEGER,
        min=1,
        max=PRESET_EXPIRATION_HOLD_LIMIT_SEC,
        step=1,
        unit="s",
    ),
    ConfigField(
        CONF_OFF_SETTLE_DELAY_SEC,
        KIND_INTEGER,
        min=0,
        max=120,
        step=1,
        unit="s",
    ),
    ConfigField(
        CONF_MAX_INDUCED_COMMANDS,
        KIND_INTEGER,
        min=0,
        max=20,
        step=1,
        unit="commands",
    ),
    ConfigField(
        CONF_AMBIGUITY_STEP_RATIO,
        KIND_INTEGER,
        min=0,
        max=5,
        step=1,
        unit="steps",
    ),
    ConfigField(CONF_RESTART_CANDIDATE_ON_DUPLICATE, KIND_BOOLEAN),
)

#: The declared fields by config key. Built from :data:`CONFIG_FIELDS`, so it
#: cannot list a key the table does not declare.
CONFIG_FIELD_BY_KEY: dict[str, ConfigField] = {
    field.key: field for field in CONFIG_FIELDS
}

# ---------------------------------------------------------------------------
# Built-in defaults
# ---------------------------------------------------------------------------

#: The values the core hard-coded before the policy left it: the 5 s debounce,
#: the 15 s post-OFF window, the budget of 3 induced commands, a one-step
#: ambiguity tolerance and a duplicate report that does not restart the delay.
DEFAULT_CANDIDATE_DELAY_SEC = 5
DEFAULT_OFF_SETTLE_DELAY_SEC = 15
DEFAULT_MAX_INDUCED_COMMANDS = 3
DEFAULT_AMBIGUITY_STEP_RATIO = 1
DEFAULT_RESTART_CANDIDATE_ON_DUPLICATE = False

#: The built-in values, keyed by config key, in table order. This is the last
#: step of the resolution: an effective value always exists.
DEFAULT_OPTIONS: dict[str, object] = {
    CONF_CANDIDATE_DELAY_SEC: DEFAULT_CANDIDATE_DELAY_SEC,
    CONF_OFF_SETTLE_DELAY_SEC: DEFAULT_OFF_SETTLE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS: DEFAULT_MAX_INDUCED_COMMANDS,
    CONF_AMBIGUITY_STEP_RATIO: DEFAULT_AMBIGUITY_STEP_RATIO,
    CONF_RESTART_CANDIDATE_ON_DUPLICATE: DEFAULT_RESTART_CANDIDATE_ON_DUPLICATE,
}
