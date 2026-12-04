# Proposal

## Why

Versatile Thermostat currently owns the "follow underlying temp change" policy inside its
core: the 5 s debounce, the 15 s post-OFF window, the shared budget of 3 induced commands — never
restored except by a user gesture — the echo detection and the HVAC-mode adoption are
hard-coded in `thermostat_climate.py`, `underlyings.py` and `switch.py`. The core study
(`follow-underlying-extraction-study.md`) concluded that this policy must leave the core and
that the core must keep only the effective-state calculation, the protections and the device
dispatch.

The four generic contracts needed for that move are already published in `vtherm_api` 0.14.1
and already consumed by the core (external demand, underlying observation, external command,
induced-command report, bounded preset-expiration hold). What is missing is the plugin that
owns the policy. This change creates it, as an independent HACS integration named
`vtherm_follow_device_changes`, testable while the core keeps its own implementation and
designed so that nothing in it depends on that implementation remaining present.

The core constants were never configurable and their interaction was never observable. Since
the policy moves out of the core, they become real settings, and the plugin can show what
those settings do before they are saved instead of leaving users to guess.

## What Changes

**BREAKING (user-visible, accepted):** the follow switch moves from the core integration to
this plugin. It changes platform ownership while keeping its `entity_id`, so existing
automations keep working unchanged. A thermostat whose switch was on keeps its restored
state; a thermostat that never had one gets it off. Until the core release removes its own
switch, both entities exist; the core one must be off on the test and user installations,
which is an installation constraint, not a code guard shipped by this plugin.

**New integration** `vtherm_follow_device_changes`, a HACS-published Home Assistant custom
component with a config flow and two entry shapes:

- an **optional global** entry, holding installation-wide defaults, created automatically by the
  configuration flow when it is missing and never by setup — setting up the integration creates
  no entry, so an installation that configures nothing simply uses the built-in defaults. The
  flow has no welcome menu: on a bare installation it creates this entry and stops, and on the
  next add it opens the thermostat form directly;
- optional **dedicated** entries, one per thermostat, that fully replace the global values
  for that thermostat (no partial inheritance). A dedicated entry is only created once the
  global entry exists, since it is seeded from it. The thermostat has to be a thermostat **over
  a climate** (valve regulation included): a thermostat over a switch or over a valve is not
  selectable, since it drives no underlying `climate` entity.

Resolution is `dedicated` → `global` → built-in defaults, so an effective value always
exists.

**New settings.** Every constant the core hard-coded becomes a declared configuration field,
plus one period the core never had, all validated by one shared field table consumed by the
config flow, the options flow and the WebSocket write path:

| Setting                          | Replaces                        | Default | Bounds                               |
| -------------------------------- | ------------------------------- | ------- | ------------------------------------ |
| `candidate_delay_sec`            | 5 s debounce                    | 5       | 1 – 30 (30 s is the core hold limit) |
| `off_settle_delay_sec`           | 15 s post-OFF window            | 15      | 0 – 120                              |
| `max_induced_commands`           | shared budget of 3              | 10      | 0 – 20                               |
| `budget_reset_delay_sec`         | budget restored by gesture only | 300     | 0 – 3600 (0 disables the reset)      |
| `ambiguity_step_ratio`           | one-step ambiguity tolerance    | 1       | 0 – 5                                |
| `restart_candidate_on_duplicate` | duplicate silently ignored      | false   | —                                    |

Two defaults deliberately depart from the values the core hard-codes, because the core's budget
of 3 induced commands proved too restrictive in practice — and because it counted the wrong
unit:

- the budget defaults to **10** instead of 3, so an ordinary follow session — a few successive
  setpoint corrections on an equipment that lags — is not cut short;
- the budget is **restored by itself** after a configured period without any induced command
  (`budget_reset_delay_sec`, 300 s by default), instead of being restorable only by a new user
  gesture. A thermostat the user has not touched for five minutes is not in a loop, so keeping
  the budget spent protects against nothing and silently disables the feature for the rest of
  the day.

The counted unit is the **induced demand**, not the command a demand produces. A demand reaching
several equipments still costs one unit, so the budget bounds the decisions the policy takes and
not the topology of the installation. The distinction is visible on a real installation: counting
commands, a thermostat over four underlyings spent four units per followed change and reported
"Budget épuisé" after three presses on the setpoint arrows, with a default of ten; a thermostat
over ten underlyings would have been cut short on the first press.

The reset only ever restores the budget: it does not discard a pending decision, it is not
triggered by the user's own commands, and a delay of 0 restores the core's behaviour — the
budget is then only restored by a user gesture.

**The budget is visible where it is spent.** An entry refused because of the budget, or a feature
that stops following after a while, is only diagnosable if the count is shown, so the budget is
published next to the trace as its own thermostat attribute and the overview widget displays the
consumed count against the maximum, marking it exhausted when it is spent. The published state
carries the raw counts and an exhausted flag, never a remainder: the policy tolerates a bounded
overshoot, so a remainder could go negative and no display should ever be able to show that.

**The budget says when it comes back.** A count of what is left answers "can this change be
followed?" but not "when does following work again?", which is the question an exhausted budget
raises. The published state therefore also carries the instant of the next inactivity restore —
an instant and not a remaining duration, because a duration is already stale when the state is
read — and the widget counts down to it in whole minutes, refreshed by its own clock rather than
only when a decision happens to be taken. When no window is armed the field is absent and no
countdown is shown, rather than a zero that would read as "expired".

**New per-thermostat switch**, created for every `thermostat_over_climate` as soon as the
integration is set up, attached to the VTherm device, off by default, restoring its state.
It is hosted by the thermostat's own dedicated entry while that entry is loaded, otherwise by
the global entry, so it exists without any configuration and moves between entries without
changing its `entity_id` or its state. It adopts the historical `entity_id` of the core switch
through the entity registry rather than deriving it, so a rename inside Home Assistant is
preserved.

**New policy engine.** The plugin implements the follow rules on top of the published
contracts: echo and ambiguity filtering against `last_sent_temperature`, real compiled-state
transitions for HVAC modes, cross-underlying alignment, the post-OFF window from
`last_off_sent_at`, a bounded debounce held against timed-preset expiration, an after-send
command budget restored by a user gesture or by a configured period without any induced command,
and never a rearm on its own demands. It never writes a core cache and never recalculates the
effective state.

**New dashboard contributions.** A configuration card in `vtherm_dashboard` (three settings per
row, save and discard actions aligned to the right) and, at the bottom of that card, one
fixed pedagogical scenario drawing, computed from the draft values: the equipment reports as
upward arrows, the commands sent as downward arrows with the budget counter, and one verdict
per event (`echo`, `delayed`, `applied`, `blocked`, `ambiguous`, `ceiling`). The same card is
contributed to both scopes the dashboard offers: the configuration of a thermostat, where
an administrator can personalize inherited values or return to the central configuration
after confirmation, and the **central configuration**, under the optional-features group,
which alone edits the global entry and offers no scope switch.

**New decision trace**, bounded in memory, published as an attribute of the thermostat so the
overview widget can show the real verdicts. It is plugin data, not a resurrection of the core
tracking diagnostics block.

**Out of scope:** removing the policy from the core; migrating the historical switch state
away from a core that still owns it; modifying `vtherm_dashboard` outside the plugin's own
contributions; changing any `vtherm_api` contract.

## Capabilities

### New Capabilities

- `follow-configuration`: the two-shape config entry model (global defaults, dedicated
  override), the shared field table, the validation rules and the resolution order.
- `follow-activation`: the per-thermostat switch, its eligibility, its device attachment, its
  `entity_id` adoption from the registry, its restore behaviour and its per-thermostat
  enablement gate over the configuration.
- `follow-policy`: the decision rules applied to observed underlying changes — echo and
  ambiguity filtering, mode and setpoint admission, the debounce, the post-OFF window, the
  induced-command budget and its inactivity reset, intention rearming and timed-preset
  coordination.
- `follow-observability`: the bounded decision trace, its publication as a thermostat
  attribute, the publication of the induced-command budget next to it, and the widget that
  shows real verdicts and the budget in the dashboard.
- `follow-config-card`: the configuration card contributed to the dashboard — to a thermostat's
  configuration and to the central configuration, with three settings per row, save and discard
  actions aligned to the right — and the fixed pedagogical scenario drawn at its bottom from the
  draft values, with its verdict vocabulary.

### Modified Capabilities

None: this repository holds no capability yet, and no existing spec changes.

## Impact

- **New code:** `custom_components/vtherm_follow_device_changes/` (config flow, config
  store, field table, manager, factory, switch platform, decision trace, WebSocket write
  path, translations FR/EN) and `ui/` (TypeScript sources, build to `www/`).
- **Dependencies:** `versatile_thermostat` (hard dependency, for the feature-manager factory),
  `vtherm_api >= 0.14.1` (observation, demand, command report, external command, preset
  hold), `http` and `vtherm_dashboard` in `after_dependencies` only.
- **Home Assistant registries:** the plugin creates one entity per eligible thermostat and
  **adopts** an existing `entity_id` — a registry mutation that must be idempotent and must
  never take another entity's identifier.
- **Core coupling:** the plugin only uses the public protocols. It reads no private core
  attribute, and it keeps working when the core policy and its diagnostics block are removed.
- **Dashboard:** one new `thermostat_config` seal, one new `general_config` seal and one
  `thermostat_widget`; the native `core_sync_temp` widget is untouched, and this plugin does not
  depend on it.
- **Tests:** new Python suite for the field table, the resolution, the switch identity and
  the policy engine, plus a UI suite for the card, the scenario drawing and the computed
  action alignment.
