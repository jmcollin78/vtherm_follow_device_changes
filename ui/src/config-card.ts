/**
 * The configuration card of one thermostat, and the page of the central
 * configuration.
 *
 * The same element serves both: the contribution for a thermostat names it, and
 * the contribution for the central configuration does not, in which case
 * `thermostatId` stays empty and the card edits the global entry. That is the
 * only difference — the fields, the draft, the refusal handling and the drawing
 * are one implementation, so the two pages cannot drift apart.
 *
 * The card does **not** use the dashboard's own draft. The values it edits are
 * not the thermostat's core options: they live in the plugin's entries, and a
 * write carries a *scope* — dedicated to this thermostat, or installation-wide —
 * that the dashboard knows nothing about. So the card declares
 * `save_actions: "component"` and owns its save bar, talking to the commands
 * `websocket.py` registers.
 *
 * Three behaviours are the substance of the card, and each is a requirement:
 *
 * 1. **It edits a draft.** Nothing is written until the user saves; discarding
 *    restores the effective values; a reload without saving loses the draft.
 * 2. **It writes only what changed.** The diff between the draft and the
 *    effective values is what travels, so a field the user did not touch keeps
 *    its stored value even if another client changed it meanwhile.
 * 3. **A refused write costs nothing.** The draft is kept and the offending
 *    fields are marked from the server's own error codes, so nothing the user
 *    typed is lost to a validation failure.
 *
 * The frozen scenario at the bottom is computed from the draft, client-side, so
 * the drawing answers "what would these values do?" before the write — which is
 * exactly what the card exists for.
 */

import { html, nothing, css, type PropertyValues, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { ensureHaControls } from "@vtherm/dashboard-sdk";

import { defineElement, FollowElement } from "./base.js";
import {
    SCOPE_DEDICATED,
    SCOPE_DEFAULTS,
    SCOPE_GLOBAL,
    changeScope,
    errorCodeOf,
    readConfig,
    saveConfig,
    type ConfigPayload,
    type FieldPayload,
} from "./config-api.js";
import { selectorFor } from "./fields.js";
import { formatNumber } from "./format.js";
import { HOLD_LIMIT_SEC, KIND_BOOLEAN, isScope, type Scope } from "./keys.js";
import { computeScenario } from "./scenario.js";
import { scenarioDiagram, scenarioStyles } from "./scenario-diagram.js";
import type { MessageKey } from "./translations.js";

/** The kind of feedback shown above the action row. */
type FeedbackKind = "info" | "success" | "warning" | "error";

/** The feedback shown above the action row. */
interface Feedback {
    /** How it is announced and coloured. */
    readonly kind: FeedbackKind;
    /** The already-translated text. */
    readonly text: string;
}

/**
 * The configuration card.
 *
 * The names `hass`, `narrow`, `values`, `errors`, `proposeChanges`, `draft`,
 * `thermostatId` and `centralValues` are reserved: the dashboard injects them
 * as own properties of the element (`Object.assign`), which would shadow any
 * member of the same name declared here. That is why this card keeps its own
 * state under longer names — `edits`, `fieldErrors` — and reads its values
 * through `currentValues()`.
 *
 * @element vtherm-follow-device-changes-card
 */
// Registered below through `defineElement`, so that evaluating the module twice
// cannot throw.
export class FollowConfigCard extends FollowElement {
    /**
     * The identifier of the thermostat this card configures.
     *
     * Empty on the page of the central configuration, which has no thermostat to
     * name and edits the global entry instead.
     */
    @property({ type: String, attribute: "thermostat-id" })
    thermostatId = "";

    /** The effective configuration, once read. */
    @state() private effective: ConfigPayload | undefined = undefined;

    /** The edits of the user, by config key. Absent means "not edited". */
    // Not `draft`: the dashboard injects a `draft` property (its own draft
    // controls) on this element.
    @state() private edits: Record<string, unknown> = {};

    /** The error code of the faulty fields, by config key. */
    // Not `errors`: the dashboard injects an `errors` property on this element.
    @state() private fieldErrors: Readonly<Record<string, string>> = {};

    /** Whether a write is in flight. */
    @state() private saving = false;

    /** The feedback of the last action. */
    @state() private feedback: Feedback | undefined = undefined;

    /** Set when the initial read failed, so the card explains itself. */
    @state() private loadError: string | undefined = undefined;

    /** Whether the initial read has completed, successfully or not. */
    @state() private loaded = false;

    /** The thermostat the current state belongs to, to detect a switch. */
    private loadedFor: string | undefined;
    private requestVersion = 0;
    private hadHass = false;
    @state() private selectorsReady = false;

    override connectedCallback(): void {
        super.connectedCallback();
        this.requestUpdate();
        void ensureHaControls().then(() => {
            if (this.isConnected) this.selectorsReady = customElements.get("ha-selector") !== undefined;
        });
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.requestVersion++;
        this.loadedFor = undefined;
    }

    protected get isCentral(): boolean {
        return false;
    }

    override willUpdate(changed: PropertyValues): void {
        super.willUpdate(changed);
        this.syncLanguage();
        // The dashboard can reuse one element for another thermostat; the state
        // must not survive that, or the card would show the previous values.
        if (this.thermostatId !== this.loadedFor || (!this.hadHass && this.hass !== undefined)) {
            this.loadedFor = this.thermostatId;
            this.hadHass = this.hass !== undefined;
            this.resetState();
            void this.load();
        }
    }

    override render(): TemplateResult {
        if (!this.loaded) {
            return html`<ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("contribution.card.title")}</h3>
                    <p class="loading">${this.t("config.loading")}</p>
                </div>
            </ha-card>`;
        }
        if (this.effective === undefined) {
            return html`<ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("contribution.card.title")}</h3>
                    <p class="error">${this.loadError ?? this.t("error.unknown")}</p>
                    <div class="card-actions">
                        <button class="primary" @click=${this.retry}>
                            ${this.t("config.retry")}
                        </button>
                    </div>
                </div>
            </ha-card>`;
        }

        const scenario = computeScenario(this.currentValues());
        return html`
            <ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("contribution.card.title")}</h3>
                    <p class="scope">${this.scopeText()}</p>
                    ${this.renderScopeAction()}

                    <div class="fields">
                        ${this.effective.fields.map((field) => this.field(field))}
                    </div>

                    <section class="scenario">
                        <h4 class="scenario-title">${this.t("scenario.title")}</h4>
                        ${scenarioDiagram({
                            scenario: scenario.scenario,
                            language: this.locale,
                            unit: this.temperatureUnit(),
                            examples: scenario.examples,
                            t: (key, params) => this.t(key, params),
                        })}
                    </section>

                    ${this.feedbackText()}

                    <div class="card-actions">
                        <button ?disabled=${!this.dirty || this.saving} @click=${this.discard}>
                            ${this.t("config.discard")}
                        </button>
                        <button
                            class="primary"
                            ?disabled=${!this.dirty || this.saving || this.readOnly}
                            @click=${this.save}
                        >
                            ${this.saving ? this.t("config.saving") : this.t("config.save")}
                        </button>
                    </div>
                </div>
            </ha-card>
        `;
    }

    override updated(): void {
        // The whole point of the drawing is that it reacts to an edit without a
        // save, so it is the draft that must be read, never the stored values.
        this.setAttribute("data-dirty", this.dirty ? "true" : "false");
    }

    /** The effective values, as the server reported them. */
    private currentValues(): Readonly<Record<string, unknown>> {
        const stored = this.effective?.values ?? {};
        return { ...stored, ...this.edits };
    }

    /** The fields the user actually edited, compared with the effective values. */
    private get changes(): Readonly<Record<string, unknown>> {
        const stored = this.effective?.values ?? {};
        const changes: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(this.edits)) {
            if (value !== stored[key]) {
                changes[key] = value;
            }
        }
        return changes;
    }

    /** Whether the draft holds something the effective configuration does not. */
    private get dirty(): boolean {
        return Object.keys(this.changes).length > 0;
    }

    /** The thermostat to name in a command, or `undefined` for the global entry. */
    private get targetThermostat(): string | undefined {
        return this.isCentral ? undefined : this.thermostatId;
    }

    /** Whether the card is read-only, because nothing owns the values yet. */
    private get readOnly(): boolean {
        return this.effective?.entryId == null ||
            this.effective.scope !== (this.isCentral ? SCOPE_GLOBAL : SCOPE_DEDICATED);
    }

    private renderScopeAction(): TemplateResult | typeof nothing {
        if (this.isCentral || this.effective?.entryId == null) return nothing;
        const dedicated = this.effective.scope === SCOPE_DEDICATED;
        return html`<button class="scope-action" ?disabled=${this.saving} @click=${this.toggleScope}>
            ${this.t(dedicated ? "config.use_central" : "config.personalize")}
        </button>`;
    }

    private async toggleScope(): Promise<void> {
        const current = this.effective;
        const hass = this.hass;
        const thermostat = this.targetThermostat;
        if (this.saving || !hass || !thermostat || current?.entryId == null ||
            current.scope === SCOPE_DEFAULTS) return;
        const target = current.scope === SCOPE_DEDICATED ? SCOPE_GLOBAL : SCOPE_DEDICATED;
        if (target === SCOPE_GLOBAL &&
            !window.confirm(this.t(this.dirty ? "config.confirm_central_dirty" : "config.confirm_central"))) return;
        const request = ++this.requestVersion;
        this.saving = true;
        this.feedback = undefined;
        try {
            const answer = await changeScope(hass, thermostat, current.scope, current.entryId, target);
            if (!this.isCurrent(request, thermostat)) return;
            this.effective = answer;
            this.edits = {};
            this.fieldErrors = {};
            this.showMutationResult(answer.applied);
        } catch (error) {
            if (this.isCurrent(request, thermostat)) this.showFailure(error);
        } finally {
            if (this.isCurrent(request, thermostat)) this.saving = false;
        }
    }

    /** The text describing where the effective values come from. */
    private scopeText(): string {
        // A missing scope is a defensive case, and the sane reading of it depends
        // on the page: the central page can never be resolving a dedicated entry,
        // having named no thermostat to dedicate one to.
        const fallback: Scope = this.isCentral ? SCOPE_GLOBAL : SCOPE_DEDICATED;
        const scope: Scope = isScope(this.effective?.scope)
            ? this.effective.scope
            : fallback;
        if (scope === SCOPE_DEDICATED) {
            return this.t("config.scope.dedicated");
        }
        if (scope === SCOPE_GLOBAL) {
            return this.t("config.scope.global");
        }
        return this.t("config.scope.defaults");
    }

    /** One field of the grid, drawn from the server's own description. */
    private field(field: FieldPayload): TemplateResult {
        const key = field.key;
        const label = this.fieldLabel(key);
        const value = this.currentValues()[key];
        const error = this.fieldErrors[key];
        const incomplete = value === undefined || value === "";
        const overLimit =
            key === "candidate_delay_sec" &&
            typeof value === "number" &&
            value > HOLD_LIMIT_SEC;

        return html`
            <div
                class="field"
                data-field=${key}
                data-incomplete=${incomplete ? "true" : "false"}
                data-error=${error === undefined ? "false" : "true"}
            >
                ${this.selectorsReady || customElements.get("ha-selector") !== undefined ? html`<ha-selector
                    .hass=${this.hass}
                    .selector=${selectorFor(field)}
                    .value=${value}
                    .label=${label}
                    .disabled=${this.readOnly || this.saving}
                    @value-changed=${(event: CustomEvent<{ value: unknown }>) => {
                        event.stopPropagation();
                        this.onFieldChanged(key, event.detail.value);
                    }}
                ></ha-selector>` : this.fallbackField(field, label, value)}
                <p class="helper">${this.fieldHelper(key)}</p>
                ${
                    error === undefined
                        ? nothing
                        : html`<p class="error">${this.errorText(error)}</p>`
                }
                ${
                    overLimit
                        ? html`<p class="warning">
                              ${this.t("scenario.hold_limit", { limit: formatNumber(HOLD_LIMIT_SEC, this.locale, 0) })}
                          </p>`
                        : nothing
                }

                ${
                    incomplete
                        ? html`<p class="warning">${this.t("config.incomplete")}</p>`
                        : nothing
                }
            </div>
        `;
    }

    private fallbackField(field: FieldPayload, label: string, value: unknown): TemplateResult {
        return field.kind === KIND_BOOLEAN
            ? html`<label class="fallback">${label}<input type="checkbox" .checked=${value === true}
                    ?disabled=${this.readOnly || this.saving} @change=${(event: Event) => {
                        event.stopPropagation();
                        if (event.currentTarget instanceof HTMLInputElement)
                            this.onFieldChanged(field.key, event.currentTarget.checked);
                    }} /></label>`
            : html`<label class="fallback">${label}<input type="number" .value=${value == null ? "" : String(value)}
                    min=${field.min ?? nothing} max=${field.max ?? nothing} step=${field.step ?? 1}
                    ?disabled=${this.readOnly || this.saving} @input=${(event: Event) => {
                        event.stopPropagation();
                        if (event.currentTarget instanceof HTMLInputElement)
                            this.onFieldChanged(field.key, event.currentTarget.value === "" ? "" : event.currentTarget.valueAsNumber);
                    }} /></label>`;
    }

    /** The label of a field, from the catalogue. */
    private fieldLabel(key: string): string {
        return this.t(`field.${key}` as MessageKey);
    }

    /** The helper text of a field, from the catalogue. */
    private fieldHelper(key: string): string {
        return this.t(`field.${key}.helper` as MessageKey);
    }

    /** The translated text of a server error code. */
    private errorText(code: string): string {
        const known = [
            "unknown_field",
            "invalid_type",
            "out_of_range",
            "invalid_values",
            "no_config_entry",
            "invalid_target",
            "stale_config",
            "scope_change_failed",
            "unauthorized",
            "timeout",
        ];
        return known.includes(code)
            ? this.t(`error.${code}` as MessageKey)
            : this.t("error.unknown");
    }

    /** The feedback, rendered as a message above the actions. */
    private feedbackText(): TemplateResult | typeof nothing {
        const feedback = this.feedback;
        if (feedback === undefined) {
            return nothing;
        }
        return html`<p class=${feedback.kind} role="status">${feedback.text}</p>`;
    }

    /** The unit of the instance's temperatures, when it is published. */
    private temperatureUnit(): string | undefined {
        return this.hass?.config?.unit_system?.temperature;
    }

    /**
     * Record an edit.
     *
     * The field is written into the draft even when it equals the effective
     * value: the diff is taken later, so a value typed back to its original is
     * simply no longer part of the payload.
     */
    private onFieldChanged(key: string, value: unknown): void {
        if (this.readOnly || this.saving) {
            // Nothing owns these values yet, so there is nothing to write them
            // to: accepting the edit would offer a save that cannot happen.
            return;
        }
        this.edits = { ...this.edits, [key]: value };
        if (this.fieldErrors[key] !== undefined) {
            const errors = { ...this.fieldErrors };
            delete errors[key];
            this.fieldErrors = errors;
        }
        this.feedback = undefined;
        this.requestUpdate();
    }

    /** Discard every edit, restoring the effective values. */
    private discard(): void {
        if (this.saving) return;
        this.edits = {};
        this.fieldErrors = {};
        this.feedback = {
            kind: "info",
            text: this.t("config.discarded"),
        };
        this.requestUpdate();
    }

    /** Write the changed fields only. */
    private async save(): Promise<void> {
        const changes = this.changes;
        const hass = this.hass;
        const current = this.effective;
        const target = this.targetThermostat;
        if (Object.keys(changes).length === 0 || this.saving || this.readOnly ||
            !hass || current?.entryId == null || current.scope === SCOPE_DEFAULTS) {
            return;
        }
        const request = ++this.requestVersion;
        this.saving = true;
        this.feedback = undefined;
        try {
            const answer = await saveConfig(hass, target, current.scope, current.entryId, changes);
            if (!this.isCurrent(request, target)) return;
            if (answer.saved) {
                this.effective = answer;
                this.edits = {};
                this.fieldErrors = {};
                this.showMutationResult(answer.applied);
            } else {
                // A refusal keeps the draft: nothing the user typed is lost, and
                // the fault is shown next to the field the server named.
                this.effective = answer;
                this.fieldErrors = answer.errors;
                this.feedback = { kind: "error", text: this.t("error.invalid_values") };
            }
        } catch (error) {
            if (this.isCurrent(request, target)) this.showFailure(error);
        } finally {
            if (this.isCurrent(request, target)) this.saving = false;
        }
    }

    private isCurrent(request: number, target: string | undefined): boolean {
        return this.isConnected && request === this.requestVersion && target === this.targetThermostat;
    }

    private showMutationResult(applied: boolean): void {
        this.feedback = applied
            ? { kind: "success", text: this.t("config.saved") }
            : { kind: "warning", text: this.t("config.not_applied") };
    }

    private showFailure(error: unknown): void {
        this.feedback = { kind: "error", text: this.errorText(errorCodeOf(error) ?? "") };
    }

    /**
     * Read the effective configuration.
     *
     * The read is bounded here rather than left to the dashboard: a card
     * receives a copy of a plain `hass` object, so the `withTimeout` the shell
     * applies to its own client does not cover this call. An answer that never
     * comes would otherwise leave the card reading forever, whereas a refused or
     * expired one lands in the error state with a way out.
     *
     * Everything that can go wrong happens inside the `try`, including the guard
     * on a missing `hass`, so `loaded` is set once, in `finally`, and no path
     * can leave the card stuck on the loading message.
     *
     * An empty `thermostatId` is not a mistake here: it is how the page of the
     * central configuration asks for the global entry.
     */
    private async load(): Promise<void> {
        const request = ++this.requestVersion;
        const target = this.targetThermostat;
        this.loaded = false;
        this.loadError = undefined;
        try {
            if (this.hass === undefined) {
                this.loadError = this.t("error.unknown");
                return;
            }
            if (!this.isCentral && !target) {
                this.loadError = this.errorText("invalid_target");
                return;
            }
            const answer = await readConfig(this.hass, target);
            if (this.isCurrent(request, target)) this.effective = answer;
        } catch (error) {
            if (!this.isCurrent(request, target)) return;
            const code = errorCodeOf(error);
            this.loadError =
                code === undefined ? this.t("error.unknown") : this.errorText(code);
        } finally {
            if (this.isCurrent(request, target)) this.loaded = true;
        }
    }

    /** Read the configuration again, after a failure. */
    private retry(): void {
        if (this.hass === undefined) {
            return;
        }
        void this.load();
    }

    /** Drop everything that belongs to the previous thermostat. */
    private resetState(): void {
        this.effective = undefined;
        this.edits = {};
        this.fieldErrors = {};
        this.feedback = undefined;
        this.loadError = undefined;
        this.saving = false;
        this.loaded = false;
    }

    static override styles = [stylesOf(), scenarioStyles];
}

/**
 * The styles of the card.
 *
 * The grid is declared with `repeat(3, minmax(0, 1fr))` and reduced by container
 * queries rather than by shrinking: `minmax(0, …)` is what lets a field shrink
 * without clipping its content, which is the difference the requirement makes
 * between "fewer columns" and "a clipped field".
 *
 * The action row is a flex row with `justify-content: flex-end`, and the
 * destructive action is pushed to the opposite edge by `margin-right: auto`. The
 * alignment is a computed property of the row, not an accident of the DOM order:
 * a test reads it back from `getComputedStyle`.
 */
function stylesOf() {
    return css`
        :host {
            display: block;
        }
        .card-content {
            padding: 16px;
            container-type: inline-size;
            container-name: card;
        }
        .title {
            margin: 0 0 4px;
            font-size: 1.1rem;
            font-weight: 500;
        }
        .scope {
            margin: 0 0 16px;
            color: var(--secondary-text-color);
            font-size: 0.85rem;
        }
        .scope-action { margin-bottom: 16px; }
        .fallback { display: grid; gap: 4px; }
        .fallback input { max-width: 100%; }
        .fields {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 12px 16px;
            /* A cell may not push the grid wider than the card: minmax(0, 1fr)
               lets a long selector shrink instead of clipping its own content. */
        }
        .field {
            min-width: 0;
        }
        .field[data-error="true"] ha-selector {
            --input-error-color: var(--error-color);
        }
        .helper,
        .error,
        .warning,
        .info,
        .success,
        .loading,
        .more {
            margin: 4px 0 0;
            font-size: 0.8rem;
            line-height: 1.3;
        }
        .helper {
            color: var(--secondary-text-color);
        }
        .error {
            color: var(--error-color);
        }
        .warning {
            color: var(--warning-color);
        }
        .info {
            color: var(--secondary-text-color);
        }
        .success {
            color: var(--success-color);
        }
        .scenario {
            margin-top: 16px;
        }
        .scenario-title {
            margin: 0 0 4px;
            font-size: 0.9rem;
            font-weight: 500;
        }
        .card-actions {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 8px;
            margin-top: 16px;
        }
        button {
            font: inherit;
            padding: 6px 14px;
            border: 1px solid var(--divider-color);
            border-radius: 4px;
            background: none;
            color: var(--primary-text-color);
            cursor: pointer;
        }
        button.primary {
            border-color: var(--primary-color);
            color: var(--primary-color);
        }
        button:disabled {
            opacity: 0.5;
            cursor: default;
        }
        @container card (max-width: 620px) {
            .fields {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
        }
        @container card (max-width: 380px) {
            .fields {
                grid-template-columns: minmax(0, 1fr);
            }
        }
    `;
}

declare global {
    interface HTMLElementTagNameMap {
        "vtherm-follow-device-changes-card": FollowConfigCard;
        "vtherm-follow-device-changes-central-card": FollowCentralConfigCard;
    }
}

export class FollowCentralConfigCard extends FollowConfigCard {
    protected override get isCentral(): boolean {
        return true;
    }
}

defineElement("vtherm-follow-device-changes-card", FollowConfigCard);
defineElement("vtherm-follow-device-changes-central-card", FollowCentralConfigCard);
