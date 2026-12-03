/**
 * The translation of a server field description into a Home Assistant selector.
 *
 * The card does not carry a copy of the field table: the server sends each field
 * with its kind, bounds, step and unit, and this module turns that into the type
 * the SDK expects. A bound changed in `const.py` therefore reaches the control on
 * the next read, without a release of the bundle, which is the whole point of
 * describing the fields once.
 */

import { selectorOf, type FieldDefinition, type HaSelector } from "@vtherm/dashboard-sdk";

import { KIND_BOOLEAN, KIND_INTEGER } from "./keys.js";
import type { FieldPayload } from "./config-api.js";

/**
 * Describe a server field as a field definition the SDK can build a control for.
 *
 * An unknown kind falls back to a text field rather than throwing: a bundle older
 * than the integration must still let the user see and edit the card, even if it
 * draws one field with the wrong control.
 *
 * @param field - The description the server sent.
 */
export function definitionOf(field: FieldPayload): FieldDefinition {
    if (field.kind === KIND_BOOLEAN) {
        return { type: "boolean", key: field.key, required: true };
    }
    if (field.kind === KIND_INTEGER) {
        // The optional keys are added only when the server sent them: an explicit
        // `undefined` is a different thing from an absent bound.
        const definition: {
            type: "integer";
            key: string;
            required: true;
            min?: number;
            max?: number;
            step?: number;
            unit?: string;
        } = { type: "integer", key: field.key, required: true };
        if (field.min !== undefined) {
            definition.min = field.min;
        }
        if (field.max !== undefined) {
            definition.max = field.max;
        }
        if (field.step !== undefined) {
            definition.step = field.step;
        }
        if (field.unit !== undefined) {
            definition.unit = field.unit;
        }
        return definition;
    }
    return { type: "text", key: field.key, required: true };
}

/**
 * Build the selector of a server field.
 *
 * @param field - The description the server sent.
 */
export function selectorFor(field: FieldPayload): HaSelector {
    return selectorOf(definitionOf(field));
}
