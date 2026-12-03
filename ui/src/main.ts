/**
 * The entry point of the plugin's bundle.
 *
 * It defines the custom elements once, makes sure the Home Assistant controls
 * they use are loaded, and registers the contributions. Everything else is in the
 * modules it imports.
 *
 * Visibility is decided here rather than inside the elements, so a contribution
 * that cannot apply is never even created:
 *
 * - the widget and the thermostat page require a thermostat the policy supports,
 *   that is one over a climate: a thermostat over a switch has no equipment to
 *   read a setpoint from, and showing a card that could never act would be a lie;
 * - the widget additionally requires the trace attribute, which the manager
 *   publishes **only while the switch is on**. Its absence therefore means "the
 *   policy is off", and its presence with an empty list means "on, nothing
 *   decided yet" — the widget's empty state, which is not the same thing.
 *
 * The page of the central configuration is the exception: it belongs to the
 * installation, not to a thermostat, and it edits the global entry of the
 * integration. It therefore has no thermostat to check and is always offered, so
 * the installation-wide settings are reachable without opening a thermostat.
 * The same element serves it — the dashboard gives a `general_config`
 * contribution no thermostat identifier, which is how the card knows it is the
 * central page.
 *
 * Placement is `last` for the card, so a configuration page whose anchor section
 * is missing still shows it at the end rather than hiding it.
 */

import {
    CORE_MENU_GROUPS,
    ensureHaControls,
    registerUiPlugin,
    type HookProps,
    type ThermostatVisibilityContext,
} from "@vtherm/dashboard-sdk";

import { TRACE_ATTRIBUTE, THERMOSTAT_TYPE_OVER_CLIMATE, PLUGIN_ID } from "./keys.js";
import { translations } from "./translations.js";
import "./widget.js";
import "./config-card.js";

/** The tag of the widget element. */
export const WIDGET_TAG = "vtherm-follow-device-changes-widget";

/** The tag of the configuration card element. */
export const CARD_TAG = "vtherm-follow-device-changes-card";

/**
 * Whether the policy supports this thermostat.
 *
 * Read from the visibility context rather than from the state of an entity: the
 * context carries the thermostat's type, which is the only thing that decides
 * whether the policy can work at all.
 */
export function supportsThermostat(context: ThermostatVisibilityContext): boolean {
    return context.thermostatType === THERMOSTAT_TYPE_OVER_CLIMATE;
}

/**
 * Whether the widget has anything to say.
 *
 * The trace attribute is published only while the switch is on, so this is the
 * widget's on/off signal. A thermostat whose state is not yet in `hass` is not
 * shown either: claiming "no decision recorded" before reading anything would
 * make the empty state meaningless.
 */
export function showsWidget(context: ThermostatVisibilityContext): boolean {
    if (!supportsThermostat(context)) {
        return false;
    }
    const state = context.hass.states[context.thermostatId];
    if (state === undefined) {
        return false;
    }
    return TRACE_ATTRIBUTE in state.attributes;
}

/** The thermostat identifier a hook's props carry. */
function thermostatOf(props: HookProps<"thermostat_widget" | "thermostat_config">): string {
    return props.thermostatId;
}

// The elements take the thermostat identifier as an attribute, so they are
// linked to the hook's props by a property binding rather than by reflection.
// The central page gets no identifier at all, which is what makes the card read
// and write the global entry instead of one thermostat's.
void ensureHaControls();

/** Whether this module already registered, the SDK contract being one per load. */
let registered = false;

/**
 * Register the contributions of this plugin.
 *
 * Called at module evaluation, so importing the bundle is enough. The SDK's own
 * contract is one registration per loaded module, so a second call is ignored:
 * that keeps the module honest when a page — or a test — imports it and also
 * calls this function.
 *
 * @throws When the dashboard is not in the page, or does not know this plugin.
 */
export function install(): void {
    if (registered) {
        return;
    }
    registered = true;
    registerUiPlugin({
        id: PLUGIN_ID,
        translations,
        contributions: {
            thermostat_widget: [
                {
                    id: `${PLUGIN_ID}.widget`,
                    component: WIDGET_TAG,
                    visible: showsWidget,
                    placement: { last: true },
                    size: { columns: 2 },
                },
            ],
            thermostat_config: [
                {
                    id: `${PLUGIN_ID}.config`,
                    component: CARD_TAG,
                    visible: supportsThermostat,
                    // The card owns its save bar: the values it writes are the
                    // plugin's own entries, and a write carries a scope the
                    // dashboard's draft does not know about.
                    save_actions: "component",
                    group: CORE_MENU_GROUPS.features,
                    title: "contribution.card.title",
                    icon: "mdi:thermostat-auto",
                    placement: { last: true },
                },
            ],
            general_config: [
                {
                    id: `${PLUGIN_ID}.general`,
                    component: CARD_TAG,
                    // No `visible`: this page belongs to the installation, not
                    // to a thermostat, so there is nothing to check.
                    save_actions: "component",
                    group: CORE_MENU_GROUPS.features,
                    title: "contribution.card.title",
                    icon: "mdi:thermostat-auto",
                    placement: { last: true },
                },
            ],
        },
    });
}

install();

export { thermostatOf };
