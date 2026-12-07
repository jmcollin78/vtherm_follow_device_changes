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

import { css, html, nothing, type TemplateResult } from "lit";
import { getEntryEntities } from "@vtherm/dashboard-sdk";
import { property } from "lit/decorators.js";

import { defineElement, FollowElement } from "./base.js";
import {
    countdownMinutes,
    formatClock,
    formatMinutes,
    formatNumber,
    missing,
} from "./format.js";
import { BUDGET_ATTRIBUTE, TRACE_ATTRIBUTE, isVerdict, type Verdict } from "./keys.js";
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

/** The budget, as `BudgetState.as_dict` publishes it. */
interface PublishedBudget {
    /** The units consumed in the current period. */
    readonly consumed: number;
    /** The configured allowance. `0` means the feature is disabled, not unlimited. */
    readonly maximum: number;
    /** Whether no further command may be induced, as the manager decided. */
    readonly exhausted: boolean;
    /** Why the budget stopped consuming, as a stable code. */
    readonly reason: string;
    /** When the inactivity reset gives the budget back, or `undefined`. */
    readonly restoreAt?: string;
}

/** The most recent decisions shown; the rest are summarised. */
const SHOWN = 5;

/** How many milliseconds a minute holds, for the countdown's next redraw. */
const MILLIS_PER_MINUTE = 60_000;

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

    override disconnectedCallback(): void {
        this.cancelTick();
        super.disconnectedCallback();
    }

    override updated(): void {
        this.scheduleTick();
    }

    /**
     * Redraw when the displayed countdown actually changes.
     *
     * The countdown is the one value of the widget that moves without any state
     * change: a rendered "4 min" would sit there frozen until the next decision.
     * No published attribute carries a clock, so the widget owns a timer — but one
     * aligned to the minute boundary the label is stated at, not a poll every
     * second for a number that moves once a minute. The timer is cleared and
     * recomputed on every update, so a changed deadline schedules once, and a
     * widget removed from the dashboard leaves nothing running.
     */
    private scheduleTick(): void {
        this.cancelTick();
        const budget = this.budget();
        const restoreAt = budget?.restoreAt;
        if (restoreAt === undefined) {
            return;
        }
        const now = this.nowMillis();
        const due = new Date(restoreAt).getTime();
        if (Number.isNaN(due) || due <= now) {
            return;
        }
        const floor = countdownMinutes(restoreAt, now);
        if (floor === undefined) {
            return;
        }
        // The next moment the whole-minute label changes: when the minute count
        // drops, or when it falls under a minute, whichever comes first.
        const remaining = due - now;
        const msToNextChange =
            floor === 0 ? remaining : remaining - floor * MILLIS_PER_MINUTE + 1;
        this.#tick = window.setTimeout(
            () => {
                this.#tick = undefined;
                this.requestUpdate();
            },
            Math.max(1, msToNextChange),
        );
    }

    /** Stop the countdown timer, if one is running. */
    private cancelTick(): void {
        if (this.#tick !== undefined) {
            window.clearTimeout(this.#tick);
            this.#tick = undefined;
        }
    }

    /** The pending countdown redraw, if any. */
    #tick: number | undefined;

    override render(): TemplateResult {
        const entries = this.entries();
        if (entries === undefined) {
            return html`<p class="empty">${this.t("widget.unavailable")}</p>`;
        }
        const shown = entries.slice(0, SHOWN);
        return html`
            <h3 class="title">${this.t("widget.title")}</h3>
            ${this.budgetLine()}
            ${
                shown.length === 0
                    ? html`<p class="empty">${this.t("widget.empty")}</p>`
                    : this.table(shown)
            }
            ${
                entries.length > shown.length
                    ? html`<p class="more">
                          ${this.t("widget.more", { count: entries.length - shown.length })}
                      </p>`
                    : nothing
            }
        `;
    }

    /**
     * The consumed budget against its maximum, or an explicit missing value.
     *
     * The line is rendered from the published facts only: the two counts are
     * shown as they are, the exhausted marker is driven by the flag the manager
     * computed, and the countdown is derived from the instant the manager stated.
     * No remainder is ever computed here — the policy accepts a bounded overshoot,
     * so a subtraction could go negative and any display of it would be wrong.
     *
     * A thermostat whose state carries no budget attribute renders the placeholder
     * rather than a zero: "no budget published" and "nothing consumed" are two
     * different facts. No countdown is rendered when no restore instant is stated,
     * because a zero there would read as "already expired".
     */
    private budgetLine(): TemplateResult | typeof nothing {
        const budget = this.budget();
        if (budget === undefined) {
            return html`<p class="budget" data-exhausted="unknown">
                ${this.t("widget.budget")} ${missing()}
            </p>`;
        }
        const consumed = formatNumber(budget.consumed, this.locale, 0);
        const maximum = formatNumber(budget.maximum, this.locale, 0);
        return html`<p class="budget" data-exhausted=${budget.exhausted ? "yes" : "no"}>
            ${this.t("widget.budget")} ${consumed} / ${maximum}
            ${
                budget.exhausted
                    ? html`<span class="exhausted">${this.t("widget.budget.exhausted")}</span>`
                    : nothing
            }
            ${this.countdown(budget)}
        </p>`;
    }

    /**
     * The time left before the next restore, or nothing when none is stated.
     *
     * The instant comes from the integration; the number of minutes is the one
     * subtraction the instant exists for, and it is clamped at zero by the
     * formatter, so a state read a moment after the deadline counts down no
     * further.
     */
    private countdown(budget: PublishedBudget): TemplateResult | typeof nothing {
        const restoreAt = budget.restoreAt;
        if (restoreAt === undefined) {
            return nothing;
        }
        const minutes = countdownMinutes(restoreAt, this.nowMillis());
        if (minutes === undefined) {
            return nothing;
        }
        const time =
            minutes === 0
                ? this.t("widget.budget.less_than_a_minute")
                : formatMinutes(minutes, this.locale);
        return html`<span class="restore">
            ${this.t("widget.budget.restore", { time })}
        </span>`;
    }

    /** The instant the countdown is computed against, injected so a test can place it. */
    protected nowMillis(): number {
        return Date.now();
    }
    /** The budget published for this thermostat, or `undefined` when absent. */
    private budget(): PublishedBudget | undefined {
        const hass = this.hass;
        if (hass === undefined) return undefined;
        const climate = getEntryEntities(hass, this.thermostatId).climate;
        const state = climate === undefined ? undefined : hass.states[climate];
        if (!state) return undefined;
        return budgetOf(state.attributes[BUDGET_ATTRIBUTE]);
    }

    /** The recorded decisions of this thermostat, most recent first. */
    private entries(): readonly TraceEntry[] | undefined {
        const hass = this.hass;
        if (hass === undefined) return undefined;
        const climate = getEntryEntities(hass, this.thermostatId).climate;
        const state = climate === undefined ? undefined : hass.states[climate];
        if (!state || state.state === "unavailable" || state.state === "unknown")
            return undefined;
        const trace = state.attributes[TRACE_ATTRIBUTE];
        if (!Array.isArray(trace)) {
            return undefined;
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
        return entries.reverse();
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
                                <td>${formatClock(entry.at, this.locale, this.twelveHour)}</td>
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
        if (typeof value === "number" && Number.isFinite(value)) {
            return new Intl.NumberFormat(this.locale, {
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

    static override styles = css`
        /* The dashboard draws the card around a widget: this element only adds
           the padding of that card, so that the content of the widget sits at the
           same distance from the border as the content of a native one. */
        :host {
            display: block;
            box-sizing: border-box;
            padding: 16px;
            min-width: 0;
            overflow-x: auto;
            color: var(--primary-text-color);
        }
        .title {
            margin: 0 0 8px;
        }
        .budget {
            margin: 0 0 8px;
            font-variant-numeric: tabular-nums;
        }
        .budget[data-exhausted="yes"] {
            font-weight: bold;
        }
        .exhausted {
            margin-inline-start: 6px;
        }
        .restore {
            margin-inline-start: 6px;
            opacity: 0.8;
        }
        .entries {
            width: 100%;
            text-align: start;
            border-spacing: 8px 4px;
        }
        .entries th {
            text-align: start;
        }
        .entries td {
            overflow-wrap: anywhere;
        }
    `;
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

/**
 * Read the published budget, or `undefined` when it is not one.
 *
 * Both counts must be finite numbers and the flag a boolean: a partially
 * published budget is treated as absent rather than guessed at, so the widget
 * shows the placeholder instead of a number the integration never stated.
 *
 * `restore_at` is optional and purely additive: `null`, a missing key or a value
 * that is not a string all mean "no countdown", never a zero or an infinite time
 * left. A deadline the reader cannot parse is treated the same way by the
 * formatter, so an unreadable instant degrades to no countdown rather than to a
 * wrong one.
 */
function budgetOf(value: unknown): PublishedBudget | undefined {
    if (typeof value !== "object" || value === null) {
        return undefined;
    }
    const record = value as Record<string, unknown>;
    const consumed = record["consumed"];
    const maximum = record["maximum"];
    const exhausted = record["exhausted"];
    if (
        typeof consumed !== "number" ||
        !Number.isFinite(consumed) ||
        typeof maximum !== "number" ||
        !Number.isFinite(maximum) ||
        typeof exhausted !== "boolean"
    ) {
        return undefined;
    }
    const restoreAt = record["restore_at"];
    return {
        consumed,
        maximum,
        exhausted,
        reason: typeof record["reason"] === "string" ? record["reason"] : "",
        ...(typeof restoreAt === "string" ? { restoreAt } : {}),
    };
}
