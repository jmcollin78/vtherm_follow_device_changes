/**
 * The base class of every element of this plugin.
 *
 * Two things every component needs and no component should re-implement: the
 * `hass` object, which Home Assistant replaces on every state change, and the
 * language, which the catalogue has to follow or the card would keep showing the
 * previous language until a reload.
 *
 * The properties are deliberately **not** attributes: `hass` is a large live
 * object and a reflector would serialize it into the DOM on every store update.
 */

import { LitElement } from "lit";
import { property } from "lit/decorators.js";
import { translations, type MessageKey } from "./translations.js";
import type { TranslationParams } from "@vtherm/dashboard-sdk";
import type { Hass } from "@vtherm/dashboard-sdk";

/** The base of the elements of this plugin. */
export abstract class FollowElement extends LitElement {
    /** The Home Assistant state, replaced on every change by the dashboard. */
    @property({ attribute: false }) hass?: Hass;

    /** Whether the dashboard is shown on a narrow screen. */
    @property({ type: Boolean }) narrow = false;

    @property({ attribute: false }) language?: string;

    /**
     * The last language the catalogue was set to.
     *
     * Kept so the sync is a comparison rather than an assignment on every update:
     * setting the language notifies the catalogue's subscribers, and doing that
     * on every state change would redraw the whole tree for nothing.
     */
    #language?: string;

    /**
     * Keep the catalogue in the language of the interface.
     *
     * Called from `willUpdate`, which runs before the render of every update, so a
     * language change and the render that follows it are one pass.
     */
    protected syncLanguage(): void {
        const language = this.hass?.language;
        if (language === undefined || language === this.#language) {
            return;
        }
        this.#language = language;
        translations.setLanguage(language);
    }

    /** Translate a key in the language of the interface. */
    protected t(key: MessageKey, params?: TranslationParams): string {
        return translations.t(key, params);
    }

    /** The language of the interface, for the `Intl` formatters. */
    protected get locale(): string | undefined {
        return this.hass?.language;
    }

    /** Whether the user asked for a 12-hour clock. */
    protected get twelveHour(): boolean {
        return this.hass?.locale?.time_format === "12";
    }
}

/**
 * Define a custom element once.
 *
 * `@customElement` calls `customElements.define` unconditionally, which throws on
 * a second definition. That is not a hypothetical: the module can be evaluated a
 * second time — by a test that resets the module registry, and by a browser that
 * loads the bundle twice — and a throwing evaluation would take the whole plugin
 * down. Definining once and ignoring the repeat is what makes the bundle
 * idempotent.
 *
 * @param tag - The tag name of the element.
 * @param element - The class to register.
 */
export function defineElement(tag: string, element: CustomElementConstructor): void {
    if (customElements.get(tag) === undefined) {
        customElements.define(tag, element);
    }
}
