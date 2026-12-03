const Ne = ["top_tab", "tab_page", "global_page", "global_widget", "general_config", "thermostat_config", "thermostat_widget"], Ct = [1, 2, 3, "full"], Nt = [1, 2, 3];
class It extends Error {
  /** The problems of the definition. */
  issues;
  /**
   * @param issues - The problems of the definition.
   */
  constructor(e) {
    super(`The plugin definition is not valid:
${e.map((t) => `  ${t.path}: ${t.message}`).join(`
`)}`), this.name = "UiPluginValidationError", this.issues = e;
  }
}
const Rt = ["top_tab", "tab_page", "global_page", "general_config", "thermostat_config"], Dt = ["tab_page", "global_page", "global_widget", "general_config", "thermostat_config", "thermostat_widget"], ce = ["first", "last", "before", "after", "replace", "remove"], kt = ["order", "priority", "position", "weight"];
function A(i) {
  return typeof i == "object" && i !== null && !Array.isArray(i);
}
function x(i) {
  return typeof i == "string" && i.trim() !== "";
}
function _(i) {
  return typeof i == "string" ? JSON.stringify(i) : String(i);
}
function Pt(i, e, t) {
  if (!A(i))
    return t.push({ path: e, message: "The placement must be an object with one form: first, last, before, after, replace or remove" }), !1;
  const s = Object.keys(i), n = s.filter((a) => !ce.includes(a));
  for (const a of n)
    t.push({ path: `${e}.${a}`, message: `Unknown placement form '${a}', expected one of ${ce.join(", ")}. A numeric order is not supported` });
  const o = s.filter((a) => ce.includes(a));
  if (o.length !== 1)
    return t.push({ path: e, message: `A placement has exactly one form, found ${o.length === 0 ? "none" : o.join(" and ")}` }), !1;
  const r = o[0], d = i[r];
  return (r === "first" || r === "last") && d !== !0 ? (t.push({ path: `${e}.${r}`, message: `The value of '${r}' must be true, got ${_(d)}` }), !1) : r !== "first" && r !== "last" && !x(d) ? (t.push({ path: `${e}.${r}`, message: `The value of '${r}' must be the identifier of a contribution, got ${_(d)}` }), !1) : n.length === 0;
}
function Ie(i, e, t, s) {
  e in i && !x(i[e]) && s.push({ path: `${t}.${e}`, message: `'${e}' must be a non-empty string, got ${_(i[e])}` });
}
function de(i, e, t, s, n) {
  x(i[e]) || s.push({ path: `${t}.${e}`, message: `'${e}' is required: ${n}` });
}
const Z = ["general_config", "thermostat_config"];
function Mt(i, e, t, s) {
  Z.includes(i) ? e !== "component" && e !== "dashboard" && s.push({ path: t, message: `'save_actions' must be "component" or "dashboard", got ${_(e)}` }) : s.push({ path: t, message: `'save_actions' is only accepted by the contributions of ${Z.join(" and ")}` });
}
function Re(i, e, t, s, n) {
  Z.includes(i) ? n !== void 0 && s.push({ path: `${t}.${e}`, message: n }) : s.push({ path: `${t}.${e}`, message: `'${e}' is only accepted by the contributions of ${Z.join(" and ")}` });
}
const De = ["global_widget", "thermostat_widget"], ke = ["columns", "rows"];
function Ut(i, e, t, s) {
  if (!De.includes(i)) {
    s.push({ path: t, message: `'size' is only accepted by the contributions of ${De.join(" and ")}` });
    return;
  }
  if (!A(e)) {
    s.push({ path: t, message: `'size' must be an object with 'columns' and 'rows', got ${_(e)}` });
    return;
  }
  for (const n of Object.keys(e).filter((o) => !ke.includes(o)))
    s.push({ path: `${t}.${n}`, message: `Unknown key '${n}' of 'size', expected ${ke.join(" or ")}` });
  "columns" in e && !Ct.includes(e.columns) && s.push({ path: `${t}.columns`, message: `'columns' must be 1, 2, 3 or "full", got ${_(e.columns)}` }), "rows" in e && !Nt.includes(e.rows) && s.push({ path: `${t}.rows`, message: `'rows' must be 1, 2 or 3, got ${_(e.rows)}` });
}
function Ht(i, e, t, s, n) {
  if (!A(t)) {
    n.push({ path: s, message: "A contribution must be an object" });
    return;
  }
  const o = `${i}.`, r = t.id;
  x(r) ? (!r.startsWith(o) || r.length === o.length) && n.push({ path: `${s}.id`, message: `The identifier ${_(r)} must start with the identifier of the plugin and a dot, followed by a name (${o}<name>)` }) : n.push({ path: `${s}.id`, message: "'id' is required and must be a non-empty string" });
  for (const a of kt)
    a in t && n.push({ path: `${s}.${a}`, message: "A numeric order is not supported, declare the position with 'placement'" });
  let d = !1;
  return "placement" in t && (Pt(t.placement, `${s}.placement`, n), d = A(t.placement) && "remove" in t.placement), "on_missing" in t && t.on_missing !== "last" && t.on_missing !== "skip" && n.push({ path: `${s}.on_missing`, message: `'on_missing' must be "last" or "skip", got ${_(t.on_missing)}` }), "visible" in t && typeof t.visible != "function" && n.push({ path: `${s}.visible`, message: "'visible' must be a function" }), d || (Rt.includes(e) && de(t, "title", s, n, "the key of the title in the translation catalog of the plugin"), Dt.includes(e) && de(t, "component", s, n, "the tag name of the custom element"), e === "tab_page" && de(t, "tab", s, n, "the identifier of the top tab where the entry is shown"), e === "top_tab" && "zone" in t && t.zone !== "start" && t.zone !== "end" && n.push({ path: `${s}.zone`, message: `'zone' must be "start" or "end", got ${_(t.zone)}` }), "save_actions" in t && Mt(e, t.save_actions, `${s}.save_actions`, n), "status" in t && Re(e, "status", s, n, typeof t.status == "function" ? void 0 : "'status' must be a function"), "feature" in t && Re(e, "feature", s, n, x(t.feature) ? void 0 : "'feature' must be a non-empty string: the key of the value that turns the feature on"), "size" in t && Ut(e, t.size, `${s}.size`, n), Ie(t, "icon", s, n), Ie(t, "group", s, n)), x(r) ? r : void 0;
}
function Lt(i) {
  const e = [];
  if (!A(i))
    return [{ path: "definition", message: "The definition must be an object with an 'id' and 'contributions'" }];
  const t = i.id;
  x(t) || e.push({ path: "id", message: "'id' is required and must be a non-empty string" });
  const s = i.translations;
  (!A(s) || !A(s.english)) && e.push({ path: "translations", message: "'translations' is required and must be made with defineTranslations: a plugin needs at least an English catalog" });
  const n = i.contributions;
  if (!A(n))
    return e.push({ path: "contributions", message: "'contributions' is required and must be an object with the contributions by hook" }), e;
  for (const [o, r] of Object.entries(n)) {
    if (!Ne.includes(o)) {
      e.push({ path: `contributions.${o}`, message: `Unknown hook '${o}', expected one of ${Ne.join(", ")}` });
      continue;
    }
    if (!Array.isArray(r)) {
      e.push({ path: `contributions.${o}`, message: "The contributions of a hook must be a list" });
      continue;
    }
    const d = /* @__PURE__ */ new Map();
    r.forEach((a, l) => {
      const c = `contributions.${o}[${l}]`, u = Ht(x(t) ? t : "", o, a, c, e);
      if (u !== void 0) {
        const p = d.get(u);
        p !== void 0 ? e.push({ path: `${c}.id`, message: `The identifier ${_(u)} is already used by contributions.${o}[${p}]` }) : d.set(u, l);
      }
    });
  }
  return e;
}
function Ft(i) {
  const e = Lt(i);
  if (e.length > 0)
    throw new It(e);
}
class jt extends Error {
  constructor() {
    super("The Versatile Thermostat dashboard was not found in this page: window.VThermUiPluginRegistry is missing. A plugin module must be loaded by the dashboard."), this.name = "DashboardNotFoundError";
  }
}
const qt = "VThermUiPluginRegistry";
function Wt() {
  const i = globalThis[qt];
  if (i === void 0)
    throw new jt();
  return i;
}
function Vt(i) {
  Ft(i), Wt().register(i);
}
function pe(i) {
  return i.trim().toLowerCase().replace(/_/g, "-");
}
function Pe(i) {
  const e = pe(i), t = e.split("-")[0] ?? e;
  return [...new Set([e, t, "en"].filter((s) => s !== ""))];
}
function zt(i) {
  return typeof i == "function";
}
function Bt(i) {
  const e = Object.keys(i), t = i.default, s = Object.prototype.toString.call(i) === "[object Module]" && "default" in i, n = e.length === 1 && e[0] === "default" && typeof t == "object" && t !== null && typeof t.other != "string";
  return s || n ? t : i;
}
function Gt(i, e, t) {
  const s = new Intl.PluralRules(e).select(t);
  return i[s] ?? i.other;
}
function Yt(i, e = {}) {
  const t = /* @__PURE__ */ new Map([["en", i]]), s = /* @__PURE__ */ new Map();
  for (const [l, c] of Object.entries(e))
    zt(c) ? s.set(pe(l), c) : t.set(pe(l), c);
  const n = [], o = /* @__PURE__ */ new Set();
  let r = "en";
  const d = (l) => {
    const c = `${l.code}|${l.language}|${l.key}|${l.detail ?? ""}`;
    o.has(c) || (o.add(c), n.push(l));
  }, a = (l, c, u = {}) => {
    const p = Pe(l);
    for (const m of p) {
      const v = t.get(m)?.[c];
      if (v === void 0)
        continue;
      m === "en" && p.some((y) => y !== "en" && t.has(y)) && d({ code: "fallback", language: l, key: c });
      let ae;
      if (typeof v == "string")
        ae = v;
      else {
        const y = u.count;
        typeof y != "number" && d({ code: "missing_param", language: l, key: c, detail: "count" }), ae = Gt(v, m, typeof y == "number" ? y : Number.NaN);
      }
      return ae.replace(/\{(\w+)\}/g, (y, Oe) => {
        const Ce = u[Oe];
        return Ce === void 0 ? (d({ code: "missing_param", language: l, key: c, detail: Oe }), y) : String(Ce);
      });
    }
    return d({ code: "missing_key", language: l, key: c }), c;
  };
  return {
    english: i,
    catalogs: e,
    t: (l, c) => a(r, l, c),
    get language() {
      return r;
    },
    async setLanguage(l) {
      r = l, await Promise.all(Pe(l).filter((c) => s.has(c) && !t.has(c)).map(async (c) => {
        try {
          const u = await s.get(c)();
          t.set(c, Bt(u));
        } catch (u) {
          s.delete(c), d({ code: "load_failed", language: c, key: "", detail: u instanceof Error ? u.message : String(u) });
        }
      }));
    },
    resolve: a,
    get warnings() {
      return n;
    }
  };
}
const Me = {
  features: "core:features"
}, Kt = ["sensor", "binary_sensor"];
function Ue(i) {
  const e = i.domains ?? [], t = i.device_classes ?? [];
  if (t.length === 0)
    return e.length === 0 ? void 0 : [{ domain: [...e] }];
  const s = i.device_class_domains ?? Kt, n = e.length === 0 ? [...s] : e.filter((r) => s.includes(r)), o = e.filter((r) => !s.includes(r));
  return [
    ...n.length === 0 ? [] : [{ domain: n, device_class: [...t] }],
    ...o.length === 0 ? [] : [{ domain: o }]
  ];
}
function U(i, e) {
  return e === void 0 ? {} : { [i]: e };
}
function Xt(i) {
  switch (i.type) {
    case "boolean":
      return { boolean: {} };
    case "number":
    case "integer":
      return {
        number: {
          ...U("min", i.min),
          ...U("max", i.max),
          step: i.step ?? (i.type === "integer" ? 1 : "any"),
          mode: "box",
          ...U("unit_of_measurement", i.unit)
        }
      };
    case "text":
      return { text: i.multiline === !0 ? { multiline: !0 } : {} };
    case "text_list":
      return { text: { multiple: !0 } };
    case "entity":
      return { entity: { ...U("filter", Ue(i)) } };
    case "entity_list":
      return { entity: { multiple: !0, reorder: i.reorder ?? !0, ...U("filter", Ue(i)) } };
    case "select":
      return { select: { options: i.options.map((e) => ({ value: e.value, label: e.label })), mode: i.mode ?? "dropdown" } };
    case "duration":
      return { duration: {} };
    case "time":
      return { time: {} };
    case "template":
      return { template: {} };
  }
}
const rt = [
  "ha-selector",
  "ha-switch",
  "ha-button",
  "ha-icon",
  "ha-alert",
  "ha-card",
  "ha-dialog",
  "ha-expansion-panel",
  "ha-service-picker",
  "ha-data-table",
  "ha-md-list-item",
  "ha-progress-button"
], Zt = /* @__PURE__ */ new Set(["ha-progress-button"]), at = () => rt.filter((i) => !Zt.has(i)), He = ["ha-spinner", "ha-circular-progress"], Jt = ["home-assistant", "home-assistant-main", "partial-panel-resolver"];
let Le;
function le(i = customElements) {
  const e = [...rt, ...He], t = Object.fromEntries(e.map((s) => [s, i.get(s) !== void 0]));
  return { loaded: t["ha-selector"], defined: t, spinner: He.find((s) => t[s]) };
}
const Qt = (i) => at().every((e) => i.defined[e]) && i.spinner !== void 0, Fe = (i) => new Promise((e) => setTimeout(e, i));
async function ei(i) {
  try {
    const e = document.createElement("partial-panel-resolver");
    if (typeof e.getRoutes != "function")
      return;
    await e.getRoutes([{ component_name: "config", url_path: "a" }]).routes?.a?.load?.(), await i.whenDefined("ha-panel-config"), await document.createElement("ha-panel-config").routerOptions?.routes?.automation?.load?.();
  } catch {
  }
}
async function ti(i, e) {
  const t = le(i);
  if (Qt(t) || !Jt.some((o) => i.get(o) !== void 0))
    return t;
  const s = at().filter((o) => !t.defined[o]), n = Promise.all(s.map((o) => i.whenDefined(o)));
  return await Promise.race([n, Fe(e)]), le(i).loaded || (await ei(i), await Promise.race([i.whenDefined("ha-selector"), Fe(e / 2)])), le(i);
}
function ii(i = {}) {
  return Le ??= ti(i.registry ?? customElements, i.timeout ?? 1e4), Le;
}
const O = "vtherm_follow_device_changes", me = `${O}_trace`, si = "over_climate", ni = `${O}/config/get`, oi = `${O}/config/save`, ct = "thermostat", ri = "scope", ai = "entry_id", dt = "values", ci = "fields", di = "errors", li = "saved", ui = "integer", hi = "boolean", lt = "candidate_delay_sec", ve = "off_settle_delay_sec", ut = "max_induced_commands", ne = "ambiguity_step_ratio", ht = "restart_candidate_on_duplicate", J = "dedicated", ge = "global", ft = "defaults", fi = [J, ge, ft];
function pt(i) {
  return typeof i == "string" && fi.includes(i);
}
const pi = [
  "applied",
  "echo",
  "ambiguous",
  "settling",
  "out_of_bounds",
  "budget_exhausted",
  "not_aligned",
  "not_accepting",
  "disabled",
  "ignored",
  "dropped",
  "refused"
];
function mi(i) {
  return typeof i == "string" && pi.includes(i);
}
const Q = 30, gi = 15e3, g = 19, _i = 0.5, $i = 0.4, _e = 2, vi = {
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
  // -- Configuration card -------------------------------------------------
  "config.title": "Follow device changes",
  "config.intro": "The policy follows a setpoint reported by the equipment of the thermostat, with a bounded debounce, an echo filter, a post-off window and a budget against command loops.",
  "config.scope": "Scope of the values",
  "config.scope.dedicated": "These values come from an entry dedicated to this thermostat.",
  "config.scope.global": "These values come from the global entry of the integration.",
  "config.scope.defaults": "No configuration entry exists yet: these are the built-in values.",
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
  "field.ambiguity_step_ratio": "Ambiguity threshold (in steps)",
  "field.restart_candidate_on_duplicate": "Restart the delay on a repeat",
  // -- Field helpers ------------------------------------------------------
  "field.candidate_delay_sec.helper": "How long the policy waits before adopting a setpoint the equipment reported.",
  "field.off_settle_delay_sec.helper": "A setpoint reported within this window after an OFF was sent is ignored.",
  "field.max_induced_commands.helper": "How many commands the policy may send to the thermostat between two user commands.",
  "field.ambiguity_step_ratio.helper": "The reported setpoint is compared with the last setpoint sent. If the gap stays within this many equipment steps, the report is a rounding artefact and is ignored. 0 disables the check; 1 ignores a one-step report.",
  "field.restart_candidate_on_duplicate.helper": "When on, a repeated identical report restarts the debounce instead of leaving it alone.",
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
  "error.unknown_field": "This setting is not known by the integration.",
  "error.invalid_type": "This value is not of the expected kind.",
  "error.out_of_range": "This value is outside the allowed range.",
  "error.invalid_values": "Some values were refused.",
  "error.no_config_entry": "No configuration entry owns the settings of this thermostat.",
  "error.timeout": "The integration did not answer in time."
}, yi = {
  "contribution.widget.title": "Suivi des changements d'équipement",
  "contribution.card.title": "Suivi des changements d'équipement",
  "contribution.card.group": "Versatile Thermostat",
  "widget.title": "Décisions récentes du suivi",
  "widget.empty": "La politique de suivi est active, mais elle n'a encore pris aucune décision.",
  "widget.column.time": "Heure",
  "widget.column.verdict": "Verdict",
  "widget.column.value": "Valeur",
  "widget.column.equipment": "Équipement",
  "widget.none": "—",
  "widget.more": "{count} décisions plus anciennes",
  "config.title": "Suivi des changements d'équipement",
  "config.intro": "La politique suit une consigne rapportée par l'équipement du thermostat, avec un délai borné, un filtre d'écho, une fenêtre après extinction et un budget contre les boucles de commande.",
  "config.scope": "Portée des valeurs",
  "config.scope.dedicated": "Ces valeurs viennent d'une entrée dédiée à ce thermostat.",
  "config.scope.global": "Ces valeurs viennent de l'entrée globale de l'intégration.",
  "config.scope.defaults": "Aucune entrée de configuration n'existe encore : ce sont les valeurs par défaut.",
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
  "field.ambiguity_step_ratio": "Seuil d'ambiguïté (en pas)",
  "field.restart_candidate_on_duplicate": "Relancer le délai sur un doublon",
  "field.candidate_delay_sec.helper": "Combien de temps la politique attend avant d'adopter une consigne rapportée par l'équipement.",
  "field.off_settle_delay_sec.helper": "Une consigne rapportée dans cette fenêtre après l'envoi d'un arrêt est ignorée.",
  "field.max_induced_commands.helper": "Combien de commandes la politique peut envoyer au thermostat entre deux commandes utilisateur.",
  "field.ambiguity_step_ratio.helper": "La consigne rapportée est comparée à la dernière consigne envoyée. Si l'écart reste dans cette limite de pas de l'équipement, le rapport est un artefact d'arrondi et il est ignoré. 0 désactive le contrôle ; 1 ignore un rapport à un pas près.",
  "field.restart_candidate_on_duplicate.helper": "Activé, un rapport identique répété relance le délai au lieu de le laisser tel quel.",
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
  "error.unknown_field": "Ce réglage n'est pas connu de l'intégration.",
  "error.invalid_type": "Cette valeur n'est pas du type attendu.",
  "error.out_of_range": "Cette valeur est hors de la plage autorisée.",
  "error.invalid_values": "Certaines valeurs ont été refusées.",
  "error.no_config_entry": "Aucune entrée de configuration ne porte les réglages de ce thermostat.",
  "error.timeout": "L'intégration n'a pas répondu à temps."
}, ee = Yt(vi, { fr: yi });
ee.t;
const K = globalThis, ye = K.ShadowRoot && (K.ShadyCSS === void 0 || K.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, be = /* @__PURE__ */ Symbol(), je = /* @__PURE__ */ new WeakMap();
let mt = class {
  constructor(e, t, s) {
    if (this._$cssResult$ = !0, s !== be) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
    this.cssText = e, this.t = t;
  }
  get styleSheet() {
    let e = this.o;
    const t = this.t;
    if (ye && e === void 0) {
      const s = t !== void 0 && t.length === 1;
      s && (e = je.get(t)), e === void 0 && ((this.o = e = new CSSStyleSheet()).replaceSync(this.cssText), s && je.set(t, e));
    }
    return e;
  }
  toString() {
    return this.cssText;
  }
};
const bi = (i) => new mt(typeof i == "string" ? i : i + "", void 0, be), wi = (i, ...e) => {
  const t = i.length === 1 ? i[0] : e.reduce((s, n, o) => s + ((r) => {
    if (r._$cssResult$ === !0) return r.cssText;
    if (typeof r == "number") return r;
    throw Error("Value passed to 'css' function must be a 'css' function result: " + r + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
  })(n) + i[o + 1], i[0]);
  return new mt(t, i, be);
}, Ai = (i, e) => {
  if (ye) i.adoptedStyleSheets = e.map((t) => t instanceof CSSStyleSheet ? t : t.styleSheet);
  else for (const t of e) {
    const s = document.createElement("style"), n = K.litNonce;
    n !== void 0 && s.setAttribute("nonce", n), s.textContent = t.cssText, i.appendChild(s);
  }
}, qe = ye ? (i) => i : (i) => i instanceof CSSStyleSheet ? ((e) => {
  let t = "";
  for (const s of e.cssRules) t += s.cssText;
  return bi(t);
})(i) : i;
const { is: xi, defineProperty: Si, getOwnPropertyDescriptor: Ei, getOwnPropertyNames: Ti, getOwnPropertySymbols: Oi, getPrototypeOf: Ci } = Object, oe = globalThis, We = oe.trustedTypes, Ni = We ? We.emptyScript : "", Ii = oe.reactiveElementPolyfillSupport, F = (i, e) => i, te = { toAttribute(i, e) {
  switch (e) {
    case Boolean:
      i = i ? Ni : null;
      break;
    case Object:
    case Array:
      i = i == null ? i : JSON.stringify(i);
  }
  return i;
}, fromAttribute(i, e) {
  let t = i;
  switch (e) {
    case Boolean:
      t = i !== null;
      break;
    case Number:
      t = i === null ? null : Number(i);
      break;
    case Object:
    case Array:
      try {
        t = JSON.parse(i);
      } catch {
        t = null;
      }
  }
  return t;
} }, we = (i, e) => !xi(i, e), Ve = { attribute: !0, type: String, converter: te, reflect: !1, useDefault: !1, hasChanged: we };
Symbol.metadata ??= /* @__PURE__ */ Symbol("metadata"), oe.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
let k = class extends HTMLElement {
  static addInitializer(e) {
    this._$Ei(), (this.l ??= []).push(e);
  }
  static get observedAttributes() {
    return this.finalize(), this._$Eh && [...this._$Eh.keys()];
  }
  static createProperty(e, t = Ve) {
    if (t.state && (t.attribute = !1), this._$Ei(), this.prototype.hasOwnProperty(e) && ((t = Object.create(t)).wrapped = !0), this.elementProperties.set(e, t), !t.noAccessor) {
      const s = /* @__PURE__ */ Symbol(), n = this.getPropertyDescriptor(e, s, t);
      n !== void 0 && Si(this.prototype, e, n);
    }
  }
  static getPropertyDescriptor(e, t, s) {
    const { get: n, set: o } = Ei(this.prototype, e) ?? { get() {
      return this[t];
    }, set(r) {
      this[t] = r;
    } };
    return { get: n, set(r) {
      const d = n?.call(this);
      o?.call(this, r), this.requestUpdate(e, d, s);
    }, configurable: !0, enumerable: !0 };
  }
  static getPropertyOptions(e) {
    return this.elementProperties.get(e) ?? Ve;
  }
  static _$Ei() {
    if (this.hasOwnProperty(F("elementProperties"))) return;
    const e = Ci(this);
    e.finalize(), e.l !== void 0 && (this.l = [...e.l]), this.elementProperties = new Map(e.elementProperties);
  }
  static finalize() {
    if (this.hasOwnProperty(F("finalized"))) return;
    if (this.finalized = !0, this._$Ei(), this.hasOwnProperty(F("properties"))) {
      const t = this.properties, s = [...Ti(t), ...Oi(t)];
      for (const n of s) this.createProperty(n, t[n]);
    }
    const e = this[Symbol.metadata];
    if (e !== null) {
      const t = litPropertyMetadata.get(e);
      if (t !== void 0) for (const [s, n] of t) this.elementProperties.set(s, n);
    }
    this._$Eh = /* @__PURE__ */ new Map();
    for (const [t, s] of this.elementProperties) {
      const n = this._$Eu(t, s);
      n !== void 0 && this._$Eh.set(n, t);
    }
    this.elementStyles = this.finalizeStyles(this.styles);
  }
  static finalizeStyles(e) {
    const t = [];
    if (Array.isArray(e)) {
      const s = new Set(e.flat(1 / 0).reverse());
      for (const n of s) t.unshift(qe(n));
    } else e !== void 0 && t.push(qe(e));
    return t;
  }
  static _$Eu(e, t) {
    const s = t.attribute;
    return s === !1 ? void 0 : typeof s == "string" ? s : typeof e == "string" ? e.toLowerCase() : void 0;
  }
  constructor() {
    super(), this._$Ep = void 0, this.isUpdatePending = !1, this.hasUpdated = !1, this._$Em = null, this._$Ev();
  }
  _$Ev() {
    this._$ES = new Promise((e) => this.enableUpdating = e), this._$AL = /* @__PURE__ */ new Map(), this._$E_(), this.requestUpdate(), this.constructor.l?.forEach((e) => e(this));
  }
  addController(e) {
    (this._$EO ??= /* @__PURE__ */ new Set()).add(e), this.renderRoot !== void 0 && this.isConnected && e.hostConnected?.();
  }
  removeController(e) {
    this._$EO?.delete(e);
  }
  _$E_() {
    const e = /* @__PURE__ */ new Map(), t = this.constructor.elementProperties;
    for (const s of t.keys()) this.hasOwnProperty(s) && (e.set(s, this[s]), delete this[s]);
    e.size > 0 && (this._$Ep = e);
  }
  createRenderRoot() {
    const e = this.shadowRoot ?? this.attachShadow(this.constructor.shadowRootOptions);
    return Ai(e, this.constructor.elementStyles), e;
  }
  connectedCallback() {
    this.renderRoot ??= this.createRenderRoot(), this.enableUpdating(!0), this._$EO?.forEach((e) => e.hostConnected?.());
  }
  enableUpdating(e) {
  }
  disconnectedCallback() {
    this._$EO?.forEach((e) => e.hostDisconnected?.());
  }
  attributeChangedCallback(e, t, s) {
    this._$AK(e, s);
  }
  _$ET(e, t) {
    const s = this.constructor.elementProperties.get(e), n = this.constructor._$Eu(e, s);
    if (n !== void 0 && s.reflect === !0) {
      const o = (s.converter?.toAttribute !== void 0 ? s.converter : te).toAttribute(t, s.type);
      this._$Em = e, o == null ? this.removeAttribute(n) : this.setAttribute(n, o), this._$Em = null;
    }
  }
  _$AK(e, t) {
    const s = this.constructor, n = s._$Eh.get(e);
    if (n !== void 0 && this._$Em !== n) {
      const o = s.getPropertyOptions(n), r = typeof o.converter == "function" ? { fromAttribute: o.converter } : o.converter?.fromAttribute !== void 0 ? o.converter : te;
      this._$Em = n;
      const d = r.fromAttribute(t, o.type);
      this[n] = d ?? this._$Ej?.get(n) ?? d, this._$Em = null;
    }
  }
  requestUpdate(e, t, s, n = !1, o) {
    if (e !== void 0) {
      const r = this.constructor;
      if (n === !1 && (o = this[e]), s ??= r.getPropertyOptions(e), !((s.hasChanged ?? we)(o, t) || s.useDefault && s.reflect && o === this._$Ej?.get(e) && !this.hasAttribute(r._$Eu(e, s)))) return;
      this.C(e, t, s);
    }
    this.isUpdatePending === !1 && (this._$ES = this._$EP());
  }
  C(e, t, { useDefault: s, reflect: n, wrapped: o }, r) {
    s && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(e) && (this._$Ej.set(e, r ?? t ?? this[e]), o !== !0 || r !== void 0) || (this._$AL.has(e) || (this.hasUpdated || s || (t = void 0), this._$AL.set(e, t)), n === !0 && this._$Em !== e && (this._$Eq ??= /* @__PURE__ */ new Set()).add(e));
  }
  async _$EP() {
    this.isUpdatePending = !0;
    try {
      await this._$ES;
    } catch (t) {
      Promise.reject(t);
    }
    const e = this.scheduleUpdate();
    return e != null && await e, !this.isUpdatePending;
  }
  scheduleUpdate() {
    return this.performUpdate();
  }
  performUpdate() {
    if (!this.isUpdatePending) return;
    if (!this.hasUpdated) {
      if (this.renderRoot ??= this.createRenderRoot(), this._$Ep) {
        for (const [n, o] of this._$Ep) this[n] = o;
        this._$Ep = void 0;
      }
      const s = this.constructor.elementProperties;
      if (s.size > 0) for (const [n, o] of s) {
        const { wrapped: r } = o, d = this[n];
        r !== !0 || this._$AL.has(n) || d === void 0 || this.C(n, void 0, o, d);
      }
    }
    let e = !1;
    const t = this._$AL;
    try {
      e = this.shouldUpdate(t), e ? (this.willUpdate(t), this._$EO?.forEach((s) => s.hostUpdate?.()), this.update(t)) : this._$EM();
    } catch (s) {
      throw e = !1, this._$EM(), s;
    }
    e && this._$AE(t);
  }
  willUpdate(e) {
  }
  _$AE(e) {
    this._$EO?.forEach((t) => t.hostUpdated?.()), this.hasUpdated || (this.hasUpdated = !0, this.firstUpdated(e)), this.updated(e);
  }
  _$EM() {
    this._$AL = /* @__PURE__ */ new Map(), this.isUpdatePending = !1;
  }
  get updateComplete() {
    return this.getUpdateComplete();
  }
  getUpdateComplete() {
    return this._$ES;
  }
  shouldUpdate(e) {
    return !0;
  }
  update(e) {
    this._$Eq &&= this._$Eq.forEach((t) => this._$ET(t, this[t])), this._$EM();
  }
  updated(e) {
  }
  firstUpdated(e) {
  }
};
k.elementStyles = [], k.shadowRootOptions = { mode: "open" }, k[F("elementProperties")] = /* @__PURE__ */ new Map(), k[F("finalized")] = /* @__PURE__ */ new Map(), Ii?.({ ReactiveElement: k }), (oe.reactiveElementVersions ??= []).push("2.1.2");
const Ae = globalThis, ze = (i) => i, ie = Ae.trustedTypes, Be = ie ? ie.createPolicy("lit-html", { createHTML: (i) => i }) : void 0, gt = "$lit$", w = `lit$${Math.random().toFixed(9).slice(2)}$`, _t = "?" + w, Ri = `<${_t}>`, N = document, W = () => N.createComment(""), V = (i) => i === null || typeof i != "object" && typeof i != "function", xe = Array.isArray, Di = (i) => xe(i) || typeof i?.[Symbol.iterator] == "function", ue = `[ 	
\f\r]`, H = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, Ge = /-->/g, Ye = />/g, E = RegExp(`>|${ue}(?:([^\\s"'>=/]+)(${ue}*=${ue}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g"), Ke = /'/g, Xe = /"/g, $t = /^(?:script|style|textarea|title)$/i, ki = (i) => (e, ...t) => ({ _$litType$: i, strings: e, values: t }), f = ki(1), P = /* @__PURE__ */ Symbol.for("lit-noChange"), h = /* @__PURE__ */ Symbol.for("lit-nothing"), Ze = /* @__PURE__ */ new WeakMap(), C = N.createTreeWalker(N, 129);
function vt(i, e) {
  if (!xe(i) || !i.hasOwnProperty("raw")) throw Error("invalid template strings array");
  return Be !== void 0 ? Be.createHTML(e) : e;
}
const Pi = (i, e) => {
  const t = i.length - 1, s = [];
  let n, o = e === 2 ? "<svg>" : e === 3 ? "<math>" : "", r = H;
  for (let d = 0; d < t; d++) {
    const a = i[d];
    let l, c, u = -1, p = 0;
    for (; p < a.length && (r.lastIndex = p, c = r.exec(a), c !== null); ) p = r.lastIndex, r === H ? c[1] === "!--" ? r = Ge : c[1] !== void 0 ? r = Ye : c[2] !== void 0 ? ($t.test(c[2]) && (n = RegExp("</" + c[2], "g")), r = E) : c[3] !== void 0 && (r = E) : r === E ? c[0] === ">" ? (r = n ?? H, u = -1) : c[1] === void 0 ? u = -2 : (u = r.lastIndex - c[2].length, l = c[1], r = c[3] === void 0 ? E : c[3] === '"' ? Xe : Ke) : r === Xe || r === Ke ? r = E : r === Ge || r === Ye ? r = H : (r = E, n = void 0);
    const m = r === E && i[d + 1].startsWith("/>") ? " " : "";
    o += r === H ? a + Ri : u >= 0 ? (s.push(l), a.slice(0, u) + gt + a.slice(u) + w + m) : a + w + (u === -2 ? d : m);
  }
  return [vt(i, o + (i[t] || "<?>") + (e === 2 ? "</svg>" : e === 3 ? "</math>" : "")), s];
};
class z {
  constructor({ strings: e, _$litType$: t }, s) {
    let n;
    this.parts = [];
    let o = 0, r = 0;
    const d = e.length - 1, a = this.parts, [l, c] = Pi(e, t);
    if (this.el = z.createElement(l, s), C.currentNode = this.el.content, t === 2 || t === 3) {
      const u = this.el.content.firstChild;
      u.replaceWith(...u.childNodes);
    }
    for (; (n = C.nextNode()) !== null && a.length < d; ) {
      if (n.nodeType === 1) {
        if (n.hasAttributes()) for (const u of n.getAttributeNames()) if (u.endsWith(gt)) {
          const p = c[r++], m = n.getAttribute(u).split(w), v = /([.?@])?(.*)/.exec(p);
          a.push({ type: 1, index: o, name: v[2], strings: m, ctor: v[1] === "." ? Ui : v[1] === "?" ? Hi : v[1] === "@" ? Li : re }), n.removeAttribute(u);
        } else u.startsWith(w) && (a.push({ type: 6, index: o }), n.removeAttribute(u));
        if ($t.test(n.tagName)) {
          const u = n.textContent.split(w), p = u.length - 1;
          if (p > 0) {
            n.textContent = ie ? ie.emptyScript : "";
            for (let m = 0; m < p; m++) n.append(u[m], W()), C.nextNode(), a.push({ type: 2, index: ++o });
            n.append(u[p], W());
          }
        }
      } else if (n.nodeType === 8) if (n.data === _t) a.push({ type: 2, index: o });
      else {
        let u = -1;
        for (; (u = n.data.indexOf(w, u + 1)) !== -1; ) a.push({ type: 7, index: o }), u += w.length - 1;
      }
      o++;
    }
  }
  static createElement(e, t) {
    const s = N.createElement("template");
    return s.innerHTML = e, s;
  }
}
function M(i, e, t = i, s) {
  if (e === P) return e;
  let n = s !== void 0 ? t._$Co?.[s] : t._$Cl;
  const o = V(e) ? void 0 : e._$litDirective$;
  return n?.constructor !== o && (n?._$AO?.(!1), o === void 0 ? n = void 0 : (n = new o(i), n._$AT(i, t, s)), s !== void 0 ? (t._$Co ??= [])[s] = n : t._$Cl = n), n !== void 0 && (e = M(i, n._$AS(i, e.values), n, s)), e;
}
class Mi {
  constructor(e, t) {
    this._$AV = [], this._$AN = void 0, this._$AD = e, this._$AM = t;
  }
  get parentNode() {
    return this._$AM.parentNode;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  u(e) {
    const { el: { content: t }, parts: s } = this._$AD, n = (e?.creationScope ?? N).importNode(t, !0);
    C.currentNode = n;
    let o = C.nextNode(), r = 0, d = 0, a = s[0];
    for (; a !== void 0; ) {
      if (r === a.index) {
        let l;
        a.type === 2 ? l = new B(o, o.nextSibling, this, e) : a.type === 1 ? l = new a.ctor(o, a.name, a.strings, this, e) : a.type === 6 && (l = new Fi(o, this, e)), this._$AV.push(l), a = s[++d];
      }
      r !== a?.index && (o = C.nextNode(), r++);
    }
    return C.currentNode = N, n;
  }
  p(e) {
    let t = 0;
    for (const s of this._$AV) s !== void 0 && (s.strings !== void 0 ? (s._$AI(e, s, t), t += s.strings.length - 2) : s._$AI(e[t])), t++;
  }
}
class B {
  get _$AU() {
    return this._$AM?._$AU ?? this._$Cv;
  }
  constructor(e, t, s, n) {
    this.type = 2, this._$AH = h, this._$AN = void 0, this._$AA = e, this._$AB = t, this._$AM = s, this.options = n, this._$Cv = n?.isConnected ?? !0;
  }
  get parentNode() {
    let e = this._$AA.parentNode;
    const t = this._$AM;
    return t !== void 0 && e?.nodeType === 11 && (e = t.parentNode), e;
  }
  get startNode() {
    return this._$AA;
  }
  get endNode() {
    return this._$AB;
  }
  _$AI(e, t = this) {
    e = M(this, e, t), V(e) ? e === h || e == null || e === "" ? (this._$AH !== h && this._$AR(), this._$AH = h) : e !== this._$AH && e !== P && this._(e) : e._$litType$ !== void 0 ? this.$(e) : e.nodeType !== void 0 ? this.T(e) : Di(e) ? this.k(e) : this._(e);
  }
  O(e) {
    return this._$AA.parentNode.insertBefore(e, this._$AB);
  }
  T(e) {
    this._$AH !== e && (this._$AR(), this._$AH = this.O(e));
  }
  _(e) {
    this._$AH !== h && V(this._$AH) ? this._$AA.nextSibling.data = e : this.T(N.createTextNode(e)), this._$AH = e;
  }
  $(e) {
    const { values: t, _$litType$: s } = e, n = typeof s == "number" ? this._$AC(e) : (s.el === void 0 && (s.el = z.createElement(vt(s.h, s.h[0]), this.options)), s);
    if (this._$AH?._$AD === n) this._$AH.p(t);
    else {
      const o = new Mi(n, this), r = o.u(this.options);
      o.p(t), this.T(r), this._$AH = o;
    }
  }
  _$AC(e) {
    let t = Ze.get(e.strings);
    return t === void 0 && Ze.set(e.strings, t = new z(e)), t;
  }
  k(e) {
    xe(this._$AH) || (this._$AH = [], this._$AR());
    const t = this._$AH;
    let s, n = 0;
    for (const o of e) n === t.length ? t.push(s = new B(this.O(W()), this.O(W()), this, this.options)) : s = t[n], s._$AI(o), n++;
    n < t.length && (this._$AR(s && s._$AB.nextSibling, n), t.length = n);
  }
  _$AR(e = this._$AA.nextSibling, t) {
    for (this._$AP?.(!1, !0, t); e !== this._$AB; ) {
      const s = ze(e).nextSibling;
      ze(e).remove(), e = s;
    }
  }
  setConnected(e) {
    this._$AM === void 0 && (this._$Cv = e, this._$AP?.(e));
  }
}
class re {
  get tagName() {
    return this.element.tagName;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  constructor(e, t, s, n, o) {
    this.type = 1, this._$AH = h, this._$AN = void 0, this.element = e, this.name = t, this._$AM = n, this.options = o, s.length > 2 || s[0] !== "" || s[1] !== "" ? (this._$AH = Array(s.length - 1).fill(new String()), this.strings = s) : this._$AH = h;
  }
  _$AI(e, t = this, s, n) {
    const o = this.strings;
    let r = !1;
    if (o === void 0) e = M(this, e, t, 0), r = !V(e) || e !== this._$AH && e !== P, r && (this._$AH = e);
    else {
      const d = e;
      let a, l;
      for (e = o[0], a = 0; a < o.length - 1; a++) l = M(this, d[s + a], t, a), l === P && (l = this._$AH[a]), r ||= !V(l) || l !== this._$AH[a], l === h ? e = h : e !== h && (e += (l ?? "") + o[a + 1]), this._$AH[a] = l;
    }
    r && !n && this.j(e);
  }
  j(e) {
    e === h ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, e ?? "");
  }
}
class Ui extends re {
  constructor() {
    super(...arguments), this.type = 3;
  }
  j(e) {
    this.element[this.name] = e === h ? void 0 : e;
  }
}
class Hi extends re {
  constructor() {
    super(...arguments), this.type = 4;
  }
  j(e) {
    this.element.toggleAttribute(this.name, !!e && e !== h);
  }
}
class Li extends re {
  constructor(e, t, s, n, o) {
    super(e, t, s, n, o), this.type = 5;
  }
  _$AI(e, t = this) {
    if ((e = M(this, e, t, 0) ?? h) === P) return;
    const s = this._$AH, n = e === h && s !== h || e.capture !== s.capture || e.once !== s.once || e.passive !== s.passive, o = e !== h && (s === h || n);
    n && this.element.removeEventListener(this.name, this, s), o && this.element.addEventListener(this.name, this, e), this._$AH = e;
  }
  handleEvent(e) {
    typeof this._$AH == "function" ? this._$AH.call(this.options?.host ?? this.element, e) : this._$AH.handleEvent(e);
  }
}
class Fi {
  constructor(e, t, s) {
    this.element = e, this.type = 6, this._$AN = void 0, this._$AM = t, this.options = s;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AI(e) {
    M(this, e);
  }
}
const ji = Ae.litHtmlPolyfillSupport;
ji?.(z, B), (Ae.litHtmlVersions ??= []).push("3.3.3");
const qi = (i, e, t) => {
  const s = t?.renderBefore ?? e;
  let n = s._$litPart$;
  if (n === void 0) {
    const o = t?.renderBefore ?? null;
    s._$litPart$ = n = new B(e.insertBefore(W(), o), o, void 0, t ?? {});
  }
  return n._$AI(i), n;
};
const Se = globalThis;
class j extends k {
  constructor() {
    super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
  }
  createRenderRoot() {
    const e = super.createRenderRoot();
    return this.renderOptions.renderBefore ??= e.firstChild, e;
  }
  update(e) {
    const t = this.render();
    this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(e), this._$Do = qi(t, this.renderRoot, this.renderOptions);
  }
  connectedCallback() {
    super.connectedCallback(), this._$Do?.setConnected(!0);
  }
  disconnectedCallback() {
    super.disconnectedCallback(), this._$Do?.setConnected(!1);
  }
  render() {
    return P;
  }
}
j._$litElement$ = !0, j.finalized = !0, Se.litElementHydrateSupport?.({ LitElement: j });
const Wi = Se.litElementPolyfillSupport;
Wi?.({ LitElement: j });
(Se.litElementVersions ??= []).push("4.2.2");
const Vi = { attribute: !0, type: String, converter: te, reflect: !1, hasChanged: we }, zi = (i = Vi, e, t) => {
  const { kind: s, metadata: n } = t;
  let o = globalThis.litPropertyMetadata.get(n);
  if (o === void 0 && globalThis.litPropertyMetadata.set(n, o = /* @__PURE__ */ new Map()), s === "setter" && ((i = Object.create(i)).wrapped = !0), o.set(t.name, i), s === "accessor") {
    const { name: r } = t;
    return { set(d) {
      const a = e.get.call(this);
      e.set.call(this, d), this.requestUpdate(r, a, i, !0, d);
    }, init(d) {
      return d !== void 0 && this.C(r, void 0, i, d), d;
    } };
  }
  if (s === "setter") {
    const { name: r } = t;
    return function(d) {
      const a = this[r];
      e.call(this, d), this.requestUpdate(r, a, i, !0, d);
    };
  }
  throw Error("Unsupported decorator location: " + s);
};
function Ee(i) {
  return (e, t) => typeof t == "object" ? zi(i, e, t) : ((s, n, o) => {
    const r = n.hasOwnProperty(o);
    return n.constructor.createProperty(o, s), r ? Object.getOwnPropertyDescriptor(n, o) : void 0;
  })(i, e, t);
}
function I(i) {
  return Ee({ ...i, state: !0, attribute: !1 });
}
class yt extends j {
  constructor() {
    super(...arguments), this.narrow = !1;
  }
  /**
   * The last language the catalogue was set to.
   *
   * Kept so the sync is a comparison rather than an assignment on every update:
   * setting the language notifies the catalogue's subscribers, and doing that
   * on every state change would redraw the whole tree for nothing.
   */
  #e;
  /**
   * Keep the catalogue in the language of the interface.
   *
   * Called from `willUpdate`, which runs before the render of every update, so a
   * language change and the render that follows it are one pass.
   */
  syncLanguage() {
    const e = this.hass?.language;
    e === void 0 || e === this.#e || (this.#e = e, ee.setLanguage(e));
  }
  /** Translate a key in the language of the interface. */
  t(e, t) {
    return ee.t(e, t);
  }
  /** The language of the interface, for the `Intl` formatters. */
  get language() {
    return this.hass?.language;
  }
  /** Whether the user asked for a 12-hour clock. */
  get twelveHour() {
    return this.hass?.locale?.time_format === "12";
  }
}
function bt(i, e) {
  customElements.get(i) === void 0 && customElements.define(i, e);
}
function q(i, e, t = 2) {
  return new Intl.NumberFormat(e, {
    minimumFractionDigits: 0,
    maximumFractionDigits: t
  }).format(i);
}
function Je(i, e) {
  return new Intl.NumberFormat(e, {
    style: "unit",
    unit: "second",
    unitDisplay: "short",
    maximumFractionDigits: 0
  }).format(i);
}
function Bi(i, e, t) {
  const s = q(i, e, 1);
  return t === void 0 || t === "" ? s : `${s} ${t}`;
}
function Gi(i, e, t) {
  const s = new Date(i);
  return Number.isNaN(s.getTime()) ? X() : new Intl.DateTimeFormat(e, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: t
  }).format(s);
}
function X() {
  return "—";
}
var Yi = Object.defineProperty, Ki = (i, e, t, s) => {
  for (var n = void 0, o = i.length - 1, r; o >= 0; o--)
    (r = i[o]) && (n = r(e, t, n) || n);
  return n && Yi(e, t, n), n;
};
const Xi = 5;
class wt extends yt {
  constructor() {
    super(...arguments), this.thermostatId = "";
  }
  willUpdate() {
    this.syncLanguage();
  }
  render() {
    const e = this.entries();
    return f`
            <ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("widget.title")}</h3>
                    ${e.length === 0 ? f`<p class="empty">${this.t("widget.empty")}</p>` : this.table(e)}
                    ${this.hiddenCount(e)}
                </div>
            </ha-card>
        `;
  }
  /** The recorded decisions of this thermostat, most recent first. */
  entries() {
    const e = this.climateEntityId();
    if (e === void 0)
      return [];
    const t = this.hass?.states[e]?.attributes[me];
    if (!Array.isArray(t))
      return [];
    const s = [];
    for (const n of t) {
      const o = Zi(n);
      o !== void 0 && s.push(o);
    }
    return [...s].reverse().slice(0, Xi);
  }
  /** How many entries the trace holds beyond the ones shown. */
  hiddenCount(e) {
    const t = this.totalEntries();
    return t <= e.length ? h : f`<p class="more">
            ${this.t("widget.more", { count: t - e.length })}
        </p>`;
  }
  /** How many entries the trace holds in total. */
  totalEntries() {
    const e = this.climateEntityId();
    if (e === void 0)
      return 0;
    const t = this.hass?.states[e]?.attributes[me];
    return Array.isArray(t) ? t.length : 0;
  }
  /**
   * The climate entity of the thermostat.
   *
   * The widget receives the thermostat's identifier, which is the climate
   * entity of a thermostat over a climate, so no registry lookup is needed: a
   * lookup would fail in a test and buy nothing in the browser.
   */
  climateEntityId() {
    return this.thermostatId === "" ? void 0 : this.thermostatId;
  }
  /** The table of the decisions shown. */
  table(e) {
    return f`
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
                    ${e.map(
      (t) => f`
                            <tr>
                                <td>
                                    ${Gi(t.at, this.language, this.twelveHour)}
                                </td>
                                <td>${t.equipment === "" ? X() : t.equipment}</td>
                                <td>${this.valueText(t.value)}</td>
                                <td>
                                    <span
                                        class="verdict"
                                        data-verdict=${t.verdict}
                                        title=${t.reason}
                                    >
                                        ${this.verdictText(t.verdict)}
                                    </span>
                                </td>
                            </tr>
                        `
    )}
                </tbody>
            </table>
        `;
  }
  /** A reported value, or the placeholder when the integration recorded none. */
  valueText(e) {
    return e == null ? X() : typeof e == "number" ? new Intl.NumberFormat(this.language, {
      maximumFractionDigits: 2
    }).format(e) : typeof e == "string" ? e : X();
  }
  /**
   * The label of a verdict.
   *
   * A verdict outside the vocabulary this bundle knows is shown as its raw
   * code: hiding the row would claim the policy decided nothing, which is worse
   * than showing a code the catalogue has not caught up with.
   */
  verdictText(e) {
    return mi(e) ? this.t(`verdict.${e}`) : e;
  }
}
Ki([
  Ee({ type: String, attribute: "thermostat-id" })
], wt.prototype, "thermostatId");
bt("vtherm-follow-device-changes-widget", wt);
function Zi(i) {
  if (typeof i != "object" || i === null)
    return;
  const e = i, t = e.at, s = e.verdict;
  if (!(typeof t != "string" || typeof s != "string"))
    return {
      at: t,
      equipment: typeof e.equipment == "string" ? e.equipment : "",
      value: e.value,
      verdict: s,
      reason: typeof e.reason == "string" ? e.reason : ""
    };
}
const Ji = "timeout";
function Qi() {
  return { code: Ji };
}
async function At(i) {
  let e;
  const t = new Promise((s, n) => {
    e = setTimeout(() => n(Qi()), gi);
  });
  try {
    return await Promise.race([i, t]);
  } finally {
    e !== void 0 && clearTimeout(e);
  }
}
function xt(i) {
  return i === void 0 ? {} : { [ct]: i };
}
async function es(i, e) {
  const t = await At(
    i.callWS({
      type: ni,
      ...xt(e)
    })
  );
  return St(t);
}
async function ts(i, e, t) {
  const s = await At(
    i.callWS({
      type: oi,
      ...xt(e),
      [dt]: t
    })
  ), n = St(s), o = s[li], r = os(s[di]);
  return o === !0 ? { ...n, saved: !0, errors: {} } : { ...n, saved: !1, errors: r };
}
function Qe(i) {
  if (typeof i != "object" || i === null)
    return;
  const e = i.code;
  if (typeof e == "string" && e !== "")
    return e;
  const t = i.data;
  if (typeof t == "object" && t !== null) {
    const s = t.code;
    if (typeof s == "string" && s !== "")
      return s;
  }
}
function St(i) {
  return {
    thermostat: et(i[ct]),
    scope: ns(i[ri]),
    entryId: et(i[ai]),
    values: Et(i[dt]),
    fields: is(i[ci])
  };
}
function is(i) {
  if (!Array.isArray(i))
    return [];
  const e = [];
  for (const t of i) {
    if (typeof t != "object" || t === null)
      continue;
    const s = t, n = s.key, o = s.kind;
    typeof n != "string" || typeof o != "string" || e.push({
      key: n,
      kind: o,
      ...ss(s)
    });
  }
  return e;
}
function ss(i) {
  const e = {}, t = he(i.min);
  t !== void 0 && (e.min = t);
  const s = he(i.max);
  s !== void 0 && (e.max = s);
  const n = he(i.step);
  n !== void 0 && (e.step = n);
  const o = rs(i.unit);
  return o !== void 0 && (e.unit = o), e;
}
function ns(i) {
  return pt(i) ? i : J;
}
function Et(i) {
  return typeof i != "object" || i === null || Array.isArray(i) ? {} : i;
}
function os(i) {
  const e = Et(i), t = {};
  for (const [s, n] of Object.entries(e))
    typeof n == "string" && (t[s] = n);
  return t;
}
function et(i) {
  return typeof i == "string" ? i : null;
}
function rs(i) {
  return typeof i == "string" ? i : void 0;
}
function he(i) {
  return typeof i == "number" && Number.isFinite(i) ? i : void 0;
}
function as(i) {
  if (i.kind === hi)
    return { type: "boolean", key: i.key, required: !0 };
  if (i.kind === ui) {
    const e = { type: "integer", key: i.key, required: !0 };
    return i.min !== void 0 && (e.min = i.min), i.max !== void 0 && (e.max = i.max), i.step !== void 0 && (e.step = i.step), i.unit !== void 0 && (e.unit = i.unit), e;
  }
  return { type: "text", key: i.key, required: !0 };
}
function cs(i) {
  return Xt(as(i));
}
const L = 2 * _e, se = 30, ds = 50, ls = 60, Tt = [
  { atSec: 0, value: g },
  { atSec: 3, value: g + $i },
  { atSec: 8, value: g + _e },
  { atSec: 11, value: g + _e },
  { atSec: 15, value: g + L },
  { atSec: 19, value: g + L + 1 },
  { atSec: 23, value: g + L + 2 },
  { atSec: 32, value: g + L + 3 },
  // A late report, beyond the built-in window: it is what lets a wider window
  // visibly capture one more event than a narrow one, rather than the band
  // merely changing width while every report keeps its verdict.
  { atSec: 41, value: g + L + 4 }
], $e = 3, us = 1, hs = 7, fs = {
  [lt]: { min: 1, max: ls },
  [ve]: { min: 0, max: 120 },
  [ut]: { min: 0, max: 20 },
  [ne]: { min: 0, max: 5 }
};
function ps(i) {
  const e = [], t = (n, o) => {
    const r = vs(i[n]), d = fs[n];
    return r === void 0 ? (e.push({
      key: n,
      reason: tt(i[n]) ? "missing" : "out_of_bounds",
      shown: o,
      raw: i[n]
    }), o) : d === void 0 ? r : r < d.min ? (e.push({
      key: n,
      reason: "out_of_bounds",
      shown: d.min,
      raw: r
    }), d.min) : r > d.max ? (e.push({
      key: n,
      reason: "out_of_bounds",
      shown: d.max,
      raw: r
    }), d.max) : r;
  }, s = (n, o) => {
    const r = i[n];
    return typeof r == "boolean" ? r : (e.push({
      key: n,
      reason: tt(r) ? "missing" : "out_of_bounds",
      shown: o,
      raw: r
    }), o);
  };
  return {
    values: {
      candidateDelaySec: t(lt, 5),
      offSettleDelaySec: t(ve, 15),
      maxInducedCommands: t(ut, 3),
      ambiguityStepRatio: t(ne, 1),
      restartOnDuplicate: s(ht, !1)
    },
    examples: e
  };
}
function ms(i) {
  const { values: e, examples: t } = ps(i);
  return { values: e, scenario: gs(e), examples: t };
}
function gs(i) {
  const e = ys(i.restartOnDuplicate), t = [], s = [];
  let n = 0;
  for (const [d, a] of Tt.entries()) {
    let l, c = null;
    a.value === g ? l = "echo" : i.ambiguityStepRatio > 0 && Math.abs(a.value - g) <= i.ambiguityStepRatio * _i ? l = "ambiguous" : $s(a.atSec, i.offSettleDelaySec) ? l = "settling" : !e.has(d) && d === $e ? (l = i.restartOnDuplicate ? "applied" : "ignored", i.restartOnDuplicate || (c = ht)) : n >= i.maxInducedCommands ? l = "budget_exhausted" : e.has(d) ? (l = "applied", n += 1, s.push(_s(a, i.candidateDelaySec, d))) : l = "applied", d === us && i.ambiguityStepRatio === 0 && (c = ne), d === hs && i.offSettleDelaySec === 0 && (c = ve), t.push({
      atSec: a.atSec,
      value: a.value,
      verdict: l,
      neutralizedBy: c
    });
  }
  const o = s.at(-1), r = Math.max(
    ds,
    (o?.atSec ?? 0) + 4,
    se + i.offSettleDelaySec + 4
  );
  return {
    reports: t,
    commands: s.sort((d, a) => d.atSec - a.atSec),
    off: { atSec: se, windowSec: i.offSettleDelaySec },
    spanSec: r
  };
}
function _s(i, e, t) {
  return {
    key: t,
    atSec: i.atSec + e,
    fromSec: i.atSec,
    // One unit per sent command: a command that is not sent consumes nothing,
    // which is what makes a zero budget draw no marker at all.
    budget: 1,
    // The interval the debounce opens, compared with the hold limit of the
    // thermostat: a longer delay would let a timed-preset expiration resume
    // before the decision lands.
    exceedsHoldLimit: e > Q
  };
}
function $s(i, e) {
  return e <= 0 ? !1 : i >= se && i <= se + e;
}
function tt(i) {
  return i == null || i === "";
}
function vs(i) {
  if (typeof i == "number")
    return Number.isFinite(i) ? i : void 0;
  if (typeof i == "string" && i.trim() !== "") {
    const e = Number(i);
    return Number.isFinite(e) ? e : void 0;
  }
}
function ys(i) {
  const e = /* @__PURE__ */ new Set();
  for (const [t] of Tt.entries()) {
    if (t === $e) {
      i && e.add(t);
      continue;
    }
    t === $e - 1 && i || e.add(t);
  }
  return e;
}
const fe = 360, it = 140, G = 8, st = 8, R = 44, T = 92, b = 7, Y = 8, bs = 124, D = 112, ws = 6;
function As(i) {
  const { scenario: e, language: t, unit: s, examples: n, t: o } = i, r = fe - G - st, d = Math.max(e.spanSec, 1), a = (c) => G + Math.min(Math.max(c, 0), d) / d * r, l = xs(d);
  return f`
        <svg
            class="diagram"
            viewBox="0 0 ${fe} ${it}"
            role="img"
            aria-label=${o("scenario.title")}
            preserveAspectRatio="xMidYMid meet"
        >
            ${e.off.windowSec > 0 ? f`
                          <rect
                              class="d-area-warn"
                              x=${a(e.off.atSec)}
                              y=${Y}
                              width=${Math.max(a(e.off.atSec + e.off.windowSec) - a(e.off.atSec), 0)}
                              height=${bs - Y}
                          />
                          <text
                              class="d-text d-text-small"
                              x=${a(e.off.atSec) + 2}
                              y=${Y + 9}
                          >
                              ${o("scenario.window", {
    delay: Je(e.off.windowSec, t)
  })}
                          </text>
                      ` : h}

            <line
                class="d-axis"
                x1=${G}
                y1=${D}
                x2=${fe - st}
                y2=${D}
            />
            ${l.map(
    (c) => f`
                    <line
                        class="d-grid"
                        x1=${a(c)}
                        y1=${D - 3}
                        x2=${a(c)}
                        y2=${D + 3}
                    />
                    <text class="d-text d-text-small" x=${a(c)} y=${D + 14}>
                        ${Je(c, t)}
                    </text>
                `
  )}

            <line
                class="d-limit"
                x1=${a(e.off.atSec)}
                y1=${Y}
                x2=${a(e.off.atSec)}
                y2=${D}
            />

            ${e.reports.map((c) => {
    const u = a(c.atSec), p = c.neutralizedBy !== null;
    return f`
                    <g
                        class=${p ? "d-mark d-recessive" : "d-mark"}
                        data-verdict=${c.verdict}
                    >
                        <line
                            class="d-mark"
                            x1=${u}
                            y1=${R}
                            x2=${u}
                            y2=${R - b}
                        />
                        <path class="d-mark" d="M ${u} ${R - b} l -3 5 l 6 0 z" />
                        <text class="d-text d-text-small" x=${u + 2} y=${R - b - 3}>
                            ${o(`verdict.${c.verdict}`)}
                        </text>
                        <text
                            class="d-text d-text-small"
                            x=${u + 2}
                            y=${R - b - 12}
                        >
                            ${Bi(c.value, t, s)}
                        </text>
                        ${p ? f`
                                      <text
                                          class="d-text d-text-small d-recessive"
                                          x=${u + 2}
                                          y=${R + 9}
                                      >
                                          ${o("scenario.disabled_by", {
      field: o(
        `field.${c.neutralizedBy}`
      )
    })}
                                      </text>
                                  ` : h}
                    </g>
                `;
  })}
            ${e.commands.map((c) => {
    const u = a(c.atSec);
    return f`
                    <g class="d-mark" data-command=${c.key}>
                        <line
                            class="d-mark"
                            x1=${u}
                            y1=${T}
                            x2=${u}
                            y2=${T + b}
                        />
                        <path class="d-mark" d="M ${u} ${T + b} l -3 -5 l 6 0 z" />
                        <line
                            class="d-area-ctx"
                            x1=${a(c.fromSec)}
                            y1=${T - 8}
                            x2=${u}
                            y2=${T - 8}
                        />
                        <text
                            class="d-text d-text-small"
                            x=${u + 2}
                            y=${T + b + 10}
                        >
                            ${o("scenario.budget", { count: q(c.budget, t, 0) })}
                        </text>
                        ${c.exceedsHoldLimit ? f`
                                      <text
                                          class="d-text d-text-small d-example"
                                          x=${u + 2}
                                          y=${T + b + 20}
                                      >
                                          ${o("scenario.hold_limit", {
      limit: q(Q, t, 0)
    })}
                                      </text>
                                  ` : h}
                    </g>
                `;
  })}

            <text class="d-text d-text-small" x=${G} y=${it - 2}>
                ${o("scenario.axis_time")}
            </text>
        </svg>

        ${n.length > 0 ? f`
                      <ul class="examples d-example">
                          ${n.map(
    (c) => f`
                                  <li class="example">
                                      ${c.reason === "missing" ? o("scenario.example_missing", {
      field: o(
        `field.${c.key}`
      )
    }) : o("scenario.example_of_bounds", {
      field: o(
        `field.${c.key}`
      ),
      value: q(
        typeof c.shown == "number" ? c.shown : c.shown ? 1 : 0,
        t,
        Ss(c.key)
      )
    })}
                                  </li>
                              `
  )}
                      </ul>
                  ` : h}
    `;
}
function xs(i) {
  const e = i / ws, s = [1, 2, 5, 10, 15, 30, 60, 120].find((o) => o >= e) ?? 120, n = [];
  for (let o = 0; o <= i; o += s)
    n.push(o);
  return n;
}
function Ss(i) {
  return i === ne ? 1 : 0;
}
var Es = Object.defineProperty, S = (i, e, t, s) => {
  for (var n = void 0, o = i.length - 1, r; o >= 0; o--)
    (r = i[o]) && (n = r(e, t, n) || n);
  return n && Es(e, t, n), n;
};
const Te = class Te extends yt {
  constructor() {
    super(...arguments), this.thermostatId = "", this.effective = void 0, this.edits = {}, this.fieldErrors = {}, this.saving = !1, this.feedback = void 0, this.loadError = void 0, this.loaded = !1;
  }
  willUpdate(e) {
    super.willUpdate(e), this.syncLanguage(), this.thermostatId !== this.loadedFor && (this.loadedFor = this.thermostatId, this.resetState(), this.load());
  }
  render() {
    if (!this.loaded)
      return f`<ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("contribution.card.title")}</h3>
                    <p class="loading">${this.t("config.loading")}</p>
                </div>
            </ha-card>`;
    if (this.effective === void 0)
      return f`<ha-card>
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
    const e = ms(this.currentValues());
    return f`
            <ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("contribution.card.title")}</h3>
                    <p class="scope">${this.scopeText()}</p>

                    <div class="fields">
                        ${this.effective.fields.map((t) => this.field(t))}
                    </div>

                    <section class="scenario">
                        <h4 class="scenario-title">${this.t("scenario.title")}</h4>
                        ${As({
      scenario: e.scenario,
      language: this.language,
      unit: this.temperatureUnit(),
      examples: e.examples,
      t: (t, s) => this.t(t, s)
    })}
                    </section>

                    ${this.feedbackText()}

                    <div class="card-actions">
                        ${this.dirty ? f`<button class="danger" @click=${this.discard}>${this.t("config.reset_draft")}</button>` : h}
                        <button ?disabled=${!this.dirty || this.saving} @click=${this.discard}>
                            ${this.t("config.discard")}
                        </button>
                        <button
                            class="primary"
                            ?disabled=${!this.dirty || this.saving}
                            @click=${this.save}
                        >
                            ${this.saving ? this.t("config.saving") : this.t("config.save")}
                        </button>
                    </div>
                </div>
            </ha-card>
        `;
  }
  updated() {
    this.setAttribute("data-dirty", this.dirty ? "true" : "false");
  }
  /** The effective values, as the server reported them. */
  currentValues() {
    return { ...this.effective?.values ?? {}, ...this.edits };
  }
  /** The fields the user actually edited, compared with the effective values. */
  get changes() {
    const e = this.effective?.values ?? {}, t = {};
    for (const [s, n] of Object.entries(this.edits))
      n !== e[s] && (t[s] = n);
    return t;
  }
  /** Whether the draft holds something the effective configuration does not. */
  get dirty() {
    return Object.keys(this.changes).length > 0;
  }
  /**
   * Whether the card is the page of the central configuration.
   *
   * The dashboard gives no thermostat identifier to a `general_config`
   * contribution, so an empty one *is* the central mode — there is nothing
   * else it could mean.
   */
  get isCentral() {
    return this.thermostatId === "";
  }
  /** The thermostat to name in a command, or `undefined` for the global entry. */
  get targetThermostat() {
    return this.isCentral ? void 0 : this.thermostatId;
  }
  /** Whether the card is read-only, because nothing owns the values yet. */
  get readOnly() {
    return this.effective?.scope === ft && this.effective.entryId == null;
  }
  /** The text describing where the effective values come from. */
  scopeText() {
    const e = this.isCentral ? ge : J, t = pt(this.effective?.scope) ? this.effective.scope : e;
    return t === J ? this.t("config.scope.dedicated") : t === ge ? this.t("config.scope.global") : this.t("config.scope.defaults");
  }
  /** One field of the grid, drawn from the server's own description. */
  field(e) {
    const t = e.key, s = this.fieldLabel(t), n = this.currentValues()[t], o = this.fieldErrors[t], r = n === void 0 || n === "", d = t === "candidate_delay_sec" && typeof n == "number" && n > Q;
    return f`
            <div
                class="field"
                data-field=${t}
                data-incomplete=${r ? "true" : "false"}
                data-error=${o === void 0 ? "false" : "true"}
            >
                <ha-selector
                    .hass=${this.hass}
                    .selector=${cs(e)}
                    .value=${n}
                    .label=${s}
                    .disabled=${this.readOnly}
                    @value-changed=${(a) => this.onFieldChanged(t, a.detail.value)}
                ></ha-selector>
                <p class="helper">${this.fieldHelper(t)}</p>
                ${o === void 0 ? h : f`<p class="error">${this.errorText(o)}</p>`}
                ${d ? f`<p class="warning">
                              ${this.t("scenario.hold_limit", { limit: q(Q, this.language, 0) })}
                          </p>` : h}
                ${r ? f`<p class="warning">${this.t("config.incomplete")}</p>` : h}
            </div>
        `;
  }
  /** The label of a field, from the catalogue. */
  fieldLabel(e) {
    return this.t(`field.${e}`);
  }
  /** The helper text of a field, from the catalogue. */
  fieldHelper(e) {
    return this.t(`field.${e}.helper`);
  }
  /** The translated text of a server error code. */
  errorText(e) {
    return [
      "unknown_field",
      "invalid_type",
      "out_of_range",
      "invalid_values",
      "no_config_entry",
      "timeout"
    ].includes(e) ? this.t(`error.${e}`) : this.t("error.unknown");
  }
  /** The feedback, rendered as a message above the actions. */
  feedbackText() {
    const e = this.feedback;
    return e === void 0 ? h : f`<p class=${e.kind} role="status">${e.text}</p>`;
  }
  /** The unit of the instance's temperatures, when it is published. */
  temperatureUnit() {
    return this.hass?.config?.unit_system?.temperature;
  }
  /**
   * Record an edit.
   *
   * The field is written into the draft even when it equals the effective
   * value: the diff is taken later, so a value typed back to its original is
   * simply no longer part of the payload.
   */
  onFieldChanged(e, t) {
    if (!this.readOnly) {
      if (this.edits = { ...this.edits, [e]: t }, this.fieldErrors[e] !== void 0) {
        const s = { ...this.fieldErrors };
        delete s[e], this.fieldErrors = s;
      }
      this.feedback = void 0, this.requestUpdate();
    }
  }
  /** Discard every edit, restoring the effective values. */
  discard() {
    this.edits = {}, this.fieldErrors = {}, this.feedback = {
      kind: "info",
      text: this.t("config.discarded")
    }, this.requestUpdate();
  }
  /** Write the changed fields only. */
  async save() {
    const e = this.changes;
    if (!(Object.keys(e).length === 0 || this.saving)) {
      this.saving = !0, this.feedback = void 0;
      try {
        const t = await ts(this.hass, this.targetThermostat, e);
        t.saved ? (this.effective = t, this.edits = {}, this.fieldErrors = {}, this.feedback = { kind: "success", text: this.t("config.saved") }) : (this.effective = t, this.fieldErrors = t.errors, this.feedback = { kind: "error", text: this.t("error.invalid_values") });
      } catch (t) {
        const s = Qe(t);
        this.feedback = {
          kind: "error",
          text: s === void 0 ? this.t("error.unknown") : this.errorText(s)
        };
      } finally {
        this.saving = !1;
      }
    }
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
  async load() {
    this.loaded = !1, this.loadError = void 0;
    try {
      if (this.hass === void 0) {
        this.loadError = this.t("error.unknown");
        return;
      }
      this.effective = await es(this.hass, this.targetThermostat);
    } catch (e) {
      const t = Qe(e);
      this.loadError = t === void 0 ? this.t("error.unknown") : this.errorText(t);
    } finally {
      this.loaded = !0;
    }
  }
  /** Read the configuration again, after a failure. */
  retry() {
    this.hass !== void 0 && this.load();
  }
  /** Drop everything that belongs to the previous thermostat. */
  resetState() {
    this.effective = void 0, this.edits = {}, this.fieldErrors = {}, this.feedback = void 0, this.loadError = void 0, this.saving = !1, this.loaded = !1;
  }
};
Te.styles = Ts();
let $ = Te;
S([
  Ee({ type: String, attribute: "thermostat-id" })
], $.prototype, "thermostatId");
S([
  I()
], $.prototype, "effective");
S([
  I()
], $.prototype, "edits");
S([
  I()
], $.prototype, "fieldErrors");
S([
  I()
], $.prototype, "saving");
S([
  I()
], $.prototype, "feedback");
S([
  I()
], $.prototype, "loadError");
S([
  I()
], $.prototype, "loaded");
function Ts() {
  return wi`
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
        .fields {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 12px 16px;
            /* A cell may not push the grid wider than the card: minmax(0, 1fr)
               lets a long selector shrink instead of clipping its own content. */
            overflow: hidden;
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
        .card-actions .danger {
            margin-right: auto;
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
bt("vtherm-follow-device-changes-card", $);
const Os = "vtherm-follow-device-changes-widget", nt = "vtherm-follow-device-changes-card";
function Ot(i) {
  return i.thermostatType === si;
}
function Cs(i) {
  if (!Ot(i))
    return !1;
  const e = i.hass.states[i.thermostatId];
  return e === void 0 ? !1 : me in e.attributes;
}
function Ds(i) {
  return i.thermostatId;
}
ii();
let ot = !1;
function Ns() {
  ot || (ot = !0, Vt({
    id: O,
    translations: ee,
    contributions: {
      thermostat_widget: [
        {
          id: `${O}.widget`,
          component: Os,
          visible: Cs,
          placement: { last: !0 },
          size: { columns: 2 }
        }
      ],
      thermostat_config: [
        {
          id: `${O}.config`,
          component: nt,
          visible: Ot,
          // The card owns its save bar: the values it writes are the
          // plugin's own entries, and a write carries a scope the
          // dashboard's draft does not know about.
          save_actions: "component",
          group: Me.features,
          title: "contribution.card.title",
          icon: "mdi:thermostat-auto",
          placement: { last: !0 }
        }
      ],
      general_config: [
        {
          id: `${O}.general`,
          component: nt,
          // No `visible`: this page belongs to the installation, not
          // to a thermostat, so there is nothing to check.
          save_actions: "component",
          group: Me.features,
          title: "contribution.card.title",
          icon: "mdi:thermostat-auto",
          placement: { last: !0 }
        }
      ]
    }
  }));
}
Ns();
export {
  nt as CARD_TAG,
  Os as WIDGET_TAG,
  Ns as install,
  Cs as showsWidget,
  Ot as supportsThermostat,
  Ds as thermostatOf
};
