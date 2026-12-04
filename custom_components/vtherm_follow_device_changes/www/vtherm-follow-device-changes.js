const je = ["top_tab", "tab_page", "global_page", "global_widget", "general_config", "thermostat_config", "thermostat_widget"], Ut = [1, 2, 3, "full"], Ht = [1, 2, 3];
class Lt extends Error {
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
const qt = ["top_tab", "tab_page", "global_page", "general_config", "thermostat_config"], Ft = ["tab_page", "global_page", "global_widget", "general_config", "thermostat_config", "thermostat_widget"], he = ["first", "last", "before", "after", "replace", "remove"], jt = ["order", "priority", "position", "weight"];
function x(i) {
  return typeof i == "object" && i !== null && !Array.isArray(i);
}
function T(i) {
  return typeof i == "string" && i.trim() !== "";
}
function v(i) {
  return typeof i == "string" ? JSON.stringify(i) : String(i);
}
function zt(i, e, t) {
  if (!x(i))
    return t.push({ path: e, message: "The placement must be an object with one form: first, last, before, after, replace or remove" }), !1;
  const s = Object.keys(i), n = s.filter((c) => !he.includes(c));
  for (const c of n)
    t.push({ path: `${e}.${c}`, message: `Unknown placement form '${c}', expected one of ${he.join(", ")}. A numeric order is not supported` });
  const r = s.filter((c) => he.includes(c));
  if (r.length !== 1)
    return t.push({ path: e, message: `A placement has exactly one form, found ${r.length === 0 ? "none" : r.join(" and ")}` }), !1;
  const o = r[0], d = i[o];
  return (o === "first" || o === "last") && d !== !0 ? (t.push({ path: `${e}.${o}`, message: `The value of '${o}' must be true, got ${v(d)}` }), !1) : o !== "first" && o !== "last" && !T(d) ? (t.push({ path: `${e}.${o}`, message: `The value of '${o}' must be the identifier of a contribution, got ${v(d)}` }), !1) : n.length === 0;
}
function ze(i, e, t, s) {
  e in i && !T(i[e]) && s.push({ path: `${t}.${e}`, message: `'${e}' must be a non-empty string, got ${v(i[e])}` });
}
function fe(i, e, t, s, n) {
  T(i[e]) || s.push({ path: `${t}.${e}`, message: `'${e}' is required: ${n}` });
}
const se = ["general_config", "thermostat_config"];
function Vt(i, e, t, s) {
  se.includes(i) ? e !== "component" && e !== "dashboard" && s.push({ path: t, message: `'save_actions' must be "component" or "dashboard", got ${v(e)}` }) : s.push({ path: t, message: `'save_actions' is only accepted by the contributions of ${se.join(" and ")}` });
}
function Ve(i, e, t, s, n) {
  se.includes(i) ? n !== void 0 && s.push({ path: `${t}.${e}`, message: n }) : s.push({ path: `${t}.${e}`, message: `'${e}' is only accepted by the contributions of ${se.join(" and ")}` });
}
const We = ["global_widget", "thermostat_widget"], Be = ["columns", "rows"];
function Wt(i, e, t, s) {
  if (!We.includes(i)) {
    s.push({ path: t, message: `'size' is only accepted by the contributions of ${We.join(" and ")}` });
    return;
  }
  if (!x(e)) {
    s.push({ path: t, message: `'size' must be an object with 'columns' and 'rows', got ${v(e)}` });
    return;
  }
  for (const n of Object.keys(e).filter((r) => !Be.includes(r)))
    s.push({ path: `${t}.${n}`, message: `Unknown key '${n}' of 'size', expected ${Be.join(" or ")}` });
  "columns" in e && !Ut.includes(e.columns) && s.push({ path: `${t}.columns`, message: `'columns' must be 1, 2, 3 or "full", got ${v(e.columns)}` }), "rows" in e && !Ht.includes(e.rows) && s.push({ path: `${t}.rows`, message: `'rows' must be 1, 2 or 3, got ${v(e.rows)}` });
}
function Bt(i, e, t, s, n) {
  if (!x(t)) {
    n.push({ path: s, message: "A contribution must be an object" });
    return;
  }
  const r = `${i}.`, o = t.id;
  T(o) ? (!o.startsWith(r) || o.length === r.length) && n.push({ path: `${s}.id`, message: `The identifier ${v(o)} must start with the identifier of the plugin and a dot, followed by a name (${r}<name>)` }) : n.push({ path: `${s}.id`, message: "'id' is required and must be a non-empty string" });
  for (const c of jt)
    c in t && n.push({ path: `${s}.${c}`, message: "A numeric order is not supported, declare the position with 'placement'" });
  let d = !1;
  return "placement" in t && (zt(t.placement, `${s}.placement`, n), d = x(t.placement) && "remove" in t.placement), "on_missing" in t && t.on_missing !== "last" && t.on_missing !== "skip" && n.push({ path: `${s}.on_missing`, message: `'on_missing' must be "last" or "skip", got ${v(t.on_missing)}` }), "visible" in t && typeof t.visible != "function" && n.push({ path: `${s}.visible`, message: "'visible' must be a function" }), d || (qt.includes(e) && fe(t, "title", s, n, "the key of the title in the translation catalog of the plugin"), Ft.includes(e) && fe(t, "component", s, n, "the tag name of the custom element"), e === "tab_page" && fe(t, "tab", s, n, "the identifier of the top tab where the entry is shown"), e === "top_tab" && "zone" in t && t.zone !== "start" && t.zone !== "end" && n.push({ path: `${s}.zone`, message: `'zone' must be "start" or "end", got ${v(t.zone)}` }), "save_actions" in t && Vt(e, t.save_actions, `${s}.save_actions`, n), "status" in t && Ve(e, "status", s, n, typeof t.status == "function" ? void 0 : "'status' must be a function"), "feature" in t && Ve(e, "feature", s, n, T(t.feature) ? void 0 : "'feature' must be a non-empty string: the key of the value that turns the feature on"), "size" in t && Wt(e, t.size, `${s}.size`, n), ze(t, "icon", s, n), ze(t, "group", s, n)), T(o) ? o : void 0;
}
function Gt(i) {
  const e = [];
  if (!x(i))
    return [{ path: "definition", message: "The definition must be an object with an 'id' and 'contributions'" }];
  const t = i.id;
  T(t) || e.push({ path: "id", message: "'id' is required and must be a non-empty string" });
  const s = i.translations;
  (!x(s) || !x(s.english)) && e.push({ path: "translations", message: "'translations' is required and must be made with defineTranslations: a plugin needs at least an English catalog" });
  const n = i.contributions;
  if (!x(n))
    return e.push({ path: "contributions", message: "'contributions' is required and must be an object with the contributions by hook" }), e;
  for (const [r, o] of Object.entries(n)) {
    if (!je.includes(r)) {
      e.push({ path: `contributions.${r}`, message: `Unknown hook '${r}', expected one of ${je.join(", ")}` });
      continue;
    }
    if (!Array.isArray(o)) {
      e.push({ path: `contributions.${r}`, message: "The contributions of a hook must be a list" });
      continue;
    }
    const d = /* @__PURE__ */ new Map();
    o.forEach((c, l) => {
      const a = `contributions.${r}[${l}]`, u = Bt(T(t) ? t : "", r, c, a, e);
      if (u !== void 0) {
        const f = d.get(u);
        f !== void 0 ? e.push({ path: `${a}.id`, message: `The identifier ${v(u)} is already used by contributions.${r}[${f}]` }) : d.set(u, l);
      }
    });
  }
  return e;
}
function Kt(i) {
  const e = Gt(i);
  if (e.length > 0)
    throw new Lt(e);
}
class Yt extends Error {
  constructor() {
    super("The Versatile Thermostat dashboard was not found in this page: window.VThermUiPluginRegistry is missing. A plugin module must be loaded by the dashboard."), this.name = "DashboardNotFoundError";
  }
}
const Xt = "VThermUiPluginRegistry";
function Zt() {
  const i = globalThis[Xt];
  if (i === void 0)
    throw new Yt();
  return i;
}
function Jt(i) {
  Kt(i), Zt().register(i);
}
function $e(i) {
  return i.trim().toLowerCase().replace(/_/g, "-");
}
function Ge(i) {
  const e = $e(i), t = e.split("-")[0] ?? e;
  return [...new Set([e, t, "en"].filter((s) => s !== ""))];
}
function Qt(i) {
  return typeof i == "function";
}
function ei(i) {
  const e = Object.keys(i), t = i.default, s = Object.prototype.toString.call(i) === "[object Module]" && "default" in i, n = e.length === 1 && e[0] === "default" && typeof t == "object" && t !== null && typeof t.other != "string";
  return s || n ? t : i;
}
function ti(i, e, t) {
  const s = new Intl.PluralRules(e).select(t);
  return i[s] ?? i.other;
}
function ii(i, e = {}) {
  const t = /* @__PURE__ */ new Map([["en", i]]), s = /* @__PURE__ */ new Map();
  for (const [l, a] of Object.entries(e))
    Qt(a) ? s.set($e(l), a) : t.set($e(l), a);
  const n = [], r = /* @__PURE__ */ new Set();
  let o = "en";
  const d = (l) => {
    const a = `${l.code}|${l.language}|${l.key}|${l.detail ?? ""}`;
    r.has(a) || (r.add(a), n.push(l));
  }, c = (l, a, u = {}) => {
    const f = Ge(l);
    for (const m of f) {
      const _ = t.get(m)?.[a];
      if (_ === void 0)
        continue;
      m === "en" && f.some((w) => w !== "en" && t.has(w)) && d({ code: "fallback", language: l, key: a });
      let ue;
      if (typeof _ == "string")
        ue = _;
      else {
        const w = u.count;
        typeof w != "number" && d({ code: "missing_param", language: l, key: a, detail: "count" }), ue = ti(_, m, typeof w == "number" ? w : Number.NaN);
      }
      return ue.replace(/\{(\w+)\}/g, (w, qe) => {
        const Fe = u[qe];
        return Fe === void 0 ? (d({ code: "missing_param", language: l, key: a, detail: qe }), w) : String(Fe);
      });
    }
    return d({ code: "missing_key", language: l, key: a }), a;
  };
  return {
    english: i,
    catalogs: e,
    t: (l, a) => c(o, l, a),
    get language() {
      return o;
    },
    async setLanguage(l) {
      o = l, await Promise.all(Ge(l).filter((a) => s.has(a) && !t.has(a)).map(async (a) => {
        try {
          const u = await s.get(a)();
          t.set(a, ei(u));
        } catch (u) {
          s.delete(a), d({ code: "load_failed", language: a, key: "", detail: u instanceof Error ? u.message : String(u) });
        }
      }));
    },
    resolve: c,
    get warnings() {
      return n;
    }
  };
}
const Ke = {
  features: "core:features"
}, si = "versatile_thermostat", Ye = Object.freeze({ deviceId: void 0, entities: Object.freeze([]), climate: void 0, byKey: Object.freeze({}) });
function _t(i, e) {
  const t = i.devices, s = i.entities;
  if (t === void 0 || s === void 0 || typeof e != "string" || e === "")
    return Ye;
  const n = Object.values(t).find((c) => (c.identifiers ?? []).some((l) => l[0] === si && l[1] === e));
  if (n === void 0)
    return Ye;
  const r = [], o = {};
  let d;
  for (const c of Object.values(s)) {
    if (c.device_id !== n.id)
      continue;
    const l = c.entity_id.slice(0, Math.max(0, c.entity_id.indexOf("."))), a = typeof c.translation_key == "string" && c.translation_key !== "" ? c.translation_key : void 0;
    r.push({ entityId: c.entity_id, domain: l, translationKey: a, platform: c.platform }), a !== void 0 && !(a in o) && (o[a] = c.entity_id), l === "climate" && d === void 0 && (d = c.entity_id);
  }
  return { deviceId: n.id, entities: r, climate: d, byKey: o };
}
const ni = ["sensor", "binary_sensor"];
function Xe(i) {
  const e = i.domains ?? [], t = i.device_classes ?? [];
  if (t.length === 0)
    return e.length === 0 ? void 0 : [{ domain: [...e] }];
  const s = i.device_class_domains ?? ni, n = e.length === 0 ? [...s] : e.filter((o) => s.includes(o)), r = e.filter((o) => !s.includes(o));
  return [
    ...n.length === 0 ? [] : [{ domain: n, device_class: [...t] }],
    ...r.length === 0 ? [] : [{ domain: r }]
  ];
}
function F(i, e) {
  return e === void 0 ? {} : { [i]: e };
}
function ri(i) {
  switch (i.type) {
    case "boolean":
      return { boolean: {} };
    case "number":
    case "integer":
      return {
        number: {
          ...F("min", i.min),
          ...F("max", i.max),
          step: i.step ?? (i.type === "integer" ? 1 : "any"),
          mode: "box",
          ...F("unit_of_measurement", i.unit)
        }
      };
    case "text":
      return { text: i.multiline === !0 ? { multiline: !0 } : {} };
    case "text_list":
      return { text: { multiple: !0 } };
    case "entity":
      return { entity: { ...F("filter", Xe(i)) } };
    case "entity_list":
      return { entity: { multiple: !0, reorder: i.reorder ?? !0, ...F("filter", Xe(i)) } };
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
const yt = [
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
], oi = /* @__PURE__ */ new Set(["ha-progress-button"]), vt = () => yt.filter((i) => !oi.has(i)), Ze = ["ha-spinner", "ha-circular-progress"], ai = ["home-assistant", "home-assistant-main", "partial-panel-resolver"];
let Je;
function pe(i = customElements) {
  const e = [...yt, ...Ze], t = Object.fromEntries(e.map((s) => [s, i.get(s) !== void 0]));
  return { loaded: t["ha-selector"], defined: t, spinner: Ze.find((s) => t[s]) };
}
const ci = (i) => vt().every((e) => i.defined[e]) && i.spinner !== void 0, Qe = (i) => new Promise((e) => setTimeout(e, i));
async function di(i) {
  try {
    const e = document.createElement("partial-panel-resolver");
    if (typeof e.getRoutes != "function")
      return;
    await e.getRoutes([{ component_name: "config", url_path: "a" }]).routes?.a?.load?.(), await i.whenDefined("ha-panel-config"), await document.createElement("ha-panel-config").routerOptions?.routes?.automation?.load?.();
  } catch {
  }
}
async function li(i, e) {
  const t = pe(i);
  if (ci(t) || !ai.some((r) => i.get(r) !== void 0))
    return t;
  const s = vt().filter((r) => !t.defined[r]), n = Promise.all(s.map((r) => i.whenDefined(r)));
  return await Promise.race([n, Qe(e)]), pe(i).loaded || (await di(i), await Promise.race([i.whenDefined("ha-selector"), Qe(e / 2)])), pe(i);
}
function ui(i = {}) {
  return Je ??= li(i.registry ?? customElements, i.timeout ?? 1e4), Je;
}
const E = "vtherm_follow_device_changes", $t = `${E}_trace`, hi = "over_climate", fi = `${E}/config/get`, pi = `${E}/config/save`, mi = `${E}/config/scope`, gi = "target_scope", bt = "applied", Ae = "thermostat", Se = "scope", xe = "entry_id", wt = "values", _i = "fields", yi = "errors", vi = "saved", $i = "integer", At = "boolean", St = "candidate_delay_sec", Ee = "off_settle_delay_sec", xt = "max_induced_commands", ce = "ambiguity_step_ratio", Et = "restart_candidate_on_duplicate", A = "dedicated", P = "global", be = "defaults", bi = [A, P, be];
function Tt(i) {
  return typeof i == "string" && bi.includes(i);
}
const wi = [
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
function Ai(i) {
  return typeof i == "string" && wi.includes(i);
}
const M = 30, Si = 15e3, y = 19, xi = 0.5, Ei = 0.4, we = 2, Ti = {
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
  "field.budget_reset_delay_sec": "Budget reset period",
  "field.ambiguity_step_ratio": "Ambiguity threshold (in steps)",
  "field.restart_candidate_on_duplicate": "Restart the delay on a repeat",
  // -- Field helpers ------------------------------------------------------
  "field.candidate_delay_sec.helper": "How long the policy waits before adopting a setpoint the equipment reported.",
  "field.off_settle_delay_sec.helper": "A setpoint reported within this window after an OFF was sent is ignored.",
  "field.max_induced_commands.helper": "How many followed changes the policy may apply between two user commands. One followed change costs one unit, however many equipments it drives.",
  "field.budget_reset_delay_sec.helper": "How long the budget stays as it is after the last command the policy induced. Once this period elapses without any induced command, the budget is restored. 0 disables the reset.",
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
  "error.timeout": "The integration did not answer in time."
}, Ci = {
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
  "field.budget_reset_delay_sec": "Délai de remise à zéro du budget",
  "field.ambiguity_step_ratio": "Seuil d'ambiguïté (en pas)",
  "field.restart_candidate_on_duplicate": "Relancer le délai sur un doublon",
  "field.candidate_delay_sec.helper": "Combien de temps la politique attend avant d'adopter une consigne rapportée par l'équipement.",
  "field.off_settle_delay_sec.helper": "Une consigne rapportée dans cette fenêtre après l'envoi d'un arrêt est ignorée.",
  "field.max_induced_commands.helper": "Nombre de changements suivis que la politique peut appliquer entre deux commandes utilisateur. Un changement suivi coûte une unité, quel que soit le nombre d'équipements qu'il pilote.",
  "field.budget_reset_delay_sec.helper": "Combien de temps le budget reste en l'état après la dernière commande induite par la politique. Une fois cette période écoulée sans aucune commande induite, le budget est restauré. 0 désactive la remise à zéro.",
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
  "error.no_config_entry": "Aucune entrée de configuration ne porte les réglages de ce thermostat.",
  "error.timeout": "L'intégration n'a pas répondu à temps."
}, ne = ii(Ti, { fr: Ci });
ne.t;
const te = globalThis, Te = te.ShadowRoot && (te.ShadyCSS === void 0 || te.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype, Ce = /* @__PURE__ */ Symbol(), et = /* @__PURE__ */ new WeakMap();
let Ct = class {
  constructor(e, t, s) {
    if (this._$cssResult$ = !0, s !== Ce) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
    this.cssText = e, this.t = t;
  }
  get styleSheet() {
    let e = this.o;
    const t = this.t;
    if (Te && e === void 0) {
      const s = t !== void 0 && t.length === 1;
      s && (e = et.get(t)), e === void 0 && ((this.o = e = new CSSStyleSheet()).replaceSync(this.cssText), s && et.set(t, e));
    }
    return e;
  }
  toString() {
    return this.cssText;
  }
};
const Oi = (i) => new Ct(typeof i == "string" ? i : i + "", void 0, Ce), Oe = (i, ...e) => {
  const t = i.length === 1 ? i[0] : e.reduce((s, n, r) => s + ((o) => {
    if (o._$cssResult$ === !0) return o.cssText;
    if (typeof o == "number") return o;
    throw Error("Value passed to 'css' function must be a 'css' function result: " + o + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
  })(n) + i[r + 1], i[0]);
  return new Ct(t, i, Ce);
}, ki = (i, e) => {
  if (Te) i.adoptedStyleSheets = e.map((t) => t instanceof CSSStyleSheet ? t : t.styleSheet);
  else for (const t of e) {
    const s = document.createElement("style"), n = te.litNonce;
    n !== void 0 && s.setAttribute("nonce", n), s.textContent = t.cssText, i.appendChild(s);
  }
}, tt = Te ? (i) => i : (i) => i instanceof CSSStyleSheet ? ((e) => {
  let t = "";
  for (const s of e.cssRules) t += s.cssText;
  return Oi(t);
})(i) : i;
const { is: Ri, defineProperty: Ni, getOwnPropertyDescriptor: Ii, getOwnPropertyNames: Pi, getOwnPropertySymbols: Di, getPrototypeOf: Mi } = Object, de = globalThis, it = de.trustedTypes, Ui = it ? it.emptyScript : "", Hi = de.reactiveElementPolyfillSupport, W = (i, e) => i, re = { toAttribute(i, e) {
  switch (e) {
    case Boolean:
      i = i ? Ui : null;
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
} }, ke = (i, e) => !Ri(i, e), st = { attribute: !0, type: String, converter: re, reflect: !1, useDefault: !1, hasChanged: ke };
Symbol.metadata ??= /* @__PURE__ */ Symbol("metadata"), de.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
let D = class extends HTMLElement {
  static addInitializer(e) {
    this._$Ei(), (this.l ??= []).push(e);
  }
  static get observedAttributes() {
    return this.finalize(), this._$Eh && [...this._$Eh.keys()];
  }
  static createProperty(e, t = st) {
    if (t.state && (t.attribute = !1), this._$Ei(), this.prototype.hasOwnProperty(e) && ((t = Object.create(t)).wrapped = !0), this.elementProperties.set(e, t), !t.noAccessor) {
      const s = /* @__PURE__ */ Symbol(), n = this.getPropertyDescriptor(e, s, t);
      n !== void 0 && Ni(this.prototype, e, n);
    }
  }
  static getPropertyDescriptor(e, t, s) {
    const { get: n, set: r } = Ii(this.prototype, e) ?? { get() {
      return this[t];
    }, set(o) {
      this[t] = o;
    } };
    return { get: n, set(o) {
      const d = n?.call(this);
      r?.call(this, o), this.requestUpdate(e, d, s);
    }, configurable: !0, enumerable: !0 };
  }
  static getPropertyOptions(e) {
    return this.elementProperties.get(e) ?? st;
  }
  static _$Ei() {
    if (this.hasOwnProperty(W("elementProperties"))) return;
    const e = Mi(this);
    e.finalize(), e.l !== void 0 && (this.l = [...e.l]), this.elementProperties = new Map(e.elementProperties);
  }
  static finalize() {
    if (this.hasOwnProperty(W("finalized"))) return;
    if (this.finalized = !0, this._$Ei(), this.hasOwnProperty(W("properties"))) {
      const t = this.properties, s = [...Pi(t), ...Di(t)];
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
      for (const n of s) t.unshift(tt(n));
    } else e !== void 0 && t.push(tt(e));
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
    return ki(e, this.constructor.elementStyles), e;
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
      const r = (s.converter?.toAttribute !== void 0 ? s.converter : re).toAttribute(t, s.type);
      this._$Em = e, r == null ? this.removeAttribute(n) : this.setAttribute(n, r), this._$Em = null;
    }
  }
  _$AK(e, t) {
    const s = this.constructor, n = s._$Eh.get(e);
    if (n !== void 0 && this._$Em !== n) {
      const r = s.getPropertyOptions(n), o = typeof r.converter == "function" ? { fromAttribute: r.converter } : r.converter?.fromAttribute !== void 0 ? r.converter : re;
      this._$Em = n;
      const d = o.fromAttribute(t, r.type);
      this[n] = d ?? this._$Ej?.get(n) ?? d, this._$Em = null;
    }
  }
  requestUpdate(e, t, s, n = !1, r) {
    if (e !== void 0) {
      const o = this.constructor;
      if (n === !1 && (r = this[e]), s ??= o.getPropertyOptions(e), !((s.hasChanged ?? ke)(r, t) || s.useDefault && s.reflect && r === this._$Ej?.get(e) && !this.hasAttribute(o._$Eu(e, s)))) return;
      this.C(e, t, s);
    }
    this.isUpdatePending === !1 && (this._$ES = this._$EP());
  }
  C(e, t, { useDefault: s, reflect: n, wrapped: r }, o) {
    s && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(e) && (this._$Ej.set(e, o ?? t ?? this[e]), r !== !0 || o !== void 0) || (this._$AL.has(e) || (this.hasUpdated || s || (t = void 0), this._$AL.set(e, t)), n === !0 && this._$Em !== e && (this._$Eq ??= /* @__PURE__ */ new Set()).add(e));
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
        for (const [n, r] of this._$Ep) this[n] = r;
        this._$Ep = void 0;
      }
      const s = this.constructor.elementProperties;
      if (s.size > 0) for (const [n, r] of s) {
        const { wrapped: o } = r, d = this[n];
        o !== !0 || this._$AL.has(n) || d === void 0 || this.C(n, void 0, r, d);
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
D.elementStyles = [], D.shadowRootOptions = { mode: "open" }, D[W("elementProperties")] = /* @__PURE__ */ new Map(), D[W("finalized")] = /* @__PURE__ */ new Map(), Hi?.({ ReactiveElement: D }), (de.reactiveElementVersions ??= []).push("2.1.2");
const Re = globalThis, nt = (i) => i, oe = Re.trustedTypes, rt = oe ? oe.createPolicy("lit-html", { createHTML: (i) => i }) : void 0, Ot = "$lit$", S = `lit$${Math.random().toFixed(9).slice(2)}$`, kt = "?" + S, Li = `<${kt}>`, R = document, G = () => R.createComment(""), K = (i) => i === null || typeof i != "object" && typeof i != "function", Ne = Array.isArray, qi = (i) => Ne(i) || typeof i?.[Symbol.iterator] == "function", me = `[ 	
\f\r]`, j = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g, ot = /-->/g, at = />/g, O = RegExp(`>|${me}(?:([^\\s"'>=/]+)(${me}*=${me}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g"), ct = /'/g, dt = /"/g, Rt = /^(?:script|style|textarea|title)$/i, Nt = (i) => (e, ...t) => ({ _$litType$: i, strings: e, values: t }), p = Nt(1), J = Nt(2), U = /* @__PURE__ */ Symbol.for("lit-noChange"), h = /* @__PURE__ */ Symbol.for("lit-nothing"), lt = /* @__PURE__ */ new WeakMap(), k = R.createTreeWalker(R, 129);
function It(i, e) {
  if (!Ne(i) || !i.hasOwnProperty("raw")) throw Error("invalid template strings array");
  return rt !== void 0 ? rt.createHTML(e) : e;
}
const Fi = (i, e) => {
  const t = i.length - 1, s = [];
  let n, r = e === 2 ? "<svg>" : e === 3 ? "<math>" : "", o = j;
  for (let d = 0; d < t; d++) {
    const c = i[d];
    let l, a, u = -1, f = 0;
    for (; f < c.length && (o.lastIndex = f, a = o.exec(c), a !== null); ) f = o.lastIndex, o === j ? a[1] === "!--" ? o = ot : a[1] !== void 0 ? o = at : a[2] !== void 0 ? (Rt.test(a[2]) && (n = RegExp("</" + a[2], "g")), o = O) : a[3] !== void 0 && (o = O) : o === O ? a[0] === ">" ? (o = n ?? j, u = -1) : a[1] === void 0 ? u = -2 : (u = o.lastIndex - a[2].length, l = a[1], o = a[3] === void 0 ? O : a[3] === '"' ? dt : ct) : o === dt || o === ct ? o = O : o === ot || o === at ? o = j : (o = O, n = void 0);
    const m = o === O && i[d + 1].startsWith("/>") ? " " : "";
    r += o === j ? c + Li : u >= 0 ? (s.push(l), c.slice(0, u) + Ot + c.slice(u) + S + m) : c + S + (u === -2 ? d : m);
  }
  return [It(i, r + (i[t] || "<?>") + (e === 2 ? "</svg>" : e === 3 ? "</math>" : "")), s];
};
class Y {
  constructor({ strings: e, _$litType$: t }, s) {
    let n;
    this.parts = [];
    let r = 0, o = 0;
    const d = e.length - 1, c = this.parts, [l, a] = Fi(e, t);
    if (this.el = Y.createElement(l, s), k.currentNode = this.el.content, t === 2 || t === 3) {
      const u = this.el.content.firstChild;
      u.replaceWith(...u.childNodes);
    }
    for (; (n = k.nextNode()) !== null && c.length < d; ) {
      if (n.nodeType === 1) {
        if (n.hasAttributes()) for (const u of n.getAttributeNames()) if (u.endsWith(Ot)) {
          const f = a[o++], m = n.getAttribute(u).split(S), _ = /([.?@])?(.*)/.exec(f);
          c.push({ type: 1, index: r, name: _[2], strings: m, ctor: _[1] === "." ? zi : _[1] === "?" ? Vi : _[1] === "@" ? Wi : le }), n.removeAttribute(u);
        } else u.startsWith(S) && (c.push({ type: 6, index: r }), n.removeAttribute(u));
        if (Rt.test(n.tagName)) {
          const u = n.textContent.split(S), f = u.length - 1;
          if (f > 0) {
            n.textContent = oe ? oe.emptyScript : "";
            for (let m = 0; m < f; m++) n.append(u[m], G()), k.nextNode(), c.push({ type: 2, index: ++r });
            n.append(u[f], G());
          }
        }
      } else if (n.nodeType === 8) if (n.data === kt) c.push({ type: 2, index: r });
      else {
        let u = -1;
        for (; (u = n.data.indexOf(S, u + 1)) !== -1; ) c.push({ type: 7, index: r }), u += S.length - 1;
      }
      r++;
    }
  }
  static createElement(e, t) {
    const s = R.createElement("template");
    return s.innerHTML = e, s;
  }
}
function H(i, e, t = i, s) {
  if (e === U) return e;
  let n = s !== void 0 ? t._$Co?.[s] : t._$Cl;
  const r = K(e) ? void 0 : e._$litDirective$;
  return n?.constructor !== r && (n?._$AO?.(!1), r === void 0 ? n = void 0 : (n = new r(i), n._$AT(i, t, s)), s !== void 0 ? (t._$Co ??= [])[s] = n : t._$Cl = n), n !== void 0 && (e = H(i, n._$AS(i, e.values), n, s)), e;
}
class ji {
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
    const { el: { content: t }, parts: s } = this._$AD, n = (e?.creationScope ?? R).importNode(t, !0);
    k.currentNode = n;
    let r = k.nextNode(), o = 0, d = 0, c = s[0];
    for (; c !== void 0; ) {
      if (o === c.index) {
        let l;
        c.type === 2 ? l = new X(r, r.nextSibling, this, e) : c.type === 1 ? l = new c.ctor(r, c.name, c.strings, this, e) : c.type === 6 && (l = new Bi(r, this, e)), this._$AV.push(l), c = s[++d];
      }
      o !== c?.index && (r = k.nextNode(), o++);
    }
    return k.currentNode = R, n;
  }
  p(e) {
    let t = 0;
    for (const s of this._$AV) s !== void 0 && (s.strings !== void 0 ? (s._$AI(e, s, t), t += s.strings.length - 2) : s._$AI(e[t])), t++;
  }
}
class X {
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
    e = H(this, e, t), K(e) ? e === h || e == null || e === "" ? (this._$AH !== h && this._$AR(), this._$AH = h) : e !== this._$AH && e !== U && this._(e) : e._$litType$ !== void 0 ? this.$(e) : e.nodeType !== void 0 ? this.T(e) : qi(e) ? this.k(e) : this._(e);
  }
  O(e) {
    return this._$AA.parentNode.insertBefore(e, this._$AB);
  }
  T(e) {
    this._$AH !== e && (this._$AR(), this._$AH = this.O(e));
  }
  _(e) {
    this._$AH !== h && K(this._$AH) ? this._$AA.nextSibling.data = e : this.T(R.createTextNode(e)), this._$AH = e;
  }
  $(e) {
    const { values: t, _$litType$: s } = e, n = typeof s == "number" ? this._$AC(e) : (s.el === void 0 && (s.el = Y.createElement(It(s.h, s.h[0]), this.options)), s);
    if (this._$AH?._$AD === n) this._$AH.p(t);
    else {
      const r = new ji(n, this), o = r.u(this.options);
      r.p(t), this.T(o), this._$AH = r;
    }
  }
  _$AC(e) {
    let t = lt.get(e.strings);
    return t === void 0 && lt.set(e.strings, t = new Y(e)), t;
  }
  k(e) {
    Ne(this._$AH) || (this._$AH = [], this._$AR());
    const t = this._$AH;
    let s, n = 0;
    for (const r of e) n === t.length ? t.push(s = new X(this.O(G()), this.O(G()), this, this.options)) : s = t[n], s._$AI(r), n++;
    n < t.length && (this._$AR(s && s._$AB.nextSibling, n), t.length = n);
  }
  _$AR(e = this._$AA.nextSibling, t) {
    for (this._$AP?.(!1, !0, t); e !== this._$AB; ) {
      const s = nt(e).nextSibling;
      nt(e).remove(), e = s;
    }
  }
  setConnected(e) {
    this._$AM === void 0 && (this._$Cv = e, this._$AP?.(e));
  }
}
class le {
  get tagName() {
    return this.element.tagName;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  constructor(e, t, s, n, r) {
    this.type = 1, this._$AH = h, this._$AN = void 0, this.element = e, this.name = t, this._$AM = n, this.options = r, s.length > 2 || s[0] !== "" || s[1] !== "" ? (this._$AH = Array(s.length - 1).fill(new String()), this.strings = s) : this._$AH = h;
  }
  _$AI(e, t = this, s, n) {
    const r = this.strings;
    let o = !1;
    if (r === void 0) e = H(this, e, t, 0), o = !K(e) || e !== this._$AH && e !== U, o && (this._$AH = e);
    else {
      const d = e;
      let c, l;
      for (e = r[0], c = 0; c < r.length - 1; c++) l = H(this, d[s + c], t, c), l === U && (l = this._$AH[c]), o ||= !K(l) || l !== this._$AH[c], l === h ? e = h : e !== h && (e += (l ?? "") + r[c + 1]), this._$AH[c] = l;
    }
    o && !n && this.j(e);
  }
  j(e) {
    e === h ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, e ?? "");
  }
}
class zi extends le {
  constructor() {
    super(...arguments), this.type = 3;
  }
  j(e) {
    this.element[this.name] = e === h ? void 0 : e;
  }
}
class Vi extends le {
  constructor() {
    super(...arguments), this.type = 4;
  }
  j(e) {
    this.element.toggleAttribute(this.name, !!e && e !== h);
  }
}
class Wi extends le {
  constructor(e, t, s, n, r) {
    super(e, t, s, n, r), this.type = 5;
  }
  _$AI(e, t = this) {
    if ((e = H(this, e, t, 0) ?? h) === U) return;
    const s = this._$AH, n = e === h && s !== h || e.capture !== s.capture || e.once !== s.once || e.passive !== s.passive, r = e !== h && (s === h || n);
    n && this.element.removeEventListener(this.name, this, s), r && this.element.addEventListener(this.name, this, e), this._$AH = e;
  }
  handleEvent(e) {
    typeof this._$AH == "function" ? this._$AH.call(this.options?.host ?? this.element, e) : this._$AH.handleEvent(e);
  }
}
class Bi {
  constructor(e, t, s) {
    this.element = e, this.type = 6, this._$AN = void 0, this._$AM = t, this.options = s;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AI(e) {
    H(this, e);
  }
}
const Gi = Re.litHtmlPolyfillSupport;
Gi?.(Y, X), (Re.litHtmlVersions ??= []).push("3.3.3");
const Ki = (i, e, t) => {
  const s = t?.renderBefore ?? e;
  let n = s._$litPart$;
  if (n === void 0) {
    const r = t?.renderBefore ?? null;
    s._$litPart$ = n = new X(e.insertBefore(G(), r), r, void 0, t ?? {});
  }
  return n._$AI(i), n;
};
const Ie = globalThis;
class B extends D {
  constructor() {
    super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
  }
  createRenderRoot() {
    const e = super.createRenderRoot();
    return this.renderOptions.renderBefore ??= e.firstChild, e;
  }
  update(e) {
    const t = this.render();
    this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(e), this._$Do = Ki(t, this.renderRoot, this.renderOptions);
  }
  connectedCallback() {
    super.connectedCallback(), this._$Do?.setConnected(!0);
  }
  disconnectedCallback() {
    super.disconnectedCallback(), this._$Do?.setConnected(!1);
  }
  render() {
    return U;
  }
}
B._$litElement$ = !0, B.finalized = !0, Ie.litElementHydrateSupport?.({ LitElement: B });
const Yi = Ie.litElementPolyfillSupport;
Yi?.({ LitElement: B });
(Ie.litElementVersions ??= []).push("4.2.2");
const Xi = { attribute: !0, type: String, converter: re, reflect: !1, hasChanged: ke }, Zi = (i = Xi, e, t) => {
  const { kind: s, metadata: n } = t;
  let r = globalThis.litPropertyMetadata.get(n);
  if (r === void 0 && globalThis.litPropertyMetadata.set(n, r = /* @__PURE__ */ new Map()), s === "setter" && ((i = Object.create(i)).wrapped = !0), r.set(t.name, i), s === "accessor") {
    const { name: o } = t;
    return { set(d) {
      const c = e.get.call(this);
      e.set.call(this, d), this.requestUpdate(o, c, i, !0, d);
    }, init(d) {
      return d !== void 0 && this.C(o, void 0, i, d), d;
    } };
  }
  if (s === "setter") {
    const { name: o } = t;
    return function(d) {
      const c = this[o];
      e.call(this, d), this.requestUpdate(o, c, i, !0, d);
    };
  }
  throw Error("Unsupported decorator location: " + s);
};
function q(i) {
  return (e, t) => typeof t == "object" ? Zi(i, e, t) : ((s, n, r) => {
    const o = n.hasOwnProperty(r);
    return n.constructor.createProperty(r, s), o ? Object.getOwnPropertyDescriptor(n, r) : void 0;
  })(i, e, t);
}
function C(i) {
  return q({ ...i, state: !0, attribute: !1 });
}
var Ji = Object.defineProperty, Pe = (i, e, t, s) => {
  for (var n = void 0, r = i.length - 1, o; r >= 0; r--)
    (o = i[r]) && (n = o(e, t, n) || n);
  return n && Ji(e, t, n), n;
};
class Z extends B {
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
    e === void 0 || e === this.#e || (this.#e = e, ne.setLanguage(e));
  }
  /** Translate a key in the language of the interface. */
  t(e, t) {
    return ne.t(e, t);
  }
  /** The language of the interface, for the `Intl` formatters. */
  get locale() {
    return this.hass?.language;
  }
  /** Whether the user asked for a 12-hour clock. */
  get twelveHour() {
    return this.hass?.locale?.time_format === "12";
  }
}
Pe([
  q({ attribute: !1 })
], Z.prototype, "hass");
Pe([
  q({ type: Boolean })
], Z.prototype, "narrow");
Pe([
  q({ attribute: !1 })
], Z.prototype, "language");
function De(i, e) {
  customElements.get(i) === void 0 && customElements.define(i, e);
}
function $(i, e, t = 2) {
  return new Intl.NumberFormat(e, {
    minimumFractionDigits: 0,
    maximumFractionDigits: t
  }).format(i);
}
function ge(i, e) {
  return new Intl.NumberFormat(e, {
    style: "unit",
    unit: "second",
    unitDisplay: "short",
    maximumFractionDigits: 0
  }).format(i);
}
function Qi(i, e, t) {
  const s = $(i, e, 1);
  return t === void 0 || t === "" ? s : `${s} ${t}`;
}
function es(i, e, t) {
  const s = new Date(i);
  return Number.isNaN(s.getTime()) ? ie() : new Intl.DateTimeFormat(e, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: t
  }).format(s);
}
function ie() {
  return "—";
}
var ts = Object.defineProperty, is = (i, e, t, s) => {
  for (var n = void 0, r = i.length - 1, o; r >= 0; r--)
    (o = i[r]) && (n = o(e, t, n) || n);
  return n && ts(e, t, n), n;
};
const ss = 5, He = class He extends Z {
  constructor() {
    super(...arguments), this.thermostatId = "";
  }
  willUpdate() {
    this.syncLanguage();
  }
  render() {
    const e = this.entries();
    if (e === void 0)
      return p`<p class="empty">${this.t("widget.unavailable")}</p>`;
    const t = e.slice(0, ss);
    return p`
                    <h3 class="title">${this.t("widget.title")}</h3>
                    ${t.length === 0 ? p`<p class="empty">${this.t("widget.empty")}</p>` : this.table(t)}
                    ${e.length > t.length ? p`<p class="more">${this.t("widget.more", { count: e.length - t.length })}</p>` : h}
        `;
  }
  /** The recorded decisions of this thermostat, most recent first. */
  entries() {
    const e = this.hass;
    if (e === void 0) return;
    const t = _t(e, this.thermostatId).climate, s = t === void 0 ? void 0 : e.states[t];
    if (!s || s.state === "unavailable" || s.state === "unknown") return;
    const n = s.attributes[$t];
    if (!Array.isArray(n))
      return;
    const r = [];
    for (const o of n) {
      const d = ns(o);
      d !== void 0 && r.push(d);
    }
    return r.reverse();
  }
  /** The table of the decisions shown. */
  table(e) {
    return p`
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
      (t) => p`
                            <tr>
                                <td>
                                    ${es(t.at, this.locale, this.twelveHour)}
                                </td>
                                <td>${t.equipment === "" ? ie() : t.equipment}</td>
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
    return e == null ? ie() : typeof e == "number" && Number.isFinite(e) ? new Intl.NumberFormat(this.locale, {
      maximumFractionDigits: 2
    }).format(e) : typeof e == "string" ? e : ie();
  }
  /**
   * The label of a verdict.
   *
   * A verdict outside the vocabulary this bundle knows is shown as its raw
   * code: hiding the row would claim the policy decided nothing, which is worse
   * than showing a code the catalogue has not caught up with.
   */
  verdictText(e) {
    return Ai(e) ? this.t(`verdict.${e}`) : e;
  }
};
He.styles = Oe`
        :host { display: block; min-width: 0; overflow-x: auto; }
        .title { margin: 0 0 8px; }
        .entries { width: 100%; text-align: start; border-spacing: 8px 4px; }
        .entries th { text-align: start; }
        .entries td { overflow-wrap: anywhere; }
    `;
let ae = He;
is([
  q({ type: String, attribute: "thermostat-id" })
], ae.prototype, "thermostatId");
De("vtherm-follow-device-changes-widget", ae);
function ns(i) {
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
const rs = "timeout";
function os() {
  return { code: rs };
}
async function Me(i) {
  let e;
  const t = new Promise((s, n) => {
    e = setTimeout(() => n(os()), Si);
  });
  try {
    return await Promise.race([i, t]);
  } finally {
    e !== void 0 && clearTimeout(e);
  }
}
function Pt(i) {
  return i === void 0 ? {} : { [Ae]: i };
}
async function as(i, e) {
  const t = await Me(
    i.callWS({
      type: fi,
      ...Pt(e)
    })
  );
  return Ue(t);
}
async function cs(i, e, t, s, n) {
  const r = await Me(
    i.callWS({
      type: pi,
      ...Pt(e),
      [Se]: t,
      [xe]: s,
      [wt]: n
    })
  ), o = Ue(r), d = r[vi], c = fs(r[yi]);
  return d === !0 ? { ...o, saved: !0, applied: r[bt] === !0, errors: {} } : { ...o, saved: !1, errors: c };
}
async function ds(i, e, t, s, n) {
  const r = await Me(i.callWS({
    type: mi,
    [Ae]: e,
    [Se]: t,
    [xe]: s,
    [gi]: n
  }));
  return { ...Ue(r), applied: r[bt] === !0 };
}
function ut(i) {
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
function Ue(i) {
  return {
    thermostat: ht(i[Ae]),
    scope: hs(i[Se]),
    entryId: ht(i[xe]),
    values: Dt(i[wt]),
    fields: ls(i[_i])
  };
}
function ls(i) {
  if (!Array.isArray(i))
    return [];
  const e = [];
  for (const t of i) {
    if (typeof t != "object" || t === null)
      continue;
    const s = t, n = s.key, r = s.kind;
    typeof n != "string" || typeof r != "string" || e.push({
      key: n,
      kind: r,
      ...us(s)
    });
  }
  return e;
}
function us(i) {
  const e = {}, t = _e(i.min);
  t !== void 0 && (e.min = t);
  const s = _e(i.max);
  s !== void 0 && (e.max = s);
  const n = _e(i.step);
  n !== void 0 && (e.step = n);
  const r = ps(i.unit);
  return r !== void 0 && (e.unit = r), e;
}
function hs(i) {
  return Tt(i) ? i : A;
}
function Dt(i) {
  return typeof i != "object" || i === null || Array.isArray(i) ? {} : i;
}
function fs(i) {
  const e = Dt(i), t = {};
  for (const [s, n] of Object.entries(e))
    typeof n == "string" && (t[s] = n);
  return t;
}
function ht(i) {
  return typeof i == "string" ? i : null;
}
function ps(i) {
  return typeof i == "string" ? i : void 0;
}
function _e(i) {
  return typeof i == "number" && Number.isFinite(i) ? i : void 0;
}
function ms(i) {
  if (i.kind === At)
    return { type: "boolean", key: i.key, required: !0 };
  if (i.kind === $i) {
    const e = { type: "integer", key: i.key, required: !0 };
    return i.min !== void 0 && (e.min = i.min), i.max !== void 0 && (e.max = i.max), i.step !== void 0 && (e.step = i.step), i.unit !== void 0 && (e.unit = i.unit), e;
  }
  return { type: "text", key: i.key, required: !0 };
}
function gs(i) {
  return ri(ms(i));
}
const z = 2 * we, L = 80, _s = 105, ys = 60, vs = [
  { atSec: 0, value: y },
  { atSec: 3, value: y + Ei },
  { atSec: 8, value: y + we },
  { atSec: 11, value: y + we },
  { atSec: 20, value: y + z },
  { atSec: 35, value: y + z + 1 },
  { atSec: 49, value: y + z + 2 },
  { atSec: L + 2, value: y + z + 3 },
  { atSec: L + 11, value: y + z + 4 }
], $s = 3, bs = 1, ws = 7, As = {
  [St]: { min: 1, max: ys },
  [Ee]: { min: 0, max: 120 },
  [xt]: { min: 0, max: 20 },
  [ce]: { min: 0, max: 5 }
};
function Ss(i) {
  const e = [], t = (n, r) => {
    const o = Os(i[n]), d = As[n];
    return o === void 0 ? (e.push({
      key: n,
      reason: ft(i[n]) ? "missing" : "out_of_bounds",
      shown: r,
      raw: i[n]
    }), r) : d === void 0 ? o : o < d.min ? (e.push({
      key: n,
      reason: "out_of_bounds",
      shown: d.min,
      raw: o
    }), d.min) : o > d.max ? (e.push({
      key: n,
      reason: "out_of_bounds",
      shown: d.max,
      raw: o
    }), d.max) : o;
  }, s = (n, r) => {
    const o = i[n];
    return typeof o == "boolean" ? o : (e.push({
      key: n,
      reason: ft(o) ? "missing" : "out_of_bounds",
      shown: r,
      raw: o
    }), r);
  };
  return {
    values: {
      candidateDelaySec: t(St, 5),
      offSettleDelaySec: t(Ee, 15),
      maxInducedCommands: t(xt, 10),
      ambiguityStepRatio: t(ce, 1),
      restartOnDuplicate: s(Et, !1)
    },
    examples: e
  };
}
function xs(i) {
  const { values: e, examples: t } = Ss(i);
  return { values: e, scenario: Es(e), examples: t };
}
function Es(i) {
  const e = [], t = [];
  let s = 0, n;
  const r = (l) => {
    n === void 0 || n.report.atSec + i.candidateDelaySec > l || (t.push(Ts(n.report, i.candidateDelaySec, n.index)), s += 1, n = void 0);
  }, o = () => {
    if (!n) return;
    const l = e[n.index];
    l && (e[n.index] = { ...l, verdict: "dropped" }), n = void 0;
  };
  for (const [l, a] of vs.entries()) {
    r(a.atSec);
    let u, f = null;
    a.value === y ? (o(), u = "echo") : i.ambiguityStepRatio > 0 && Math.abs(a.value - y) <= i.ambiguityStepRatio * xi ? (o(), u = "ambiguous") : Cs(a.atSec, i.offSettleDelaySec) ? (o(), u = "settling") : s >= i.maxInducedCommands ? u = "budget_exhausted" : n?.report.value === a.value && !i.restartOnDuplicate ? (u = "ignored", f = Et) : l === $s && !n && t.at(-1)?.key === l - 1 ? u = "echo" : (o(), n = { index: l, report: a }, u = "applied"), l === bs && i.ambiguityStepRatio === 0 && (f = ce), l === ws && i.offSettleDelaySec === 0 && (f = Ee), e.push({
      atSec: a.atSec,
      value: a.value,
      verdict: u,
      neutralizedBy: f
    });
  }
  r(1 / 0);
  const d = t.at(-1), c = Math.max(
    _s,
    (d?.atSec ?? 0) + 4,
    L + i.offSettleDelaySec + 4
  );
  return {
    delaySec: i.candidateDelaySec,
    reports: e,
    commands: t,
    off: { atSec: L, windowSec: i.offSettleDelaySec },
    spanSec: c
  };
}
function Ts(i, e, t) {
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
    exceedsHoldLimit: e > M
  };
}
function Cs(i, e) {
  return e <= 0 ? !1 : i >= L && i <= L + e;
}
function ft(i) {
  return i == null || i === "";
}
function Os(i) {
  if (typeof i == "number")
    return Number.isFinite(i) ? i : void 0;
  if (typeof i == "string" && i.trim() !== "") {
    const e = Number(i);
    return Number.isFinite(e) ? e : void 0;
  }
}
const ye = 360, pt = 140, Q = 18, mt = 18, ee = 44, N = 92, V = 7, ve = 8, ks = 124, I = 112, Rs = 6;
function Ns(i) {
  const { scenario: e, language: t, unit: s, examples: n, t: r } = i, o = ye - Q - mt, d = Math.max(e.spanSec, 1), c = (a) => Q + Math.min(Math.max(a, 0), d) / d * o, l = Ps(d);
  return p`
        <svg
            class="diagram"
            viewBox="0 0 ${ye} ${pt}"
            role="img"
            aria-label=${r("scenario.title")}
            preserveAspectRatio="xMidYMid meet"
        >
            ${e.off.windowSec > 0 ? J`
                          <rect
                              class="d-area-warn"
                              x=${c(e.off.atSec)}
                              y=${ve}
                              width=${Math.max(c(e.off.atSec + e.off.windowSec) - c(e.off.atSec), 0)}
                              height=${ks - ve}
                          />
                      ` : h}

            <line
                class="d-axis"
                x1=${Q}
                y1=${I}
                x2=${ye - mt}
                y2=${I}
            />
            ${l.map(
    (a) => J`
                    <line
                        class="d-grid"
                        x1=${c(a)}
                        y1=${I - 3}
                        x2=${c(a)}
                        y2=${I + 3}
                    />
                    <text class="d-text d-text-small" x=${c(a)} y=${I + 14}>
                        ${ge(a, t)}
                    </text>
                `
  )}

            <line
                class="d-limit"
                x1=${c(e.off.atSec)}
                y1=${ve}
                x2=${c(e.off.atSec)}
                y2=${I}
            />

            ${e.reports.map((a, u) => {
    const f = c(a.atSec), m = a.neutralizedBy !== null, _ = r(`verdict.${a.verdict}`);
    return J`
                    <g
                        class=${m ? "d-mark d-recessive" : "d-mark"}
                        data-verdict=${a.verdict}
                    >
                        <title>${_}</title>
                        <line
                            class="d-mark"
                            x1=${f}
                            y1=${ee}
                            x2=${f}
                            y2=${ee - V}
                        />
                        <path class="d-mark" d="M ${f} ${ee - V} l -3 5 l 6 0 z" />
                        <text class="d-text d-text-small" x=${f} y=${ee + 11 + u % 2 * 11}>
                            ${$(u + 1, t, 0)}
                        </text>
                    </g>
                `;
  })}
            ${e.commands.map((a) => {
    const u = c(a.atSec);
    return J`
                    <g class="d-mark" data-command=${a.key}>
                        <line
                            class="d-mark"
                            x1=${u}
                            y1=${N}
                            x2=${u}
                            y2=${N + V}
                        />
                        <path class="d-mark" d="M ${u} ${N + V} l -3 -5 l 6 0 z" />
                        <line
                            class="d-area-ctx"
                            x1=${c(a.fromSec)}
                            y1=${N - 8}
                            x2=${u}
                            y2=${N - 8}
                        />
                        <title>${r("scenario.budget", { count: $(a.budget, t, 0) })}
                            ${a.exceedsHoldLimit ? r("scenario.hold_limit", { limit: $(M, t, 0) }) : ""}
                        </title>
                        <text class="d-text d-text-small" x=${u} y=${N + V + 10}>
                            ${$(a.budget, t, 0)}
                        </text>
                    </g>
                `;
  })}

            <text class="d-text d-text-small" x=${Q} y=${pt - 2}>
                ${r("scenario.axis_time")}
            </text>
        </svg>
        <p class="diagram-key">${r("scenario.budget", { count: $(1, t, 0) })}</p>
        ${e.off.windowSec > 0 ? p`<p class="diagram-key">${r("scenario.window", {
    delay: ge(e.off.windowSec, t)
  })}</p>` : h}
        ${e.delaySec > M ? p`<p class="warning">${r("scenario.hold_limit", { limit: $(M, t, 0) })}</p>` : h}
        <ol class="diagram-reports">
            ${e.reports.map((a) => p`<li class=${a.neutralizedBy ? "d-recessive" : ""}>
                ${ge(a.atSec, t)} · ${Qi(a.value, t, s)} ·
                ${r(`verdict.${a.verdict}`)}
                ${a.neutralizedBy ? p`<small>${r("scenario.disabled_by", {
    field: r(`field.${a.neutralizedBy}`)
  })}</small>` : h}
            </li>`)}
        </ol>

        ${n.length > 0 ? p`
                      <ul class="examples d-example">
                          ${n.map(
    (a) => p`
                                  <li class="example">
                                      ${a.reason === "missing" ? r("scenario.example_missing", {
      field: r(
        `field.${a.key}`
      )
    }) : r("scenario.example_of_bounds", {
      field: r(
        `field.${a.key}`
      ),
      value: $(
        typeof a.shown == "number" ? a.shown : a.shown ? 1 : 0,
        t,
        Ds(a.key)
      )
    })}

                                  </li>
                              `
  )}
                      </ul>
                  ` : h}
    `;
}
const Is = Oe`
    .diagram {
        display: block;
        width: 100%;
        max-height: 260px;
        color: var(--primary-text-color, CanvasText);
    }
    .diagram .d-axis, .diagram .d-grid { stroke: currentColor; }
    .diagram .d-limit { stroke: var(--warning-color, currentColor); stroke-dasharray: 3 2; }
    .diagram .d-area-warn { fill: var(--warning-color, currentColor); fill-opacity: 0.18; }
    .diagram .d-area-ctx { stroke: var(--primary-color, currentColor); stroke-dasharray: 3 2; }
    .diagram .d-mark line, .diagram .d-mark path { stroke: var(--primary-color, currentColor); }
    .diagram .d-mark path { fill: var(--primary-color, currentColor); }
    .diagram .d-text { fill: currentColor; font-size: 8px; }
    .diagram .d-text-small { text-anchor: middle; }
    .diagram > .d-text:last-child { text-anchor: start; }
    .diagram .d-recessive { opacity: 0.6; }
    .diagram-key, .diagram-reports { font-size: 0.85rem; }
    .diagram-reports { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 4px 24px; }
    .diagram-reports small { display: block; }
    .diagram-reports .d-recessive { color: var(--secondary-text-color); }
`;
function Ps(i) {
  const e = i / Rs, s = [1, 2, 5, 10, 15, 30, 60, 120].find((r) => r >= e) ?? 120, n = [];
  for (let r = 0; r <= i; r += s)
    n.push(r);
  return n;
}
function Ds(i) {
  return i === ce ? 1 : 0;
}
var Ms = Object.defineProperty, b = (i, e, t, s) => {
  for (var n = void 0, r = i.length - 1, o; r >= 0; r--)
    (o = i[r]) && (n = o(e, t, n) || n);
  return n && Ms(e, t, n), n;
};
const Le = class Le extends Z {
  constructor() {
    super(...arguments), this.thermostatId = "", this.effective = void 0, this.edits = {}, this.fieldErrors = {}, this.saving = !1, this.feedback = void 0, this.loadError = void 0, this.loaded = !1, this.requestVersion = 0, this.hadHass = !1, this.selectorsReady = !1;
  }
  connectedCallback() {
    super.connectedCallback(), this.requestUpdate(), ui().then(() => {
      this.isConnected && (this.selectorsReady = customElements.get("ha-selector") !== void 0);
    });
  }
  disconnectedCallback() {
    super.disconnectedCallback(), this.requestVersion++, this.loadedFor = void 0;
  }
  get isCentral() {
    return !1;
  }
  willUpdate(e) {
    super.willUpdate(e), this.syncLanguage(), (this.thermostatId !== this.loadedFor || !this.hadHass && this.hass !== void 0) && (this.loadedFor = this.thermostatId, this.hadHass = this.hass !== void 0, this.resetState(), this.load());
  }
  render() {
    if (!this.loaded)
      return p`<ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("contribution.card.title")}</h3>
                    <p class="loading">${this.t("config.loading")}</p>
                </div>
            </ha-card>`;
    if (this.effective === void 0)
      return p`<ha-card>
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
    const e = xs(this.currentValues());
    return p`
            <ha-card>
                <div class="card-content">
                    <h3 class="title">${this.t("contribution.card.title")}</h3>
                    <p class="scope">${this.scopeText()}</p>
                    ${this.renderScopeAction()}

                    <div class="fields">
                        ${this.effective.fields.map((t) => this.field(t))}
                    </div>

                    <section class="scenario">
                        <h4 class="scenario-title">${this.t("scenario.title")}</h4>
                        ${Ns({
      scenario: e.scenario,
      language: this.locale,
      unit: this.temperatureUnit(),
      examples: e.examples,
      t: (t, s) => this.t(t, s)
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
  /** The thermostat to name in a command, or `undefined` for the global entry. */
  get targetThermostat() {
    return this.isCentral ? void 0 : this.thermostatId;
  }
  /** Whether the card is read-only, because nothing owns the values yet. */
  get readOnly() {
    return this.effective?.entryId == null || this.effective.scope !== (this.isCentral ? P : A);
  }
  renderScopeAction() {
    if (this.isCentral || this.effective?.entryId == null) return h;
    const e = this.effective.scope === A;
    return p`<button class="scope-action" ?disabled=${this.saving} @click=${this.toggleScope}>
            ${this.t(e ? "config.use_central" : "config.personalize")}
        </button>`;
  }
  async toggleScope() {
    const e = this.effective, t = this.hass, s = this.targetThermostat;
    if (this.saving || !t || !s || e?.entryId == null || e.scope === be) return;
    const n = e.scope === A ? P : A;
    if (n === P && !window.confirm(this.t(this.dirty ? "config.confirm_central_dirty" : "config.confirm_central"))) return;
    const r = ++this.requestVersion;
    this.saving = !0, this.feedback = void 0;
    try {
      const o = await ds(t, s, e.scope, e.entryId, n);
      if (!this.isCurrent(r, s)) return;
      this.effective = o, this.edits = {}, this.fieldErrors = {}, this.showMutationResult(o.applied);
    } catch (o) {
      this.isCurrent(r, s) && this.showFailure(o);
    } finally {
      this.isCurrent(r, s) && (this.saving = !1);
    }
  }
  /** The text describing where the effective values come from. */
  scopeText() {
    const e = this.isCentral ? P : A, t = Tt(this.effective?.scope) ? this.effective.scope : e;
    return t === A ? this.t("config.scope.dedicated") : t === P ? this.t("config.scope.global") : this.t("config.scope.defaults");
  }
  /** One field of the grid, drawn from the server's own description. */
  field(e) {
    const t = e.key, s = this.fieldLabel(t), n = this.currentValues()[t], r = this.fieldErrors[t], o = n === void 0 || n === "", d = t === "candidate_delay_sec" && typeof n == "number" && n > M;
    return p`
            <div
                class="field"
                data-field=${t}
                data-incomplete=${o ? "true" : "false"}
                data-error=${r === void 0 ? "false" : "true"}
            >
                ${this.selectorsReady || customElements.get("ha-selector") !== void 0 ? p`<ha-selector
                    .hass=${this.hass}
                    .selector=${gs(e)}
                    .value=${n}
                    .label=${s}
                    .disabled=${this.readOnly || this.saving}
                    @value-changed=${(c) => {
      c.stopPropagation(), this.onFieldChanged(t, c.detail.value);
    }}
                ></ha-selector>` : this.fallbackField(e, s, n)}
                <p class="helper">${this.fieldHelper(t)}</p>
                ${r === void 0 ? h : p`<p class="error">${this.errorText(r)}</p>`}
                ${d ? p`<p class="warning">
                              ${this.t("scenario.hold_limit", { limit: $(M, this.locale, 0) })}
                          </p>` : h}

                ${o ? p`<p class="warning">${this.t("config.incomplete")}</p>` : h}
            </div>
        `;
  }
  fallbackField(e, t, s) {
    return e.kind === At ? p`<label class="fallback">${t}<input type="checkbox" .checked=${s === !0}
                    ?disabled=${this.readOnly || this.saving} @change=${(n) => {
      n.stopPropagation(), n.currentTarget instanceof HTMLInputElement && this.onFieldChanged(e.key, n.currentTarget.checked);
    }} /></label>` : p`<label class="fallback">${t}<input type="number" .value=${s == null ? "" : String(s)}
                    min=${e.min ?? h} max=${e.max ?? h} step=${e.step ?? 1}
                    ?disabled=${this.readOnly || this.saving} @input=${(n) => {
      n.stopPropagation(), n.currentTarget instanceof HTMLInputElement && this.onFieldChanged(e.key, n.currentTarget.value === "" ? "" : n.currentTarget.valueAsNumber);
    }} /></label>`;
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
      "invalid_target",
      "stale_config",
      "scope_change_failed",
      "unauthorized",
      "timeout"
    ].includes(e) ? this.t(`error.${e}`) : this.t("error.unknown");
  }
  /** The feedback, rendered as a message above the actions. */
  feedbackText() {
    const e = this.feedback;
    return e === void 0 ? h : p`<p class=${e.kind} role="status">${e.text}</p>`;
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
    if (!(this.readOnly || this.saving)) {
      if (this.edits = { ...this.edits, [e]: t }, this.fieldErrors[e] !== void 0) {
        const s = { ...this.fieldErrors };
        delete s[e], this.fieldErrors = s;
      }
      this.feedback = void 0, this.requestUpdate();
    }
  }
  /** Discard every edit, restoring the effective values. */
  discard() {
    this.saving || (this.edits = {}, this.fieldErrors = {}, this.feedback = {
      kind: "info",
      text: this.t("config.discarded")
    }, this.requestUpdate());
  }
  /** Write the changed fields only. */
  async save() {
    const e = this.changes, t = this.hass, s = this.effective, n = this.targetThermostat;
    if (Object.keys(e).length === 0 || this.saving || this.readOnly || !t || s?.entryId == null || s.scope === be)
      return;
    const r = ++this.requestVersion;
    this.saving = !0, this.feedback = void 0;
    try {
      const o = await cs(t, n, s.scope, s.entryId, e);
      if (!this.isCurrent(r, n)) return;
      o.saved ? (this.effective = o, this.edits = {}, this.fieldErrors = {}, this.showMutationResult(o.applied)) : (this.effective = o, this.fieldErrors = o.errors, this.feedback = { kind: "error", text: this.t("error.invalid_values") });
    } catch (o) {
      this.isCurrent(r, n) && this.showFailure(o);
    } finally {
      this.isCurrent(r, n) && (this.saving = !1);
    }
  }
  isCurrent(e, t) {
    return this.isConnected && e === this.requestVersion && t === this.targetThermostat;
  }
  showMutationResult(e) {
    this.feedback = e ? { kind: "success", text: this.t("config.saved") } : { kind: "warning", text: this.t("config.not_applied") };
  }
  showFailure(e) {
    this.feedback = { kind: "error", text: this.errorText(ut(e) ?? "") };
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
    const e = ++this.requestVersion, t = this.targetThermostat;
    this.loaded = !1, this.loadError = void 0;
    try {
      if (this.hass === void 0) {
        this.loadError = this.t("error.unknown");
        return;
      }
      if (!this.isCentral && !t) {
        this.loadError = this.errorText("invalid_target");
        return;
      }
      const s = await as(this.hass, t);
      this.isCurrent(e, t) && (this.effective = s);
    } catch (s) {
      if (!this.isCurrent(e, t)) return;
      const n = ut(s);
      this.loadError = n === void 0 ? this.t("error.unknown") : this.errorText(n);
    } finally {
      this.isCurrent(e, t) && (this.loaded = !0);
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
Le.styles = [Us(), Is];
let g = Le;
b([
  q({ type: String, attribute: "thermostat-id" })
], g.prototype, "thermostatId");
b([
  C()
], g.prototype, "effective");
b([
  C()
], g.prototype, "edits");
b([
  C()
], g.prototype, "fieldErrors");
b([
  C()
], g.prototype, "saving");
b([
  C()
], g.prototype, "feedback");
b([
  C()
], g.prototype, "loadError");
b([
  C()
], g.prototype, "loaded");
b([
  C()
], g.prototype, "selectorsReady");
function Us() {
  return Oe`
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
class Hs extends g {
  get isCentral() {
    return !0;
  }
}
De("vtherm-follow-device-changes-card", g);
De("vtherm-follow-device-changes-central-card", Hs);
const Ls = "vtherm-follow-device-changes-widget", qs = "vtherm-follow-device-changes-card", Fs = "vtherm-follow-device-changes-central-card";
function Mt(i) {
  return i.thermostatType === hi;
}
function js(i) {
  if (!Mt(i))
    return !1;
  const e = _t(i.hass, i.thermostatId).climate, t = e === void 0 ? void 0 : i.hass.states[e];
  return t === void 0 || t.state === "unavailable" || t.state === "unknown" ? !1 : Array.isArray(t.attributes[$t]);
}
function Bs(i) {
  return i.thermostatId;
}
let gt = !1;
function zs() {
  gt || (gt = !0, Jt({
    id: E,
    translations: ne,
    contributions: {
      thermostat_widget: [
        {
          id: `${E}.widget`,
          component: Ls,
          visible: js,
          placement: { last: !0 },
          size: { columns: 2 }
        }
      ],
      thermostat_config: [
        {
          id: `${E}.config`,
          component: qs,
          visible: Mt,
          // The card owns its save bar: the values it writes are the
          // plugin's own entries, and a write carries a scope the
          // dashboard's draft does not know about.
          save_actions: "component",
          group: Ke.features,
          title: "contribution.card.title",
          icon: "mdi:thermostat-auto",
          placement: { last: !0 }
        }
      ],
      general_config: [
        {
          id: `${E}.general`,
          component: Fs,
          // No `visible`: this page belongs to the installation, not
          // to a thermostat, so there is nothing to check.
          save_actions: "component",
          group: Ke.features,
          title: "contribution.card.title",
          icon: "mdi:thermostat-auto",
          placement: { last: !0 }
        }
      ]
    }
  }));
}
zs();
export {
  qs as CARD_TAG,
  Fs as CENTRAL_CARD_TAG,
  Ls as WIDGET_TAG,
  zs as install,
  js as showsWidget,
  Mt as supportsThermostat,
  Bs as thermostatOf
};
