/**
 * The tests of the decisions widget.
 *
 * The distinction these tests exist for is the one the capability is built on: an
 * **absent** trace means the policy is off, and a **present but empty** trace
 * means it is on and has decided nothing yet. A widget that conflated the two
 * would either show a "0 decisions" nobody recorded, or hide itself the moment
 * the policy was enabled.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeHost } from "@vtherm/dashboard-sdk/testing";
import type { PlacedEntry, ThermostatVisibilityContext } from "@vtherm/dashboard-sdk";

import { en, fr } from "../src/translations.js";
import { styleTextOf } from "./helpers.js";
import { BUDGET_ATTRIBUTE, PLUGIN_ID, TRACE_ATTRIBUTE } from "../src/keys.js";
import "../src/widget.js";

const THERMOSTAT = "climate.living_room";
const ENTRY_ID = "vt-entry-living-room";

function registerThermostat(host: ReturnType<typeof createFakeHost>) {
    host.hass.setDevice({ id: "vt-device", identifiers: [["versatile_thermostat", ENTRY_ID]] });
    host.hass.setEntity({
        entity_id: THERMOSTAT,
        device_id: "vt-device",
        platform: "versatile_thermostat",
    });
}

/** A decision as the integration serializes it. */
function entry(at: string, verdict: string, value: unknown = 20.5) {
    return {
        at,
        equipment: "climate.underlying",
        value,
        verdict,
        reason: "reported_after_off_command",
    };
}

/** Render the widget with a given trace attribute. */
async function renderWidget(
    attributes: Readonly<Record<string, unknown>>,
    language = "en",
): Promise<HTMLElement> {
    const host = createFakeHost();
    registerThermostat(host);
    host.hass.setLanguage(language);
    host.hass.setState(THERMOSTAT, "heat", attributes);
    const element = document.createElement("vtherm-follow-device-changes-widget");
    (element as HTMLElement & { hass?: unknown }).hass = host.hass;
    Object.assign(element, { thermostatId: ENTRY_ID, narrow: false, language: "1" });
    document.body.append(element);
    await (element as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete;
    return element;
}

/** The visibility context of the thermostat. */
function contextOf(
    host: ReturnType<typeof createFakeHost>,
    attributes: Readonly<Record<string, unknown>>,
): ThermostatVisibilityContext {
    host.hass.setState(THERMOSTAT, "heat", attributes);
    registerThermostat(host);
    return {
        hass: host.hass,
        thermostatId: ENTRY_ID,
        thermostatType: "over_climate",
        values: {},
        centralValues: {},
    };
}

/**
 * A host holding a registration of this plugin.
 *
 * The host installs the page registry, so it comes first; then the module graph
 * is reset, because a registration is global to the SDK and the bundle only
 * registers once per evaluation. The custom element's own guard keeps the second
 * `define` harmless.
 */
async function freshHost() {
    const host = createFakeHost({ knownPlugins: [PLUGIN_ID] });
    host.install();
    vi.resetModules();
    await import("../src/main.js");
    return host;
}

describe("visibility", () => {
    it("does not confuse climate ID, unavailable state or a non-list trace with a live entry", async () => {
        const host = await freshHost();
        const entries = host.resolved("thermostat_widget");
        const context = contextOf(host, { [TRACE_ATTRIBUTE]: [] });
        expect(host.visible(entries, { ...context, thermostatId: THERMOSTAT })).toHaveLength(0);
        host.hass.setState(THERMOSTAT, "unavailable", { [TRACE_ATTRIBUTE]: [] });
        expect(host.visible(entries, context)).toHaveLength(0);
        host.hass.setState(THERMOSTAT, "heat", { [TRACE_ATTRIBUTE]: null });
        expect(host.visible(entries, context)).toHaveLength(0);
    });

    it("updates trace and language on host assignment, without a nested card", async () => {
        const element = await renderWidget({ [TRACE_ATTRIBUTE]: [] });
        const replacement = createFakeHost();
        registerThermostat(replacement);
        replacement.hass.setLanguage("fr");
        replacement.hass.setState(THERMOSTAT, "heat", {
            [TRACE_ATTRIBUTE]: [entry("2026-01-01T10:00:00Z", "applied")],
        });
        Object.assign(element, { hass: replacement.hass, language: "2" });
        await (element as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
        expect(element.shadowRoot?.querySelector("ha-card")).toBeNull();
        expect(element.shadowRoot?.querySelector("tbody")).not.toBeNull();
        expect(element.shadowRoot?.textContent).toContain(fr["verdict.applied"]);
    });
    it("is hidden when the trace attribute is absent", async () => {
        const host = await freshHost();
        const entries = host.resolved("thermostat_widget");
        expect(entries).toHaveLength(1);
        expect(host.visible(entries, contextOf(host, {}))).toHaveLength(0);
    });

    it("is shown when the trace attribute is present", async () => {
        const host = await freshHost();
        const entries = host.resolved("thermostat_widget");
        expect(host.visible(entries, contextOf(host, { [TRACE_ATTRIBUTE]: [] }))).toHaveLength(
            1,
        );
    });

    it("is hidden for a thermostat that is not an over_climate", async () => {
        const host = await freshHost();
        const entries = host.resolved("thermostat_widget");
        const context = contextOf(host, { [TRACE_ATTRIBUTE]: [] });
        expect(
            host.visible(entries, { ...context, thermostatType: "over_valve" }),
        ).toHaveLength(0);
    });
});

describe("the empty state", () => {
    it("says nothing has been decided instead of showing a zero", async () => {
        const element = await renderWidget({ [TRACE_ATTRIBUTE]: [] });
        const text = element.shadowRoot?.textContent ?? "";
        // The explicit empty state, not a fabricated verdict and not a count.
        expect(text).toContain(en["widget.empty"]);
        expect(text).not.toContain("0");
        expect(element.shadowRoot?.querySelector(".entries")).toBeNull();
    });

    it("shows the table once there is a decision", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [entry("2024-01-01T10:00:00+00:00", "applied")],
        });
        const text = element.shadowRoot?.textContent ?? "";
        expect(text).not.toContain(en["widget.empty"]);
        expect(element.shadowRoot?.querySelector(".entries")).not.toBeNull();
        expect(text).toContain(en["verdict.applied"]);
    });
});

describe("the decisions shown", () => {
    it("translates the verdict rather than showing the code", async () => {
        const element = await renderWidget(
            { [TRACE_ATTRIBUTE]: [entry("2024-01-01T10:00:00+00:00", "ambiguous")] },
            "fr",
        );
        const text = element.shadowRoot?.textContent ?? "";
        expect(text).toContain(fr["verdict.ambiguous"]);
        expect(text).not.toContain("verdict.ambiguous");
    });

    it("shows the most recent decision first", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [
                entry("2024-01-01T10:00:00+00:00", "echo"),
                entry("2024-01-01T10:01:00+00:00", "applied"),
            ],
        });
        const rows = [...(element.shadowRoot?.querySelectorAll("tbody tr") ?? [])];
        expect(rows).toHaveLength(2);
        expect(rows[0]?.textContent).toContain(en["verdict.applied"]);
        expect(rows[1]?.textContent).toContain(en["verdict.echo"]);
    });

    it("keeps a verdict this bundle does not know", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [entry("2024-01-01T10:00:00+00:00", "invented_later")],
        });
        // Hiding the row would claim nothing was decided; the raw code is shown.
        expect(element.shadowRoot?.textContent).toContain("invented_later");
    });

    it("summarises the decisions it does not show", async () => {
        const trace = Array.from({ length: 8 }, (_, index) =>
            entry(`2024-01-01T10:0${index}:00+00:00`, "applied"),
        );
        const element = await renderWidget({ [TRACE_ATTRIBUTE]: trace });
        expect(element.shadowRoot?.querySelectorAll("tbody tr")).toHaveLength(5);
        expect(element.shadowRoot?.textContent).toContain("3");
    });

    it("shows the placeholder where a value was not recorded", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [entry("2024-01-01T10:00:00+00:00", "applied", null)],
        });
        expect(element.shadowRoot?.textContent).toContain("—");
    });
});

describe("the budget", () => {
    /** The instant every countdown test is placed at. */
    const PINNED_NOW = new Date("2026-12-04T15:00:00.000Z").getTime();

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(PINNED_NOW);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    /** The whitespace-normalised text of the budget line. */
    function line(element: HTMLElement): string {
        return (element.shadowRoot?.querySelector(".budget")?.textContent ?? "")
            .replace(/\s+/g, " ")
            .trim();
    }

    /** A budget as the integration publishes it. */
    function budget(consumed: number, maximum: number, exhausted = consumed >= maximum) {
        return {
            consumed,
            maximum,
            exhausted,
            reason: "available",
        };
    }

    it("shows the consumed count against the maximum", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [],
            [BUDGET_ATTRIBUTE]: budget(3, 10),
        });
        const line = element.shadowRoot?.querySelector(".budget");
        expect(line?.textContent?.replace(/\s+/g, " ").trim()).toBe(
            `${en["widget.budget"]} 3 / 10`,
        );
        expect(line?.getAttribute("data-exhausted")).toBe("no");
    });

    it("marks the budget exhausted once the maximum is reached", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [],
            [BUDGET_ATTRIBUTE]: budget(10, 10),
        });
        const line = element.shadowRoot?.querySelector(".budget");
        expect(line?.getAttribute("data-exhausted")).toBe("yes");
        expect(line?.textContent).toContain(en["widget.budget.exhausted"]);
        expect(line?.textContent).toContain("10 / 10");
    });

    it("never shows a negative remainder on an accepted overshoot", async () => {
        // The policy admits a demand already in flight, so consumed may pass the
        // maximum; the display must stay two published counts.
        const element = await renderWidget(
            { [TRACE_ATTRIBUTE]: [], [BUDGET_ATTRIBUTE]: budget(5, 2) },
            "fr",
        );
        const text = (element.shadowRoot?.querySelector(".budget")?.textContent ?? "")
            .replace(/\s+/g, " ")
            .trim();
        expect(text).toBe(`${fr["widget.budget"]} 5 / 2 ${fr["widget.budget.exhausted"]}`);
        expect(text).not.toContain("-");
        expect(text).not.toContain("−");
    });

    it("shows a missing value rather than a zero when no budget is published", async () => {
        const element = await renderWidget({ [TRACE_ATTRIBUTE]: [] });
        const line = element.shadowRoot?.querySelector(".budget");
        expect(line?.getAttribute("data-exhausted")).toBe("unknown");
        expect(line?.textContent).toContain("—");
        expect(line?.textContent).not.toContain("0");
    });

    it("treats a partially published budget as absent", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [],
            [BUDGET_ATTRIBUTE]: { consumed: 3 },
        });
        expect(element.shadowRoot?.querySelector(".budget")?.textContent).toContain("—");
    });

    it("shows the budget of a zero maximum as exhausted, not as unlimited", async () => {
        const element = await renderWidget({
            [TRACE_ATTRIBUTE]: [],
            [BUDGET_ATTRIBUTE]: {
                consumed: 0,
                maximum: 0,
                exhausted: true,
                reason: "available",
            },
        });
        const line = element.shadowRoot?.querySelector(".budget");
        expect(line?.getAttribute("data-exhausted")).toBe("yes");
        expect(line?.textContent).toContain("0 / 0");
    });

    it("does not add a second visibility signal", async () => {
        // A published budget without a trace must not show the widget: the policy
        // is off, and the trace attribute is the only signal of that.
        const host = await freshHost();
        const entries = host.resolved("thermostat_widget");
        expect(
            host.visible(entries, contextOf(host, { [BUDGET_ATTRIBUTE]: budget(1, 10) })),
        ).toHaveLength(0);
    });

    describe("the countdown to the next restore", () => {
        /** A budget stating when it comes back, `inSeconds` from the pinned now. */
        function restoring(
            consumed: number,
            maximum: number,
            inSeconds: number,
            exhausted = consumed >= maximum,
        ) {
            return {
                ...budget(consumed, maximum, exhausted),
                restore_at: new Date(PINNED_NOW + inSeconds * 1000).toISOString(),
            };
        }

        it("states the time left before the next restore", async () => {
            const element = await renderWidget({
                [TRACE_ATTRIBUTE]: [],
                [BUDGET_ATTRIBUTE]: restoring(3, 10, 252),
            });
            const text = line(element);
            expect(text).toContain("4 min");
            expect(text).toContain(en["widget.budget.restore"].replace("{time}", "4 min"));
        });

        it("floors the minutes rather than rounding them up", async () => {
            // 59.9 s must not become "1 min": more than a minute must never be
            // announced as less.
            const element = await renderWidget({
                [TRACE_ATTRIBUTE]: [],
                [BUDGET_ATTRIBUTE]: restoring(3, 10, 59),
            });
            expect(line(element)).toContain(en["widget.budget.less_than_a_minute"]);
        });

        it("says nothing once the instant has passed", async () => {
            const element = await renderWidget({
                [TRACE_ATTRIBUTE]: [],
                [BUDGET_ATTRIBUTE]: restoring(3, 10, -30, false),
            });
            const text = line(element);
            expect(text).not.toContain(en["widget.budget.restore"].split("{time}")[0]);
            expect(text).not.toContain("-");
        });

        it("renders no countdown when no instant is stated", async () => {
            const element = await renderWidget({
                [TRACE_ATTRIBUTE]: [],
                [BUDGET_ATTRIBUTE]: { ...budget(3, 10), restore_at: null },
            });
            const text = line(element);
            expect(text).toContain("3 / 10");
            expect(text).not.toContain(en["widget.budget.restore"].split("{time}")[0]);
            expect(text).not.toContain("Infinity");
        });

        it("renders no countdown for an unreadable instant", async () => {
            const element = await renderWidget({
                [TRACE_ATTRIBUTE]: [],
                [BUDGET_ATTRIBUTE]: { ...budget(3, 10), restore_at: "not a date" },
            });
            const text = line(element);
            expect(text).not.toContain(en["widget.budget.restore"].split("{time}")[0]);
            expect(text).not.toContain("NaN");
        });

        it("follows the language of the interface", async () => {
            const element = await renderWidget(
                { [TRACE_ATTRIBUTE]: [], [BUDGET_ATTRIBUTE]: restoring(3, 10, 252) },
                "fr",
            );
            expect(line(element)).toContain("4 min");
            expect(line(element)).toContain(
                fr["widget.budget.restore"].replace("{time}", "4 min"),
            );
        });

        it("redraws as the time passes without any new state", async () => {
            const element = await renderWidget({
                [TRACE_ATTRIBUTE]: [],
                [BUDGET_ATTRIBUTE]: restoring(3, 10, 252),
            });
            expect(line(element)).toContain("4 min");

            await vi.advanceTimersByTimeAsync(61_000);

            expect(line(element)).toContain("3 min");
        });

        it("leaves no timer behind when removed", async () => {
            const element = await renderWidget({
                [TRACE_ATTRIBUTE]: [],
                [BUDGET_ATTRIBUTE]: restoring(3, 10, 252),
            });
            element.remove();
            // A surviving timer would redraw a detached element and, in a
            // long-lived dashboard, accumulate one per mount.
            expect(vi.getTimerCount()).toBe(0);
        });
    });
});

describe("the contribution", () => {
    it("declares a widget in the thermostat overview", async () => {
        const host = await freshHost();
        const placed: PlacedEntry | undefined = host.resolved("thermostat_widget")[0];
        const contribution = placed?.contribution as
            { readonly component?: string } | undefined;
        expect(placed?.id).toBe("vtherm_follow_device_changes.widget");
        expect(contribution?.component).toBe("vtherm-follow-device-changes-widget");
    });
});

describe("the card of the dashboard", () => {
    it("adds the padding of the card it is drawn in", async () => {
        const element = await renderWidget({ [TRACE_ATTRIBUTE]: [] });
        // The dashboard wraps a plugin widget in a card that carries the border but
        // no padding: a native widget pads itself, so this one has to as well or
        // its title sits against the border.
        const host = styleTextOf(element).match(/:host\s*\{([^}]*)\}/s)?.[1] ?? "";
        expect(host).toMatch(/padding:\s*16px/);
        expect(host).toMatch(/box-sizing:\s*border-box/);
        expect(element.shadowRoot?.querySelector("ha-card")).toBeNull();
    });
});
