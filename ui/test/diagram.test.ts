/**
 * The tests of the scenario drawing.
 *
 * Two kinds of assertion live here and they answer different questions. The
 * rendered ones read the SVG the browser produced: marker counts, positions,
 * labels. The source ones read `scenario-diagram.ts` as text: the spec forbids a
 * colour literal and a rendered string literal in the drawing, and neither can be
 * observed from a rendered tree — a wrong colour and a right one look the same to
 * a DOM assertion, so the only honest check is on the source.
 */

import { describe, expect, it } from "vitest";
import { render } from "lit";

import { scenarioDiagram } from "../src/scenario-diagram.js";
import { buildScenario, type Scenario } from "../src/scenario.js";
import { translations } from "../src/translations.js";
import { HOLD_LIMIT_SEC } from "../src/keys.js";
import type { ScenarioValues } from "../src/scenario.js";

const SOURCE = import.meta.glob("../src/scenario-diagram.ts", {
    query: "?raw",
    import: "default",
    eager: true,
});

/** The source of the drawing, as text. */
function drawingSource(): string {
    const entry = Object.values(SOURCE)[0];
    if (typeof entry !== "string") {
        throw new Error("The drawing source could not be read");
    }
    return entry;
}

/** The built-in scenario values, with overrides. */
function valuesOf(overrides: Partial<ScenarioValues> = {}): ScenarioValues {
    return {
        candidateDelaySec: 5,
        offSettleDelaySec: 15,
        maxInducedCommands: 3,
        ambiguityStepRatio: 1,
        restartOnDuplicate: false,
        ...overrides,
    };
}

/** Render the drawing into a detached container and return the SVG. */
function draw(
    values: ScenarioValues = valuesOf(),
    language = "en",
): { readonly svg: SVGSVGElement; readonly container: HTMLElement } {
    translations.setLanguage(language);
    const container = document.createElement("div");
    const scenario: Scenario = buildScenario(values);
    render(
        scenarioDiagram({
            scenario,
            language,
            unit: "°C",
            examples: [],
            t: (key, params) => translations.t(key, params),
        }),
        container,
    );
    const svg = container.querySelector("svg");
    if (svg === null) {
        throw new Error("The drawing rendered no SVG");
    }
    return { svg, container };
}

describe("markers", () => {
    it("draws one upward marker per report", () => {
        const scenario = buildScenario(valuesOf());
        const { svg } = draw();
        // The reports are the groups carrying a verdict.
        expect(svg.querySelectorAll("g[data-verdict]")).toHaveLength(scenario.reports.length);
    });

    it("draws one downward marker per command", () => {
        const scenario = buildScenario(valuesOf());
        const { svg } = draw();
        expect(svg.querySelectorAll("g[data-command]")).toHaveLength(scenario.commands.length);
    });

    it("draws no downward marker at a zero budget", () => {
        const { svg } = draw(valuesOf({ maxInducedCommands: 0 }));
        expect(svg.querySelectorAll("g[data-command]")).toHaveLength(0);
        // The upward markers are still all there: the scenario does not shrink.
        expect(svg.querySelectorAll("g[data-verdict]").length).toBeGreaterThan(0);
    });

    it("positions a marker by its time", () => {
        const scenario = buildScenario(valuesOf());
        const { svg } = draw();
        const groups = [...svg.querySelectorAll("g[data-verdict]")];
        const xs = groups.map((group) =>
            Number(group.querySelector("line")?.getAttribute("x1") ?? "0"),
        );
        // The ordinates increase with time, and every marker is inside the viewBox.
        for (const [index, x] of xs.entries()) {
            if (index > 0) {
                expect(x).toBeGreaterThan(xs[index - 1] ?? 0);
            }
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(360);
        }
        expect(xs).toHaveLength(scenario.reports.length);
    });

    it("creates SVG shapes in the SVG namespace and names every marker", () => {
        const { svg } = draw();
        for (const group of svg.querySelectorAll("g[data-verdict]")) {
            expect(group.namespaceURI).toBe("http://www.w3.org/2000/svg");
            expect(group.querySelector("path")?.namespaceURI).toBe(group.namespaceURI);
            expect(group.querySelectorAll("title")).toHaveLength(1);
            expect(Object.values(translations.english)).toContain(group.querySelector("title")?.textContent?.trim());
        }
        expect(svg.querySelector(".d-area-warn")?.namespaceURI).toBe(svg.namespaceURI);
    });

    it("shows the budget consumed by each command", () => {
        const { svg } = draw();
        translations.setLanguage("en");
        const expected = translations.t("scenario.budget", { count: "1" }).replace("1", "");
        for (const group of svg.querySelectorAll("g[data-command]")) {
            expect(group.textContent).toContain(expected.trim());
        }
    });
});

describe("the effect of each field", () => {
    it("moves the commands when the debounce changes", () => {
        const short = [
            ...draw(valuesOf({ candidateDelaySec: 2 })).svg.querySelectorAll("g[data-command]"),
        ].map((group) => Number(group.querySelector("line")?.getAttribute("x1") ?? "0"));
        const long = [
            ...draw(valuesOf({ candidateDelaySec: 12 })).svg.querySelectorAll(
                "g[data-command]",
            ),
        ].map((group) => Number(group.querySelector("line")?.getAttribute("x1") ?? "0"));
        expect(long.length).toBe(short.length);
        for (const [index, x] of short.entries()) {
            expect(long[index]).toBeGreaterThan(x ?? 0);
        }
    });

    it("draws the ignored window, and not at all at zero", () => {
        const withWindow = draw(valuesOf({ offSettleDelaySec: 15 }));
        expect(withWindow.svg.querySelector(".d-area-warn")).not.toBeNull();
        const withoutWindow = draw(valuesOf({ offSettleDelaySec: 0 }));
        expect(withoutWindow.svg.querySelector(".d-area-warn")).toBeNull();
    });

    it("widens the ignored window when the delay grows", () => {
        const widthOf = (delay: number): number =>
            Number(
                draw(valuesOf({ offSettleDelaySec: delay }))
                    .svg.querySelector(".d-area-warn")
                    ?.getAttribute("width") ?? "0",
            );
        expect(widthOf(30)).toBeGreaterThan(widthOf(10));
    });

    it("draws fewer commands when the budget shrinks", () => {
        const count = (budget: number): number =>
            draw(valuesOf({ maxInducedCommands: budget })).svg.querySelectorAll(
                "g[data-command]",
            ).length;
        expect(count(0)).toBe(0);
        expect(count(1)).toBe(1);
        expect(count(3)).toBeGreaterThan(count(1));
    });

    it("flags an interval beyond the hold limit", () => {
        const flagged = draw(valuesOf({ candidateDelaySec: HOLD_LIMIT_SEC + 5 })).container
            .textContent;
        const expected = translations.t("scenario.hold_limit", {
            limit: new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(
                HOLD_LIMIT_SEC,
            ),
        });
        expect(flagged).toContain(expected);

        // The flag is about the limit, not about any long delay: a delay inside it
        // must not carry the annotation.
        const withinLimit = draw(valuesOf({ candidateDelaySec: HOLD_LIMIT_SEC })).container
            .textContent;
        expect(withinLimit).not.toContain(expected);
    });
});

describe("neutralized events", () => {
    it("keeps the event and marks it recessive", () => {
        const { svg } = draw(valuesOf({ ambiguityStepRatio: 0 }));
        const recessive = svg.querySelectorAll("g.d-recessive");
        expect(recessive.length).toBeGreaterThan(0);
        // The neutralized report is still drawn at its own position.
        const positions = [...svg.querySelectorAll("g[data-verdict]")].map((group) =>
            group.querySelector("line")?.getAttribute("x1"),
        );
        expect(positions.filter((x) => x !== null).length).toBe(
            buildScenario(valuesOf({ ambiguityStepRatio: 0 })).reports.length,
        );
    });

    it("annotates the event with the field that disabled it", () => {
        const { container } = draw(valuesOf({ ambiguityStepRatio: 0 }));
        translations.setLanguage("en");
        const label = translations.t("field.ambiguity_step_ratio");
        expect(container.textContent).toContain(label);
    });
});

describe("rendering conventions", () => {
    it("defines no colour in the drawing source", () => {
        const source = drawingSource();
        // A hex colour, an rgb()/hsl() literal, or a bare named colour assigned to
        // a fill or a stroke: every one of them would freeze a palette colour.
        expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(source).not.toMatch(/\brgba?\s*\(/);
        expect(source).not.toMatch(/\bhsla?\s*\(/);
        expect(source).not.toMatch(/(?:fill|stroke)\s*=\s*"[a-z]/i);
    });

    it("renders no literal text of its own", () => {
        // Every rendered string comes from the catalogue. The check reads the
        // template literals only, with their `${…}` expressions removed: what
        // remains between a `>` and a `<` would be a literal Text node, which is
        // exactly what the spec forbids.
        const literals = renderedLiterals(drawingSource());
        expect(literals).toEqual([]);
    });

    it("formats a decimal with the separator of the language", () => {
        const english = draw(valuesOf(), "en").container.textContent ?? "";
        const french = draw(valuesOf(), "fr").container.textContent ?? "";
        // The setpoints carry a decimal: 19.4 in English, 19,4 in French.
        expect(english).toContain("19.4");
        expect(french).toContain("19,4");
        expect(french).not.toContain("19.4");
    });
});

describe("degrading without breaking", () => {
    it("renders in full for a thermostat that never decided anything", () => {
        // The drawing takes no recorded decision as input at all: that it renders
        // here is the proof that it needs none.
        const { svg } = draw();
        expect(svg.querySelectorAll("g[data-verdict]").length).toBeGreaterThan(0);
        expect(svg.querySelectorAll("g[data-command]").length).toBeGreaterThan(0);
    });
});

/**
 * The literal Text nodes a template would render, if any.
 *
 * The body of every `html` template is taken first, with each `${…}` expression
 * replaced by a placeholder, so neither a translation nor a piece of code can be
 * mistaken for a literal. Whatever then sits between a `>` and a `<` inside a body
 * would be a literal Text node — precisely what the spec forbids.
 *
 * Extracting the bodies first is what makes this honest. A regular expression
 * over the whole file either stops at a nested template or matches code between
 * two operators, and a check that matches nothing is worse than no check: it
 * reports success whatever the source says.
 */
function renderedLiterals(source: string): readonly string[] {
    const found: string[] = [];
    for (const body of templateBodies(source)) {
        for (const text of body.matchAll(/>([^<>]+)</g)) {
            const value = (text[1] ?? "").replace(/\u0000/g, "").trim();
            if (value !== "") {
                found.push(value);
            }
        }
    }
    return found;
}

/**
 * The bodies of the `html` templates of a source file.
 *
 * The scan walks each template to its own closing backtick, skipping `{…}`
 * expressions by brace depth so a nested template inside one neither ends the
 * outer body nor contributes its own markup twice.
 */
function templateBodies(source: string): readonly string[] {
    const bodies: string[] = [];
    const opener = "html`";
    let cursor = 0;
    while (cursor < source.length) {
        const start = source.indexOf(opener, cursor);
        if (start === -1) {
            break;
        }
        let index = start + opener.length;
        let body = "";
        while (index < source.length) {
            const character = source[index];
            if (character === "$" && source[index + 1] === "{") {
                // A placeholder, so the position is kept but the contents are not
                // scanned as text.
                body += "\u0000";
                index += 2;
                let depth = 1;
                while (index < source.length && depth > 0) {
                    const inner = source[index];
                    if (inner === "{") {
                        depth += 1;
                    } else if (inner === "}") {
                        depth -= 1;
                    }
                    index += 1;
                }
                continue;
            }
            if (character === "`") {
                index += 1;
                break;
            }
            body += character;
            index += 1;
        }
        bodies.push(body);
        cursor = index;
    }
    return bodies;
}
