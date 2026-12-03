/**
 * The drawing of the frozen scenario.
 *
 * It is hand-written inline SVG, and it is **pure**: it takes the scenario and
 * the language, and returns a template. It reads no entity, calls no service and
 * keeps no state, so it can render on a thermostat that never produced a
 * decision, and two renderings of the same values are identical.
 *
 * Three rules are structural rather than customary, and a test greps this file
 * for them:
 *
 * 1. **No colour literal.** Every stroke and fill comes from a class of the
 *    dashboard's theme, so the drawing follows the theme without a second
 *    definition of its palette.
 * 2. **No inlined user-visible text.** Every label is looked up in the catalogue,
 *    so a language is added by adding a catalogue, never by editing this file.
 * 3. **No hand-formatted number.** Every number goes through the `Intl` helpers,
 *    so the decimal separator follows the interface.
 *
 * The geometry is deliberately simple: time on the horizontal axis, one vertical
 * lane for the equipment's reports and one for the thermostat's commands, which
 * is what makes an upward marker and a downward marker unambiguous at a glance.
 */

import { css, html, svg, nothing, type TemplateResult } from "lit";

import { formatNumber, formatSeconds, formatTemperature, missing } from "./format.js";
import {
    CONF_AMBIGUITY_STEP_RATIO,
    CONF_CANDIDATE_DELAY_SEC,
    HOLD_LIMIT_SEC,
    type ConfigKey,
} from "./keys.js";
import type { ExampleValue, Scenario } from "./scenario.js";
import type { MessageKey } from "./translations.js";

/** The coordinate system of the drawing, in the style of the dashboard diagrams. */
const VIEW_WIDTH = 360;
const VIEW_HEIGHT = 140;

/** The left and right padding, which leaves room for the axis labels. */
const PAD_LEFT = 18;
const PAD_RIGHT = 18;

/** The ordinates of the two lanes. */
const REPORT_Y = 44;
const COMMAND_Y = 92;

/** How long an upward or downward marker is drawn. */
const MARKER = 7;

/** The top and bottom of the post-off band. */
const BAND_TOP = 8;
const BAND_BOTTOM = 124;

/** The ordinate of the time axis. */
const AXIS_Y = 112;

/** The highest number of time ticks drawn, so the labels never collide. */
const MAX_TICKS = 6;

/** Everything the drawing needs, and nothing else. */
export interface DiagramProps {
    /** The scenario to draw. */
    readonly scenario: Scenario;
    /** The language of the interface, for the `Intl` formatters. */
    readonly language: string | undefined;
    /** The temperature unit of the instance, when it is known. */
    readonly unit: string | undefined;
    /** The fields whose value was substituted, to mark them as examples. */
    readonly examples: readonly ExampleValue[];
    /** Translate a key of the catalogue. */
    readonly t: (key: MessageKey, params?: Readonly<Record<string, string | number>>) => string;
}

/**
 * Draw the scenario.
 *
 * @param props - The scenario, the language and the translator.
 * @returns The SVG, as a Lit template.
 */
export function scenarioDiagram(props: DiagramProps): TemplateResult {
    const { scenario, language, unit, examples, t } = props;
    const plotWidth = VIEW_WIDTH - PAD_LEFT - PAD_RIGHT;
    const span = Math.max(scenario.spanSec, 1);

    /** Place a time on the horizontal axis. */
    const xOf = (atSec: number): number =>
        PAD_LEFT + (Math.min(Math.max(atSec, 0), span) / span) * plotWidth;

    const ticks = tickTimes(span);

    return html`
        <svg
            class="diagram"
            viewBox="0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}"
            role="img"
            aria-label=${t("scenario.title")}
            preserveAspectRatio="xMidYMid meet"
        >
            ${
                scenario.off.windowSec > 0
                    ? svg`
                          <rect
                              class="d-area-warn"
                              x=${xOf(scenario.off.atSec)}
                              y=${BAND_TOP}
                              width=${Math.max(xOf(scenario.off.atSec + scenario.off.windowSec) - xOf(scenario.off.atSec), 0)}
                              height=${BAND_BOTTOM - BAND_TOP}
                          />
                      `
                    : nothing
            }

            <line
                class="d-axis"
                x1=${PAD_LEFT}
                y1=${AXIS_Y}
                x2=${VIEW_WIDTH - PAD_RIGHT}
                y2=${AXIS_Y}
            />
            ${ticks.map(
                (atSec) => svg`
                    <line
                        class="d-grid"
                        x1=${xOf(atSec)}
                        y1=${AXIS_Y - 3}
                        x2=${xOf(atSec)}
                        y2=${AXIS_Y + 3}
                    />
                    <text class="d-text d-text-small" x=${xOf(atSec)} y=${AXIS_Y + 14}>
                        ${formatSeconds(atSec, language)}
                    </text>
                `,
            )}

            <line
                class="d-limit"
                x1=${xOf(scenario.off.atSec)}
                y1=${BAND_TOP}
                x2=${xOf(scenario.off.atSec)}
                y2=${AXIS_Y}
            />

            ${scenario.reports.map((report, index) => {
                const x = xOf(report.atSec);
                const neutralized = report.neutralizedBy !== null;
                const verdict = t(`verdict.${report.verdict}` as MessageKey);
                return svg`
                    <g
                        class=${neutralized ? "d-mark d-recessive" : "d-mark"}
                        data-verdict=${report.verdict}
                    >
                        <title>${verdict}</title>
                        <line
                            class="d-mark"
                            x1=${x}
                            y1=${REPORT_Y}
                            x2=${x}
                            y2=${REPORT_Y - MARKER}
                        />
                        <path class="d-mark" d="M ${x} ${REPORT_Y - MARKER} l -3 5 l 6 0 z" />
                        <text class="d-text d-text-small" x=${x} y=${REPORT_Y + 11 + (index % 2) * 11}>
                            ${formatNumber(index + 1, language, 0)}
                        </text>
                    </g>
                `;
            })}
            ${scenario.commands.map((command) => {
                const x = xOf(command.atSec);
                return svg`
                    <g class="d-mark" data-command=${command.key}>
                        <line
                            class="d-mark"
                            x1=${x}
                            y1=${COMMAND_Y}
                            x2=${x}
                            y2=${COMMAND_Y + MARKER}
                        />
                        <path class="d-mark" d="M ${x} ${COMMAND_Y + MARKER} l -3 -5 l 6 0 z" />
                        <line
                            class="d-area-ctx"
                            x1=${xOf(command.fromSec)}
                            y1=${COMMAND_Y - 8}
                            x2=${x}
                            y2=${COMMAND_Y - 8}
                        />
                        <title>${t("scenario.budget", { count: formatNumber(command.budget, language, 0) })}
                            ${command.exceedsHoldLimit ? t("scenario.hold_limit", { limit: formatNumber(HOLD_LIMIT_SEC, language, 0) }) : ""}
                        </title>
                        <text class="d-text d-text-small" x=${x} y=${COMMAND_Y + MARKER + 10}>
                            ${formatNumber(command.budget, language, 0)}
                        </text>
                    </g>
                `;
            })}

            <text class="d-text d-text-small" x=${PAD_LEFT} y=${VIEW_HEIGHT - 2}>
                ${t("scenario.axis_time")}
            </text>
        </svg>
        <p class="diagram-key">${t("scenario.budget", { count: formatNumber(1, language, 0) })}</p>
        ${scenario.off.windowSec > 0 ? html`<p class="diagram-key">${t("scenario.window", {
            delay: formatSeconds(scenario.off.windowSec, language),
        })}</p>` : nothing}
        ${scenario.delaySec > HOLD_LIMIT_SEC
            ? html`<p class="warning">${t("scenario.hold_limit", { limit: formatNumber(HOLD_LIMIT_SEC, language, 0) })}</p>`
            : nothing}
        <ol class="diagram-reports">
            ${scenario.reports.map((report) => html`<li class=${report.neutralizedBy ? "d-recessive" : ""}>
                ${formatSeconds(report.atSec, language)} · ${formatTemperature(report.value, language, unit)} ·
                ${t(`verdict.${report.verdict}` as MessageKey)}
                ${report.neutralizedBy ? html`<small>${t("scenario.disabled_by", {
                    field: t(`field.${report.neutralizedBy}` as MessageKey),
                })}</small>` : nothing}
            </li>`)}
        </ol>

        ${
            examples.length > 0
                ? html`
                      <ul class="examples d-example">
                          ${examples.map(
                              (example) => html`
                                  <li class="example">
                                      ${
                                          example.reason === "missing"
                                              ? t("scenario.example_missing", {
                                                    field: t(
                                                        `field.${example.key}` as MessageKey,
                                                    ),
                                                })
                                              : t("scenario.example_of_bounds", {
                                                    field: t(
                                                        `field.${example.key}` as MessageKey,
                                                    ),
                                                    value: formatNumber(
                                                        typeof example.shown === "number"
                                                            ? example.shown
                                                            : example.shown
                                                              ? 1
                                                              : 0,
                                                        language,
                                                        decimalPlacesOf(example.key),
                                                    ),
                                                })
                                      }

                                  </li>
                              `,
                          )}
                      </ul>
                  `
                : nothing
        }
    `;
}

export const scenarioStyles = css`
    .diagram {
        display: block;
        width: 100%;
        max-height: 260px;
        color: var(--primary-text-color, CanvasText);
    }
    .diagram .d-axis, .diagram .d-grid { stroke: currentColor; }
    .diagram .d-limit { stroke: var(--warning-color, currentColor); stroke-dasharray: 3 2; }
    .diagram .d-area-warn { fill: var(--warning-color, currentColor); fill-opacity: 0.18; }
    .diagram .d-area-ctx { stroke: var(--primary-color, currentColor); stroke-dasharray: 3 2; }
    .diagram .d-mark line, .diagram .d-mark path { stroke: var(--primary-color, currentColor); }
    .diagram .d-mark path { fill: var(--primary-color, currentColor); }
    .diagram .d-text { fill: currentColor; font-size: 8px; }
    .diagram .d-text-small { text-anchor: middle; }
    .diagram > .d-text:last-child { text-anchor: start; }
    .diagram .d-recessive { opacity: 0.6; }
    .diagram-key, .diagram-reports { font-size: 0.85rem; }
    .diagram-reports { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 4px 24px; }
    .diagram-reports small { display: block; }
    .diagram-reports .d-recessive { color: var(--secondary-text-color); }
`;

/**
 * The times of the axis ticks.
 *
 * A whole number of ticks spaced by a round duration, so the labels of a 50 s
 * axis read as 0, 10, 20 … rather than as arbitrary fractions.
 */
function tickTimes(span: number): readonly number[] {
    const rough = span / MAX_TICKS;
    const candidates = [1, 2, 5, 10, 15, 30, 60, 120];
    const step = candidates.find((candidate) => candidate >= rough) ?? 120;
    const ticks: number[] = [];
    for (let atSec = 0; atSec <= span; atSec += step) {
        ticks.push(atSec);
    }
    return ticks;
}

/**
 * The delay between a report and its command, as a duration, for the legend.
 *
 * @param scenario - The scenario to read.
 * @param language - The language of the interface.
 */
export function delayOf(scenario: Scenario, language: string | undefined): string {
    const command = scenario.commands[0];
    if (command === undefined) {
        return missing();
    }
    return formatSeconds(command.atSec - command.fromSec, language);
}

/**
 * The key whose value the drawing reads the debounce from.
 *
 * Exported so a test can assert the drawing really reacts to *that* field rather
 * than to whatever value happens to be lying around.
 */
export const DEBOUNCE_KEY: ConfigKey = CONF_CANDIDATE_DELAY_SEC;

/**
 * The number of decimals the drawing uses for a field.
 *
 * The substituted value is the one the drawing actually uses, so it is shown the
 * way the drawing shows it: an integer field has none, a ratio keeps the tenths
 * the drawing needs to be readable.
 *
 * @param key - The config key of the substituted field.
 */
function decimalPlacesOf(key: ConfigKey): number {
    return key === CONF_AMBIGUITY_STEP_RATIO ? 1 : 0;
}
