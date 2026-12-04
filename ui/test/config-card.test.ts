/**
 * The tests of the configuration card.
 *
 * The card is the one place where a user writes: every test here is about what a
 * user would otherwise have to trust. That the draft is what the drawing reads,
 * not the stored values; that discarding writes nothing; that a save sends only
 * what was edited; that a refusal keeps the edit and marks the field; that the
 * grid really declares three columns; and that the action row is aligned by its
 * own declaration rather than by the order of its children.
 */

import { describe, expect, it, vi } from "vitest";
import { createFakeHass, defineHaControlMocks } from "@vtherm/dashboard-sdk/testing";
import type { FakeHass } from "@vtherm/dashboard-sdk/testing";

import { computedStyleOf, styleTextOf, textsOf } from "./helpers.js";
import {
    ATTR_WS_APPLIED,
    ATTR_WS_ENTRY_ID,
    ATTR_WS_ERRORS,
    ATTR_WS_FIELDS,
    ATTR_WS_SAVED,
    ATTR_WS_SCOPE,
    ATTR_WS_TARGET_SCOPE,
    ATTR_WS_THERMOSTAT,
    ATTR_WS_VALUES,
    CONF_AMBIGUITY_STEP_RATIO,
    CONF_BUDGET_RESET_DELAY_SEC,
    CONF_CANDIDATE_DELAY_SEC,
    CONF_MAX_INDUCED_COMMANDS,
    CONF_OFF_SETTLE_DELAY_SEC,
    CONF_RESTART_CANDIDATE_ON_DUPLICATE,
    CONFIG_TIMEOUT_MS,
    KIND_BOOLEAN,
    KIND_INTEGER,
    SCOPE_DEDICATED,
    SCOPE_DEFAULTS,
    SCOPE_GLOBAL,
    WS_GET_CONFIG,
    WS_SAVE_CONFIG,
    WS_SET_SCOPE,
} from "../src/keys.js";
import { en } from "../src/translations.js";
import "../src/config-card.js";

const THERMOSTAT = "vtherm-entry-living-room";

/** The six declared fields, as the server describes them. */
const FIELDS = [
    { key: CONF_CANDIDATE_DELAY_SEC, kind: KIND_INTEGER, min: 1, max: 30, step: 1, unit: "s" },
    {
        key: CONF_OFF_SETTLE_DELAY_SEC,
        kind: KIND_INTEGER,
        min: 0,
        max: 120,
        step: 1,
        unit: "s",
    },
    {
        key: CONF_MAX_INDUCED_COMMANDS,
        kind: KIND_INTEGER,
        min: 0,
        max: 20,
        step: 1,
        unit: "commands",
    },
    {
        key: CONF_BUDGET_RESET_DELAY_SEC,
        kind: KIND_INTEGER,
        min: 0,
        max: 3600,
        step: 1,
        unit: "s",
    },
    {
        key: CONF_AMBIGUITY_STEP_RATIO,
        kind: KIND_INTEGER,
        min: 0,
        max: 5,
        step: 1,
        unit: "steps",
    },
    { key: CONF_RESTART_CANDIDATE_ON_DUPLICATE, kind: KIND_BOOLEAN },
] as const;

/** The effective values of the thermostat. */
const VALUES = {
    [CONF_CANDIDATE_DELAY_SEC]: 10,
    [CONF_OFF_SETTLE_DELAY_SEC]: 15,
    [CONF_MAX_INDUCED_COMMANDS]: 1,
    [CONF_BUDGET_RESET_DELAY_SEC]: 300,
    [CONF_AMBIGUITY_STEP_RATIO]: 1,
    [CONF_RESTART_CANDIDATE_ON_DUPLICATE]: true,
};

/** A read answer, with the given values. */
function readAnswer(values: Readonly<Record<string, unknown>> = VALUES) {
    return {
        [ATTR_WS_SCOPE]: SCOPE_DEDICATED,
        entry_id: "entry-1",
        [ATTR_WS_VALUES]: values,
        [ATTR_WS_FIELDS]: FIELDS,
    };
}

/** What a test wants the server to answer, per command. */
interface ServerScript {
    readonly read?: Readonly<Record<string, unknown>>;
    readonly readError?: string;
    /**
     * How many reads never answer at all.
     *
     * A command that hangs is the failure the card must survive on its own: no
     * exception arrives, so only the card's own bound can end the wait.
     */
    readonly hangReads?: number;
    readonly save?: (values: Readonly<Record<string, unknown>>) => unknown;
    readonly scope?: (message: Readonly<Record<string, unknown>>) => unknown;
    readonly readFor?: (id: unknown) => unknown;
}

/** Every message the card sent, in order. */
interface Recorder {
    readonly messages: readonly Readonly<Record<string, unknown>>[];
}

/** Mount a card answering from a scripted server. */
async function mountCard(
    script: ServerScript = {},
    inject?: (card: HTMLElement) => void,
    central = false,
    mocks = true,
): Promise<{ card: HTMLElement; hass: FakeHass; recorder: Recorder }> {
    if (mocks) defineHaControlMocks();
    const messages: Readonly<Record<string, unknown>>[] = [];
    let hanging = script.hangReads ?? 0;
    const hass = createFakeHass({ language: "en" });
    hass.setState(THERMOSTAT, "heat", {});
    hass.setWebSocketHandler((message) => {
        messages.push(message);
        if (message.type === WS_GET_CONFIG) {
            if (hanging > 0) {
                hanging -= 1;
                return new Promise<never>(() => {});
            }
            if (script.readError !== undefined) {
                return Promise.reject({ code: script.readError });
            }
            return Promise.resolve(script.readFor ? script.readFor(message[ATTR_WS_THERMOSTAT]) : script.read ?? readAnswer());
        }
        if (message.type === WS_SAVE_CONFIG) {
            const values = (message[ATTR_WS_VALUES] ?? {}) as Readonly<Record<string, unknown>>;
            if (script.save !== undefined) {
                return Promise.resolve(script.save(values));
            }
            return Promise.resolve({
                ...readAnswer({ ...VALUES, ...values }),
                [ATTR_WS_SCOPE]: message[ATTR_WS_SCOPE],
                [ATTR_WS_ERRORS]: {},
                [ATTR_WS_SAVED]: true,
                [ATTR_WS_APPLIED]: true,
            });
        }
        if (message.type === WS_SET_SCOPE && script.scope) return Promise.resolve(script.scope(message));
        return Promise.reject({ code: "unknown_command" });
    });

    const card = central ? document.createElement("vtherm-follow-device-changes-central-card")
        : document.createElement("vtherm-follow-device-changes-card");
    (card as HTMLElement & { hass?: unknown }).hass = hass;
    (card as HTMLElement & { thermostatId?: string }).thermostatId = THERMOSTAT;
    inject?.(card);
    document.body.append(card);
    await settle(card);
    return { card, hass, recorder: { messages } };
}

/** Wait until the card has finished every pending render and load. */
async function settle(card: HTMLElement): Promise<void> {
    for (let round = 0; round < 8; round += 1) {
        await (card as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete;
        await Promise.resolve();
    }
}

/** The root of a card's shadow tree. */
function shadowOf(card: HTMLElement): ShadowRoot {
    const shadow = card.shadowRoot;
    if (shadow === null) {
        throw new Error("The card has no shadow root");
    }
    return shadow;
}

/** The button whose label is the given catalogue string. */
function button(card: HTMLElement, label: string): HTMLButtonElement | undefined {
    return [...shadowOf(card).querySelectorAll("button")].find(
        (candidate) => candidate.textContent?.trim() === label,
    );
}

/** Set one field of the draft, through the selector's own event. */
async function setField(card: HTMLElement, key: string, value: unknown): Promise<void> {
    const selector = shadowOf(card).querySelector(`[data-field="${key}"] ha-selector`);
    if (selector === null) {
        throw new Error(`The field ${key} is not drawn`);
    }
    selector.dispatchEvent(
        new CustomEvent("value-changed", {
            detail: { value },
            bubbles: true,
            composed: true,
        }),
    );
    await settle(card);
}

/** The declared grid of a card. */
function gridColumns(card: HTMLElement): string {
    const fields = shadowOf(card).querySelector(".fields");
    if (fields === null) {
        throw new Error("The card draws no field grid");
    }
    return computedStyleOf(fields, "gridTemplateColumns");
}

describe("loading", () => {
    it("renders a working numeric fallback before Home Assistant defines controls", async () => {
        const { card } = await mountCard({}, undefined, false, false);
        const input = shadowOf(card).querySelector<HTMLInputElement>(`[data-field="${CONF_CANDIDATE_DELAY_SEC}"] input`);
        expect(input?.value).toBe("10");
        expect(input?.max).toBe("30");
        if (!input) throw new Error("Missing fallback input");
        input.value = "19";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await settle(card);
        expect(card.getAttribute("data-dirty")).toBe("true");
    });

    it("never treats a thermostat without an ID as the central page", async () => {
        const { card, recorder } = await mountCard({}, (el) => Object.assign(el, { thermostatId: "" }));
        expect(recorder.messages).toHaveLength(0);
        expect(shadowOf(card).textContent).toContain(en["error.invalid_target"]);
    });

    it("ignores a read that completes after navigation", async () => {
        let finish!: (value: unknown) => void;
        const late = new Promise((resolve) => { finish = resolve; });
        const { card } = await mountCard({ readFor: (id) => id === THERMOSTAT ? late : readAnswer({
            ...VALUES, [CONF_CANDIDATE_DELAY_SEC]: 14,
        }) });
        Object.assign(card, { thermostatId: "another-entry" });
        await settle(card);
        finish(readAnswer());
        await settle(card);
        const selector = shadowOf(card).querySelector(`[data-field="${CONF_CANDIDATE_DELAY_SEC}"] ha-selector`);
        expect(selector).toHaveProperty("value", 14);
    });
    it("draws the six declared fields once the server answered", async () => {
        const { card } = await mountCard();
        const drawn = shadowOf(card).querySelectorAll("[data-field]");
        expect(drawn).toHaveLength(6);
    });

    describe("thermostat scope", () => {
        it("only lets inherited values be edited after personalization", async () => {
            const inherited = { ...readAnswer(), [ATTR_WS_SCOPE]: SCOPE_GLOBAL, entry_id: "global-entry" };
            const { card, recorder } = await mountCard({
                read: inherited,
                scope: () => ({ ...readAnswer(), [ATTR_WS_APPLIED]: true }),
            });
            await setField(card, CONF_CANDIDATE_DELAY_SEC, 22);
            expect(card.getAttribute("data-dirty")).toBe("false");
            button(card, en["config.personalize"])?.click();
            await settle(card);
            expect(recorder.messages.at(-1)).toMatchObject({
                type: WS_SET_SCOPE, [ATTR_WS_THERMOSTAT]: THERMOSTAT, entry_id: "global-entry",
                [ATTR_WS_SCOPE]: SCOPE_GLOBAL, [ATTR_WS_TARGET_SCOPE]: SCOPE_DEDICATED,
            });
            await setField(card, CONF_CANDIDATE_DELAY_SEC, 22);
            expect(card.getAttribute("data-dirty")).toBe("true");
        });

        it("preserves a dirty draft if returning to central is cancelled", async () => {
            const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
            try {
                const { card, recorder } = await mountCard({
                    scope: () => ({ ...readAnswer(), [ATTR_WS_SCOPE]: SCOPE_GLOBAL, [ATTR_WS_APPLIED]: true }),
                });
                await setField(card, CONF_CANDIDATE_DELAY_SEC, 22);
                button(card, en["config.use_central"])?.click();
                expect(confirm).toHaveBeenLastCalledWith(en["config.confirm_central_dirty"]);
                expect(card.getAttribute("data-dirty")).toBe("true");
                expect(recorder.messages.filter((m) => m.type === WS_SET_SCOPE)).toHaveLength(0);
                confirm.mockReturnValue(true);
                button(card, en["config.use_central"])?.click();
                await settle(card);
                expect(card.getAttribute("data-dirty")).toBe("false");
                expect(recorder.messages.at(-1)).toMatchObject({ type: WS_SET_SCOPE, [ATTR_WS_TARGET_SCOPE]: SCOPE_GLOBAL });
            } finally {
                confirm.mockRestore();
            }
        });

        it("isolates selector events and blocks edits during an in-flight save", async () => {
            let finish!: (value: unknown) => void;
            const late = new Promise((resolve) => { finish = resolve; });
            const { card } = await mountCard({ save: () => late });
            const leaked = vi.fn();
            card.addEventListener("value-changed", leaked);
            await setField(card, CONF_CANDIDATE_DELAY_SEC, 13);
            button(card, en["config.save"])?.click();
            await settle(card);
            const selector = shadowOf(card).querySelector(`[data-field="${CONF_CANDIDATE_DELAY_SEC}"] ha-selector`);
            expect(selector).toHaveProperty("disabled", true);
            await setField(card, CONF_CANDIDATE_DELAY_SEC, 17);
            expect(selector).toHaveProperty("value", 13);
            expect(leaked).not.toHaveBeenCalled();
            finish({ ...readAnswer({ ...VALUES, [CONF_CANDIDATE_DELAY_SEC]: 13 }), saved: true, applied: false });
            await settle(card);
            expect(shadowOf(card).textContent).toContain(en["config.not_applied"]);
        });
    });

    it("says so when the server refused the read", async () => {
        const { card } = await mountCard({ readError: "no_config_entry" });
        expect(shadowOf(card).textContent).toContain(en["error.no_config_entry"]);
    });

    it("stops reading when the server never answers", async () => {
        vi.useFakeTimers();
        try {
            const { card } = await mountCard({ hangReads: 1 });

            // The bound is the only thing that can end the wait: no answer, no
            // exception, so a card without one would read forever.
            await vi.advanceTimersByTimeAsync(CONFIG_TIMEOUT_MS + 1);
            await settle(card);

            expect(shadowOf(card).textContent).not.toContain(en["config.loading"]);
            expect(shadowOf(card).textContent).toContain(en["error.timeout"]);
            expect(button(card, en["config.retry"])).toBeDefined();
            card.remove();
        } finally {
            vi.useRealTimers();
        }
    });

    it("reads again when the retry button is pressed", async () => {
        vi.useFakeTimers();
        try {
            const { card, recorder } = await mountCard({ hangReads: 1 });
            await vi.advanceTimersByTimeAsync(CONFIG_TIMEOUT_MS + 1);
            await settle(card);
            const retry = button(card, en["config.retry"]);
            if (retry === undefined) {
                throw new Error("The card offers no way to read again");
            }

            retry.click();
            await settle(card);

            expect(recorder.messages).toHaveLength(2);
            expect(shadowOf(card).querySelectorAll("[data-field]")).toHaveLength(6);
            card.remove();
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("the draft", () => {
    it("is seeded from the effective values", async () => {
        const { card } = await mountCard();
        // Nothing was edited, so nothing is offered to write.
        const reset = button(card, en["config.reset_draft"]);
        expect(reset).toBeUndefined();
        expect(card.getAttribute("data-dirty")).toBe("false");
    });

    it("marks the card dirty as soon as a field is edited", async () => {
        const { card } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        expect(card.getAttribute("data-dirty")).toBe("true");
    });

    it("redraws the scenario from the draft, before any save", async () => {
        const { card, recorder } = await mountCard();
        const before = shadowOf(card).querySelectorAll("[data-command]").length;
        await setField(card, CONF_MAX_INDUCED_COMMANDS, 2);
        const after = shadowOf(card).querySelectorAll("[data-command]").length;
        expect(after).toBeGreaterThan(before);
        // The drawing is a pure function of the draft: nothing was asked.
        expect(recorder.messages.filter((m) => m.type === WS_SAVE_CONFIG)).toHaveLength(0);
    });

    it("draws the inactivity period without touching the drawing", async () => {
        const { card } = await mountCard();
        // The label lives on the selector, so the field's presence is the proof
        // that the sixth declared setting is drawn like the other five.
        expect(
            shadowOf(card).querySelector(`[data-field="${CONF_BUDGET_RESET_DELAY_SEC}"]`),
        ).not.toBeNull();
        expect(shadowOf(card).textContent).toContain(
            en[`field.${CONF_BUDGET_RESET_DELAY_SEC}.helper`],
        );
        const before = shadowOf(card).querySelectorAll("[data-command]").length;
        const verdicts = shadowOf(card).querySelectorAll("[data-verdict]").length;

        await setField(card, CONF_BUDGET_RESET_DELAY_SEC, 30);

        // The setting is editable and dirties the card, but it moves no command:
        // it is a restoration period, not a knob of the scenario.
        expect(card.getAttribute("data-dirty")).toBe("true");
        expect(shadowOf(card).querySelectorAll("[data-command]").length).toBe(before);
        expect(shadowOf(card).querySelectorAll("[data-verdict]").length).toBe(verdicts);
    });
});

describe("discarding", () => {
    it("writes nothing", async () => {
        const { card, recorder } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        button(card, en["config.discard"])?.click();
        await settle(card);
        expect(recorder.messages.filter((m) => m.type === WS_SAVE_CONFIG)).toHaveLength(0);
    });

    it("restores the effective values", async () => {
        const { card } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 25);
        expect(card.getAttribute("data-dirty")).toBe("true");
        button(card, en["config.discard"])?.click();
        await settle(card);
        expect(card.getAttribute("data-dirty")).toBe("false");
    });
});

describe("saving", () => {
    it("sends only the fields that were edited", async () => {
        const { card, recorder } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        button(card, en["config.save"])?.click();
        await settle(card);
        const writes = recorder.messages.filter((m) => m.type === WS_SAVE_CONFIG);
        expect(writes).toHaveLength(1);
        expect(writes[0]?.[ATTR_WS_VALUES]).toEqual({ [CONF_CANDIDATE_DELAY_SEC]: 20 });
    });

    it("keeps the edit and marks the field when the server refuses it", async () => {
        const { card } = await mountCard({
            save: () => ({
                ...readAnswer(),
                [ATTR_WS_ERRORS]: { [CONF_CANDIDATE_DELAY_SEC]: "out_of_range" },
                [ATTR_WS_SAVED]: false,
            }),
        });
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        button(card, en["config.save"])?.click();
        await settle(card);

        const field = shadowOf(card).querySelector(
            `[data-field="${CONF_CANDIDATE_DELAY_SEC}"]`,
        );
        expect(field?.getAttribute("data-error")).toBe("true");
        expect(field?.textContent).toContain(en["error.out_of_range"]);
        // A refusal is not a discard: the user's value is still there to fix.
        expect(card.getAttribute("data-dirty")).toBe("true");
    });

    it("clears the draft once the server accepted it", async () => {
        const { card } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        button(card, en["config.save"])?.click();
        await settle(card);
        expect(card.getAttribute("data-dirty")).toBe("false");
    });
});

describe("a read-only card", () => {
    it("refuses an edit when no entry owns the values yet", async () => {
        const { card, recorder } = await mountCard({
            read: {
                ...readAnswer(),
                [ATTR_WS_SCOPE]: SCOPE_DEFAULTS,
                entry_id: null,
            },
        });
        // `ha-selector` is Home Assistant's own component and does not exist out
        // of it, so what is asserted is what the card itself controls: the field
        // is drawn disabled, and an edit that arrives anyway is refused instead of
        // offering a save that could not happen.
        expect(shadowOf(card).textContent).toContain(en["config.scope.defaults"]);
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        expect(card.getAttribute("data-dirty")).toBe("false");
        expect(recorder.messages.filter((m) => m.type === WS_SAVE_CONFIG)).toHaveLength(0);
    });

    it("accepts an edit when an entry owns the values", async () => {
        const { card } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        expect(card.getAttribute("data-dirty")).toBe("true");
        expect(shadowOf(card).textContent).toContain(en["config.scope.dedicated"]);
    });
});

describe("the field grid", () => {
    it("declares three columns", async () => {
        const { card } = await mountCard();
        expect(gridColumns(card)).toBe("repeat(3, minmax(0, 1fr))");
    });

    it("narrows to two columns, then to one, on a small container", async () => {
        const { card } = await mountCard();
        const styles = styleTextOf(card);
        // The rules are declared against the card's own width, not the window's,
        // so the grid follows the panel the dashboard gives it.
        expect(styles).toContain("container-type: inline-size");
        expect(styles).toMatch(
            /@container card \(max-width: 620px\)\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s,
        );
        expect(styles).toMatch(
            /@container card \(max-width: 380px\)\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s,
        );
    });

    it("lets a cell shrink instead of clipping", async () => {
        const { card } = await mountCard();
        // `minmax(0, 1fr)` is what makes a long selector shrink rather than
        // overflow its column; `1fr` alone would keep a minimum of `auto`.
        expect(gridColumns(card)).toContain("minmax(0, 1fr)");
        expect(styleTextOf(card)).not.toMatch(/\.fields\s*\{[^}]*overflow:\s*hidden/s);
    });
});

describe("the page of the central configuration", () => {
    /**
     * The dashboard gives a `general_config` contribution no thermostat
     * identifier. An empty one is therefore how the card knows it is the central
     * page, and the commands it sends must name no thermostat so the server
     * resolves the global entry.
     */
    async function mountCentral(script: ServerScript = {}) {
        return mountCard(script, undefined, true);
    }

    /** The global entry, as the server answers for a request naming no thermostat. */
    function globalAnswer(values: Readonly<Record<string, unknown>> = VALUES) {
        return {
            ...readAnswer(values),
            [ATTR_WS_SCOPE]: SCOPE_GLOBAL,
        };
    }

    it("reads the global entry, naming no thermostat", async () => {
        const { card, recorder } = await mountCentral({ read: globalAnswer() });
        const reads = recorder.messages.filter((m) => m.type === WS_GET_CONFIG);
        expect(reads).toHaveLength(1);
        // The key is absent, not empty: an empty string is not a thermostat
        // identifier, and the server would reject it rather than fall back.
        expect(reads[0]).not.toHaveProperty(ATTR_WS_THERMOSTAT);
        expect(shadowOf(card).textContent).toContain(en["config.scope.global"]);
    });

    it("writes to the global entry, naming no thermostat", async () => {
        const { card, recorder } = await mountCentral({ read: globalAnswer() });
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        button(card, en["config.save"])?.click();
        await settle(card);

        const writes = recorder.messages.filter((m) => m.type === WS_SAVE_CONFIG);
        expect(writes).toHaveLength(1);
        expect(writes[0]).not.toHaveProperty(ATTR_WS_THERMOSTAT);
        expect(writes[0]).toMatchObject({ [ATTR_WS_SCOPE]: SCOPE_GLOBAL, [ATTR_WS_ENTRY_ID]: "entry-1" });
        expect(writes[0]?.[ATTR_WS_VALUES]).toEqual({ [CONF_CANDIDATE_DELAY_SEC]: 20 });
        expect(shadowOf(card).textContent).toContain(en["config.saved"]);
    });

    it("states the scope and offers no action to narrow it to a thermostat", async () => {
        const { card } = await mountCentral({ read: globalAnswer() });
        const scope = shadowOf(card).querySelector(".scope");
        expect(scope?.textContent?.trim()).toBe(en["config.scope.global"]);
        // The page is the installation's, so nothing here may make the values
        // specific to one thermostat: the card draws no scope switch at all, and
        // the link to the global settings would be a link to itself.
        const labels = textsOf(shadowOf(card), "button").join(" ");
        expect(labels).not.toContain(en["config.scope.edit_global"]);
        expect(shadowOf(card).querySelector(".scope button, .scope a")).toBeNull();
    });

    it("is read-only when no entry exists to write to", async () => {
        const { card, recorder } = await mountCentral({
            read: {
                ...globalAnswer(),
                [ATTR_WS_SCOPE]: SCOPE_DEFAULTS,
                entry_id: null,
            },
        });
        expect(shadowOf(card).textContent).toContain(en["config.scope.defaults"]);
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        expect(card.getAttribute("data-dirty")).toBe("false");
        expect(recorder.messages.filter((m) => m.type === WS_SAVE_CONFIG)).toHaveLength(0);
    });
});

describe("the action row", () => {
    it("is aligned to the right by its own declaration", async () => {
        const { card } = await mountCard();
        const actions = shadowOf(card).querySelector(".card-actions");
        expect(actions).not.toBeNull();
        // Read from the stylesheet, so removing the rule fails the test.
        expect(styleTextOf(card)).toMatch(
            /\.card-actions\s*\{[^}]*justify-content:\s*flex-end/s,
        );
    });

    it("offers one discard action and keeps the separate scope action outside the save row", async () => {
        const { card } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        expect(textsOf(shadowOf(card), ".card-actions button")).toEqual([en["config.discard"], en["config.save"]]);
        expect(shadowOf(card).querySelector(".scope-action")).not.toBeNull();
    });

    it("puts the save action last", async () => {
        const { card } = await mountCard();
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        const labels = textsOf(shadowOf(card), ".card-actions button");
        expect(labels.at(-1)).toBe(en["config.save"]);
    });
});

describe("a value the drawing cannot use", () => {
    it("keeps the card editable when the stored value is out of bounds", async () => {
        const { card } = await mountCard({
            read: readAnswer({ ...VALUES, [CONF_CANDIDATE_DELAY_SEC]: 999 }),
        });
        // The drawing names the field it substituted, and the edit still works.
        expect(shadowOf(card).textContent).toContain(fieldLabel(CONF_CANDIDATE_DELAY_SEC));
        expect(shadowOf(card).querySelectorAll(".examples .example").length).toBeGreaterThan(0);
        await setField(card, CONF_OFF_SETTLE_DELAY_SEC, 30);
        expect(card.getAttribute("data-dirty")).toBe("true");
    });

    it("keeps the card editable when a value is missing", async () => {
        const { card } = await mountCard({
            read: readAnswer({
                [CONF_OFF_SETTLE_DELAY_SEC]: 15,
                [CONF_MAX_INDUCED_COMMANDS]: 1,
                [CONF_AMBIGUITY_STEP_RATIO]: 1,
                [CONF_RESTART_CANDIDATE_ON_DUPLICATE]: true,
            }),
        });
        expect(shadowOf(card).querySelectorAll(".examples .example").length).toBeGreaterThan(0);
        expect(shadowOf(card).textContent).toContain(en["config.incomplete"]);
        await setField(card, CONF_CANDIDATE_DELAY_SEC, 12);
        expect(card.getAttribute("data-dirty")).toBe("true");
    });
});

describe("the props the dashboard injects", () => {
    /**
     * The dashboard writes its props onto the element as own properties
     * (`Object.assign`), before the first render and again on every update. A
     * property of the same name as a member of the card therefore does not
     * merely win: it *replaces* that member, and the card throws on the next
     * render. `values`, `errors`, `proposeChanges` and `draft` are all injected,
     * so the card must not keep anything of its own under those names.
     */
    const INJECTED = {
        narrow: false,
        values: { ...VALUES },
        errors: {},
        proposeChanges: () => undefined,
        draft: {
            dirty: false,
            saving: false,
            messages: [],
            save: () => undefined,
            discard: () => undefined,
        },
        centralValues: {},
        thermostatId: THERMOSTAT,
    };

    /** Mount a card and inject the props the dashboard would, as it would. */
    async function mountInjected(): Promise<{
        card: HTMLElement;
        recorder: Recorder;
    }> {
        return mountCard({}, (card) => {
            Object.assign(card, INJECTED);
        });
    }

    it("still draws the fields once they are injected", async () => {
        const { card } = await mountInjected();
        expect(shadowOf(card).querySelectorAll("[data-field]")).toHaveLength(6);
        // The drawing is the part of the render that reads the values, so its
        // presence is what proves the injected `values` property did not
        // replace a method of the card.
        expect(shadowOf(card).querySelector(".scenario .diagram")).not.toBeNull();
    });

    it("still edits, saves and discards once they are injected", async () => {
        const { card, recorder } = await mountInjected();

        await setField(card, CONF_CANDIDATE_DELAY_SEC, 20);
        expect(card.getAttribute("data-dirty")).toBe("true");

        button(card, en["config.save"])?.click();
        await settle(card);
        expect(shadowOf(card).textContent).toContain(en["config.saved"]);
        expect(recorder.messages.map((message) => message.type)).toContain(WS_SAVE_CONFIG);

        await setField(card, CONF_CANDIDATE_DELAY_SEC, 22);
        button(card, en["config.discard"])?.click();
        await settle(card);
        expect(card.getAttribute("data-dirty")).toBe("false");
        expect(shadowOf(card).textContent).toContain(en["config.discarded"]);
        // The injected props are left exactly as the dashboard wrote them.
        expect((card as unknown as { draft: unknown }).draft).toBe(INJECTED.draft);
        expect((card as unknown as { values: unknown }).values).toBe(
            INJECTED.values,
        );
    });
});

/** The label the catalogue gives a config key. */
function fieldLabel(key: string): string {
    return en[`field.${key}` as keyof typeof en];
}
