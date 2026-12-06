# Design

## Context

See `proposal.md` — Why. The design rests on facts verified in the sibling projects.

**What the core already publishes** (`vtherm_api` 0.14.1, and consumed by the core at the
time of writing):

| Contract                                                             | Where the core consumes it                        | What it gives the plugin                                                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `InterfaceUnderlyingObservationHook.async_on_underlying_observation` | `external_manager.py` hook dispatch, 10 s timeout | one observation per changed attribute of one equipment, with old/new state                                          |
| `ThermostatRuntime.async_request_external_demand`                    | `base_thermostat.py:1154`                         | `ExternalDemand` → `ErrorResult(status, reason, adopted_*, intention_revision, demand_id)`                          |
| `InterfaceUnderlyingCommandSentHook`                                 | `underlying_command.py:51`                        | notification that a command was actually sent                                                                       |
| `InterfaceExternalCommandHook`                                       | `external_manager.py:276/289`                     | accepted command with its cause, including `source` user/internal                                                   |
| `InterfacePresetExpirationHold`                                      | `feature_timed_preset_manager.py:304`             | `async_hold_preset_expiration(origin, max_hold_sec) -> token`, released by `async_release_preset_expiration(token)` |
| `intention_revision` / `underlying_diagnostics`                      | `base_thermostat.py:1064/1069`                    | staleness detection and a diagnostic surface                                                                        |

Two contracts live on the base protocol, the two runtime extensions on
`InterfaceVariationRuntime` / `InterfaceUnderlyingDiagnosticsRuntime`. The plugin must test
for the extension protocols, not for attributes of the base protocol — `0.14.0` shipped them
in the wrong place and broke `isinstance`, `0.14.1` fixed it.

**What the core hard-codes today** — the five constants this plugin turns into settings, with
their evidence:

| Constant                  | Value               | Evidence                             |
| ------------------------- | ------------------- | ------------------------------------ |
| command debounce          | 5 s                 | `thermostat_climate.py:1139`         |
| post-off settle window    | 15 s                | `underlyings.py:71`, used at `:1094` |
| induced-command budget    | 3                   | `thermostat_climate.py:1230`         |
| ambiguity tolerance       | 1 step              | `thermostat_climate.py:1015-1035`    |
| duplicate report handling | delay not restarted | `thermostat_climate.py:1139`         |

The plugin turns them into six settings: the budget keeps its meaning but defaults to 10, and a
sixth setting — absent from the core, which only ever restores the budget on a user gesture —
declares the inactivity period after which the budget is restored.

**What the core will remove**: the whole Follow feature, its switch, and the dashboard
`underlying_temperature_tracking` block read by `core_sync_temp.ts:337-385`. The plugin is
designed against that state. It never reads `follow_underlying_temp_change`, never emulates
the core attribute key, and never depends on `core_sync_temp`.

**Constraint discovered during research**: `MAX_PRESET_EXPIRATION_HOLD_SEC = 30.0`
(`feature_timed_preset_manager.py:30`) clamps `async_hold_preset_expiration`. A debounce longer
than that would let the expiration resume before the decision, so the setting is bounded at 30.

**Constraint discovered during research**: the core `unique_id` of the switch is
`f"{device_name}_follow_underlying_temp_change"` (`switch.py:126`), which is not derivable from
the VTherm unique id. The plugin therefore cannot recompute the historical `entity_id`; it must
adopt it from the registry.

## Goals / Non-Goals

**Goals:**

- Reproduce the nine Follow rules of the study table exactly, with every constant configurable.
- Relax the one rule the core's fixed budget makes unusable in practice: a larger default budget
  and a restoration path that does not wait for a user gesture.
- Ship even while the core still contains the feature: nothing the plugin does requires the
  core Follow code to be absent, and nothing it does collides with it once installed correctly.
- Preserve the historical switch identity so no user automation breaks.
- Make the settings understandable before they are saved, through one frozen scenario.
- Keep the policy isolated: a failure, an exception or a timeout in the plugin never blocks the
  thermostat.

**Non-Goals:**

- Removing the Follow code from the core, or migrating its switch state.
- Editing `vtherm_dashboard`, `core_sync_temp.ts`, or the core integration.
- Changing any `vtherm_api` contract.
- Recovering the exact per-report verdicts of the past: the trace starts when the plugin runs.
- A general-purpose charting component: the drawing is one scenario, one shape.

## Decisions

### 1. Feature-manager factory registered through `vtherm_api`, not a separate hook client

The plugin registers a factory with `VThermAPI.register_feature_manager` and lets the core
instantiate one manager per VTherm (`external_manager.py:65-118`). The alternative — the plugin
subscribing to the bus itself and correlating by entity — was rejected: it duplicates the
lifecycle, loses the per-VTherM identity, and cannot use `post_init`.

Consequences: `supports()` decides eligibility; `create()` returns an object implementing the
observation, command-sent and external-command hooks; hook calls are wrapped by the core with a
10 s timeout (`UNDERLYING_HOOK_TIMEOUT_SEC`), so the plugin's handler must never block — every
synchronous decision is taken immediately, the only latency is the debounce timer.

### 2. All state in the thermostat, none in the plugin cache

The plugin keeps only three pieces of per-thermostat state: the pending candidate (value,
deadline, source equipment), the consumed budget with its inactivity timer token, and the trace.
Everything else is read from the thermostat on demand: the effective mode, the requested mode,
the state revision, the list and alignment of the equipment, `last_sent_temperature`,
`last_off_sent_at`, `accepts_external_demands`.

Alternative rejected: caching the thermostat state in the plugin. It would go stale during
valve recalibration and protections, and would have to replicate the effective-state
calculation, which is exactly what the extraction intends to avoid.

### 3. Adoption through a demand, never by writing state

Every accepted change becomes an `ExternalDemand(origin="follow_device_changes",
as_manual_gesture=True, echo_of_device_state=True, expected_revision=<revision at observation>)`.
The core then applies its own refusal order (readiness, busy, invalid origin, stale intention,
empty demand, unsupported mode, invalid temperature, lock) and returns an `ErrorResult` the
plugin logs and traces. `echo_of_device_state=True` makes the core record the value as present
on the equipment, which is what prevents the adopted value from being sent straight back.

The plugin never calls a service directly and never writes the core cache. Alternative
rejected: calling `climate.set_temperature` / `set_hvac_mode` and then patching the cache — it
bypasses protections and locks, and races the effective-state calculation.

`expected_revision` is what implements "obsolete candidate dropped": the demand is refused with
`intention_changed` when the intention moved during the debounce.

### 4. After-send budget, not before-send

The study accepts that counting can only happen after the fact: the command-sent hook tells how
many commands were actually dispatched. The plugin counts on
`InterfaceUnderlyingCommandSentHook`, so a refused or unsent command costs nothing, and a
candidate is admitted while `consumed < max_induced_commands`.

The unit counted is the **demand**, not the command it produces. One demand consumes at most one
unit, and the reports describing its commands are charged to it through `demand_id` — the core
documents that "two commands produced by one demand share the identifier". A thermostat over four
underlyings therefore spends one unit per followed change, not four.

This is not a relaxation of the ceiling but a correction of its unit. The budget exists to break
command loops, and a loop needs a fresh admitted demand per step: counting demands already bounds
it, while counting fan-out made the ceiling depend on the topology of the installation instead of
on the risk. The observed defect of the per-command count: four underlyings, the default of ten,
and "Budget épuisé" after three presses on the setpoint arrows. A ten-underlying thermostat would
have been cut short after a single press.

`BudgetState.customers`, a per-equipment tally, becomes `counted_demands`, the demand identifiers
already charged for the current budget period. The invariant is
`len(counted_demands) <= consumed`, so the set never outgrows the counter, and every path that
clears the counter clears the set with it. The counter is deliberately *not* bounded by `maximum`:
the accepted overshoot above means a demand already in flight when the ceiling is reached still
completes and is still charged. A report whose `demand_id` is `None`
cannot be attributed to a demand of the plugin, so it is counted on its own: an unidentified
command errs towards loop protection, never towards a free command.

Alternative rejected: counting every induced command, one unit per send. It charges the
installation's fan-out to the user's gesture, and makes the protection fire on wide thermostats
that are not looping at all.

Alternative rejected: pre-counting on demand submission. A demand the core refuses would consume
a unit that no command ever repaid, and the same demand would be counted twice once its first
command is sent. Counting after the send, on the demand identifier, keeps both properties: nothing
refused is paid for, and nothing sent is free.

Rearm point: `InterfaceExternalCommandHook` with `source == user` resets the consumed budget and
drops the pending candidate. Internal operations are ignored — a valve recalibration must not
grant a fresh budget. That gesture is not the only restoration path: §4a adds a second one,
silent and timed.

### 4a. Inactivity reset of the budget

The budget of the core is restorable only by a user gesture, which makes an exhausted budget a
permanent shutdown of the feature until the user touches the thermostat again. The plugin adds a
second restoration path: a timer armed after every counted send and firing after
`budget_reset_delay_sec` (default 300 s, `0` disabling it, which restores exactly the core's
behaviour).

The timer is an `async_call_later` token held by the manager, in the same shape as the debounce
token: armed from `_consume_budget` right after a unit is consumed, cancelled and re-armed on
every further counted send, so the window always measures the time since the last command the
policy actually induced. An unsent or refused command consumes nothing and therefore does not
arm it either. The period keeps its meaning under per-demand counting: a demand whose commands
were all sent re-arms it on its first counted report, and the later reports of that same demand,
already charged to the same unit, change nothing — the window still ends five minutes after the
last command actually induced.

When it fires, the callback resets `BudgetState` in place (consumed back to zero, reason back to
available) and does nothing else: it consumes no pending candidate, sends no command, publishes
no trace entry, and is not a rearm — dropping a pending decision is the gesture path's job alone.
The reset must never resurrect a candidate that a rearm has already discarded, which is why the
timer only ever touches the budget counters. The token is dropped when it fires and cancelled by
the gesture path, which already restores the budget by itself: a stale timer left armed across a
rearm would fire in the middle of the next period and cut it short, making "the same period
again" false.

Cancellation points: the user-gesture path (`_rearm_on_command`, which restores the budget itself),
`stop_listening` — the removal path the core drives, where a surviving token would call into a
manager that no longer exists — and `async_on_configuration_changed`, but only when the effective
period itself changed: the timer is then re-armed with the new delay from the current consumed
state. Re-arming on every configuration change would be a defect hidden behind a correct-looking
rule, because `async_on_enabled_changed(True)` delegates to it: turning the switch on would restart
the window, and re-enabling the policy repeatedly would postpone the restoration indefinitely. For
the same reason the timer is **not** cancelled when the switch is turned off: the period measures
the absence of induced commands, and a suspended policy induces none, so time keeps running. A
switch turned off and on again within the period therefore leaves the budget consumed, which is
exactly what the switch-off scenario states — the switch itself restores nothing.

Rejected alternative: resetting the budget on a rolling wall-clock window (`now - last_command >
delay` evaluated lazily at admission). It would make the reset observable only when a change
happens to arrive, would leave an exhausted budget spent throughout an idle night, and would not
be testable on the fake clock the other rules use.

Because the budget is published (see 10a), every path that changes its counters without taking
a decision must also ask for a state refresh, or the widget keeps showing the previous counter
until the next verdict. There are three such paths: the inactivity reset above, the gesture
rearm, and a configuration change that alters the maximum. Each nudges the same coalesced
refresh the verdict path uses, so a reset is visible in the dashboard at once instead of on the
next decision.

The timer token is the only handle the manager keeps today, and a token says nothing about
*when* the window ends. The deadline is therefore stored next to it: `_budget_reset_at`, an
aware `datetime` written from the same clock the trace uses when the window is armed, cleared
when the window is disarmed, when it fires, and on the gesture rearm. It is published as an ISO
instant (see 10a) rather than as a remaining duration, because a duration computed at publish
time is wrong the moment the state is read: the attribute is a snapshot, and only the
deadline stays true inside it. Storing the deadline also removes the need for any reader to
re-derive it from the period, which would turn a printed setting into a rule.

### 5. Debounce as an `asyncio` timer plus a preset-expiration hold

The candidate is applied by a scheduled callback after `candidate_delay_sec`. A repeated
identical report does not reschedule (single-timer identity compare on the value); a different
value reschedules. While the timer is armed, the plugin holds the timed-preset expiration with
`async_hold_preset_expiration(origin="follow_device_changes", max_hold_sec=candidate_delay_sec)`
and releases the token when the candidate is decided, dropped, or replaced. If the hold request
is refused or the thermostat has no timed preset, the debounce proceeds without it — the hold is
an optimization against a specific race, not a prerequisite.

Alternative rejected: implementing the debounce with `async_call_later` only, as the core does.
Without the hold, an expiration landing inside the debounce silently replaces the intent and the
adoption is then refused as `intention_changed` — a real loss the hold avoids.

### 6. Eligibility: every thermostat over a climate, valve regulation included

`supports()` accepts `thermostat_over_climate` only, which is the same set the core used
(`switch.py:39`). Valve regulation is **not** excluded, contrary to the auto_start_stop model,
because the core created the switch for valve-regulated thermostats too and excluding them would
remove a capability users have today.

The exclusion is the complement of the same set: a thermostat over a switch and a thermostat over
a valve are **not** supported. A thermostat over a switch drives switches and a thermostat over a
valve drives valves; neither drives an underlying `climate` entity, and following a change made on
the equipment means commanding those underlying climates. The type is the whole criterion: it is a
fact of the thermostat's config entry (`thermostat_type`), so no setting can admit an unsupported
thermostat. `over_climate_valve` is the runtime name of a valve-regulated `over_climate` — the
same `thermostat_type`, distinguished by `auto_regulation_mode: auto_regulation_valve` — so it is
included by construction rather than by a second admission rule.

The same predicate governs all three surfaces: the switch is published for a supported thermostat
only, the configuration card is contributed for a supported thermostat only, and the target of a
dedicated entry must be a supported thermostat. On the target, the selector narrows the list
(domain `climate`, integration `versatile_thermostat`) but the flow refuses an unsupported type at
the target field, because a selector is a UI hint and a service call can submit anything.

Consequence documented as an accepted gap: while the valve recalibration lock is held, the
thermostat reports `accepts_external_demands = False` and withholds observations, so the policy
is blind for that window and takes no decision. It does not try to compensate.

### 7. `entity_id` adoption: pre-register, then rename, then defer

The switch is created through the registry, not by deriving an identifier:

1. Compute the target `entity_id`: the historical `entity_id` found in the entity registry
   (including deleted entries) for the same device, matched by the historical unique-id suffix;
   otherwise a fresh `switch.<slug>_follow_device_changes`.
2. Create the registry entry with `async_get_or_create(domain="switch", platform=DOMAIN,
   unique_id=f"{vtherm_unique_id}_follow_device_changes", config_entry=<the hosting entry>,
   device_id=<the thermostat's device>, suggested_object_id=<target without domain>)`. Never let
   Home Assistant append a numeric suffix: if the returned `entity_id` differs from the target,
   the case is handled below.
3. When the target is still owned by the previous implementation, decide between **adopting** it
   and **deferring**. Adoption is a registry rewrite (`async_update_entity_platform` with the new
   platform, the new unique id and the hosting entry), so it is safe once the old entity no
   longer publishes state; it is unsafe while its thermostat entry is `SETUP_IN_PROGRESS`,
   because the core may create the entity again during its own setup. The rule is therefore: if
   the target is still in `entity_sources(hass)` or its thermostat entry is being set up,
   **defer** — the platform setup returns no entity for that thermostat yet and schedules a
   retry; otherwise adopt, and never create a suffixed duplicate.
4. Once the identifier is settled, `async_update_entity(entity_id, new_entity_id=target,
   config_entry_id=...)` and mark the entry with a stored adoption flag so that later runs skip
   the whole path — including across a handover to another hosting entry, where only
   `config_entry_id` is refreshed.

Why not derive the identifier: the historical identifier derives from the *device name*, which
the user may have renamed, and the plugin's identifier derives from the VTherm unique id. They
diverge in both directions. Why not a migration on the core side: the proposal scopes the core
removal out, and a plugin cannot wait for another integration's release.

Side effect used deliberately: because the identifier is adopted, `async_get_last_state()`
returns the historical on/off for free, so the restore cascade needs no migration code. The
cascade is: stored extra data → dedicated-entry seed → last state of the adopted identifier →
off.

### 8. Two entry shapes, resolved flat

`global` entry (`unique_id = DOMAIN`, created by the configuration flow when missing) and dedicated
entries (`unique_id = f"{DOMAIN}-{vtherm_uid}"`). Resolution is `dedicated` → `global` →
defaults, with **no** per-key fallback from the global entry into a dedicated one. The
alternative — partial inheritance — was rejected: it makes a dedicated entry's behaviour depend
on a global edit made later, and the card could no longer say what a value is.

`CONFIG_FIELDS` is a single ordered tuple of `ConfigField(key, kind, min, max, step, unit)`
consumed by the options form builder, the WebSocket write validator and the card's layout. One
declaration means the form cannot drift from the validator. Writes are validated all-at-once and
report every faulty key, so the card can mark several fields in one round trip.

The global entry is **optional**. Setting up the integration creates no entry: a fresh
installation resolves every thermostat to the built-in defaults, and the global entry exists only
once the configuration flow has created it. That is what lets an installation keep the plugin's
inert defaults until someone configures it. It no longer lets a user configure one thermostat
without adopting installation-wide settings: the flow creates the global entry first, and a
dedicated entry is refused while it is missing, because a dedicated entry is seeded from the
global one and a value nothing can be compared against is not a setting.

The configuration flow therefore has **no menu**. It creates the global entry when it is missing
and opens the thermostat form otherwise. The menu it used to show asked a question with one
answer: on a bare installation, "add the default settings" immediately ended the flow, so the
only real choice was the thermostat branch, and offering it alongside a one-click dead end made
the integration look like it had two entry points when it had one. The sibling VTherm plugins
(`vtherm_pellet_stove`, `vtherm_smartpi`, `vtherm_auto_start_stop`, `vtherm_hysteresis`) all
behave this way, which confirms it as the convention rather than a local preference.

Creating the global entry and then configuring a thermostat in the same flow run was considered
and rejected. `async_create_entry` is the flow's exit: continuing past it means creating the
entry imperatively through `hass.config_entries.async_add(ConfigEntry(...))`, which duplicates
what the flow manager does right after a `create_entry` result — unique-id checks, the unload
and replacement of a conflicting entry, the usage report for a duplicate unique id, the save.
Owning that path to save one click is a bad trade, and it would diverge from every sibling
plugin.

Because no entry is created at setup, the switch cannot be tied to one. It is **hosted** by
whichever of the thermostat's entries is loaded and carries the platform: the dedicated entry
first, the global entry as fallback, and nothing when neither is loaded. The switch therefore
carries values and identity but never determines which entry owns them: adding a dedicated entry
moves the switch to it, removing that entry moves it back to the global one, and removing the
global entry takes it away only when no dedicated entry can host it. The `entity_id` and the
on/off state are preserved across every handover, because the handover rewrites the registry
row rather than recreating the entity.

A dedicated entry therefore carries values, and hosts the switch while it is loaded. Deleting it
deletes no switch as long as another entry can host it.

### 9. One implementation per thermostat, two switches never coexist usefully

While the core still ships its feature, both switches exist. The plugin does not detect or fight
it: the double-adoption case is an installation concern, handled by turning the core switch off
before turning the plugin's on. Attempting runtime arbitration would require reading the core
switch, which the design forbids.

### 10. The trace is plugin data under a plugin key

`underlying_diagnostics` and the dashboard `underlying_temperature_tracking` block disappear
with the core. The plugin publishes its own attribute, under its own key, with its own bounded
shape, and its own widget reads it. It does not reuse the removed key, so a dashboard that still
looks for the core block simply finds nothing — the correct post-removal behaviour.

The trace is a `deque` of bounded length on the manager, serialized on demand into the attribute.
Serializing on read (rather than maintaining a dict) keeps the write path synchronous and cheap,
which matters because it runs inside a 10 s-budget hook.

### 10a. The budget is published next to the trace

The budget is the other thing a user needs in order to read the trace: an entry saying the value
was not followed because of the budget means nothing without the count that produced it, and a
budget that silently runs out looks like the feature has stopped working. So `BudgetState` is
published too, under a second key of the plugin, present and absent exactly like the trace.

It is serialized as the four raw facts — consumed, maximum, exhausted, reason — and not as a
remainder. The core tolerates a bounded overshoot: an accepted demand can push the count past the
maximum, so a remainder computed with a subtraction can go negative, and any client that displays
it would show nonsense. Withholding the remainder makes the negative value unrepresentable rather
than merely unrendered, so every present and future client is safe by construction. `exhausted` is
computed on the manager, where `max_induced_commands = 0` already means "feature disabled,
budget spent", so the client never has to re-derive that rule and never renders 0/0 as available.

A fifth field joins the four while an inactivity window is armed: `restore_at`, the ISO instant
of the next restore, `null` when no window is armed. It is an instant and not a remaining
duration for the same reason the remainder is withheld: the attribute is a snapshot, so a
duration computed at publish time is already wrong when the state is read, and only an instant
stays true inside it. Deriving the deadline in the client from `budget_reset_delay_sec` is
rejected outright — it would read a printed setting as a rule, and be wrong on every path that
arms the window from a different starting point. The field is written from the clock the trace
already uses, and only when that clock carries a timezone: a naive ISO string would be parsed by
a browser as local time, so on a clock without an offset the deadline is withheld and the widget
shows no countdown. A missing countdown on an unusable clock is worth more than a wrong one.

The client's display is therefore the consumed count against the maximum, plus an exhausted
marker driven by the published flag, plus the time left before `restore_at` when it is stated.
Nothing is computed that Python did not state, except the one subtraction the instant exists
for — and it is clamped at zero, because a state read a moment after the deadline must read as
nothing left rather than as a negative duration.

That subtraction needs a clock that advances, which no published attribute provides: a countdown
rendered once would freeze until the next state change. The widget therefore schedules its own
tick at the instant the displayed value actually changes — the next whole minute before the
deadline, since the countdown is stated in floored minutes — rather than polling every second
for a number that only moves once a minute. Under a minute the label is "less than a minute"
rather than "0 min", which would read as expired while the window is still running. The timer is
cleared with the element, so a removed widget leaves no interval behind.

Cost: one more field in a dict already built synchronously, one `datetime` per armed window, and
one timer per mounted widget. Both are negligible next to the trace serialization, and the
timer only reschedules when the deadline it is counting to changes.

Rejected alternative: a single combined attribute carrying the trace and the budget. It would
couple two independent lifetimes — the trace survives a budget reset, the budget changes on paths
that record no entry — and would force every trace reader to ignore a section it does not need.
Rejected too: publishing the remainder instead of the flag. It moves a domain rule into the
client, and the overshoot makes the value ambiguous exactly where it matters most. Rejected
also: publishing `reset_in_sec` and letting the client tick it down. The value is stale on
arrival, and a client that trusted it would drift by exactly the time the dashboard spent
processing the state.

### 11. The diagram is a pure function of the draft

The card computes the scenario from the draft values, client-side, with the same arithmetic the
policy uses: `candidate_delay_sec`, `off_settle_delay_sec`, `max_induced_commands`,
`ambiguity_step_ratio`, `restart_candidate_on_duplicate`. The scenario is a fixed event list
(report equal to the last command → echo; report inside one step → ambiguous; report after an
off → blocked; two reports in a row → first delayed then applied; further reports → budget
ceiling), and the drawing places each verdict according to the values.

`budget_reset_delay_sec` is deliberately absent from that list: the frozen scenario spans 105 s
against a 300 s default, so a restoration could never be drawn, and the card does not pretend to
model it. Reacting to it would mean inventing an event the real policy does not produce.

Alternatives rejected:

- *Replaying Home Assistant history*: it would show what happened, not what will happen, and it
  needs server data the card does not need — the user rejected a diagnostic chart explicitly.
- *A server-computed decision journal*: it duplicates the policy, so the drawing could diverge
  from the real behaviour, and it makes the card depend on a WebSocket round trip.

Given the frozen scenario, the drawing must visibly react to each field or it teaches nothing;
the specs require that, and the tests assert it per field.

Rendering rules: hand-written inline SVG with a viewBox in the same coordinate style as the
dashboard diagram library, but wider (`0 0 360 140`) than the library's `240x96` because verdict
labels and a budget counter share the space. Use SVG templates for dynamic SVG children and
local shadow-root styles bound to inherited Home Assistant theme variables; dashboard classes
outside the shadow root cannot style the diagram. Process reports and candidate deadlines
in chronological order so replaced candidates never produce a command. Text comes only from
the translation catalogue. Numbers are
formatted with `Intl`. The drawing lives inside the card; it is not passed through the field-level
help slot, whose diagram registry is closed to plugins.

### 12. Card layout: declared grid, computed alignment

The card body is a CSS grid with `grid-template-columns: repeat(3, minmax(0, 1fr))` on a wide
container and a media/container query reducing it to two then one column. The action row is
`display: flex; justify-content: flex-end;` with a destructive action isolated by
`margin-right: auto`. Alignment is verified in tests on the **computed** `justify-content`, not on
the rendered child order — the DOM order cannot distinguish a right-aligned row from a
left-aligned one, and the previous attempt got this wrong.

The save path sends only the dirty fields, built by diffing the draft against the effective
values. A refused write keeps the draft and marks the offending fields, so nothing the user typed
is lost.

### 13. One card, two scopes: a shared element with a central mode

Both pages share the same form implementation, field table, validation errors and drawing.

Use distinct element entry points for the two hooks, sharing the form implementation. A
missing thermostat ID on the thermostat contribution is not permission to address the central
entry:

- the read and the write omit the thermostat field, which the commands accept as absent and which
  resolves to the global entry;
- the scope sentence says where the values come from, and no scope switch is drawn — there is no
  thermostat to be specific to, so an override action would be a promise the page cannot keep;
- an absent global entry leaves the page read-only with the reason stated, which is the same
  behaviour as a thermostat whose values are built-in defaults.

On the thermostat page, inherited values are read-only. The scope command creates a dedicated
entry with a copy of the stored values or, after confirmation, removes only the named dedicated
entry. Save and scope mutations carry the scope and owning entry ID the user saw. The server
validates authorization, thermostat eligibility and that expected ownership before any
mutation. Serialize configuration mutations that await a lifecycle operation.

Use the entry lifecycle to refresh affected managers after an actual addition or removal.
In particular, the removal notification must be handled after the entry is no longer
resolvable, not during unload. Return a distinct runtime error if persistence succeeds but the
affected managers could not apply the values. On the UI, associate each request with the
current target and mount, and disable conflicting edits while a mutation is pending.

The widget resolves the dashboard's config-entry ID with the public SDK registry helper and
uses the native dashboard frame. Treat injected host properties as writable, reactive inputs;
use a separate internal name for the locale used to format values.

### 14. Module layout mirrors the validated sibling plugin

Adapted from `vtherm_auto_start_stop` / `vtherm_pellet_stove`, so that reviewers and future
maintainers read the same shapes:

```
custom_components/vtherm_follow_device_changes/
  __init__.py          setup/unload, reconcile pass, factory registration, static path, UI registration
  const.py             DOMAIN, CONFIG_FIELDS, DEFAULT_OPTIONS, verdicts, CSS/theme names
  config_flow.py       global + dedicated flows, reconfigure, options flow
  config_store.py      find entries, resolve effective, validate, seed a dedicated entry
  registry.py          eligible thermostats, hosting entry + entity_id adoption
  switch.py            one switch per thermostat, hosted by the applicable loaded entry
  entity.py            shared restore cascade; the switch takes the thermostat's device entry
  factory.py           FeatureManagerFactory: name / supports / create
  manager.py           the policy: observations, candidates, budget, trace
  trace.py             bounded deque, serialization, verdict vocabulary
  websocket.py         config read/write API on top of config_store
  translations/        en.json, fr.json
  www/                 built bundle (committed, HACS ships it as-is)
ui/                    TypeScript sources, vite config, vitest suites
```

## Risks / Trade-offs

- **Budget overshoot in one step** (`≤ nb_underlyings - 1`) → accepted and documented; bounded,
  cannot loop, and each admission needs a fresh observation and each send consumes a unit.
- **Blind window during valve recalibration** → accepted; `accepts_external_demands` is false
  there, and compensating would mean reading the recalibration state, which is core-private.
- **Two switches during the transition** → installation constraint documented in the README: turn
  the core switch off before enabling the plugin's. No code guard, by explicit decision.
- **A deleted legacy switch is adopted rather than recreated** → its registry row is rewritten in
  place (`platform`, `unique_id`, `config_entry_id`), so the `entity_id`, the device and the
  restored on/off state survive. Guarded by `entity_sources` plus `SETUP_IN_PROGRESS`, because a
  thermostat still setting up may recreate the entity it owns; outside those two conditions the
  core no longer has code that publishes it.
- **`entity_id` adoption races** a core that still holds the identifier → deferral plus retry;
  the adoption never accepts a suffixed identifier, so the worst case is a late switch, not a
  duplicate.
- **A renamed historical switch is invisible to suffix matching** → mitigated by also matching
  the historical unique-id suffix in `deleted_entities`, and by the adoption flag stored on the
  entry so the path runs once.
- **The drawing could drift from the policy** → the scenario is arithmetic on the same five
  values it draws, with no policy code shared by copy; the tests assert the drawing reacts per
  field, and the verdict vocabulary is defined once in `const.py` and once in the UI catalogue.
- **The inactivity reset could hide a real loop** → it restores the budget without any user
  gesture, so a genuinely oscillating equipment can now spend 10 commands every 5 minutes
  instead of stopping for the day. Accepted: the restored budget still requires a fresh
  observation per command, the overshoot bound of §4 is unchanged, and a delay of `0` gives the
  core's behaviour back to anyone who prefers it.
- **A `True`/`0` falsiness bug on temperatures** → every numeric comparison is written
  explicitly (`is not None`, `== 0`), never `if value:`, because a setpoint of `0` and an empty
  batch are both legitimate.
- **The bundle must be committed** → HACS ships the file, so a user never runs a build; the
  build is run locally, the output committed under `www/`, and the CI job
  (`.github/workflows/ui.yml`) rebuilds it only to prove the committed bytes still match the
  sources, failing on a stale bundle.
- **Hook timeouts** → the observation handler does only synchronous work and schedules; it never
  awaits the debounce, which would exceed the 10 s budget.

## Migration Plan

1. Publish the repository with the built bundle, so HACS installs a working integration.
2. Document the transition in the README: turn the core switch **off** before turning the
   plugin's switch **on**, and expect the switch to adopt its existing identifier.
3. Deploy and verify on a test instance: the switch adopts its identifier, keeps its restored
   state, and drives the policy. The configuration flow creates the global entry on the first
   add, so the sequence to check is: first add creates it and stops, second add configures one
   thermostat.
4. Rollback is uninstalling the plugin: the core feature is untouched, and the adopted
   identifier returns to being an orphan the core did not own — the core switch keeps working.
5. The core removal lands later, in the core's own release; this plugin needs no change then.

## Open Questions

- Whether the deferred adoption needs a dedicated retry scheduler or can reuse the reconcile pass
  driven by the entry and registry subscriptions — answered in favour of both: a bounded timer for
  the deferred case, and the reconcile pass for hosting and class changes.
- Whether the overview widget should later show a short history instead of the last few
  decisions — deferrable, the trace already carries the data.
