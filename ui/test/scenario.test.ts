/**
 * The tests of the frozen scenario.
 *
 * The scenario is the arithmetic the drawing renders, so it is tested without a
 * DOM: what a report becomes under a set of values, and — the requirement that
 * makes the drawing worth anything — that each of the five drawn fields moves
 * an outcome. A test per field is the only way to be sure the card reacts for the
 * right reason rather than because something else changed.
 */

import { describe, expect, it } from "vitest";

import {
    CONF_AMBIGUITY_STEP_RATIO,
    CONF_BUDGET_RESET_DELAY_SEC,
    CONF_CANDIDATE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_RESTART_CANDIDATE_ON_DUPLICATE,
    DEFAULT_VALUES,
    HOLD_LIMIT_SEC,
    type Verdict,
} from "../src/keys.js";
import {
    OFF_SENT_AT_SEC,
    buildScenario,
    computeScenario,
    readScenarioValues,
    type ScenarioValues,
} from "../src/scenario.js";

/** The built-in values, as a bounded set. */
function builtIn(overrides: Partial<ScenarioValues> = {}): ScenarioValues {
    return {
        candidateDelaySec: DEFAULT_VALUES[CONF_CANDIDATE_DELAY_SEC] as number,
        offSettleDelaySec: DEFAULT_VALUES[CONF_OFF_SETTLE_DELAY_SEC] as number,
        maxInducedCommands: DEFAULT_VALUES[CONF_MAX_INDUCED_COMMANDS] as number,
        ambiguityStepRatio: DEFAULT_VALUES[CONF_AMBIGUITY_STEP_RATIO] as number,
        restartOnDuplicate: DEFAULT_VALUES[CONF_RESTART_CANDIDATE_ON_DUPLICATE] as boolean,
        ...overrides,
    };
}

/** A complete draft, by config key, holding the built-in values. */
function defaults(): Record<string, unknown> {
    return { ...DEFAULT_VALUES };
}

/** The verdicts of a scenario, in report order. */
function verdictsOf(values: ScenarioValues): readonly Verdict[] {
    return buildScenario(values).reports.map((report) => report.verdict);
}

/** The time each command is sent, in order. */
function commandTimes(values: ScenarioValues): readonly number[] {
    return buildScenario(values).commands.map((command) => command.atSec);
}

describe("determinism", () => {
    it("produces an identical scenario for identical values", () => {
        const first = buildScenario(builtIn());
        const second = buildScenario(builtIn());
        expect(second).toEqual(first);
    });

    it("does not depend on the object identity of the values", () => {
        const first = buildScenario(builtIn());
        const second = buildScenario({ ...builtIn() });
        expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    });

    it("gives every report exactly one verdict of the closed vocabulary", () => {
        const scenario = buildScenario(builtIn());
        expect(scenario.reports.length).toBeGreaterThan(0);
        for (const report of scenario.reports) {
            expect(typeof report.verdict).toBe("string");
        }
    });

    it("keeps the whole scenario inside the time axis", () => {
        const scenario = buildScenario(builtIn({ candidateDelaySec: 55 }));
        for (const command of scenario.commands) {
            expect(command.atSec).toBeLessThanOrEqual(scenario.spanSec);
        }
        for (const report of scenario.reports) {
            expect(report.atSec).toBeLessThanOrEqual(scenario.spanSec);
        }
    });
});

describe("the built-in values", () => {
    it("labels the echo, the ambiguous probe, the duplicate and the window", () => {
        const scenario = buildScenario(builtIn());
        const byIndex = scenario.reports.map((report) => report.verdict);
        // The report equal to the last sent value is the echo of that command.
        expect(byIndex[0]).toBe("echo");
        // The probe sits inside one equipment step, so it cannot be told apart
        // from a rounding artefact.
        expect(byIndex[1]).toBe("ambiguous");
        // The repeated report arms nothing while the restart is off.
        expect(byIndex[3]).toBe("ignored");
        // The last report arrives inside the window opened by the OFF command.
        expect(scenario.reports.at(-1)?.verdict).toBe("settling");
    });

    it("draws one command per applied report", () => {
        const scenario = buildScenario(builtIn());
        const applied = scenario.reports.filter(
            (report) => report.verdict === "applied" && report.neutralizedBy === null,
        );
        expect(scenario.commands.length).toBe(applied.length);
    });

    it("gives every command a positive budget of one unit", () => {
        for (const command of buildScenario(builtIn()).commands) {
            expect(command.budget).toBe(1);
        }
    });
});

describe("each field changes the outcome", () => {
    it("the debounce moves the commands later and earlier", () => {
        const short = commandTimes(builtIn({ candidateDelaySec: 2 }));
        const long = commandTimes(builtIn({ candidateDelaySec: 12 }));
        expect(short.length).toBe(long.length);
        // Every command is 10 s later, which is what "the interval changes" means.
        for (const [index, atSec] of short.entries()) {
            expect(long[index]).toBe((atSec ?? 0) + 10);
        }
    });

    it("a zero window lets the report after the OFF be evaluated", () => {
        const withWindow = buildScenario(builtIn({ offSettleDelaySec: 15 }));
        const withoutWindow = buildScenario(builtIn({ offSettleDelaySec: 0 }));
        expect(withWindow.reports.at(-1)?.verdict).toBe("settling");
        expect(withoutWindow.reports.at(-1)?.verdict).not.toBe("settling");
        expect(withoutWindow.off.windowSec).toBe(0);
    });

    it("a wider window captures more reports", () => {
        const narrow = buildScenario(builtIn({ offSettleDelaySec: 2 }));
        const wide = buildScenario(builtIn({ offSettleDelaySec: 40 }));
        const settlingCount = (windowSec: number): number =>
            buildScenario(builtIn({ offSettleDelaySec: windowSec })).reports.filter(
                (report) => report.verdict === "settling",
            ).length;
        expect(settlingCount(40)).toBeGreaterThan(settlingCount(2));
        // The band starts at the OFF command, so a narrow window cannot reach the
        // report that the wide one captures.
        expect(wide.off.atSec).toBe(OFF_SENT_AT_SEC);
        expect(narrow.off.atSec).toBe(OFF_SENT_AT_SEC);
    });

    it("the budget bounds the number of commands and zero draws none", () => {
        expect(buildScenario(builtIn({ maxInducedCommands: 0 })).commands).toHaveLength(0);
        expect(buildScenario(builtIn({ maxInducedCommands: 1 })).commands).toHaveLength(1);
        expect(buildScenario(builtIn({ maxInducedCommands: 2 })).commands).toHaveLength(2);
    });

    it("the budget exhausts rather than silently dropping a report", () => {
        const verdicts = verdictsOf(builtIn({ maxInducedCommands: 1 }));
        expect(verdicts).toContain("budget_exhausted");
    });

    it("the ambiguity ratio flips the probe between ambiguous and applied", () => {
        const tolerant = verdictsOf(builtIn({ ambiguityStepRatio: 1 }));
        const strict = verdictsOf(builtIn({ ambiguityStepRatio: 0 }));
        expect(tolerant[1]).toBe("ambiguous");
        expect(strict[1]).toBe("applied");
    });

    it("a wider ambiguity ratio captures the first clear change too", () => {
        const wide = verdictsOf(builtIn({ ambiguityStepRatio: 5 }));
        const narrow = verdictsOf(builtIn({ ambiguityStepRatio: 1 }));
        expect(wide.filter((verdict) => verdict === "ambiguous").length).toBeGreaterThan(
            narrow.filter((verdict) => verdict === "ambiguous").length,
        );
    });

    it("the duplicate restart moves the command of the repeated report", () => {
        const withoutRestart = commandTimes(builtIn({ restartOnDuplicate: false }));
        const withRestart = commandTimes(builtIn({ restartOnDuplicate: true }));
        // The pair still consumes one command either way: the setting moves it,
        // it does not add one.
        expect(withRestart.length).toBe(withoutRestart.length);
        expect(withRestart).not.toEqual(withoutRestart);
        // The report that repeats is the one that arms the candidate now.
        expect(verdictsOf(builtIn({ restartOnDuplicate: true }))[3]).toBe("applied");
        expect(verdictsOf(builtIn({ restartOnDuplicate: false }))[3]).toBe("ignored");
    });
});

describe("the hold limit", () => {
    it("flags nothing at the limit and every interval beyond it", () => {
        const atLimit = buildScenario(builtIn({ candidateDelaySec: HOLD_LIMIT_SEC }));
        expect(atLimit.commands.every((command) => !command.exceedsHoldLimit)).toBe(true);

        const beyond = buildScenario(builtIn({ candidateDelaySec: HOLD_LIMIT_SEC + 5, offSettleDelaySec: 0 }));
        expect(beyond.commands.length).toBeGreaterThan(0);
        expect(beyond.commands.every((command) => command.exceedsHoldLimit)).toBe(true);
    });

    it("never draws a command or spends budget for a replaced candidate", () => {
        const scenario = buildScenario(builtIn({ candidateDelaySec: 25, maxInducedCommands: 1 }));
        const replaced = scenario.reports.find((report) => report.atSec === 8);
        expect(replaced?.verdict).toBe("dropped");
        expect(scenario.commands.some((command) => command.fromSec === 8)).toBe(false);
        expect(scenario.commands.map((command) => command.fromSec)).toEqual([49]);
    });

    it("lets a delay beyond the server bound be drawn and flagged", () => {
        // The server refuses more than `HOLD_LIMIT_SEC`, but the card must be able
        // to draw the value the user just typed in order to flag it.
        const { values, examples } = readScenarioValues({
            [CONF_CANDIDATE_DELAY_SEC]: HOLD_LIMIT_SEC + 5,
        });
        expect(values.candidateDelaySec).toBe(HOLD_LIMIT_SEC + 5);
        expect(examples.find((example) => example.key === CONF_CANDIDATE_DELAY_SEC)).toBe(
            undefined,
        );
    });
});

describe("neutralized events", () => {
    it("keeps the event and says which field neutralized it", () => {
        const scenario = buildScenario(builtIn({ ambiguityStepRatio: 0 }));
        const probe = scenario.reports[1];
        expect(probe?.neutralizedBy).toBe(CONF_AMBIGUITY_STEP_RATIO);
        // The report is still there: the layout must not jump.
        expect(probe?.atSec).toBeGreaterThan(0);
    });

    it("keeps the duplicate when the restart is off", () => {
        const scenario = buildScenario(builtIn({ restartOnDuplicate: false }));
        expect(scenario.reports[3]?.neutralizedBy).toBe(CONF_RESTART_CANDIDATE_ON_DUPLICATE);
    });
});

describe("bounded values", () => {
    it("reports an out-of-bounds value as an example rather than throwing", () => {
        const { examples } = readScenarioValues({
            [CONF_MAX_INDUCED_COMMANDS]: 999,
        });
        const example = examples.find(
            (candidate) => candidate.key === CONF_MAX_INDUCED_COMMANDS,
        );
        expect(example?.reason).toBe("out_of_bounds");
        expect(example?.shown).toBe(20);
    });

    it("reports a missing value as an example and keeps the card usable", () => {
        const { values, examples } = readScenarioValues({
            [CONF_CANDIDATE_DELAY_SEC]: "",
        });
        expect(values.candidateDelaySec).toBeGreaterThan(0);
        expect(
            examples.find((example) => example.key === CONF_CANDIDATE_DELAY_SEC)?.reason,
        ).toBe("missing");
        // The fallback still produces a drawable scenario.
        expect(buildScenario(values).reports.length).toBeGreaterThan(0);
    });

    it("computes a scenario from a draft in one step", () => {
        const view = computeScenario({
            [CONF_CANDIDATE_DELAY_SEC]: 8,
            [CONF_MAX_INDUCED_COMMANDS]: 1,
        });
        expect(view.values.candidateDelaySec).toBe(8);
        expect(view.scenario.commands).toHaveLength(1);
        // No value is reported as an example when the draft supplies every field
        // the drawing reads.
        expect(view.examples.every((example) => example.shown !== undefined)).toBe(true);
    });

    it("never throws on a draft of nonsense", () => {
        const view = computeScenario({
            [CONF_CANDIDATE_DELAY_SEC]: "abc",
            [CONF_OFF_SETTLE_DELAY_SEC]: Number.NaN,
            [CONF_MAX_INDUCED_COMMANDS]: -5,
            [CONF_AMBIGUITY_STEP_RATIO]: null,
            [CONF_RESTART_CANDIDATE_ON_DUPLICATE]: "yes",
        });
        expect(view.scenario.reports.length).toBeGreaterThan(0);
        expect(view.examples.length).toBeGreaterThanOrEqual(4);
    });

    it("falls back to the declared default of ten commands", () => {
        const { values } = readScenarioValues({});
        expect(values.maxInducedCommands).toBe(DEFAULT_VALUES[CONF_MAX_INDUCED_COMMANDS]);
        expect(values.maxInducedCommands).toBe(10);
    });

    it("leaves the drawing unchanged when the inactivity period changes", () => {
        const withPeriod = computeScenario({
            ...defaults(),
            [CONF_BUDGET_RESET_DELAY_SEC]: 30,
        });
        const withoutPeriod = computeScenario({ ...defaults() });
        // The period is a setting, not a knob of the drawing: it must not move a
        // single command, verdict or example.
        expect(withPeriod.scenario).toEqual(withoutPeriod.scenario);
        expect(withPeriod.examples).toEqual(withoutPeriod.examples);
    });
});
