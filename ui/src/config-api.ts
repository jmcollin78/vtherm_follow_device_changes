/**
 * The typed client of the plugin's WebSocket commands.
 *
 * The card does not use the dashboard's draft: the values it edits are not the
 * thermostat's core options, they are the plugin's own entries, and the write
 * carries a *scope* the dashboard knows nothing about. So the card owns its save
 * action and talks to the configuration commands `websocket.py` registers.
 *
 * Everything here is typed from the server's answer shape, and every key is
 * imported from `keys.ts` rather than spelled again, so a rename in `const.py`
 * breaks compilation instead of silently reading `undefined`.
 */

import type { Hass } from "@vtherm/dashboard-sdk";

import {
    ATTR_WS_APPLIED,
    ATTR_WS_ENTRY_ID,
    ATTR_WS_ERRORS,
    ATTR_WS_FIELDS,
    ATTR_WS_SAVED,
    ATTR_WS_SCOPE,
    ATTR_WS_TARGET_SCOPE,
    ATTR_WS_THERMOSTAT,
    ATTR_WS_VALUES,
    CONFIG_TIMEOUT_MS,
    KIND_BOOLEAN,
    KIND_INTEGER,
    SCOPE_DEDICATED,
    SCOPE_DEFAULTS,
    SCOPE_GLOBAL,
    WS_GET_CONFIG,
    WS_SAVE_CONFIG,
    WS_SET_SCOPE,
    type EntryScope,
    type Scope,
    isScope,
} from "./keys.js";

/** One declared field, as the server describes it for the card to draw. */
export interface FieldPayload {
    /** The config key. */
    readonly key: string;
    /** How the card draws it: an integer stepper or a switch. */
    readonly kind: typeof KIND_INTEGER | typeof KIND_BOOLEAN;
    /** The smallest accepted value, for an integer. */
    readonly min?: number;
    /** The largest accepted value, for an integer. */
    readonly max?: number;
    /** The increment of the stepper, for an integer. */
    readonly step?: number;
    /** The unit shown next to the value, when there is one. */
    readonly unit?: string;
}

/** The effective configuration of a thermostat, and where it comes from. */
export interface ConfigPayload {
    /** The thermostat the values belong to, as it was asked for. */
    readonly thermostat?: string | null;
    /** Where the values come from. */
    readonly scope: Scope;
    /** The entry owning them, absent when there is none. */
    readonly entryId?: string | null;
    /** The effective values, by config key. */
    readonly values: Readonly<Record<string, unknown>>;
    /** The declared fields, in the order the card lays them out. */
    readonly fields: readonly FieldPayload[];
}

/** The answer to a write that was refused. */
export interface RefusedSave extends ConfigPayload {
    /** The error code of every faulty field, by config key. */
    readonly errors: Readonly<Record<string, string>>;
    /** Always false: this shape is only returned by a refusal. */
    readonly saved: false;
}

/** The answer to a write that was accepted. */
export interface AcceptedSave extends ConfigPayload {
    readonly applied: boolean;
    /** Always empty: a write either validates or is refused. */
    readonly errors: Readonly<Record<string, never>>;
    /** Always true. */
    readonly saved: true;
}

/** The answer to a write, accepted or refused. */
export type SaveAnswer = AcceptedSave | RefusedSave;

/** What a read returns. */
export interface ReadAnswer extends ConfigPayload {
    /** The declared fields, always present here. */
    readonly fields: readonly FieldPayload[];
}

/**
 * The stable code of a call that did not answer in time.
 *
 * It is shaped like a command error so the card reads it with `errorCodeOf` and
 * shows it like any other refusal, instead of needing a second failure channel.
 */
const TIMEOUT_CODE = "timeout";

/** The rejection value of a call that did not answer in time. */
interface TimeoutError {
    /** The code the card maps to a message. */
    readonly code: string;
}

/** The timeout rejection, built per call so a stack trace points at it. */
function timeoutError(): TimeoutError {
    return { code: TIMEOUT_CODE };
}

/**
 * Await a call, refusing after the bound.
 *
 * Nothing else bounds `hass.callWS` on a plugin card, and a command that never
 * answers would leave the card waiting with nothing to show and no way to ask
 * again. The timer is cleared on both outcomes, so a slow-but-successful answer
 * is not turned into a failure after the fact.
 *
 * @param promise - The call to bound.
 * @returns The value of the call, or a rejection carrying `TIMEOUT_CODE`.
 */
async function bounded<Result>(promise: Promise<Result>): Promise<Result> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expiry = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(timeoutError()), CONFIG_TIMEOUT_MS);
    });
    try {
        return await Promise.race([promise, expiry]);
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
    }
}

/**
 * The thermostat field of a command.
 *
 * An absent identifier asks for the global entry: the card contributed to the
 * central configuration has no thermostat to name. The key is left out rather
 * than sent empty, because the server reads a missing field and an explicit
 * `null` the same way but an empty string is not a thermostat identifier.
 */
function thermostatField(
    thermostat: string | undefined,
): Record<string, string> {
    return thermostat === undefined ? {} : { [ATTR_WS_THERMOSTAT]: thermostat };
}

/** Read the effective configuration of a thermostat, or the global entry. */
export async function readConfig(
    hass: Hass,
    thermostat: string | undefined,
): Promise<ReadAnswer> {
    const answer = await bounded(
        hass.callWS<Record<string, unknown>>({
            type: WS_GET_CONFIG,
            ...thermostatField(thermostat),
        }),
    );
    return readAnswer(answer);
}

/**
 * Write a validated batch of fields.
 *
 * Only the fields the user edited are sent: the server treats the map as a
 * patch, so an untouched field keeps its stored value. A refusal comes back as a
 * result, not an exception, and carries the effective state so the card can be
 * redrawn from what the thermostat really uses.
 */
export async function saveConfig(
    hass: Hass,
    thermostat: string | undefined,
    scope: EntryScope,
    entryId: string,
    values: Readonly<Record<string, unknown>>,
): Promise<SaveAnswer> {
    const answer = await bounded(
        hass.callWS<Record<string, unknown>>({
            type: WS_SAVE_CONFIG,
            ...thermostatField(thermostat),
            [ATTR_WS_SCOPE]: scope,
            [ATTR_WS_ENTRY_ID]: entryId,
            [ATTR_WS_VALUES]: values,
        }),
    );
    const payload = readAnswer(answer);
    const saved = answer[ATTR_WS_SAVED];
    const errors = stringMapOf(answer[ATTR_WS_ERRORS]);
    return saved === true
        ? { ...payload, saved: true, applied: answer[ATTR_WS_APPLIED] === true, errors: {} }
        : { ...payload, saved: false, errors };
}

export async function changeScope(
    hass: Hass,
    thermostat: string,
    scope: EntryScope,
    entryId: string,
    target: EntryScope,
): Promise<ConfigPayload & { applied: boolean }> {
    const answer = await bounded(hass.callWS<Record<string, unknown>>({
        type: WS_SET_SCOPE,
        [ATTR_WS_THERMOSTAT]: thermostat,
        [ATTR_WS_SCOPE]: scope,
        [ATTR_WS_ENTRY_ID]: entryId,
        [ATTR_WS_TARGET_SCOPE]: target,
    }));
    return { ...readAnswer(answer), applied: answer[ATTR_WS_APPLIED] === true };
}

/**
 * Extract the error code of a rejected WebSocket call.
 *
 * Home Assistant puts a command's stable code on the error object, and some
 * transports wrap it in `data.code`. Both are read, because an error that loses
 * its code can only be shown as a generic failure, which the translation
 * catalogue deliberately has a weaker message for.
 *
 * @param error - Whatever the call rejected with.
 * @returns The stable code, or `undefined` when the error carries none.
 */
export function errorCodeOf(error: unknown): string | undefined {
    if (typeof error !== "object" || error === null) {
        return undefined;
    }
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code !== "") {
        return code;
    }
    const data = (error as { data?: unknown }).data;
    if (typeof data === "object" && data !== null) {
        const nested = (data as { code?: unknown }).code;
        if (typeof nested === "string" && nested !== "") {
            return nested;
        }
    }
    return undefined;
}

/** Normalise a raw answer into the shape the card consumes. */
function readAnswer(answer: Readonly<Record<string, unknown>>): ReadAnswer {
    return {
        thermostat: stringOrNull(answer[ATTR_WS_THERMOSTAT]),
        scope: scopeOf(answer[ATTR_WS_SCOPE]),
        entryId: stringOrNull(answer[ATTR_WS_ENTRY_ID]),
        values: recordOf(answer[ATTR_WS_VALUES]),
        fields: fieldsOf(answer[ATTR_WS_FIELDS]),
    };
}

/** Read the declared fields, dropping nothing: an unknown kind is kept as is. */
function fieldsOf(value: unknown): readonly FieldPayload[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const fields: FieldPayload[] = [];
    for (const entry of value) {
        if (typeof entry !== "object" || entry === null) {
            continue;
        }
        const record = entry as Record<string, unknown>;
        const key = record["key"];
        const kind = record["kind"];
        if (typeof key !== "string" || typeof kind !== "string") {
            continue;
        }
        // The optional keys are spread conditionally: `exactOptionalPropertyTypes`
        // distinguishes an absent bound from one explicitly set to `undefined`.
        fields.push({
            key,
            kind: kind as FieldPayload["kind"],
            ...boundsOf(record),
        });
    }
    return fields;
}

/** Read the optional bounds and unit of a declared field. */
function boundsOf(
    record: Readonly<Record<string, unknown>>,
): Pick<FieldPayload, "min" | "max" | "step" | "unit"> {
    const extra: {
        min?: number;
        max?: number;
        step?: number;
        unit?: string;
    } = {};
    const min = numberOrUndefined(record["min"]);
    if (min !== undefined) {
        extra.min = min;
    }
    const max = numberOrUndefined(record["max"]);
    if (max !== undefined) {
        extra.max = max;
    }
    const step = numberOrUndefined(record["step"]);
    if (step !== undefined) {
        extra.step = step;
    }
    const unit = stringOrUndefined(record["unit"]);
    if (unit !== undefined) {
        extra.unit = unit;
    }
    return extra;
}

/** Fall back to the dedicated scope rather than inventing a fourth one. */
function scopeOf(value: unknown): Scope {
    return isScope(value) ? value : SCOPE_DEDICATED;
}

/** Read a plain object as a string-keyed record. */
function recordOf(value: unknown): Readonly<Record<string, unknown>> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return {};
    }
    return value as Record<string, unknown>;
}

/** Read a record of error codes, dropping entries that are not strings. */
function stringMapOf(value: unknown): Readonly<Record<string, string>> {
    const record = recordOf(value);
    const errors: Record<string, string> = {};
    for (const [key, code] of Object.entries(record)) {
        if (typeof code === "string") {
            errors[key] = code;
        }
    }
    return errors;
}

/** Read a string, or `null` when the value is not one. */
function stringOrNull(value: unknown): string | null {
    return typeof value === "string" ? value : null;
}

/** Read a string, or `undefined` when the value is not one. */
function stringOrUndefined(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}

/** Read a number, or `undefined` when the value is not one. */
function numberOrUndefined(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * The scopes, re-exported for the card's own use.
 *
 * They are read from `keys.ts`, so a card that switches on them cannot drift
 * from the vocabulary the server sends.
 */
export { SCOPE_DEDICATED, SCOPE_DEFAULTS, SCOPE_GLOBAL };
