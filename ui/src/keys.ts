/**
 * The names the UI shares with the integration, declared once.
 *
 * Every string that crosses the boundary — the attribute the trace is published
 * under, the WebSocket command names, the config keys, the verdict vocabulary —
 * is written here and nowhere else. A typo is then a compile error in one place
 * instead of an empty widget at run time, and the tests can assert that this
 * vocabulary is the one `const.py` declares.
 */

/** The identifier of the plugin, the one registered in Python. */
export const PLUGIN_ID = "vtherm_follow_device_changes";

/** The domain of the thermostat integration. */
export const VTHERM_DOMAIN = "versatile_thermostat";

/**
 * The attribute key the policy publishes its trace under.
 *
 * It mirrors `const.ATTR_DECISION_TRACE`. The trace is published **only while
 * the switch is on**, which is what makes its presence the visibility signal of
 * the widget: absent means "the policy is off", present and empty means "on, but
 * nothing decided yet".
 */
export const TRACE_ATTRIBUTE = `${PLUGIN_ID}_trace`;

/**
 * The attribute key the policy publishes its budget under.
 *
 * It mirrors `const.ATTR_BUDGET`. Like the trace it is published **only while the
 * switch is on**, and it is a *second* key rather than a section of the trace
 * because the two have independent lifetimes: the trace survives a budget reset,
 * and the budget changes on paths that record no decision.
 *
 * The value carries the raw facts — `consumed`, `maximum`, `exhausted`, `reason`
 * — and never a remainder: the policy tolerates a bounded overshoot, so a
 * subtracted remainder could be negative. Nothing in the UI recomputes one.
 *
 * The presence of this attribute is **not** a second visibility signal: the
 * widget is shown or hidden on the trace alone.
 */
export const BUDGET_ATTRIBUTE = `${PLUGIN_ID}_budget`;

/** The only thermostat type the policy supports. */
export const THERMOSTAT_TYPE_OVER_CLIMATE = "over_climate";

/** The suffix of the switch's unique id, used to find it in the registry. */
export const SWITCH_SUFFIX = "follow_device_changes";

// ---------------------------------------------------------------------------
// WebSocket contract
// ---------------------------------------------------------------------------
//
// The commands the card calls, and the keys of their answers. They mirror
// `const.WS_GET_CONFIG` / `const.WS_SAVE_CONFIG` and the `ATTR_WS_*` names, so
// the client and the server cannot disagree about a single character.

/** Read the effective configuration of a thermostat. */
export const WS_GET_CONFIG = `${PLUGIN_ID}/config/get`;

/** Write a validated batch of fields. */
export const WS_SAVE_CONFIG = `${PLUGIN_ID}/config/save`;
export const WS_SET_SCOPE = `${PLUGIN_ID}/config/scope`;
export const ATTR_WS_TARGET_SCOPE = "target_scope";
export const ATTR_WS_APPLIED = "applied";

/** The thermostat a read or a write applies to. */
export const ATTR_WS_THERMOSTAT = "thermostat";

/** Where the effective values come from. */
export const ATTR_WS_SCOPE = "scope";

/** The entry owning the effective values. */
export const ATTR_WS_ENTRY_ID = "entry_id";

/** The effective values, by config key. */
export const ATTR_WS_VALUES = "values";

/** The declared fields, in display order. */
export const ATTR_WS_FIELDS = "fields";

/** The error code of every faulty field, by config key. */
export const ATTR_WS_ERRORS = "errors";

/** Whether the write was accepted. */
export const ATTR_WS_SAVED = "saved";

// ---------------------------------------------------------------------------
// Field kinds
// ---------------------------------------------------------------------------

/** A bounded whole number, drawn as a stepper. */
export const KIND_INTEGER = "integer";

/** A boolean, drawn as a switch. */
export const KIND_BOOLEAN = "boolean";

// ---------------------------------------------------------------------------
// Config keys
// ---------------------------------------------------------------------------

/** Debounce applied to an observed change before it becomes a demand. */
export const CONF_CANDIDATE_DELAY_SEC = "candidate_delay_sec";

/** Window after an OFF was sent during which an observed setpoint is ignored. */
export const CONF_OFF_SETTLE_DELAY_SEC = "off_settle_delay_sec";

/** Maximum number of commands the policy may induce for one thermostat. */
export const CONF_MAX_INDUCED_COMMANDS = "max_induced_commands";

/** Period without an induced command after which the budget is restored. */
export const CONF_BUDGET_RESET_DELAY_SEC = "budget_reset_delay_sec";

/** Tolerance, in equipment steps, below which a setpoint is ambiguous. */
export const CONF_AMBIGUITY_STEP_RATIO = "ambiguity_step_ratio";

/** Whether an identical repeated report restarts the debounce deadline. */
export const CONF_RESTART_CANDIDATE_ON_DUPLICATE = "restart_candidate_on_duplicate";

/** The config keys, in the declared display order. */
export const CONFIG_KEYS = [
    CONF_CANDIDATE_DELAY_SEC,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS,
    CONF_BUDGET_RESET_DELAY_SEC,
    CONF_AMBIGUITY_STEP_RATIO,
    CONF_RESTART_CANDIDATE_ON_DUPLICATE,
] as const;

/** A config key, as the catalogue and the card name it. */
export type ConfigKey = (typeof CONFIG_KEYS)[number];

// ---------------------------------------------------------------------------
// Resolution scopes
// ---------------------------------------------------------------------------

/** The values come from the thermostat's dedicated entry. */
export const SCOPE_DEDICATED = "dedicated";

/** The values come from the installation-wide global entry. */
export const SCOPE_GLOBAL = "global";

/** No entry exists: the values are the built-in defaults. */
export const SCOPE_DEFAULTS = "defaults";

/** Where the effective values of a thermostat come from. */
export type Scope = typeof SCOPE_DEDICATED | typeof SCOPE_GLOBAL | typeof SCOPE_DEFAULTS;
export type EntryScope = typeof SCOPE_DEDICATED | typeof SCOPE_GLOBAL;

/** The scopes, in the order the card lists them. */
export const SCOPES = [SCOPE_DEDICATED, SCOPE_GLOBAL, SCOPE_DEFAULTS] as const;

/**
 * Whether a value is one of the declared scopes.
 *
 * A payload from an older or newer server can name a scope this bundle does not
 * know; the card then falls back rather than rendering an empty badge.
 */
export function isScope(value: unknown): value is Scope {
    return typeof value === "string" && (SCOPES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Verdicts
// ---------------------------------------------------------------------------
//
// The vocabulary is closed and mirrors `const.VERDICTS` in the integration. The
// trace, the logs and the card's drawing all name a decision with one of these
// strings, so a value cannot mean two things depending on where it is read.

/** The verdicts the policy reports, in the order `const.py` declares them. */
export const VERDICTS = [
    "applied",
    "echo",
    "ambiguous",
    "settling",
    "out_of_bounds",
    "budget_exhausted",
    "not_aligned",
    "not_accepting",
    "disabled",
    "ignored",
    "dropped",
    "refused",
] as const;

/** One verdict of the closed vocabulary. */
export type Verdict = (typeof VERDICTS)[number];

/**
 * Whether a string is one of the declared verdicts.
 *
 * A trace written by a newer integration can name a verdict this bundle does
 * not know; the widget then shows the raw code rather than hiding the row.
 */
export function isVerdict(value: unknown): value is Verdict {
    return typeof value === "string" && (VERDICTS as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Timing bound
// ---------------------------------------------------------------------------

/**
 * Largest debounce the thermostat accepts to hold a timed-preset expiration.
 *
 * Mirrors `const.PRESET_EXPIRATION_HOLD_LIMIT_SEC`. It is the declared maximum
 * of `candidate_delay_sec`; the card flags a longer value typed into the draft,
 * which the server would refuse anyway.
 */
export const HOLD_LIMIT_SEC = 30;

/**
 * How long the card waits for a WebSocket call before it gives up.
 *
 * Nothing else bounds `hass.callWS` on a plugin card: the dashboard wraps only
 * its own client, and the `hass` a card receives is a copy of a plain object. A
 * command that never answers would therefore leave the card reading forever,
 * with no way back to the error state a rejection would have produced. The
 * bound is short enough to be a message rather than a hang, and long enough for
 * a slow instance to answer.
 */
export const CONFIG_TIMEOUT_MS = 15_000;

// ---------------------------------------------------------------------------
// Scenario constants
// ---------------------------------------------------------------------------
//
// The frozen scenario of the card draws one fixed story: the setpoint the
// thermostat last sent, the step of the equipment, and the offsets that make
// each rule visible. They are declared here, not computed, because the drawing
// must be reproducible for a given set of values.

/** The setpoint the thermostat last sent to the equipment. */
export const SCENARIO_LAST_SENT = 19;

/** The step of the equipment, published by the climate. */
export const SCENARIO_STEP = 0.5;

/** How far from the last sent value the ambiguity probe sits. */
export const SCENARIO_AMBIGUOUS_OFFSET = 0.4;

/** How far from the last sent value a clearly distinct report sits. */
export const SCENARIO_CLEAR_CHANGE = 2;

/** The built-in values, mirrored from `const.DEFAULT_OPTIONS`. */
export const DEFAULT_VALUES: Readonly<Record<ConfigKey, number | boolean>> = {
    [CONF_CANDIDATE_DELAY_SEC]: 5,
    [CONF_OFF_SETTLE_DELAY_SEC]: 15,
    [CONF_MAX_INDUCED_COMMANDS]: 10,
    [CONF_BUDGET_RESET_DELAY_SEC]: 300,
    [CONF_AMBIGUITY_STEP_RATIO]: 1,
    [CONF_RESTART_CANDIDATE_ON_DUPLICATE]: false,
};
