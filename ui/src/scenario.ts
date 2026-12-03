/**
 * The frozen scenario the configuration card draws.
 *
 * The card must teach what each setting does *before* it is saved, without
 * loading anything: no history, no server call, no recorded decision. So the
 * scenario is a **fixed list of reports** — what an equipment could send — run
 * through the same decision order `manager.py` applies, and nothing else.
 *
 * The order is the policy's, not an approximation of it, because a drawing that
 * teaches the opposite of the integration is worse than no drawing:
 *
 * 1. a report equal to the value the thermostat last sent is the **echo** of
 *    that command, and no candidate is armed;
 * 2. a report within `ambiguity_step_ratio` equipment steps of it is
 *    **ambiguous** — it cannot be told apart from a rounding artefact;
 * 3. a report inside the window opened by an OFF command is **settling**;
 * 4. a report with no budget left is **budget exhausted** and no command is
 *    induced;
 * 5. anything else is **applied**: a candidate is armed and, after the debounce,
 *    one command is sent, consuming one unit of the budget.
 *
 * What the scenario deliberately does not do is simulate. It does not model the
 * thermostat's intention changing mid-flight, protections, or a candidate
 * cancelled because a *different* value replaced it before its deadline — that
 * last omission is the reason each applied report gets its own command, which is
 * what lets the budget setting be read off the drawing. The scenario is
 * schematic, and the comment above each rule says so.
 *
 * Every value is bounded before it is used. A draft is not a stored
 * configuration: a field can be empty while it is typed and a number can sit
 * outside its bounds until the server refuses it, so the drawing must never
 * throw there, and every substitution is reported as an **example**, never
 * silently.
 */

import {
    CONF_AMBIGUITY_STEP_RATIO,
    CONF_CANDIDATE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_RESTART_CANDIDATE_ON_DUPLICATE,
    HOLD_LIMIT_SEC,
    SCENARIO_AMBIGUOUS_OFFSET,
    SCENARIO_CLEAR_CHANGE,
    SCENARIO_LAST_SENT,
    SCENARIO_STEP,
    type ConfigKey,
    type Verdict,
} from "./keys.js";

/** The offset at which the scenario reports a value no candidate can survive. */
const SCENARIO_THIRD_CHANGE = 2 * SCENARIO_CLEAR_CHANGE;

/** When the thermostat sends its OFF command, in seconds. */
export const OFF_SENT_AT_SEC = 30;

/**
 * The nominal width of the time axis, in seconds.
 *
 * The axis grows past it when a long debounce or a long window would push a
 * marker beyond, so nothing is ever drawn off the drawing.
 */
export const SCENARIO_SPAN_SEC = 50;

/**
 * The widest debounce the drawing represents, in seconds.
 *
 * Deliberately wider than the server's bound on `candidate_delay_sec`: the card
 * must be able to draw a delay beyond :data:`HOLD_LIMIT_SEC` in order to flag it,
 * so clamping at the server bound would make that flag unreachable. A value past
 * this one is still clamped, and marked as an example.
 */
const DELAY_DRAWING_MAX_SEC = 60;

/** The values the scenario is computed from, already bounded. */
export interface ScenarioValues {
    /** How long the policy waits before adopting a report, in seconds. */
    readonly candidateDelaySec: number;
    /** The window opened by an OFF command, in seconds. Zero closes it. */
    readonly offSettleDelaySec: number;
    /** How many commands the policy may induce. */
    readonly maxInducedCommands: number;
    /** The tolerance, in equipment steps, below which a report is ambiguous. */
    readonly ambiguityStepRatio: number;
    /** Whether an identical repeat restarts the debounce. */
    readonly restartOnDuplicate: boolean;
}

/** A field whose value was substituted to keep the drawing bounded. */
export interface ExampleValue {
    /** The field that was replaced. */
    readonly key: ConfigKey;
    /** Why: the draft holds a number outside the bounds, or no value at all. */
    readonly reason: "out_of_bounds" | "missing";
    /** The bounded value the drawing uses instead. */
    readonly shown: number | boolean;
    /** What the draft holds, as it is. */
    readonly raw: unknown;
}

/** One report of the scenario, with the verdict the policy would record. */
export interface ScenarioReport {
    /** When the equipment reported, in seconds. */
    readonly atSec: number;
    /** The setpoint reported. */
    readonly value: number;
    /** The verdict the policy would record for it. */
    readonly verdict: Verdict;
    /**
     * The field whose current value neutralizes this event, when one does.
     *
     * The event stays drawn and is annotated rather than removed, so the layout
     * of the scenario does not jump while a field is edited.
     */
    readonly neutralizedBy: ConfigKey | null;
}

/** One command the policy would send, drawn as a downward marker. */
export interface ScenarioCommand {
    /** A stable identifier, so the drawing can key its markers. */
    readonly key: number;
    /** When the command is sent, in seconds. */
    readonly atSec: number;
    /** When the report that produced it was received, in seconds. */
    readonly fromSec: number;
    /** How many units of the budget it consumed. Always one. */
    readonly budget: number;
    /** Whether the debounce interval exceeds the thermostat's hold limit. */
    readonly exceedsHoldLimit: boolean;
}

/** The OFF command of the scenario, and the window it opens. */
export interface ScenarioOff {
    /** When the OFF was sent, in seconds. */
    readonly atSec: number;
    /** How long the window lasts, in seconds. Zero closes it entirely. */
    readonly windowSec: number;
}

/** The whole scenario, as the drawing consumes it. */
export interface Scenario {
    /** The reports, in time order. */
    readonly reports: readonly ScenarioReport[];
    /** The induced commands, in time order. */
    readonly commands: readonly ScenarioCommand[];
    /** The OFF command and the window it opens. */
    readonly off: ScenarioOff;
    /** The width of the time axis, in seconds. */
    readonly spanSec: number;
}

/** A scenario plus the values it was drawn from, and what had to be substituted. */
export interface ScenarioView {
    /** The values actually used, after bounding. */
    readonly values: ScenarioValues;
    /** The scenario computed from them. */
    readonly scenario: Scenario;
    /** The fields whose value was substituted to keep the drawing bounded. */
    readonly examples: readonly ExampleValue[];
}

/** One fixed report: when it arrives and the setpoint it carries. */
interface FixedReport {
    readonly atSec: number;
    readonly value: number;
}

/**
 * The fixed reports of the scenario, in time order.
 *
 * Chosen so that every rule of the policy has one slot, and so that each setting
 * of the card moves the outcome of at least one of them under the built-in
 * values. The four reports before the OFF command are all distinct, which is
 * what makes the budget readable: three of them are applied under the built-in
 * budget, the fourth is the one it refuses.
 */
const REPORTS: readonly FixedReport[] = [
    { atSec: 0, value: SCENARIO_LAST_SENT },
    { atSec: 3, value: SCENARIO_LAST_SENT + SCENARIO_AMBIGUOUS_OFFSET },
    { atSec: 8, value: SCENARIO_LAST_SENT + SCENARIO_CLEAR_CHANGE },
    { atSec: 11, value: SCENARIO_LAST_SENT + SCENARIO_CLEAR_CHANGE },
    { atSec: 15, value: SCENARIO_LAST_SENT + SCENARIO_THIRD_CHANGE },
    { atSec: 19, value: SCENARIO_LAST_SENT + SCENARIO_THIRD_CHANGE + 1 },
    { atSec: 23, value: SCENARIO_LAST_SENT + SCENARIO_THIRD_CHANGE + 2 },
    { atSec: 32, value: SCENARIO_LAST_SENT + SCENARIO_THIRD_CHANGE + 3 },
    // A late report, beyond the built-in window: it is what lets a wider window
    // visibly capture one more event than a narrow one, rather than the band
    // merely changing width while every report keeps its verdict.
    { atSec: 41, value: SCENARIO_LAST_SENT + SCENARIO_THIRD_CHANGE + 4 },
];

/** The index of the report that repeats the previous one verbatim. */
const DUPLICATE_INDEX = 3;

/** The index of the report that probes the ambiguity tolerance. */
const AMBIGUITY_INDEX = 1;

/** The index of the report that probes the post-off window. */
const OFF_WINDOW_INDEX = 7;

/** The bounds each numeric field is drawn within. */
const BOUNDS: Readonly<
    Record<string, { readonly min: number; readonly max: number } | undefined>
> = {
    [CONF_CANDIDATE_DELAY_SEC]: { min: 1, max: DELAY_DRAWING_MAX_SEC },
    [CONF_OFF_SETTLE_DELAY_SEC]: { min: 0, max: 120 },
    [CONF_MAX_INDUCED_COMMANDS]: { min: 0, max: 20 },
    [CONF_AMBIGUITY_STEP_RATIO]: { min: 0, max: 5 },
};

/**
 * Read the five values out of a draft, bounded, with every substitution marked.
 *
 * @param raw - The draft, by config key.
 * @returns The bounded values and the list of examples substituted into them.
 */
export function readScenarioValues(raw: Readonly<Record<string, unknown>>): {
    readonly values: ScenarioValues;
    readonly examples: readonly ExampleValue[];
} {
    const examples: ExampleValue[] = [];

    const boundedNumber = (key: ConfigKey, fallback: number): number => {
        const value = numberOf(raw[key]);
        const bounds = BOUNDS[key];
        if (value === undefined) {
            // An empty field is incomplete; something unreadable is a draft the
            // user is still typing. Both are examples, reported differently.
            examples.push({
                key,
                reason: isAbsent(raw[key]) ? "missing" : "out_of_bounds",
                shown: fallback,
                raw: raw[key],
            });
            return fallback;
        }
        if (bounds === undefined) {
            return value;
        }
        if (value < bounds.min) {
            examples.push({
                key,
                reason: "out_of_bounds",
                shown: bounds.min,
                raw: value,
            });
            return bounds.min;
        }
        if (value > bounds.max) {
            examples.push({
                key,
                reason: "out_of_bounds",
                shown: bounds.max,
                raw: value,
            });
            return bounds.max;
        }
        return value;
    };

    const boundedBoolean = (key: ConfigKey, fallback: boolean): boolean => {
        const value = raw[key];
        if (typeof value === "boolean") {
            return value;
        }
        examples.push({
            key,
            reason: isAbsent(value) ? "missing" : "out_of_bounds",
            shown: fallback,
            raw: value,
        });
        return fallback;
    };

    return {
        values: {
            candidateDelaySec: boundedNumber(CONF_CANDIDATE_DELAY_SEC, 5),
            offSettleDelaySec: boundedNumber(CONF_OFF_SETTLE_DELAY_SEC, 15),
            maxInducedCommands: boundedNumber(CONF_MAX_INDUCED_COMMANDS, 3),
            ambiguityStepRatio: boundedNumber(CONF_AMBIGUITY_STEP_RATIO, 1),
            restartOnDuplicate: boundedBoolean(CONF_RESTART_CANDIDATE_ON_DUPLICATE, false),
        },
        examples,
    };
}

/**
 * Read a draft and compute its scenario in one step.
 *
 * @param raw - The draft, by config key.
 */
export function computeScenario(raw: Readonly<Record<string, unknown>>): ScenarioView {
    const { values, examples } = readScenarioValues(raw);
    return { values, scenario: buildScenario(values), examples };
}

/**
 * Compute the scenario for a set of bounded values.
 *
 * Pure and total: the same values always produce the same scenario, and no value
 * can make it throw. The result is a plain description — no translatable text,
 * no rendering, no dashboard — so a test can assert the arithmetic without a DOM
 * and the drawing can format it for the active language.
 *
 * @param values - The bounded values of the draft.
 * @returns The scenario, ready to draw.
 */
export function buildScenario(values: ScenarioValues): Scenario {
    const arming = armingIndices(values.restartOnDuplicate);
    const reports: ScenarioReport[] = [];
    const commands: ScenarioCommand[] = [];
    let consumed = 0;

    for (const [index, report] of REPORTS.entries()) {
        let verdict: Verdict;
        let neutralizedBy: ConfigKey | null = null;

        // 1. The echo of the last sent value carries no new intention.
        if (report.value === SCENARIO_LAST_SENT) {
            verdict = "echo";
        }
        // 2. Within the tolerance, a report cannot be told from a rounding artefact.
        else if (
            values.ambiguityStepRatio > 0 &&
            Math.abs(report.value - SCENARIO_LAST_SENT) <=
                values.ambiguityStepRatio * SCENARIO_STEP
        ) {
            verdict = "ambiguous";
        }
        // 3. Inside the window opened by an OFF command, a report says nothing.
        else if (insideOffWindow(report.atSec, values.offSettleDelaySec)) {
            verdict = "settling";
        }
        // 4. An exhausted budget induces nothing more.
        else if (!arming.has(index) && index === DUPLICATE_INDEX) {
            // The repeated report arms nothing: either the deadline is not
            // restarted, and the candidate of the report it repeats still applies,
            // or it is restarted, and this report takes that candidate's command
            // over. Either way no *new* command is induced here.
            verdict = values.restartOnDuplicate ? "applied" : "ignored";
            if (!values.restartOnDuplicate) {
                neutralizedBy = CONF_RESTART_CANDIDATE_ON_DUPLICATE;
            }
        } else if (consumed >= values.maxInducedCommands) {
            verdict = "budget_exhausted";
        }
        // 5. Otherwise the report arms a candidate, and one command follows.
        else if (arming.has(index)) {
            verdict = "applied";
            consumed += 1;
            commands.push(commandFor(report, values.candidateDelaySec, index));
        } else {
            // A report whose candidate is superseded by a restarted duplicate:
            // still adopted, its command drawn from the report that restarted it.
            verdict = "applied";
        }

        if (index === AMBIGUITY_INDEX && values.ambiguityStepRatio === 0) {
            // A zero tolerance neutralizes the ambiguity filter: the probe falls
            // through to the following rules and is adopted.
            neutralizedBy = CONF_AMBIGUITY_STEP_RATIO;
        }
        if (index === OFF_WINDOW_INDEX && values.offSettleDelaySec === 0) {
            // A zero window closes it: the report is no longer settling.
            neutralizedBy = CONF_OFF_SETTLE_DELAY_SEC;
        }

        reports.push({
            atSec: report.atSec,
            value: report.value,
            verdict,
            neutralizedBy,
        });
    }

    // The axis grows rather than clipping a marker: a long debounce pushes the
    // last command past the nominal span, and it must still be drawn.
    const lastCommand = commands.at(-1);
    const spanSec = Math.max(
        SCENARIO_SPAN_SEC,
        (lastCommand?.atSec ?? 0) + 4,
        OFF_SENT_AT_SEC + values.offSettleDelaySec + 4,
    );

    return {
        reports,
        commands: commands.sort((left, right) => left.atSec - right.atSec),
        off: { atSec: OFF_SENT_AT_SEC, windowSec: values.offSettleDelaySec },
        spanSec,
    };
}

/**
 * Build the downward marker of an applied report.
 *
 * The marker is anchored to the report that armed the candidate, so a duplicate
 * that restarts the debounce moves it later by its own arrival time while the
 * delay it waits for stays the same — which is exactly the difference the
 * setting is meant to show.
 *
 * @param report - The report that armed the candidate.
 * @param delaySec - The debounce the command waits for.
 * @param index - The index of the report, used as a stable drawing key.
 */
function commandFor(report: FixedReport, delaySec: number, index: number): ScenarioCommand {
    return {
        key: index,
        atSec: report.atSec + delaySec,
        fromSec: report.atSec,
        // One unit per sent command: a command that is not sent consumes nothing,
        // which is what makes a zero budget draw no marker at all.
        budget: 1,
        // The interval the debounce opens, compared with the hold limit of the
        // thermostat: a longer delay would let a timed-preset expiration resume
        // before the decision lands.
        exceedsHoldLimit: delaySec > HOLD_LIMIT_SEC,
    };
}

/**
 * Whether a report falls inside the window opened by the OFF command.
 *
 * A zero window closes it entirely, which is what makes the setting's effect
 * visible: the band disappears and the report is evaluated normally.
 */
function insideOffWindow(atSec: number, windowSec: number): boolean {
    if (windowSec <= 0) {
        return false;
    }
    return atSec >= OFF_SENT_AT_SEC && atSec <= OFF_SENT_AT_SEC + windowSec;
}

/** Whether a draft field holds no value at all, as opposed to a bad one. */
function isAbsent(value: unknown): boolean {
    return value === undefined || value === null || value === "";
}

/** Read a finite number, or `undefined` when the value is not one. */
function numberOf(value: unknown): number | undefined {
    if (typeof value === "number") {
        return Number.isFinite(value) ? value : undefined;
    }
    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : undefined;
    }
    return undefined;
}

/**
 * The reports that arm a candidate, and so produce at most one command each.
 *
 * The repeated report is the interesting case. Without a restart it arms
 * nothing — the candidate of the report it repeats still applies, so the pair
 * produces **one** command — and with a restart it takes that candidate over, so
 * the report it repeats no longer arms one. In both cases the pair yields a
 * single command; only its position differs, which is precisely what the setting
 * is meant to show.
 *
 * @param restartOnDuplicate - Whether an identical repeat restarts the debounce.
 */
function armingIndices(restartOnDuplicate: boolean): ReadonlySet<number> {
    const indices = new Set<number>();
    for (const [index] of REPORTS.entries()) {
        if (index === DUPLICATE_INDEX) {
            // The repeat arms the candidate only when it takes it over.
            if (restartOnDuplicate) {
                indices.add(index);
            }
            continue;
        }
        if (index === DUPLICATE_INDEX - 1 && restartOnDuplicate) {
            // Its candidate is superseded by the restarted repeat.
            continue;
        }
        indices.add(index);
    }
    return indices;
}
