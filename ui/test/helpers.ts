/**
 * Helpers shared by the tests.
 *
 * Two things are needed by more than one suite: a translation catalogue whose
 * languages agree on their keys, and a way to read the computed style of an
 * element the way a browser does. Both are easier to assert once here than to
 * re-derive in each suite.
 */

import { expect } from "vitest";

import { en, fr } from "../src/translations.js";

/**
 * Assert that every catalog declares exactly the keys of the English one.
 *
 * A key present in English and missing in French is not a crash: the catalogue
 * falls back to English, key by key. That is precisely why it has to be asserted
 * here instead of being trusted — a French user would silently read English, and
 * no other test would notice.
 */
export function ensureTranslationsComplete(): void {
    const english = Object.keys(en).sort();
    const french = Object.keys(fr).sort();
    expect(french).toEqual(english);
}

/**
 * Read a computed style property of an element.
 *
 * happy-dom does not implement a layout engine, so `getComputedStyle` returns the
 * declared value of a property rather than a laid-out one. That is enough for the
 * alignment requirement: the test asserts what the *stylesheet* says about the
 * row, not what order the children happen to be in, which is the distinction the
 * requirement makes explicit.
 *
 * @param element - The element to read.
 * @param property - A camel-cased CSS property, such as `justifyContent`.
 */
export function computedStyleOf(element: Element, property: keyof CSSStyleDeclaration): string {
    return window.getComputedStyle(element)[property] as string;
}

/**
 * Read the text of every element matching a selector, trimmed.
 *
 * @param root - The subtree to read.
 * @param selector - A CSS selector.
 */
export function textsOf(root: ParentNode, selector: string): readonly string[] {
    return [...root.querySelectorAll(selector)].map(
        (element) => element.textContent?.trim() ?? "",
    );
}

/**
 * The concatenated stylesheet of a custom element, as text.
 *
 * The alignment of the action row cannot be observed in a layout engine that does
 * not lay out, so the declared rule is read from the element's own styles instead:
 * the assertion is still about the *declaration*, which is what a browser would
 * apply, and it fails the moment the declaration is removed.
 *
 * A Lit element applies its styles through an adopted stylesheet, not through a
 * `<style>` element, so both are read: a `<style>` costs nothing to check and the
 * adopted sheet is what a modern browser actually uses.
 *
 * @param element - The element whose static styles to read.
 */
export function styleTextOf(element: Element): string {
    const shadow = (element as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
    if (shadow === null || shadow === undefined) {
        return "";
    }
    const embedded = [...shadow.querySelectorAll("style")]
        .map((style) => style.textContent ?? "")
        .join("\n");
    const adopted = [...(shadow.adoptedStyleSheets ?? [])]
        .map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText).join("\n"))
        .join("\n");
    return `${embedded}\n${adopted}`;
}

/** Let the microtask queue drain, so a `load()` that awaits is applied. */
export async function flush(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
}
