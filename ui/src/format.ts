/**
 * Formatting of every number and date the components show.
 *
 * Nothing here concatenates a number into a string by hand: a decimal written as
 * `19.4` is wrong in a French interface, and a duration written as `5s` is wrong
 * in a catalogue that wants a space. Each helper takes the active language, so
 * the drawing and the card cannot disagree about the separator, and a test can
 * switch the language and read a different string from the same value.
 *
 * The unit is passed to `Intl` rather than appended, so it is abbreviated in the
 * language of the user rather than in the language of the source code.
 */

/** What separates the integer part from the decimal one in a given language. */
function separatorOf(language: string | undefined): string {
    return (
        new Intl.NumberFormat(language, { useGrouping: false })
            .formatToParts(1.5)
            .find((part) => part.type === "decimal")?.value ?? "."
    );
}

/**
 * Format a number for the active language, with at most `decimals` decimals.
 *
 * @param value - The value to format.
 * @param language - The language of the interface, such as `fr` or `en-GB`.
 * @param decimals - The largest number of decimals to keep. Two by default.
 */
export function formatNumber(
    value: number,
    language: string | undefined,
    decimals = 2,
): string {
    return new Intl.NumberFormat(language, {
        minimumFractionDigits: 0,
        maximumFractionDigits: decimals,
    }).format(value);
}

/**
 * Format a whole number of a duration in seconds, with its unit.
 *
 * @param seconds - The duration, already whole.
 * @param language - The language of the interface.
 */
export function formatSeconds(seconds: number, language: string | undefined): string {
    return new Intl.NumberFormat(language, {
        style: "unit",
        unit: "second",
        unitDisplay: "short",
        maximumFractionDigits: 0,
    }).format(seconds);
}

/**
 * The whole minutes left before an instant, floored and clamped at zero.
 *
 * The countdown is stated in floored minutes rather than in seconds: the budget
 * is restored after a period the user configured in seconds, but a label that
 * moved every second would make the widget redraw sixty times more often for a
 * precision nobody reads. Flooring rather than rounding is deliberate — "3 min"
 * must never be shown while more than three minutes remain.
 *
 * The result is a count, never a formatted string: the label belongs to the
 * catalogue, which this module does not own.
 *
 * @param iso - The instant the wait ends, as the integration published it.
 * @param now - The current instant, in milliseconds, injected so a test can
 *   place it.
 * @returns `0` when less than a minute remains but the instant has not passed,
 *   and `undefined` once it has passed or the value is unreadable — there is
 *   then nothing left to wait for, and a negative count is not a thing to show.
 */
export function countdownMinutes(iso: string, now: number = Date.now()): number | undefined {
    const due = new Date(iso);
    if (Number.isNaN(due.getTime())) {
        return undefined;
    }
    const seconds = Math.floor((due.getTime() - now) / 1000);
    if (seconds <= 0) {
        return undefined;
    }
    return Math.floor(seconds / 60);
}

/**
 * Format a whole number of minutes, with its unit in the language of the user.
 *
 * The unit goes to `Intl` rather than being appended, so it is abbreviated in the
 * user's language and not in the language of the source code.
 *
 * @param minutes - The duration, already whole.
 * @param language - The language of the interface.
 */
export function formatMinutes(minutes: number, language: string | undefined): string {
    return new Intl.NumberFormat(language, {
        style: "unit",
        unit: "minute",
        unitDisplay: "short",
        maximumFractionDigits: 0,
    }).format(minutes);
}

/**
 * Format a setpoint, with the unit of the instance when it is known.
 *
 * The unit is not guessed: Home Assistant publishes the temperature unit of the
 * instance, and a drawing that wrote `°C` on a Fahrenheit installation would be
 * wrong. When the unit is unknown the number is shown alone rather than with a
 * made-up one.
 *
 * @param value - The setpoint.
 * @param language - The language of the interface.
 * @param unit - The temperature unit, such as `°C`, when it is known.
 */
export function formatTemperature(
    value: number,
    language: string | undefined,
    unit: string | undefined,
): string {
    const number = formatNumber(value, language, 1);
    return unit === undefined || unit === "" ? number : `${number} ${unit}`;
}

/**
 * The decimal separator of a language, exposed for a test to assert that a
 * number really follows the locale rather than looking like it does.
 *
 * @param language - The language of the interface.
 */
export function decimalSeparator(language: string | undefined): string {
    return separatorOf(language);
}

/**
 * Format an ISO 8601 instant as a clock time, in the language of the interface.
 *
 * The trace is published with ISO instants, and a widget that reformatted them
 * with string surgery would show the wrong time on a locale that does not use
 * `24h`. An unreadable date is shown as the placeholder, never as `Invalid Date`.
 *
 * @param iso - The instant, as the integration wrote it.
 * @param language - The language of the interface.
 * @param twelveHour - Whether the user asked for a 12-hour clock.
 */
export function formatClock(
    iso: string,
    language: string | undefined,
    twelveHour: boolean,
): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return missing();
    }
    return new Intl.DateTimeFormat(language, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: twelveHour,
    }).format(date);
}

/** The placeholder shown where a value is missing. Never a zero, never a dash. */
export function missing(): string {
    return "—";
}
