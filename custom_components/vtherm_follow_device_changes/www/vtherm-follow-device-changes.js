const Ne = ["top_tab", "tab_page", "global_page", "global_widget", "general_config", "thermostat_config", "thermostat_widget"], St = [1, 2, 3, "full"], Et = [1, 2, 3];
class Tt extends Error {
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
const Ot = ["top_tab", "tab_page", "global_page", "general_config", "thermostat_config"], Ct = ["tab_page", "global_page", "global_widget", "general_config", "thermostat_config", "thermostat_widget"], ce = ["first", "last", "before", "after", "replace", "remove"], Nt = ["order", "priority", "position", "weight"];
function A(s) {
  return typeof s == "object" && s !== null && !Array.isArray(s);
}
function x(s) {
  return typeof s == "string" && s.trim() !== "";
}
function _(s) {
  return typeof s == "string" ? JSON.stringify(s) : String(s);
}
function Rt(s, e, t) {
  if (!A(s))
    return t.push({ path: e, message: "The placement must be an object with one form: first, last, before, after, replace or remove" }), !1;
  const i = Object.keys(s), n = i.filter((a) => !ce.includes(a));
  for (const a of n)
    t.push({ path: `${e}.${a}`, message: `Unknown placement form '${a}', expected one of ${ce.join(", ")}. A numeric order is not supported` });
  const o = i.filter((a) => ce.includes(a));
  if (o.length !== 1)
    return t.push({ path: e, message: `A placement has exactly one form, found ${o.length === 0 ? "none" : o.join(" and ")}` }), !1;
  const r = o[0], d = s[r];
  return (r === "first" || r === "last") && d !== !0 ? (t.push({ path: `${e}.${r}`, message: `The value of '${r}' must be true, got ${_(d)}` }), !1) : r !== "first" && r !== "last" && !x(d) ? (t.push({ path: `${e}.${r}`, message: `The value of '${r}' must be the identifier of a contribution, got ${_(d)}` }), !1) : n.length === 0;
}
function Re(s, e, t, i) {
  e in s && !x(s[e]) && i.push({ path: `${t}.${e}`, message: `'${e}' must be a non-empty string, got ${_(s[e])}` });
}
function de(s, e, t, i, n) {
  x(s[e]) || i.push({ path: `${t}.${e}`, message: `'${e}' is required: ${n}` });
}
const Z = ["general_config", "thermostat_config"];
function It(s, e, t, i) {
  Z.includes(s) ? e !== "component" && e !== "dashboard" && i.push({ path: t, message: `'save_actions' must be "component" or "dashboard", got ${_(e)}` }) : i.push({ path: t, message: `'save_actions' is only accepted by the contributions of ${Z.join(" and ")}` });
}
function Ie(s, e, t, i, n) {
  Z.includes(s) ? n !== void 0 && i.push({ path: `${t}.${e}`, message: n }) : i.push({ path: `${t}.${e}`, message: `'${e}' is only accepted by the contributions of ${Z.join(" and ")}` });
}
const De = ["global_widget", "thermostat_widget"], Pe = ["columns", "rows"];
function Dt(s, e, t, i) {
  if (!De.includes(s)) {
    i.push({ path: t, message: `'size' is only accepted by the contributions of ${De.join(" and ")}` });
    return;
  }
  if (!A(e)) {
    i.push({ path: t, message: `'size' must be an object with 'columns' and 'rows', got ${_(e)}` });
    return;
  }
  for (const n of Object.keys(e).filter((o) => !Pe.includes(o)))
    i.push({ path: `${t}.${n}`, message: `Unknown key '${n}' of 'size', expected ${Pe.join(" or ")}` });
  "columns" in e && !St.includes(e.columns) && i.push({ path: `${t}.columns`, message: `'columns' must be 1, 2, 3 or "full", got ${_(e.columns)}` }), "rows" in e && !Et.includes(e.rows) && i.push({ path: `${t}.rows`, message: `'rows' must be 1, 2 or 3, got ${_(e.rows)}` });
}
function Pt(s, e, t, i, n) {
  if (!A(t)) {
    n.push({ path: i, message: "A contribution must be an object" });
    return;
  }
  const o = `${s}.`, r = t.id;
  x(r) ? (!r.startsWith(o) || r.length === o.length) && n.push({ path: `${i}.id`, message: `The identifier ${_(r)} must start with the identifier of the plugin and a dot, followed by a name (${o}<name>)` }) : n.push({ path: `${i}.id`, message: "'id' is required and must be a non-empty string" });
  for (const a of Nt)
    a in t && n.push({ path: `${i}.${a}`, message: "A numeric order is not supported, declare the position with 'placement'" });
  let d = !1;
  return "placement" in t && (Rt(t.placement, `${i}.placement`, n), d = A(t.placement) && "remove" in t.placement), "on_missing" in t && t.on_missing !== "last" && t.on_missing !== "skip" && n.push({ path: `${i}.on_missing`, message: `'on_missing' must be "last" or "skip", got ${_(t.on_missing)}` }), "visible" in t && typeof t.visible != "function" && n.push({ path: `${i}.visible`, message: "'visible' must be a function" }), d || (Ot.includes(e) && de(t, "title", i, n, "the key of the title in the translation catalog of the plugin"), Ct.includes(e) && de(t, "component", i, n, "the tag name of the custom element"), e === "tab_page" && de(t, "tab", i, n, "the identifier of the top tab where the entry is shown"), e === "top_tab" && "zone" in t && t.zone !== "start" && t.zone !== "end" && n.push({ path: `${i}.zone`, message: `'zone' must be "start" or "end", got ${_(t.zone)}` }), "save_actions" in t && It(e, t.save_actions, `${i}.save_actions`, n), "status" in t && Ie(e, "status", i, n, typeof t.status == "function" ? void 0 : "'status' must be a function"), "feature" in t && Ie(e, "feature", i, n, x(t.feature) ? void 0 : "'feature' must be a non-empty string: the key of the value that turns the feature on"), "size" in t && Dt(e, t.size, `${i}.size`, n), Re(t, "icon", i, n), Re(t, "group", i, n)), x(r) ? r : void 0;
}
function kt(s) {
  const e = [];
  if (!A(s))
    return [{ path: "definition", message: "The definition must be an object with an 'id' and 'contributions'" }];
  const t = s.id;
  x(t) || e.push({ path: "id", message: "'id' is required and must be a non-empty string" });
  const i = s.translations;
  (!A(i) || !A(i.english)) && e.push({ path: "translations", message: "'translations' is required and must be made with defineTranslations: a plugin needs at least an English catalog" });
  const n = s.contributions;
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
      const c = `contributions.${o}[${l}]`, u = Pt(x(t) ? t : "", o, a, c, e);
      if (u !== void 0) {
        const p = d.get(u);
        p !== void 0 ? e.push({ path: `${c}.id`, message: `The identifier ${_(u)} is already used by contributions.${o}[${p}]` }) : d.set(u, l);
      }
    });
  }
  return e;
}
function Mt(s) {
  const e = kt(s);
  if (e.length > 0)
    throw new Tt(e);
}
class Ut extends Error {
  constructor() {
    super("The Versatile Thermostat dashboard was not found in this page: window.VThermUiPluginRegistry is missing. A plugin module must be loaded by the dashboard."), this.name = "DashboardNotFoundError";
  }
}
const Ht = "VThermUiPluginRegistry";
function Lt() {
  const s = globalThis[Ht];
  if (s === void 0)
    throw new Ut();
  return s;
}
function jt(s) {
  Mt(s), Lt().register(s);
}
function pe(s) {
  return s.trim().toLowerCase().replace(/_/g, "-");
}
function ke(s) {
  const e = pe(s), t = e.split("-")[0] ?? e;
  return [...new Set([e, t, "en"].filter((i) => i !== ""))];
}
function Ft(s) {
  return typeof s == "function";
}
function qt(s) {
  const e = Object.keys(s), t = s.default, i = Object.prototype.toString.call(s) === "[object Module]" && "default" in s, n = e.length === 1 && e[0] === "default" && typeof t == "object" && t !== null && typeof t.other != "string";
  return i || n ? t : s;
}
function Wt(s, e, t) {
  const i = new Intl.PluralRules(e).select(t);
  return s[i] ?? s.other;
}
function zt(s, e = {}) {
  const t = /* @__PURE__ */ new Map([["en", s]]), i = /* @__PURE__ */ new Map();
  for (const [l, c] of Object.entries(e))
    Ft(c) ? i.set(pe(l), c) : t.set(pe(l), c);
  const n = [], o = /* @__PURE__ */ new Set();
  let r = "en";
  const d = (l) => {
    const c = `${l.code}|${l.language}|${l.key}|${l.detail ?? ""}`;
    o.has(c) || (o.add(c), n.push(l));
  }, a = (l, c, u = {}) => {
    const p = ke(l);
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
        typeof y != "number" && d({ code: "missing_param", language: l, key: c, detail: "count" }), ae = Wt(v, m, typeof y == "number" ? y : Number.NaN);
      }
      return ae.replace(/\{(\w+)\}/g, (y, Oe) => {
        const Ce = u[Oe];
        return Ce === void 0 ? (d({ code: "missing_param", language: l, key: c, detail: Oe }), y) : String(Ce);
      });
    }
    return d({ code: "missing_key", language: l, key: c }), c;
  };
  return {
    english: s,
    catalogs: e,
    t: (l, c) => a(r, l, c),
    get language() {
      return r;
    },
    async setLanguage(l) {
      r = l, await Promise.all(ke(l).filter((c) => i.has(c) && !t.has(c)).map(async (c) => {
        try {
          const u = await i.get(c)();
          t.set(c, qt(u));
        } catch (u) {
          i.delete(c), d({ code: "load_failed", language: c, key: "", detail: u instanceof Error ? u.message : String(u) });
        }
      }));
    },
    resolve: a,
    get warnings() {
      return n;
    }
  };
}
const Bt = {
  features: "core:features"
}, Vt = ["sensor", "binary_sensor"];
function Me(s) {
  const e = s.domains ?? [], t = s.device_classes ?? [];
  if (t.length === 0)
    return e.length === 0 ? void 0 : [{ domain: [...e] }];
  const i = s.device_class_domains ?? Vt, n = e.length === 0 ? [...i] : e.filter((r) => i.includes(r)), o = e.filter((r) => !i.includes(r));
  return [
    ...n.length === 0 ? [] : [{ domain: n, device_class: [...t] }],
    ...o.length === 0 ? [] : [{ domain: o }]
  ];
}
function U(s, e) {
  return e === void 0 ? {} : { [s]: e };
}
function Gt(s) {
  switch (s.type) {
    case "boolean":
      return { boolean: {} };
    case "number":
    case "integer":
      return {
        number: {
          ...U("min", s.min),
          ...U("max", s.max),
          step: s.step ?? (s.type === "integer" ? 1 : "any"),
          mode: "box",
          ...U("unit_of_measurement", s.unit)
        }
      };
    case "text":
      return { text: s.multiline === !0 ? { multiline: !0 } : {} };
    case "text_list":
      return { text: { multiple: !0 } };
    case "entity":
      return { entity: { ...U("filter", Me(s)) } };
    case "entity_list":
      return { entity: { multiple: !0, reorder: s.reorder ?? !0, ...U("filter", Me(s)) } };
    case "select":
      return { select: { options: s.options.map((e) => ({ value: e.value, label: e.label })), mode: s.mode ?? "dropdown" } };
    case "duration":
      return { duration: {} };
    case "time":
      return { time: {} };
    case "template":
      return { template: {} };
  }
}
const nt = [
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
], Yt = /* @__PURE__ */ new Set(["ha-progress-button"]), ot = () => nt.filter((s) => !Yt.has(s)), Ue = ["ha-spinner", "ha-circular-progress"], Kt = ["home-assistant", "home-assistant-main", "partial-panel-resolver"];
let He;
function le(s = customElements) {
  const e = [...nt, ...Ue], t = Object.fromEntries(e.map((i) => [i, s.get(i) !== void 0]));
  return { loaded: t["ha-selector"], defined: t, spinner: Ue.find((i) => t[i]) };
}
const Xt = (s) => ot().every((e) => s.defined[e]) && s.spinner !== void 0, Le = (s) => new Promise((e) => setTimeout(e, s));
async function Zt(s) {
  try {
    const e = document.createElement("partial-panel-resolver");
    if (typeof e.getRoutes != "function")
      return;
    await e.getRoutes([{ component_name: "config", url_path: "a" }]).routes?.a?.load?.(), await s.whenDefined("ha-panel-config"), await document.createElement("ha-panel-config").routerOptions?.routes?.automation?.load?.();
  } catch {
  }
}
async function Jt(s, e) {
  const t = le(s);
  if (Xt(t) || !Kt.some((o) => s.get(o) !== void 0))
    return t;
  const i = ot().filter((o) => !t.defined[o]), n = Promise.all(i.map((o) => s.whenDefined(o)));
  return await Promise.race([n, Le(e)]), le(s).loaded || (await Zt(s), await Promise.race([s.whenDefined("ha-selector"), Le(e / 2)])), le(s);
}
function Qt(s = {}) {
  return He ??= Jt(s.registry ?? customElements, s.timeout ?? 1e4), He;
}
const P = "vtherm_follow_device_changes", me = `${P}_trace`, es = "over_climate", ts = `${P}/config/get`, ss = `${P}/config/save`, $e = "thermostat", is = "scope", ns = "entry_id", rt = "values", os = "fields", rs = "errors", as = "saved", cs = "integer", ds = "boolean", at = "candidate_delay_sec", ve = "off_settle_delay_sec", ct = "max_induced_commands", ne = "ambiguity_step_ratio", dt = "restart_candidate_on_duplicate", J = "dedicated", lt = "global", ut = "defaults", ls = [J, lt, ut];
function ht(s) {
  return typeof s == "string" && ls.includes(s);
}
const us = [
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
function hs(s) {
  return typeof s == "string" && us.includes(s);
}
const Q = 30, g = 19, fs = 0.5, ps = 0.4, ge = 2, ms = {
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
  // -- Field labels -------------------------------------------------------
  "field.candidate_delay_sec": "Debounce before adoption",
  "field.off_settle_delay_sec": "Window after an OFF command",
  "field.max_induced_commands": "Maximum induced commands",
  "field.ambiguity_step_ratio": "Ambiguity tolerance",
  "field.restart_candidate_on_duplicate": "Restart the delay on a repeat",
  // -- Field helpers ------------------------------------------------------
  "field.candidate_delay_sec.helper": "How long the policy waits before adopting a setpoint the equipment reported.",
  "field.off_settle_delay_sec.helper": "A setpoint reported within this window after an OFF was sent is ignored.",
  "field.max_induced_commands.helper": "How many commands the policy may send to the thermostat between two user commands.",
  "field.ambiguity_step_ratio.helper": "A report within this many equipment steps of the last sent value is treated as a rounding artefact.",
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
  "error.no_config_entry": "No configuration entry owns the settings of this thermostat."
}, gs = {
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
  "field.candidate_delay_sec": "Délai avant adoption",
  "field.off_settle_delay_sec": "Fenêtre après une commande d'arrêt",
  "field.max_induced_commands": "Nombre maximum de commandes induites",
  "field.ambiguity_step_ratio": "Tolérance d'ambiguïté",
  "field.restart_candidate_on_duplicate": "Relancer le délai sur un doublon",
  "field.candidate_delay_sec.helper": "Combien de temps la politique attend avant d'adopter une consigne rapportée par l'équipement.",
  "field.off_settle_delay_sec.helper": "Une consigne rapportée dans cette fenêtre après l'envoi d'un arrêt est ignorée.",
  "field.max_induced_commands.helper": "Combien de commandes la politique peut envoyer au thermostat entre deux commandes utilisateur.",
  "field.ambiguity_step_ratio.helper": "Un rapport à moins de ce nombre de pas de la dernière valeur envoyée est traité comme un artefact d'arrondi.",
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
  "error.no_config_entry": "Aucune entrée de configuration ne porte les réglages de ce thermostat."
}, ee = zt(ms, { fr: gs });
ee.t;
const K = globalThis, ye = K.ShadowRoot && (K.ShadyCSS === void 0 || K.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, be = /* @__PURE__ */ Symbol(), je = /* @__PURE__ */ new WeakMap();
let ft = class {
  constructor(e, t, i) {
    if (this._$cssResult$ = !0, i !== be) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
    this.cssText = e, this.t = t;
  }
  get styleSheet() {
    let e = this.o;
    const t = this.t;
    if (ye && e === void 0) {
      const i = t !== void 0 && t.length === 1;
      i && (e = je.get(t)), e === void 0 && ((this.o = e = new CSSStyleSheet()).replaceSync(this.cssText), i && je.set(t, e));
    }
    return e;
  }
  toString() {
    return this.cssText;
  }
};
const _s = (s) => new ft(typeof s == "string" ? s : s + "", void 0, be), $s = (s, ...e) => {
  const t = s.length === 1 ? s[0] : e.reduce((i, n, o) => i + ((r) => {
    if (r._$cssResult$ === !0) return r.cssText;
    if (typeof r == "number") return r;
    throw Error("Value passed to 'css' function must be a 'css' function result: " + r + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
  })(n) + s[o + 1], s[0]);
  return new ft(t, s, be);
}, vs = (s, e) => {
  if (ye) s.adoptedStyleSheets = e.map((t) => t instanceof CSSStyleSheet ? t : t.styleSheet);
  else for (const t of e) {
    const i = document.createElement("style"), n = K.litNonce;
    n !== void 0 && i.setAttribute("nonce", n), i.textContent = t.cssText, s.appendChild(i);
  }
}, Fe = ye ? (s) => s : (s) => s instanceof CSSStyleSheet ? ((e) => {
  let t = "";
  for (const i of e.cssRules) t += i.cssText;
  return _s(t);
})(s) : s;
const { is: ys, defineProperty: bs, getOwnPropertyDescriptor: ws, getOwnPropertyNames: As, getOwnPropertySymbols: xs, getPrototypeOf: Ss } = Object, oe = globalThis, qe = oe.trustedTypes, Es = qe ? qe.emptyScript : "", Ts = oe.reactiveElementPolyfillSupport, j = (s, e) => s, te = { toAttribute(s, e) {
  switch (e) {
    case Boolean:
      s = s ? Es : null;
      break;
    case Object:
    case Array:
      s = s == null ? s : JSON.stringify(s);
  }
  return s;
}, fromAttribute(s, e) {
  let t = s;
  switch (e) {
    case Boolean:
      t = s !== null;
      break;
    case Number:
      t = s === null ? null : Number(s);
      break;
    case Object:
    case Array:
      try {
        t = JSON.parse(s);
      } catch {
        t = null;
      }
  }
  return t;
} }, we = (s, e) => !ys(s, e), We = { attribute: !0, type: String, converter: te, reflect: !1, useDefault: !1, hasChanged: we };
Symbol.metadata ??= /* @__PURE__ */ Symbol("metadata"), oe.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
let D = class extends HTMLElement {
  static addInitializer(e) {
    this._$Ei(), (this.l ??= []).push(e);
  }
  static get observedAttributes() {
    return this.finalize(), this._$Eh && [...this._$Eh.keys()];
  }
  static createProperty(e, t = We) {
    if (t.state && (t.attribute = !1), this._$Ei(), this.prototype.hasOwnProperty(e) && ((t = Object.create(t)).wrapped = !0), this.elementProperties.set(e, t), !t.noAccessor) {
      const i = /* @__PURE__ */ Symbol(), n = this.getPropertyDescriptor(e, i, t);
      n !== void 0 && bs(this.prototype, e, n);
    }
  }
  static getPropertyDescriptor(e, t, i) {
    const { get: n, set: o } = ws(this.prototype, e) ?? { get() {
      return this[t];
    }, set(r) {
      this[t] = r;
    } };
    return { get: n, set(r) {
      const d = n?.call(this);
      o?.call(this, r), this.requestUpdate(e, d, i);
    }, configurable: !0, enumerable: !0 };
  }
  static getPropertyOptions(e) {
    return this.elementProperties.get(e) ?? We;
  }
  static _$Ei() {
    if (this.hasOwnProperty(j("elementProperties"))) return;
    const e = Ss(this);
    e.finalize(), e.l !== void 0 && (this.l = [...e.l]), this.elementProperties = new Map(e.elementProperties);
  }
  static finalize() {
    if (this.hasOwnProperty(j("finalized"))) return;
    if (this.finalized = !0, this._$Ei(), this.hasOwnProperty(j("properties"))) {
      const t = this.properties, i = [...As(t), ...xs(t)];
      for (const n of i) this.createProperty(n, t[n]);
    }
    const e = this[Symbol.metadata];
    if (e !== null) {
      const t = litPropertyMetadata.get(e);
      if (t !== void 0) for (const [i, n] of t) this.elementProperties.set(i, n);
    }
    this._$Eh = /* @__PURE__ */ new Map();
    for (const [t, i] of this.elementProperties) {
      const n = this._$Eu(t, i);
      n !== void 0 && this._$Eh.set(n, t);
    }
    this.elementStyles = this.finalizeStyles(this.styles);
  }
  static finalizeStyles(e) {
    const t = [];
    if (Array.isArray(e)) {
      const i = new Set(e.flat(1 / 0).reverse());
      for (const n of i) t.unshift(Fe(n));
    } else e !== void 0 && t.push(Fe(e));
    return t;
  }
  static _$Eu(e, t) {
    const i = t.attribute;
    return i === !1 ? void 0 : typeof i == "string" ? i : typeof e == "string" ? e.toLowerCase() : void 0;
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
    for (const i of t.keys()) this.hasOwnProperty(i) && (e.set(i, this[i]), delete this[i]);
    e.size > 0 && (this._$Ep = e);
  }
  createRenderRoot() {
    const e = this.shadowRoot ?? this.attachShadow(this.constructor.shadowRootOptions);
    return vs(e, this.constructor.elementStyles), e;
  }
  connectedCallback() {
    this.renderRoot ??= this.createRenderRoot(), this.enableUpdating(!0), this._$EO?.forEach((e) => e.hostConnected?.());
  }
  enableUpdating(e) {
  }
  disconnectedCallback() {
    this._$EO?.forEach((e) => e.hostDisconnected?.());
  }
  attributeChangedCallback(e, t, i) {
    this._$AK(e, i);
  }
  _$ET(e, t) {
    const i = this.constructor.elementProperties.get(e), n = this.constructor._$Eu(e, i);
    if (n !== void 0 && i.reflect === !0) {
      const o = (i.converter?.toAttribute !== void 0 ? i.converter : te).toAttribute(t, i.type);
      this._$Em = e, o == null ? this.removeAttribute(n) : this.setAttribute(n, o), this._$Em = null;
    }
  }
  _$AK(e, t) {
    const i = this.constructor, n = i._$Eh.get(e);
    if (n !== void 0 && this._$Em !== n) {
      const o = i.getPropertyOptions(n), r = typeof o.converter == "function" ? { fromAttribute: o.converter } : o.converter?.fromAttribute !== void 0 ? o.converter : te;
      this._$Em = n;
      const d = r.fromAttribute(t, o.type);
      this[n] = d ?? this._$Ej?.get(n) ?? d, this._$Em = null;
    }
  }
  requestUpdate(e, t, i, n = !1, o) {
    if (e !== void 0) {
      const r = this.constructor;
      if (n === !1 && (o = this[e]), i ??= r.getPropertyOptions(e), !((i.hasChanged ?? we)(o, t) || i.useDefault && i.reflect && o === this._$Ej?.get(e) && !this.hasAttribute(r._$Eu(e, i)))) return;
      this.C(e, t, i);
    }
    this.isUpdatePending === !1 && (this._$ES = this._$EP());
  }
  C(e, t, { useDefault: i, reflect: n, wrapped: o }, r) {
    i && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(e) && (this._$Ej.set(e, r ?? t ?? this[e]), o !== !0 || r !== void 0) || (this._$AL.has(e) || (this.hasUpdated || i || (t = void 0), this._$AL.set(e, t)), n === !0 && this._$Em !== e && (this._$Eq ??= /* @__PURE__ */ new Set()).add(e));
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
      const i = this.constructor.elementProperties;
      if (i.size > 0) for (const [n, o] of i) {
        const { wrapped: r } = o, d = this[n];
        r !== !0 || this._$AL.has(n) || d === void 0 || this.C(n, void 0, o, d);
      }
    }
    let e = !1;
    const t = this._$AL;
    try {
      e = this.shouldUpdate(t), e ? (this.willUpdate(t), this._$EO?.forEach((i) => i.hostUpdate?.()), this.update(t)) : this._$EM();
    } catch (i) {
      throw e = !1, this._$EM(), i;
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
D.elementStyles = [], D.shadowRootOptions = { mode: "open" }, D[j("elementProperties")] = /* @__PURE__ */ new Map(), D[j("finalized")] = /* @__PURE__ */ new Map(), Ts?.({ ReactiveElement: D }), (oe.reactiveElementVersions ??= []).push("2.1.2");
const Ae = globalThis, ze = (s) => s, se = Ae.trustedTypes, Be = se ? se.createPolicy("lit-html", { createHTML: (s) => s }) : void 0, pt = "$lit$", w = `lit$${Math.random().toFixed(9).slice(2)}$`, mt = "?" + w, Os = `<${mt}>`, C = document, W = () => C.createComment(""), z = (s) => s === null || typeof s != "object" && typeof s != "function", xe = Array.isArray, Cs = (s) => xe(s) || typeof s?.[Symbol.iterator] == "function", ue = `[ 	
\f\r]`, H = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, Ve = /-->/g, Ge = />/g, E = RegExp(`>|${ue}(?:([^\\s"'>=/]+)(${ue}*=${ue}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g"), Ye = /'/g, Ke = /"/g, gt = /^(?:script|style|textarea|title)$/i, Ns = (s) => (e, ...t) => ({ _$litType$: s, strings: e, values: t }), f = Ns(1), k = /* @__PURE__ */ Symbol.for("lit-noChange"), h = /* @__PURE__ */ Symbol.for("lit-nothing"), Xe = /* @__PURE__ */ new WeakMap(), O = C.createTreeWalker(C, 129);
function _t(s, e) {
  if (!xe(s) || !s.hasOwnProperty("raw")) throw Error("invalid template strings array");
  return Be !== void 0 ? Be.createHTML(e) : e;
}
const Rs = (s, e) => {
  const t = s.length - 1, i = [];
  let n, o = e === 2 ? "<svg>" : e === 3 ? "<math>" : "", r = H;
  for (let d = 0; d < t; d++) {
    const a = s[d];
    let l, c, u = -1, p = 0;
    for (; p < a.length && (r.lastIndex = p, c = r.exec(a), c !== null); ) p = r.lastIndex, r === H ? c[1] === "!--" ? r = Ve : c[1] !== void 0 ? r = Ge : c[2] !== void 0 ? (gt.test(c[2]) && (n = RegExp("</" + c[2], "g")), r = E) : c[3] !== void 0 && (r = E) : r === E ? c[0] === ">" ? (r = n ?? H, u = -1) : c[1] === void 0 ? u = -2 : (u = r.lastIndex - c[2].length, l = c[1], r = c[3] === void 0 ? E : c[3] === '"' ? Ke : Ye) : r === Ke || r === Ye ? r = E : r === Ve || r === Ge ? r = H : (r = E, n = void 0);
    const m = r === E && s[d + 1].startsWith("/>") ? " " : "";
    o += r === H ? a + Os : u >= 0 ? (i.push(l), a.slice(0, u) + pt + a.slice(u) + w + m) : a + w + (u === -2 ? d : m);
  }
  return [_t(s, o + (s[t] || "<?>") + (e === 2 ? "</svg>" : e === 3 ? "</math>" : "")), i];
};
class B {
  constructor({ strings: e, _$litType$: t }, i) {
    let n;
    this.parts = [];
    let o = 0, r = 0;
    const d = e.length - 1, a = this.parts, [l, c] = Rs(e, t);
    if (this.el = B.createElement(l, i), O.currentNode = this.el.content, t === 2 || t === 3) {
      const u = this.el.content.firstChild;
      u.replaceWith(...u.childNodes);
    }
    for (; (n = O.nextNode()) !== null && a.length < d; ) {
      if (n.nodeType === 1) {
        if (n.hasAttributes()) for (const u of n.getAttributeNames()) if (u.endsWith(pt)) {
          const p = c[r++], m = n.getAttribute(u).split(w), v = /([.?@])?(.*)/.exec(p);
          a.push({ type: 1, index: o, name: v[2], strings: m, ctor: v[1] === "." ? Ds : v[1] === "?" ? Ps : v[1] === "@" ? ks : re }), n.removeAttribute(u);
        } else u.startsWith(w) && (a.push({ type: 6, index: o }), n.removeAttribute(u));
        if (gt.test(n.tagName)) {
          const u = n.textContent.split(w), p = u.length - 1;
          if (p > 0) {
            n.textContent = se ? se.emptyScript : "";
            for (let m = 0; m < p; m++) n.append(u[m], W()), O.nextNode(), a.push({ type: 2, index: ++o });
            n.append(u[p], W());
          }
        }
      } else if (n.nodeType === 8) if (n.data === mt) a.push({ type: 2, index: o });
      else {
        let u = -1;
        for (; (u = n.data.indexOf(w, u + 1)) !== -1; ) a.push({ type: 7, index: o }), u += w.length - 1;
      }
      o++;
    }
  }
  static createElement(e, t) {
    const i = C.createElement("template");
    return i.innerHTML = e, i;
  }
}
function M(s, e, t = s, i) {
  if (e === k) return e;
  let n = i !== void 0 ? t._$Co?.[i] : t._$Cl;
  const o = z(e) ? void 0 : e._$litDirective$;
  return n?.constructor !== o && (n?._$AO?.(!1), o === void 0 ? n = void 0 : (n = new o(s), n._$AT(s, t, i)), i !== void 0 ? (t._$Co ??= [])[i] = n : t._$Cl = n), n !== void 0 && (e = M(s, n._$AS(s, e.values), n, i)), e;
}
class Is {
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
    const { el: { content: t }, parts: i } = this._$AD, n = (e?.creationScope ?? C).importNode(t, !0);
    O.currentNode = n;
    let o = O.nextNode(), r = 0, d = 0, a = i[0];
    for (; a !== void 0; ) {
      if (r === a.index) {
        let l;
        a.type === 2 ? l = new V(o, o.nextSibling, this, e) : a.type === 1 ? l = new a.ctor(o, a.name, a.strings, this, e) : a.type === 6 && (l = new Ms(o, this, e)), this._$AV.push(l), a = i[++d];
      }
      r !== a?.index && (o = O.nextNode(), r++);
    }
    return O.currentNode = C, n;
  }
  p(e) {
    let t = 0;
    for (const i of this._$AV) i !== void 0 && (i.strings !== void 0 ? (i._$AI(e, i, t), t += i.strings.length - 2) : i._$AI(e[t])), t++;
  }
}
class V {
  get _$AU() {
    return this._$AM?._$AU ?? this._$Cv;
  }
  constructor(e, t, i, n) {
    this.type = 2, this._$AH = h, this._$AN = void 0, this._$AA = e, this._$AB = t, this._$AM = i, this.options = n, this._$Cv = n?.isConnected ?? !0;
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
    e = M(this, e, t), z(e) ? e === h || e == null || e === "" ? (this._$AH !== h && this._$AR(), this._$AH = h) : e !== this._$AH && e !== k && this._(e) : e._$litType$ !== void 0 ? this.$(e) : e.nodeType !== void 0 ? this.T(e) : Cs(e) ? this.k(e) : this._(e);
  }
  O(e) {
    return this._$AA.parentNode.insertBefore(e, this._$AB);
  }
  T(e) {
    this._$AH !== e && (this._$AR(), this._$AH = this.O(e));
  }
  _(e) {
    this._$AH !== h && z(this._$AH) ? this._$AA.nextSibling.data = e : this.T(C.createTextNode(e)), this._$AH = e;
  }
  $(e) {
    const { values: t, _$litType$: i } = e, n = typeof i == "number" ? this._$AC(e) : (i.el === void 0 && (i.el = B.createElement(_t(i.h, i.h[0]), this.options)), i);
    if (this._$AH?._$AD === n) this._$AH.p(t);
    else {
      const o = new Is(n, this), r = o.u(this.options);
      o.p(t), this.T(r), this._$AH = o;
    }
  }
  _$AC(e) {
    let t = Xe.get(e.strings);
    return t === void 0 && Xe.set(e.strings, t = new B(e)), t;
  }
  k(e) {
    xe(this._$AH) || (this._$AH = [], this._$AR());
    const t = this._$AH;
    let i, n = 0;
    for (const o of e) n === t.length ? t.push(i = new V(this.O(W()), this.O(W()), this, this.options)) : i = t[n], i._$AI(o), n++;
    n < t.length && (this._$AR(i && i._$AB.nextSibling, n), t.length = n);
  }
  _$AR(e = this._$AA.nextSibling, t) {
    for (this._$AP?.(!1, !0, t); e !== this._$AB; ) {
      const i = ze(e).nextSibling;
      ze(e).remove(), e = i;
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
  constructor(e, t, i, n, o) {
    this.type = 1, this._$AH = h, this._$AN = void 0, this.element = e, this.name = t, this._$AM = n, this.options = o, i.length > 2 || i[0] !== "" || i[1] !== "" ? (this._$AH = Array(i.length - 1).fill(new String()), this.strings = i) : this._$AH = h;
  }
  _$AI(e, t = this, i, n) {
    const o = this.strings;
    let r = !1;
    if (o === void 0) e = M(this, e, t, 0), r = !z(e) || e !== this._$AH && e !== k, r && (this._$AH = e);
    else {
      const d = e;
      let a, l;
      for (e = o[0], a = 0; a < o.length - 1; a++) l = M(this, d[i + a], t, a), l === k && (l = this._$AH[a]), r ||= !z(l) || l !== this._$AH[a], l === h ? e = h : e !== h && (e += (l ?? "") + o[a + 1]), this._$AH[a] = l;
    }
    r && !n && this.j(e);
  }
  j(e) {
    e === h ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, e ?? "");
  }
}
class Ds extends re {
  constructor() {
    super(...arguments), this.type = 3;
  }
  j(e) {
    this.element[this.name] = e === h ? void 0 : e;
  }
}
class Ps extends re {
  constructor() {
    super(...arguments), this.type = 4;
  }
  j(e) {
    this.element.toggleAttribute(this.name, !!e && e !== h);
  }
}
class ks extends re {
  constructor(e, t, i, n, o) {
    super(e, t, i, n, o), this.type = 5;
  }
  _$AI(e, t = this) {
    if ((e = M(this, e, t, 0) ?? h) === k) return;
    const i = this._$AH, n = e === h && i !== h || e.capture !== i.capture || e.once !== i.once || e.passive !== i.passive, o = e !== h && (i === h || n);
    n && this.element.removeEventListener(this.name, this, i), o && this.element.addEventListener(this.name, this, e), this._$AH = e;
  }
  handleEvent(e) {
    typeof this._$AH == "function" ? this._$AH.call(this.options?.host ?? this.element, e) : this._$AH.handleEvent(e);
  }
}
class Ms {
  constructor(e, t, i) {
    this.element = e, this.type = 6, this._$AN = void 0, this._$AM = t, this.options = i;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AI(e) {
    M(this, e);
  }
}
const Us = Ae.litHtmlPolyfillSupport;
Us?.(B, V), (Ae.litHtmlVersions ??= []).push("3.3.3");
const Hs = (s, e, t) => {
  const i = t?.renderBefore ?? e;
  let n = i._$litPart$;
  if (n === void 0) {
    const o = t?.renderBefore ?? null;
    i._$litPart$ = n = new V(e.insertBefore(W(), o), o, void 0, t ?? {});
  }
  return n._$AI(s), n;
};
const Se = globalThis;
class F extends D {
  constructor() {
    super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
  }
  createRenderRoot() {
    const e = super.createRenderRoot();
    return this.renderOptions.renderBefore ??= e.firstChild, e;
  }
  update(e) {
    const t = this.render();
    this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(e), this._$Do = Hs(t, this.renderRoot, this.renderOptions);
  }
  connectedCallback() {
    super.connectedCallback(), this._$Do?.setConnected(!0);
  }
  disconnectedCallback() {
    super.disconnectedCallback(), this._$Do?.setConnected(!1);
  }
  render() {
    return k;
  }
}
F._$litElement$ = !0, F.finalized = !0, Se.litElementHydrateSupport?.({ LitElement: F });
const Ls = Se.litElementPolyfillSupport;
Ls?.({ LitElement: F });
(Se.litElementVersions ??= []).push("4.2.2");
const js = { attribute: !0, type: String, converter: te, reflect: !1, hasChanged: we }, Fs = (s = js, e, t) => {
  const { kind: i, metadata: n } = t;
  let o = globalThis.litPropertyMetadata.get(n);
  if (o === void 0 && globalThis.litPropertyMetadata.set(n, o = /* @__PURE__ */ new Map()), i === "setter" && ((s = Object.create(s)).wrapped = !0), o.set(t.name, s), i === "accessor") {
    const { name: r } = t;
    return { set(d) {
      const a = e.get.call(this);
      e.set.call(this, d), this.requestUpdate(r, a, s, !0, d);
    }, init(d) {
      return d !== void 0 && this.C(r, void 0, s, d), d;
    } };
  }
  if (i === "setter") {
    const { name: r } = t;
    return function(d) {
      const a = this[r];
      e.call(this, d), this.requestUpdate(r, a, s, !0, d);
    };
  }
  throw Error("Unsupported decorator location: " + i);
};
function Ee(s) {
  return (e, t) => typeof t == "object" ? Fs(s, e, t) : ((i, n, o) => {
    const r = n.hasOwnProperty(o);
    return n.constructor.createProperty(o, i), r ? Object.getOwnPropertyDescriptor(n, o) : void 0;
  })(s, e, t);
}
function N(s) {
  return Ee({ ...s, state: !0, attribute: !1 });
}
class $t extends F {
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
function vt(s, e) {
  customElements.get(s) === void 0 && customElements.define(s, e);
}
function q(s, e, t = 2) {
  return new Intl.NumberFormat(e, {
    minimumFractionDigits: 0,
    maximumFractionDigits: t
  }).format(s);
}
function Ze(s, e) {
  return new Intl.NumberFormat(e, {
    style: "unit",
    unit: "second",
    unitDisplay: "short",
    maximumFractionDigits: 0
  }).format(s);
}
function qs(s, e, t) {
  const i = q(s, e, 1);
  return t === void 0 || t === "" ? i : `${i} ${t}`;
}
function Ws(s, e, t) {
  const i = new Date(s);
  return Number.isNaN(i.getTime()) ? X() : new Intl.DateTimeFormat(e, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: t
  }).format(i);
}
function X() {
  return "—";
}
var zs = Object.defineProperty, Bs = (s, e, t, i) => {
  for (var n = void 0, o = s.length - 1, r; o >= 0; o--)
    (r = s[o]) && (n = r(e, t, n) || n);
  return n && zs(e, t, n), n;
};
const Vs = 5;
class yt extends $t {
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
    const i = [];
    for (const n of t) {
      const o = Gs(n);
      o !== void 0 && i.push(o);
    }
    return [...i].reverse().slice(0, Vs);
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
                                    ${Ws(t.at, this.language, this.twelveHour)}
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
    return hs(e) ? this.t(`verdict.${e}`) : e;
  }
}
Bs([
  Ee({ type: String, attribute: "thermostat-id" })
], yt.prototype, "thermostatId");
vt("vtherm-follow-device-changes-widget", yt);
function Gs(s) {
  if (typeof s != "object" || s === null)
    return;
  const e = s, t = e.at, i = e.verdict;
  if (!(typeof t != "string" || typeof i != "string"))
    return {
      at: t,
      equipment: typeof e.equipment == "string" ? e.equipment : "",
      value: e.value,
      verdict: i,
      reason: typeof e.reason == "string" ? e.reason : ""
    };
}
async function Ys(s, e) {
  const t = await s.callWS({
    type: ts,
    [$e]: e
  });
  return bt(t);
}
async function Ks(s, e, t) {
  const i = await s.callWS({
    type: ss,
    [$e]: e,
    [rt]: t
  }), n = bt(i), o = i[as], r = Qs(i[rs]);
  return o === !0 ? { ...n, saved: !0, errors: {} } : { ...n, saved: !1, errors: r };
}
function Je(s) {
  if (typeof s != "object" || s === null)
    return;
  const e = s.code;
  if (typeof e == "string" && e !== "")
    return e;
  const t = s.data;
  if (typeof t == "object" && t !== null) {
    const i = t.code;
    if (typeof i == "string" && i !== "")
      return i;
  }
}
function bt(s) {
  return {
    thermostat: Qe(s[$e]),
    scope: Js(s[is]),
    entryId: Qe(s[ns]),
    values: wt(s[rt]),
    fields: Xs(s[os])
  };
}
function Xs(s) {
  if (!Array.isArray(s))
    return [];
  const e = [];
  for (const t of s) {
    if (typeof t != "object" || t === null)
      continue;
    const i = t, n = i.key, o = i.kind;
    typeof n != "string" || typeof o != "string" || e.push({
      key: n,
      kind: o,
      ...Zs(i)
    });
  }
  return e;
}
function Zs(s) {
  const e = {}, t = he(s.min);
  t !== void 0 && (e.min = t);
  const i = he(s.max);
  i !== void 0 && (e.max = i);
  const n = he(s.step);
  n !== void 0 && (e.step = n);
  const o = ei(s.unit);
  return o !== void 0 && (e.unit = o), e;
}
function Js(s) {
  return ht(s) ? s : J;
}
function wt(s) {
  return typeof s != "object" || s === null || Array.isArray(s) ? {} : s;
}
function Qs(s) {
  const e = wt(s), t = {};
  for (const [i, n] of Object.entries(e))
    typeof n == "string" && (t[i] = n);
  return t;
}
function Qe(s) {
  return typeof s == "string" ? s : null;
}
function ei(s) {
  return typeof s == "string" ? s : void 0;
}
function he(s) {
  return typeof s == "number" && Number.isFinite(s) ? s : void 0;
}
function ti(s) {
  if (s.kind === ds)
    return { type: "boolean", key: s.key, required: !0 };
  if (s.kind === cs) {
    const e = { type: "integer", key: s.key, required: !0 };
    return s.min !== void 0 && (e.min = s.min), s.max !== void 0 && (e.max = s.max), s.step !== void 0 && (e.step = s.step), s.unit !== void 0 && (e.unit = s.unit), e;
  }
  return { type: "text", key: s.key, required: !0 };
}
function si(s) {
  return Gt(ti(s));
}
const L = 2 * ge, ie = 30, ii = 50, ni = 60, At = [
  { atSec: 0, value: g },
  { atSec: 3, value: g + ps },
  { atSec: 8, value: g + ge },
  { atSec: 11, value: g + ge },
  { atSec: 15, value: g + L },
  { atSec: 19, value: g + L + 1 },
  { atSec: 23, value: g + L + 2 },
  { atSec: 32, value: g + L + 3 },
  // A late report, beyond the built-in window: it is what lets a wider window
  // visibly capture one more event than a narrow one, rather than the band
  // merely changing width while every report keeps its verdict.
  { atSec: 41, value: g + L + 4 }
], _e = 3, oi = 1, ri = 7, ai = {
  [at]: { min: 1, max: ni },
  [ve]: { min: 0, max: 120 },
  [ct]: { min: 0, max: 20 },
  [ne]: { min: 0, max: 5 }
};
function ci(s) {
  const e = [], t = (n, o) => {
    const r = fi(s[n]), d = ai[n];
    return r === void 0 ? (e.push({
      key: n,
      reason: et(s[n]) ? "missing" : "out_of_bounds",
      shown: o,
      raw: s[n]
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
  }, i = (n, o) => {
    const r = s[n];
    return typeof r == "boolean" ? r : (e.push({
      key: n,
      reason: et(r) ? "missing" : "out_of_bounds",
      shown: o,
      raw: r
    }), o);
  };
  return {
    values: {
      candidateDelaySec: t(at, 5),
      offSettleDelaySec: t(ve, 15),
      maxInducedCommands: t(ct, 3),
      ambiguityStepRatio: t(ne, 1),
      restartOnDuplicate: i(dt, !1)
    },
    examples: e
  };
}
function di(s) {
  const { values: e, examples: t } = ci(s);
  return { values: e, scenario: li(e), examples: t };
}
function li(s) {
  const e = pi(s.restartOnDuplicate), t = [], i = [];
  let n = 0;
  for (const [d, a] of At.entries()) {
    let l, c = null;
    a.value === g ? l = "echo" : s.ambiguityStepRatio > 0 && Math.abs(a.value - g) <= s.ambiguityStepRatio * fs ? l = "ambiguous" : hi(a.atSec, s.offSettleDelaySec) ? l = "settling" : !e.has(d) && d === _e ? (l = s.restartOnDuplicate ? "applied" : "ignored", s.restartOnDuplicate || (c = dt)) : n >= s.maxInducedCommands ? l = "budget_exhausted" : e.has(d) ? (l = "applied", n += 1, i.push(ui(a, s.candidateDelaySec, d))) : l = "applied", d === oi && s.ambiguityStepRatio === 0 && (c = ne), d === ri && s.offSettleDelaySec === 0 && (c = ve), t.push({
      atSec: a.atSec,
      value: a.value,
      verdict: l,
      neutralizedBy: c
    });
  }
  const o = i.at(-1), r = Math.max(
    ii,
    (o?.atSec ?? 0) + 4,
    ie + s.offSettleDelaySec + 4
  );
  return {
    reports: t,
    commands: i.sort((d, a) => d.atSec - a.atSec),
    off: { atSec: ie, windowSec: s.offSettleDelaySec },
    spanSec: r
  };
}
function ui(s, e, t) {
  return {
    key: t,
    atSec: s.atSec + e,
    fromSec: s.atSec,
    // One unit per sent command: a command that is not sent consumes nothing,
    // which is what makes a zero budget draw no marker at all.
    budget: 1,
    // The interval the debounce opens, compared with the hold limit of the
    // thermostat: a longer delay would let a timed-preset expiration resume
    // before the decision lands.
    exceedsHoldLimit: e > Q
  };
}
function hi(s, e) {
  return e <= 0 ? !1 : s >= ie && s <= ie + e;
}
function et(s) {
  return s == null || s === "";
}
function fi(s) {
  if (typeof s == "number")
    return Number.isFinite(s) ? s : void 0;
  if (typeof s == "string" && s.trim() !== "") {
    const e = Number(s);
    return Number.isFinite(e) ? e : void 0;
  }
}
function pi(s) {
  const e = /* @__PURE__ */ new Set();
  for (const [t] of At.entries()) {
    if (t === _e) {
      s && e.add(t);
      continue;
    }
    t === _e - 1 && s || e.add(t);
  }
  return e;
}
const fe = 360, tt = 140, G = 8, st = 8, R = 44, T = 92, b = 7, Y = 8, mi = 124, I = 112, gi = 6;
function _i(s) {
  const { scenario: e, language: t, unit: i, examples: n, t: o } = s, r = fe - G - st, d = Math.max(e.spanSec, 1), a = (c) => G + Math.min(Math.max(c, 0), d) / d * r, l = $i(d);
  return f`
        <svg
            class="diagram"
            viewBox="0 0 ${fe} ${tt}"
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
                              height=${mi - Y}
                          />
                          <text
                              class="d-text d-text-small"
                              x=${a(e.off.atSec) + 2}
                              y=${Y + 9}
                          >
                              ${o("scenario.window", {
    delay: Ze(e.off.windowSec, t)
  })}
                          </text>
                      ` : h}

            <line
                class="d-axis"
                x1=${G}
                y1=${I}
                x2=${fe - st}
                y2=${I}
            />
            ${l.map(
    (c) => f`
                    <line
                        class="d-grid"
                        x1=${a(c)}
                        y1=${I - 3}
                        x2=${a(c)}
                        y2=${I + 3}
                    />
                    <text class="d-text d-text-small" x=${a(c)} y=${I + 14}>
                        ${Ze(c, t)}
                    </text>
                `
  )}

            <line
                class="d-limit"
                x1=${a(e.off.atSec)}
                y1=${Y}
                x2=${a(e.off.atSec)}
                y2=${I}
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
                            ${qs(c.value, t, i)}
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

            <text class="d-text d-text-small" x=${G} y=${tt - 2}>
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
        vi(c.key)
      )
    })}
                                  </li>
                              `
  )}
                      </ul>
                  ` : h}
    `;
}
function $i(s) {
  const e = s / gi, i = [1, 2, 5, 10, 15, 30, 60, 120].find((o) => o >= e) ?? 120, n = [];
  for (let o = 0; o <= s; o += i)
    n.push(o);
  return n;
}
function vi(s) {
  return s === ne ? 1 : 0;
}
var yi = Object.defineProperty, S = (s, e, t, i) => {
  for (var n = void 0, o = s.length - 1, r; o >= 0; o--)
    (r = s[o]) && (n = r(e, t, n) || n);
  return n && yi(e, t, n), n;
};
const Te = class Te extends $t {
  constructor() {
    super(...arguments), this.thermostatId = "", this.effective = void 0, this.draft = {}, this.errors = {}, this.saving = !1, this.feedback = void 0, this.loadError = void 0, this.loaded = !1;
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
                </div>
            </ha-card>`;
    const e = di(this.values());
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
                        ${_i({
      scenario: e.scenario,
      language: this.language,
      unit: this.temperatureUnit(),
      examples: e.examples,
      t: (t, i) => this.t(t, i)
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
  values() {
    return { ...this.effective?.values ?? {}, ...this.draft };
  }
  /** The fields the user actually edited, compared with the effective values. */
  get changes() {
    const e = this.effective?.values ?? {}, t = {};
    for (const [i, n] of Object.entries(this.draft))
      n !== e[i] && (t[i] = n);
    return t;
  }
  /** Whether the draft holds something the effective configuration does not. */
  get dirty() {
    return Object.keys(this.changes).length > 0;
  }
  /** Whether the card is read-only, because nothing owns the values yet. */
  get readOnly() {
    return this.effective?.scope === ut && this.effective.entryId == null;
  }
  /** The text describing where the effective values come from. */
  scopeText() {
    const e = ht(this.effective?.scope) ? this.effective.scope : J;
    return e === J ? this.t("config.scope.dedicated") : e === lt ? this.t("config.scope.global") : this.t("config.scope.defaults");
  }
  /** One field of the grid, drawn from the server's own description. */
  field(e) {
    const t = e.key, i = this.fieldLabel(t), n = this.values()[t], o = this.errors[t], r = n === void 0 || n === "", d = t === "candidate_delay_sec" && typeof n == "number" && n > Q;
    return f`
            <div
                class="field"
                data-field=${t}
                data-incomplete=${r ? "true" : "false"}
                data-error=${o === void 0 ? "false" : "true"}
            >
                <ha-selector
                    .hass=${this.hass}
                    .selector=${si(e)}
                    .value=${n}
                    .label=${i}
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
      "no_config_entry"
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
      if (this.draft = { ...this.draft, [e]: t }, this.errors[e] !== void 0) {
        const i = { ...this.errors };
        delete i[e], this.errors = i;
      }
      this.feedback = void 0, this.requestUpdate();
    }
  }
  /** Discard every edit, restoring the effective values. */
  discard() {
    this.draft = {}, this.errors = {}, this.feedback = {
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
        const t = await Ks(this.hass, this.thermostatId, e);
        t.saved ? (this.effective = t, this.draft = {}, this.errors = {}, this.feedback = { kind: "success", text: this.t("config.saved") }) : (this.effective = t, this.errors = t.errors, this.feedback = { kind: "error", text: this.t("error.invalid_values") });
      } catch (t) {
        const i = Je(t);
        this.feedback = {
          kind: "error",
          text: i === void 0 ? this.t("error.unknown") : this.errorText(i)
        };
      } finally {
        this.saving = !1;
      }
    }
  }
  /** Read the effective configuration. */
  async load() {
    if (this.loaded = !1, this.loadError = void 0, this.thermostatId === "" || this.hass === void 0) {
      this.loaded = !0, this.loadError = this.t("error.unknown");
      return;
    }
    try {
      const e = await Ys(this.hass, this.thermostatId);
      this.effective = e;
    } catch (e) {
      const t = Je(e);
      this.loadError = t === void 0 ? this.t("error.unknown") : this.errorText(t);
    } finally {
      this.loaded = !0;
    }
  }
  /** Drop everything that belongs to the previous thermostat. */
  resetState() {
    this.effective = void 0, this.draft = {}, this.errors = {}, this.feedback = void 0, this.loadError = void 0, this.saving = !1, this.loaded = !1;
  }
};
Te.styles = bi();
let $ = Te;
S([
  Ee({ type: String, attribute: "thermostat-id" })
], $.prototype, "thermostatId");
S([
  N()
], $.prototype, "effective");
S([
  N()
], $.prototype, "draft");
S([
  N()
], $.prototype, "errors");
S([
  N()
], $.prototype, "saving");
S([
  N()
], $.prototype, "feedback");
S([
  N()
], $.prototype, "loadError");
S([
  N()
], $.prototype, "loaded");
function bi() {
  return $s`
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
vt("vtherm-follow-device-changes-card", $);
const wi = "vtherm-follow-device-changes-widget", Ai = "vtherm-follow-device-changes-card";
function xt(s) {
  return s.thermostatType === es;
}
function xi(s) {
  if (!xt(s))
    return !1;
  const e = s.hass.states[s.thermostatId];
  return e === void 0 ? !1 : me in e.attributes;
}
function Oi(s) {
  return s.thermostatId;
}
Qt();
let it = !1;
function Si() {
  it || (it = !0, jt({
    id: P,
    translations: ee,
    contributions: {
      thermostat_widget: [
        {
          id: `${P}.widget`,
          component: wi,
          visible: xi,
          placement: { last: !0 },
          size: { columns: 2 }
        }
      ],
      thermostat_config: [
        {
          id: `${P}.config`,
          component: Ai,
          visible: xt,
          // The card owns its save bar: the values it writes are the
          // plugin's own entries, and a write carries a scope the
          // dashboard's draft does not know about.
          save_actions: "component",
          group: Bt.features,
          title: "contribution.card.title",
          icon: "mdi:thermostat-auto",
          placement: { last: !0 }
        }
      ]
    }
  }));
}
Si();
export {
  Ai as CARD_TAG,
  wi as WIDGET_TAG,
  Si as install,
  xi as showsWidget,
  xt as supportsThermostat,
  Oi as thermostatOf
};
