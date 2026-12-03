/**
 * The tests of the decisions widget.
 *
 * The distinction these tests exist for is the one the capability is built on: an
 * **absent** trace means the policy is off, and a **present but empty** trace
 * means it is on and has decided nothing yet. A widget that conflated the two
 * would either show a "0 decisions" nobody recorded, or hide itself the moment
 * the policy was enabled.
 */

import { describe, expect, it, vi } from "vitest";
import { createFakeHost } from "@vtherm/dashboard-sdk/testing";
import type { PlacedEntry, ThermostatVisibilityContext } from "@vtherm/dashboard-sdk";

import { en, fr } from "../src/translations.js";
import { PLUGIN_ID, TRACE_ATTRIBUTE } from "../src/keys.js";
import "../src/widget.js";

const THERMOSTAT = "climate.living_room";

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
    host.hass.setLanguage(language);
    host.hass.setState(THERMOSTAT, "heat", attributes);
    const element = document.createElement("vtherm-follow-device-changes-widget");
    (element as HTMLElement & { hass?: unknown }).hass = host.hass;
    (element as HTMLElement & { thermostatId?: string }).thermostatId = THERMOSTAT;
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
    return {
        hass: host.hass,
        thermostatId: THERMOSTAT,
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
