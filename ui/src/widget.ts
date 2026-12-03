/**
 * The widget of a thermostat's overview: the last decisions the policy made.
 *
 * The visibility rule is the whole design. The trace attribute is published
 * **only while the switch is on**, so:
 *
 * - attribute absent → the policy is off → the widget is not shown at all, which
 *   the contribution's `visible` condition does at the placement engine, before
 *   this element is ever created;
 * - attribute present and empty → the policy is on and has decided nothing yet →
 *   the widget is shown with an explicit empty state. That distinction is the
 *   point of the capability: an empty trace is *not* a zero, and a widget that
 *   rendered "0 decisions" would be claiming something the integration never
 *   said.
 *
 * Nothing here fabricates a verdict: the rows are the recorded entries and
 * nothing else, and an entry carrying a verdict this bundle does not know is
 * shown with its raw code rather than hidden.
 */

import { html, nothing, type TemplateResult } from "lit";
import { property } from "lit/decorators.js";

import { defineElement, FollowElement } from "./base.js";
import { formatClock, missing } from "./format.js";
import { TRACE_ATTRIBUTE, isVerdict, type Verdict } from "./keys.js";
import type { MessageKey } from "./translations.js";

/** One decision, as `trace.py` serializes it. */
interface TraceEntry {
    /** When it was taken, as an ISO 8601 instant. */
    readonly at: string;
    /** The equipment concerned. */
    readonly equipment: string;
    /** The reported value, as the integration recorded it. */
    readonly value: unknown;
    /** The verdict, one of the closed vocabulary. */
    readonly verdict: string;
    /** Why, as a stable code. */
    readonly reason: string;
}

/** The most recent decisions shown; the rest are summarised. */
const SHOWN = 5;

/**
 * The widget of the last decisions of a thermostat.
 *
 * @element vtherm-follow-device-changes-widget
 */
// The element is registered below through `defineElement`, so that evaluating the
// module twice cannot throw.
export class FollowWidget extends FollowElement {
    /** The identifier of the thermostat this widget belongs to. */
    @property({ type: String, attribute: "thermostat-id" })
    thermostatId = "";

    override willUpdate(): void {
        this.syncLanguage();
    }

    override render(): TemplateResult {
        const entries = this.entries();
        return html`
            <ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("widget.title")}</h3>
                    ${
                        entries.length === 0
                            ? html`<p class="empty">${this.t("widget.empty")}</p>`
                            : this.table(entries)
                    }
                    ${this.hiddenCount(entries)}
                </div>
            </ha-card>
        `;
    }

    /** The recorded decisions of this thermostat, most recent first. */
    private entries(): readonly TraceEntry[] {
        const climate = this.climateEntityId();
        if (climate === undefined) {
            return [];
        }
        const trace = this.hass?.states[climate]?.attributes[TRACE_ATTRIBUTE];
        if (!Array.isArray(trace)) {
            return [];
        }
        const entries: TraceEntry[] = [];
        for (const item of trace) {
            const entry = traceEntryOf(item);
            if (entry !== undefined) {
                entries.push(entry);
            }
        }
        // The manager keeps the trace oldest-first; the widget reads newest-first,
        // which is the order a user looking for "what just happened" expects.
        return [...entries].reverse().slice(0, SHOWN);
    }

    /** How many entries the trace holds beyond the ones shown. */
    private hiddenCount(shown: readonly TraceEntry[]): TemplateResult | typeof nothing {
        const total = this.totalEntries();
        if (total <= shown.length) {
            return nothing;
        }
        return html`<p class="more">
            ${this.t("widget.more", { count: total - shown.length })}
        </p>`;
    }

    /** How many entries the trace holds in total. */
    private totalEntries(): number {
        const climate = this.climateEntityId();
        if (climate === undefined) {
            return 0;
        }
        const trace = this.hass?.states[climate]?.attributes[TRACE_ATTRIBUTE];
        return Array.isArray(trace) ? trace.length : 0;
    }

    /**
     * The climate entity of the thermostat.
     *
     * The widget receives the thermostat's identifier, which is the climate
     * entity of a thermostat over a climate, so no registry lookup is needed: a
     * lookup would fail in a test and buy nothing in the browser.
     */
    private climateEntityId(): string | undefined {
        return this.thermostatId === "" ? undefined : this.thermostatId;
    }

    /** The table of the decisions shown. */
    private table(entries: readonly TraceEntry[]): TemplateResult {
        return html`
            <table class="entries">
                <thead>
                    <tr>
                        <th scope="col">${this.t("widget.column.time")}</th>
                        <th scope="col">${this.t("widget.column.equipment")}</th>
                        <th scope="col">${this.t("widget.column.value")}</th>
                        <th scope="col">${this.t("widget.column.verdict")}</th>
                    </tr>
                </thead>
                <tbody>
                    ${entries.map(
                        (entry) => html`
                            <tr>
                                <td>
                                    ${formatClock(entry.at, this.language, this.twelveHour)}
                                </td>
                                <td>${entry.equipment === "" ? missing() : entry.equipment}</td>
                                <td>${this.valueText(entry.value)}</td>
                                <td>
                                    <span
                                        class="verdict"
                                        data-verdict=${entry.verdict}
                                        title=${entry.reason}
                                    >
                                        ${this.verdictText(entry.verdict)}
                                    </span>
                                </td>
                            </tr>
                        `,
                    )}
                </tbody>
            </table>
        `;
    }

    /** A reported value, or the placeholder when the integration recorded none. */
    private valueText(value: unknown): string {
        if (value === null || value === undefined) {
            return missing();
        }
        if (typeof value === "number") {
            return new Intl.NumberFormat(this.language, {
                maximumFractionDigits: 2,
            }).format(value);
        }
        if (typeof value === "string") {
            return value;
        }
        return missing();
    }

    /**
     * The label of a verdict.
     *
     * A verdict outside the vocabulary this bundle knows is shown as its raw
     * code: hiding the row would claim the policy decided nothing, which is worse
     * than showing a code the catalogue has not caught up with.
     */
    private verdictText(verdict: string): string {
        return isVerdict(verdict) ? this.t(`verdict.${verdict}` as MessageKey) : verdict;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "vtherm-follow-device-changes-widget": FollowWidget;
    }
}

defineElement("vtherm-follow-device-changes-widget", FollowWidget);

/** Read one serialized decision, or `undefined` when it is not one. */
function traceEntryOf(value: unknown): TraceEntry | undefined {
    if (typeof value !== "object" || value === null) {
        return undefined;
    }
    const record = value as Record<string, unknown>;
    const at = record["at"];
    const verdict = record["verdict"];
    if (typeof at !== "string" || typeof verdict !== "string") {
        return undefined;
    }
    return {
        at,
        equipment: typeof record["equipment"] === "string" ? record["equipment"] : "",
        value: record["value"],
        verdict,
        reason: typeof record["reason"] === "string" ? record["reason"] : "",
    };
}

/** The verdict type, re-exported so a test can build an entry from it. */
export type { Verdict };
