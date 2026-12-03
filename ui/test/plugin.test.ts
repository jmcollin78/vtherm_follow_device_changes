/**
 * The tests of the plugin's registration.
 *
 * The fake dashboard runs the same validation and the same placement as the real
 * one, so a definition accepted here is accepted there. What these tests add is
 * the plugin's own decisions: which thermostat each contribution applies to, and
 * which catalogue keys must exist.
 */

import { describe, expect, it, vi } from "vitest";
import { CORE_MENU_GROUPS } from "@vtherm/dashboard-sdk";
import { createFakeHost } from "@vtherm/dashboard-sdk/testing";
import type {
    GeneralConfigVisibilityContext,
    PlacedEntry,
    ThermostatVisibilityContext,
} from "@vtherm/dashboard-sdk";

import { ensureTranslationsComplete } from "./helpers.js";
import { CONFIG_KEYS, PLUGIN_ID, SCOPES, TRACE_ATTRIBUTE, VERDICTS } from "../src/keys.js";
import { en } from "../src/translations.js";

/** Load the plugin against a fresh fake dashboard. */
async function loadPlugin() {
    const host = createFakeHost({ knownPlugins: [PLUGIN_ID] });
    host.install();
    // The plugin registers itself once, at module evaluation: resetting the module
    // registry is what makes a second test see a fresh registration.
    vi.resetModules();
    const module = await import("../src/main.js");
    module.install();
    return { host, module };
}

/** A visibility context for a thermostat over a climate. */
function contextOf(
    host: ReturnType<typeof createFakeHost>,
    attributes: Readonly<Record<string, unknown>> = {},
): ThermostatVisibilityContext {
    host.hass.setState("climate.living_room", "heat", attributes);
    host.hass.setDevice({ id: "vt-device", identifiers: [["versatile_thermostat", "vt-entry"]] });
    host.hass.setEntity({ entity_id: "climate.living_room", device_id: "vt-device", platform: "versatile_thermostat" });
    return {
        hass: host.hass,
        thermostatId: "vt-entry",
        thermostatType: "over_climate",
        values: {},
        centralValues: {},
    };
}

/** A visibility context for the central configuration, which names no thermostat. */
function generalContextOf(
    host: ReturnType<typeof createFakeHost>,
): GeneralConfigVisibilityContext {
    return { hass: host.hass, values: {} };
}

describe("plugin registration", () => {
    it("registers the three contributions under the plugin id", async () => {
        const { host } = await loadPlugin();
        const widget = host.resolved("thermostat_widget");
        const config = host.resolved("thermostat_config");
        const general = host.resolved("general_config");

        expect(widget).toHaveLength(1);
        expect(config).toHaveLength(1);
        expect(general).toHaveLength(1);
        expect(widget[0]?.id.startsWith(`${PLUGIN_ID}.`)).toBe(true);
        expect(config[0]?.id.startsWith(`${PLUGIN_ID}.`)).toBe(true);
        expect(general[0]?.id.startsWith(`${PLUGIN_ID}.`)).toBe(true);
    });

    it("places the central page under the optional features", async () => {
        const { host } = await loadPlugin();
        const general = host.resolved("general_config")[0]?.contribution as
            | { group?: string; placement?: unknown; icon?: string }
            | undefined;
        // Same group as the sibling plugins, so the entry is read as one more
        // feature of the installation rather than as a section of its own.
        expect(general?.group).toBe(CORE_MENU_GROUPS.features);
        expect(general?.placement).toEqual({ last: true });
        expect(general?.icon).toBe("mdi:thermostat-auto");
    });

    it("reports no placement problem", async () => {
        const { host } = await loadPlugin();
        expect(host.issues()).toEqual([]);
    });

    it("asks the dashboard to draw no save actions for the card", async () => {
        const { host } = await loadPlugin();
        const card = host.resolved("thermostat_config")[0];
        const general = host.resolved("general_config")[0];
        // The card owns its save bar; a dashboard-drawn one would save the wrong
        // draft, since the values live in the plugin's own entries.
        expect(
            (card?.contribution as { save_actions?: string } | undefined)?.save_actions,
        ).toBe("component");
        expect(
            (general?.contribution as { save_actions?: string } | undefined)?.save_actions,
        ).toBe("component");
    });
});

describe("the central configuration page", () => {
    it("is offered whatever thermostats the installation holds", async () => {
        const { host } = await loadPlugin();
        const entries = host.resolved("general_config");
        // No thermostat is published at all: the central page must still appear,
        // which a visibility condition reading thermostat attributes would break.
        expect(host.visible(entries, generalContextOf(host))).toHaveLength(1);
    });

    it("is offered next to the page of a thermostat", async () => {
        const { host } = await loadPlugin();
        expect(host.resolved("general_config")).toHaveLength(1);
        expect(host.resolved("thermostat_config")).toHaveLength(1);
    });
});

describe("card visibility", () => {
    it("shows the card for a thermostat over a climate", async () => {
        const { host } = await loadPlugin();
        const entries = host.resolved("thermostat_config");
        const visible = host.visible(entries, contextOf(host));
        expect(visible).toHaveLength(1);
    });

    it("hides the card for a thermostat over a switch", async () => {
        const { host } = await loadPlugin();
        const entries = host.resolved("thermostat_config");
        const context = { ...contextOf(host), thermostatType: "over_switch" as const };
        expect(host.visible(entries, context)).toHaveLength(0);
    });
});

describe("widget visibility", () => {
    it("hides the widget when the trace attribute is absent", async () => {
        const { host } = await loadPlugin();
        const entries = host.resolved("thermostat_widget");
        // No attribute at all: the policy is off, so the widget must not appear.
        expect(host.visible(entries, contextOf(host))).toHaveLength(0);
    });

    it("shows the widget when the trace attribute is present, even empty", async () => {
        const { host } = await loadPlugin();
        const entries = host.resolved("thermostat_widget");
        const context = contextOf(host, { [TRACE_ATTRIBUTE]: [] });
        // Present but empty is *not* the same as absent: the policy is on and has
        // decided nothing yet, which the widget states explicitly.
        expect(host.visible(entries, context)).toHaveLength(1);
    });

    it("hides the widget for an unsupported thermostat even with a trace", async () => {
        const { host } = await loadPlugin();
        const entries = host.resolved("thermostat_widget");
        const context = {
            ...contextOf(host, { [TRACE_ATTRIBUTE]: [] }),
            thermostatType: "over_valve" as const,
        };
        expect(host.visible(entries, context)).toHaveLength(0);
    });
});

describe("translation catalogue", () => {
    it("declares the same keys in English and French", async () => {
        ensureTranslationsComplete();
        expect(Object.keys(en).length).toBeGreaterThan(0);
    });

    it("translates every value of the closed vocabularies", async () => {
        // The card looks these up by key, so a vocabulary member with no entry
        // renders as its raw code — `out_of_range` instead of a sentence. The
        // vocabularies themselves are the source: a verdict added to `const.py`
        // and mirrored in `keys.ts` fails here until it is translated.
        for (const verdict of VERDICTS) {
            expect(en).toHaveProperty([`verdict.${verdict}`]);
        }
        for (const scope of SCOPES) {
            expect(en).toHaveProperty([`config.scope.${scope}`]);
        }
        for (const key of CONFIG_KEYS) {
            expect(en).toHaveProperty([`field.${key}`]);
            expect(en).toHaveProperty([`field.${key}.helper`]);
        }
    });

    it("translates every error code the server can report", async () => {
        // The codes `websocket.py` can put in a refusal's `errors` map or in its
        // own error answer. `no_global_entry` is deliberately absent: it is a
        // config-flow error, surfaced to the user as the `global_not_configured`
        // abort reason, and can never reach the card.
        const codes = [
            "unknown",
            "unknown_field",
            "invalid_type",
            "out_of_range",
            "invalid_values",
            "no_config_entry",
        ];
        for (const code of codes) {
            expect(en).toHaveProperty([`error.${code}`]);
        }
    });
});
