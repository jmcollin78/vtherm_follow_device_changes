/**
 * The catalogs of the plugin.
 *
 * Every visible text of the contributions comes from here: the widget
 * title, the card title and its group, the field labels and helpers, the scope
 * controls, the verdict labels of the drawing, the annotations of the
 * neutralized events and the error messages. English gives the keys and is
 * complete; French is complete too, which a test asserts key by key. The
 * language follows the one selected in the dashboard, and an unknown language
 * falls back to English.
 */

import { defineTranslations } from "@vtherm/dashboard-sdk";
import type { CompleteCatalog } from "@vtherm/dashboard-sdk";

export const en = {
    // -- Contribution titles ------------------------------------------------
    "contribution.widget.title": "Follow device changes",
    "contribution.card.title": "Follow device changes",
    "contribution.card.group": "Versatile Thermostat",

    // -- Overview widget ----------------------------------------------------
    "widget.title": "Recent follow decisions",
    "widget.empty": "The follow policy is on, but it has not taken any decision yet.",
    "widget.column.time": "Time",
    "widget.column.verdict": "Verdict",
    "widget.column.value": "Value",
    "widget.column.equipment": "Equipment",
    "widget.none": "—",
    "widget.more": "{count} earlier decisions",
    "widget.budget": "Budget",
    "widget.budget.exhausted": "exhausted",
    "widget.budget.restore": "next restore in {time}",
    "widget.budget.less_than_a_minute": "less than a minute",

    // -- Configuration card -------------------------------------------------
    "config.title": "Follow device changes",
    "config.intro":
        "The policy follows a setpoint reported by the equipment of the thermostat, with a bounded debounce, an echo filter, a post-off window and a budget against command loops.",
    "config.scope": "Scope of the values",
    "config.scope.dedicated": "These values come from an entry dedicated to this thermostat.",
    "config.scope.global": "These values come from the global entry of the integration.",
    "config.scope.defaults":
        "No configuration entry exists yet: these are the built-in values.",
    "config.scope.edit_global": "Open the global settings of the integration",
    "config.readonly": "These values are read-only here.",
    "config.loading": "Reading the configuration…",
    "config.incomplete": "This setting has no value.",
    "config.discarded": "Your changes were discarded.",
    "config.save": "Save",
    "config.discard": "Discard",
    "config.saving": "Saving…",
    "config.dirty": "Unsaved changes.",
    "config.saved": "Values saved.",
    "config.reset_draft": "Restore the effective values",
    "config.retry": "Try again",

    // -- Field labels -------------------------------------------------------
    "field.candidate_delay_sec": "Debounce before adoption",
    "field.off_settle_delay_sec": "Window after an OFF command",
    "field.max_induced_commands": "Maximum induced commands",
    "field.budget_reset_delay_sec": "Budget reset period",
    "field.ambiguity_step_ratio": "Ambiguity threshold (in steps)",
    "field.restart_candidate_on_duplicate": "Restart the delay on a repeat",

    // -- Field helpers ------------------------------------------------------
    "field.candidate_delay_sec.helper":
        "How long the policy waits before adopting a setpoint the equipment reported.",
    "field.off_settle_delay_sec.helper":
        "A setpoint reported within this window after an OFF was sent is ignored.",
    "field.max_induced_commands.helper":
        "How many followed changes the policy may apply between two user commands. One followed change costs one unit, however many equipments it drives.",
    "field.budget_reset_delay_sec.helper":
        "How long the budget stays as it is after the last command the policy induced. Once this period elapses without any induced command, the budget is restored. 0 disables the reset.",
    "field.ambiguity_step_ratio.helper":
        "The reported setpoint is compared with the last setpoint sent. If the gap stays within this many equipment steps, the report is a rounding artefact and is ignored. 0 disables the check; 1 ignores a one-step report.",
    "field.restart_candidate_on_duplicate.helper":
        "When on, a repeated identical report restarts the debounce instead of leaving it alone.",

    // -- Verdict labels -----------------------------------------------------
    "verdict.applied": "Applied",
    "verdict.echo": "Echo of the last command",
    "verdict.ambiguous": "Within one step",
    "verdict.settling": "Inside the post-off window",
    "verdict.out_of_bounds": "Out of bounds",
    "verdict.budget_exhausted": "Budget exhausted",
    "verdict.not_aligned": "Mode not aligned",
    "verdict.not_accepting": "Thermostat refuses demands",
    "verdict.disabled": "Policy disabled",
    "verdict.ignored": "Ignored",
    "verdict.dropped": "Dropped",
    "verdict.refused": "Refused by the thermostat",

    // -- Scenario of the card ----------------------------------------------
    "scenario.title": "What the policy would do with these values",
    "scenario.axis_time": "Time (s)",
    "scenario.report": "Report",
    "scenario.command": "Command",
    "scenario.budget": "Budget: {count}",
    "scenario.window": "Ignored window, {delay}",
    "scenario.hold_limit": "Exceeds the {limit} s hold limit of the thermostat",
    "scenario.disabled_by": "Disabled by {field}",
    "scenario.example_of_bounds": "Example: {field} bounded to {value}",
    "scenario.example_missing": "Example: {field} has no value",
    "scenario.examples": "Drawn with an example value for: {fields}",

    // -- Errors -------------------------------------------------------------
    "error.unknown": "The action was refused.",
    "error.invalid_target": "This thermostat is missing or is not supported.",
    "error.stale_config": "The configuration owner has changed. Reopen this page before trying again.",
    "error.scope_change_failed": "The configuration scope could not be changed.",
    "error.unauthorized": "Only Home Assistant administrators can access these settings.",
    "config.personalize": "Use dedicated settings",
    "config.use_central": "Return to central settings",
    "config.confirm_central": "Delete this thermostat's dedicated settings and use the current central settings?",
    "config.confirm_central_dirty": "Discard your unsaved changes, delete the dedicated settings and use the current central settings?",
    "config.not_applied": "The change was stored but could not be applied to every affected thermostat. Check the Home Assistant logs.",
    "widget.unavailable": "The thermostat's decision trace is unavailable.",
    "error.unknown_field": "This setting is not known by the integration.",
    "error.invalid_type": "This value is not of the expected kind.",
    "error.out_of_range": "This value is outside the allowed range.",
    "error.invalid_values": "Some values were refused.",
    "error.no_config_entry": "No configuration entry owns the settings of this thermostat.",
    "error.timeout": "The integration did not answer in time.",
} as const;

export const fr = {
    "contribution.widget.title": "Suivi des changements d'équipement",
    "contribution.card.title": "Suivi des changements d'équipement",
    "contribution.card.group": "Versatile Thermostat",

    "widget.title": "Décisions récentes du suivi",
    "widget.empty":
        "La politique de suivi est active, mais elle n'a encore pris aucune décision.",
    "widget.column.time": "Heure",
    "widget.column.verdict": "Verdict",
    "widget.column.value": "Valeur",
    "widget.column.equipment": "Équipement",
    "widget.none": "—",
    "widget.more": "{count} décisions plus anciennes",
    "widget.budget": "Budget",
    "widget.budget.exhausted": "épuisé",
    "widget.budget.restore": "prochain rétablissement dans {time}",
    "widget.budget.less_than_a_minute": "moins d'une minute",

    "config.title": "Suivi des changements d'équipement",
    "config.intro":
        "La politique suit une consigne rapportée par l'équipement du thermostat, avec un délai borné, un filtre d'écho, une fenêtre après extinction et un budget contre les boucles de commande.",
    "config.scope": "Portée des valeurs",
    "config.scope.dedicated": "Ces valeurs viennent d'une entrée dédiée à ce thermostat.",
    "config.scope.global": "Ces valeurs viennent de l'entrée globale de l'intégration.",
    "config.scope.defaults":
        "Aucune entrée de configuration n'existe encore : ce sont les valeurs par défaut.",
    "config.scope.edit_global": "Ouvrir les réglages globaux de l'intégration",
    "config.readonly": "Ces valeurs sont en lecture seule ici.",
    "config.loading": "Lecture de la configuration…",
    "config.incomplete": "Ce réglage n'a pas de valeur.",
    "config.discarded": "Vos modifications ont été annulées.",
    "config.save": "Enregistrer",
    "config.discard": "Annuler",
    "config.saving": "Enregistrement…",
    "config.dirty": "Modifications non enregistrées.",
    "config.saved": "Valeurs enregistrées.",
    "config.reset_draft": "Rétablir les valeurs effectives",
    "config.retry": "Réessayer",

    "field.candidate_delay_sec": "Délai avant adoption",
    "field.off_settle_delay_sec": "Fenêtre après une commande d'arrêt",
    "field.max_induced_commands": "Nombre maximum de commandes induites",
    "field.budget_reset_delay_sec": "Délai de remise à zéro du budget",
    "field.ambiguity_step_ratio": "Seuil d'ambiguïté (en pas)",
    "field.restart_candidate_on_duplicate": "Relancer le délai sur un doublon",

    "field.candidate_delay_sec.helper":
        "Combien de temps la politique attend avant d'adopter une consigne rapportée par l'équipement.",
    "field.off_settle_delay_sec.helper":
        "Une consigne rapportée dans cette fenêtre après l'envoi d'un arrêt est ignorée.",
    "field.max_induced_commands.helper":
        "Nombre de changements suivis que la politique peut appliquer entre deux commandes utilisateur. Un changement suivi coûte une unité, quel que soit le nombre d'équipements qu'il pilote.",
    "field.budget_reset_delay_sec.helper":
        "Combien de temps le budget reste en l'état après la dernière commande induite par la politique. Une fois cette période écoulée sans aucune commande induite, le budget est restauré. 0 désactive la remise à zéro.",
    "field.ambiguity_step_ratio.helper":
        "La consigne rapportée est comparée à la dernière consigne envoyée. Si l'écart reste dans cette limite de pas de l'équipement, le rapport est un artefact d'arrondi et il est ignoré. 0 désactive le contrôle ; 1 ignore un rapport à un pas près.",
    "field.restart_candidate_on_duplicate.helper":
        "Activé, un rapport identique répété relance le délai au lieu de le laisser tel quel.",

    "verdict.applied": "Appliqué",
    "verdict.echo": "Écho de la dernière commande",
    "verdict.ambiguous": "À moins d'un pas",
    "verdict.settling": "Dans la fenêtre après extinction",
    "verdict.out_of_bounds": "Hors bornes",
    "verdict.budget_exhausted": "Budget épuisé",
    "verdict.not_aligned": "Mode non aligné",
    "verdict.not_accepting": "Thermostat refuse les demandes",
    "verdict.disabled": "Politique désactivée",
    "verdict.ignored": "Ignoré",
    "verdict.dropped": "Abandonné",
    "verdict.refused": "Refusé par le thermostat",

    "scenario.title": "Ce que ferait la politique avec ces valeurs",
    "scenario.axis_time": "Temps (s)",
    "scenario.report": "Rapport",
    "scenario.command": "Commande",
    "scenario.budget": "Budget : {count}",
    "scenario.window": "Fenêtre ignorée, {delay}",
    "scenario.hold_limit": "Dépasse la limite de maintien de {limit} s du thermostat",
    "scenario.disabled_by": "Désactivé par {field}",
    "scenario.example_of_bounds": "Exemple : {field} ramené à {value}",
    "scenario.example_missing": "Exemple : {field} n'a pas de valeur",
    "scenario.examples": "Dessiné avec une valeur d'exemple pour : {fields}",

    "error.unknown": "L'action a été refusée.",
    "error.invalid_target": "Ce thermostat est introuvable ou non pris en charge.",
    "error.stale_config": "L'entrée propriétaire des réglages a changé. Rouvrez la page avant de réessayer.",
    "error.scope_change_failed": "Impossible de changer la portée de la configuration.",
    "error.unauthorized": "Seuls les administrateurs Home Assistant peuvent accéder à ces réglages.",
    "config.personalize": "Utiliser une configuration dédiée",
    "config.use_central": "Revenir à la configuration centrale",
    "config.confirm_central": "Supprimer la configuration dédiée de ce thermostat et utiliser les réglages centraux actuels ?",
    "config.confirm_central_dirty": "Abandonner les modifications non enregistrées, supprimer la configuration dédiée et reprendre les réglages centraux ?",
    "config.not_applied": "La modification est enregistrée, mais n'a pas pu être appliquée à tous les thermostats concernés. Consultez les journaux Home Assistant.",
    "widget.unavailable": "La trace des décisions de ce thermostat est indisponible.",
    "error.unknown_field": "Ce réglage n'est pas connu de l'intégration.",
    "error.invalid_type": "Cette valeur n'est pas du type attendu.",
    "error.out_of_range": "Cette valeur est hors de la plage autorisée.",
    "error.invalid_values": "Certaines valeurs ont été refusées.",
    "error.no_config_entry":
        "Aucune entrée de configuration ne porte les réglages de ce thermostat.",
    "error.timeout": "L'intégration n'a pas répondu à temps.",
} satisfies CompleteCatalog<typeof en>;

export const translations = defineTranslations(en, { fr });

/** The translation function of the plugin, bound to the current language. */
export const t = translations.t;

/** The keys of the catalog, as a type, for the labels looked up by a variable. */
export type MessageKey = keyof typeof en;

/** Whether a key is one of the catalog's keys. */
export function isMessageKey(key: string): key is MessageKey {
    return key in en;
}

/**
 * Translate a key that the integration chose, or return the fallback key's text.
 *
 * @param key - The key to translate.
 * @param fallback - The key to use when `key` is unknown.
 */
export function translateOr(key: string, fallback: MessageKey): string {
    return isMessageKey(key) ? t(key) : t(fallback);
}

/**
 * Translate a key, or return `undefined` when the catalog does not hold it.
 *
 * @param key - The key to look up.
 */
export function tryTranslate(key: string): string | undefined {
    return isMessageKey(key) ? t(key) : undefined;
}
