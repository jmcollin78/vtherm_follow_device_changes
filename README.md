# vtherm_follow_device_changes

A [Versatile Thermostat](https://github.com/jmcollin78/versatile_thermostat) plugin
that follows the setpoint changes made **on the physical device** and applies them
to the thermostat, with a bounded debounce, an echo filter, a post-off window and a
budget against command loops.

The plugin is a *feature manager* of Versatile Thermostat: it does not replace the
thermostat, it plugs into it through `vtherm_api`. It replaces a built-in feature of
the core whose behaviour is now configurable per thermostat.

- [What it does](#what-it-does)
- [Installation](#installation)
- [Turning the core feature off](#turning-the-core-feature-off)
- [The switch](#the-switch)
- [Settings](#settings)
- [Dashboard card and widget](#dashboard-card-and-widget)
- [Accepted limitations](#accepted-limitations)
- [Development](#development)
  - [Python](#python)
  - [Dashboard bundle](#dashboard-bundle)
  - [Continuous integration](#continuous-integration)
  - [Releases](#releases)

## What it does

When someone turns the knob, presses a button on the TRV, or otherwise changes the
target temperature **on the equipment itself**, the thermostat sitting above that
equipment has no idea it happened. Enabled, this plugin notices the change and
forwards it to the thermostat as an ordinary user gesture, so the thermostat's
regulation and its regime follow the physical reality instead of fighting it.

A change is not forwarded blindly. Before a command is emitted, the plugin checks:

| Check                   | Why                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Echo**                | A report equal to the value the plugin itself just sent is its own reflection, not a user gesture.             |
| **Ambiguity**           | A report within a few steps of the last sent value cannot be told apart from a rounding artefact.              |
| **Bounds**              | A value outside the thermostat's own minimum and maximum is refused rather than clamped.                       |
| **Post-off window**     | The equipment reports its own "off" setpoint right after being switched off; that is not a gesture.            |
| **HVAC mode alignment** | A mode reported by one equipment while another still reports the previous one is a transition, not a decision. |
| **Budget**              | A device that keeps reporting new values cannot induce an unbounded number of commands.                        |
| **Gate**                | With the switch off, nothing happens at all.                                                                   |

Every verdict — forwarded, ignored as an echo, refused as ambiguous, held back by
the budget — is recorded in a bounded trace and published as a thermostat
attribute, which is what the widget displays.

## Installation

### HACS

1. In HACS, open **Integrations** → the three-dot menu → **Custom repositories**.
2. Add `https://github.com/jmcollin78/vtherm_follow_device_changes` with category
   **Integration**.
3. Install it, then restart Home Assistant.

The built dashboard bundle is committed under
`custom_components/vtherm_follow_device_changes/www/`, so HACS installs a working
integration with **no build step**.

### Manual

Copy `custom_components/vtherm_follow_device_changes/` into your Home Assistant
`config/custom_components/` folder and restart.

### Requirements

- Home Assistant 2024.1 or later.
- Versatile Thermostat, installed and configured.
- `vtherm_api>=0.14.1` (declared in the manifest, installed by Home Assistant).

`vtherm_dashboard` is **optional**. Without it the plugin, the switch and the
policy work exactly the same; only the configuration card and the widget are
absent, and no error is logged for that absence.

## Turning the core feature off

This is the one step that matters, and it is the one step that is easy to forget.

The core Versatile Thermostat has its own "follow the underlying device changes"
switch. This plugin **takes over its entity identifier** on first setup, so the
entity you already have keeps its identity — but the core feature must be
disabled, or both implementations will react to the same report and the second
one will see the first one's command as an echo.

1. Open the thermostat in Home Assistant.
2. Find the core switch whose entity id ends with
   `_follow_underlying_temp_change` (its friendly name is built from the
   thermostat name, so it reads "*your thermostat* follow underlying temperature
   change").
3. **Turn it off.**
4. Turn this plugin's switch on, from the same device page.

Do this before enabling the plugin's switch. Doing it the other way round is not
destructive — the plugin refuses rather than doubles — but the thermostat may
emit one redundant command while both are on.

## The switch

The plugin creates **one switch per eligible thermostat**, at install time, without
requiring any configuration:

- It is attached to the **thermostat's device**, not to the integration's, and its
  entity category is *config*, so it sits with the other settings of that
  thermostat.
- It adopts the **historical identifier** of the core switch. The entity you
  already had keeps its entity id, its name and its place in your dashboards and
  automations. The old entity moves to the plugin's ownership; nothing else about
  it changes.
- If the identifier is still held by the core when the plugin is set up, the
  plugin **waits and retries** instead of creating a suffixed duplicate. A
  suffixed duplicate would be a second entity reacting to the same device, which
  is precisely what causes command loops. The retries are bounded, so an
  identifier held by somebody else is not chased forever; the next registry
  change still tries again.
- If the identifier belongs to an **unrelated** entity, setup fails for that
  thermostat with a message naming the conflicting entity, and the other
  thermostats are unaffected.

Only thermostats declaring `thermostat_over_climate` are eligible: a thermostat
over a switch or over a valve drives no underlying climate entity, so it has no
device setpoint to follow. Valve *regulation* is a mode of an `over_climate`
thermostat, not another type, so those thermostats are eligible. A thermostat
created after installation gets its switch on the next registry change, without
reinstalling anything; a thermostat deleted or reconfigured to an incompatible
type loses its switch while the others keep theirs.

Turning the switch **off** stops the policy and discards whatever it was about to
decide. It never touches the stored configuration: turning it back on resumes with
exactly the values that were in force.

## Settings

Five settings, per thermostat (a *dedicated* entry) or installation-wide (the
*global* entry). A dedicated entry **replaces** the global one entirely rather
than overriding individual keys, so a configured thermostat is never a silent mix
of two scopes.

The global entry holds installation-wide defaults and is created by the
configuration flow, **never by setup**. The first **Add integration** creates it
with the built-in values and stops there — no menu, no form, since the entry
carries the defaults and is edited afterwards from the integration's options. The
next **Add integration** opens the thermostat form directly, because the only
thing left to add is a configuration for one thermostat. Repeat it as many times
as there are thermostats to configure.

A dedicated entry is only created once the global entry exists: it is seeded from
it, so there is nothing to seed an override from before that. The central
configuration is also what the dashboard's central page edits.

| Setting                                   | Key                              | Default | Bounds  | Unit     | What it does                                                                                                                                                             |
| ----------------------------------------- | -------------------------------- | ------- | ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Debounce before adopting a setpoint       | `candidate_delay_sec`            | 5       | 1 – 30  | s        | How long the equipment must report the same setpoint before the plugin forwards it. A repeated identical report does not restart it by default.                          |
| Post-off window                           | `off_settle_delay_sec`           | 15      | 0 – 120 | s        | Setpoint reports arriving within this window after an off command are ignored. **0 disables the window.**                                                                |
| Commands allowed per intention            | `max_induced_commands`           | 10      | 0 – 20  | commands | The number of extra followed changes the plugin may apply for one user gesture. One followed change costs one unit, however many equipments it drives. **0 suspends induced commands entirely.** Ordinary thermostat commands are never counted. |
| Budget reset period                       | `budget_reset_delay_sec`         | 300     | 0 – 3600 | s       | How long the budget stays as it is after the last command the plugin induced. Once this period elapses without any induced command, the budget is restored. **0 disables the automatic reset: only a gesture on the thermostat restores the budget then.** |
| Ambiguity threshold (in steps)            | `ambiguity_step_ratio`           | 1       | 0 – 5   | steps    | A reported setpoint whose gap to the last sent one does not exceed this many equipment steps is treated as a rounding artefact and ignored. **0 keeps only the exact echo; 1 ignores a one-step report; 5 tolerates up to five steps.** |
| Restart the debounce on a repeated report | `restart_candidate_on_duplicate` | off     | —       | —        | When on, a report repeating the pending one waits the debounce again *from now*. Off keeps the first deadline.                                                           |

The debounce ceiling is **30 s**, the core's preset-expiration hold limit: a
configured debounce can never outlive the guarantee the thermostat gives about its
own timed preset. Every default satisfies its own bounds.

The values are declared once, in `CONFIG_FIELDS`, and that single declaration
drives the config flow, the options form and the dashboard write path. A value
accepted by one is accepted by the others, and a value changed in the declaration
changes the form.

## Dashboard card and widget

These require `vtherm_dashboard`. With the dashboard present, the plugin:

- serves its bundle under `/vtherm_follow_device_changes_static/`, versioned by the
  manifest version so an update is picked up instead of a cached file;
- declares itself to the dashboard once, and withdraws the declaration on unload
  so a reload declares it again instead of duplicating it.

The **configuration card** shows the six settings of the selected thermostat with
the scope in force, seeded from the effective values. Discard restores them; save
sends only the fields you changed. A refused save keeps your draft and marks the
faulty field with the reason, and reports **every** faulty key at once. Below the
form, a drawing replays what the current values would do to a set of sample
reports — drawn from the values only, never from a recorded history, so it is the
same drawing on a thermostat that has never decided anything.

On a thermostat's page, inherited central values are read-only. **Use dedicated
settings** copies the current central values without changing how the thermostat
behaves. **Return to central settings** asks for confirmation, deletes only
that thermostat's dedicated settings, and applies the current central values.
These scope actions take effect immediately, independently of Save and Discard.
They do not change the follow switch. Only Home Assistant administrators can
read or change these settings through the dashboard. If a change is saved but
cannot be applied to a running thermostat, the card reports that separately.

The same card is also offered in the **central configuration** of the dashboard,
under *Optional features*, next to the pages of the sibling plugins. That page
belongs to the installation rather than to a thermostat: it reads and writes the
**global** entry, states that scope, and offers no action that would make the
values specific to one thermostat. When no entry exists yet it is read-only, since
there would be nothing to write to.

The **widget** shows the recent verdicts of the thermostat and, above them, the
state of its induced-command budget. It is visible only while the switch is on,
and displays an explicit empty state when nothing has been decided yet: an absent
attribute means *the policy is off*, an empty one means *it is on and has decided
nothing*, and the widget never shows a zero it did not observe.

The budget line reads the consumed count against the maximum — `Budget 3 / 10` —
and marks it exhausted once the count reaches the maximum. It deliberately shows
the two published counts and never a remainder: the policy admits a demand already
in flight when the ceiling is reached, so the count can pass the maximum and a
subtracted remainder could be negative. A thermostat whose state carries no budget
shows a missing value, not a zero — "nothing published" and "nothing spent" are two
different facts.

While an inactivity window is armed the line also states when the budget comes
back: `next restore in 4 min`, counted down to the instant the integration
publishes. The instant is published rather than a remaining duration, because a
duration would already be stale by the time the state is read; the widget derives
the minutes itself and redraws at the boundary where the label changes, so the
countdown advances without waiting for the next decision. Minutes are floored, and
under a minute the line says "less than a minute" rather than `0 min`. Once the
instant has passed — the state not yet republished — the countdown disappears
instead of going negative, and when no window is armed the line shows the budget
alone rather than a countdown to nothing.

## Accepted limitations

Four behaviours are deliberate, and knowing them saves a confusing diagnosis.

### The budget counts demands, not the commands a demand sends

The budget does not count commands. It counts the **demands** the plugin submits,
one unit each, however many equipments a demand reaches. A thermostat over
four underlyings therefore spends one unit per followed change, exactly like a
thermostat over one, and the ceiling no longer depends on the size of the
installation. This is the intended rule, not an approximation: the budget exists
to break command loops, and a loop needs a fresh admitted demand per step, so
counting demands already bounds it.

### The budget can overshoot by the demands already in flight

The budget is charged when a command is actually **sent**, through the core's
command-sent hook — not when the plugin is about to submit the demand. A demand
the core refuses costs nothing, which is what makes the budget reflect reality
rather than intent.

The consequence: when several demands are already past the debounce and queued in
front of the send, the batch can complete more demands than the budget had left.
The overshoot is bounded by that in-flight set, never by the rate of reports, and
the ceiling still stops *new* demands the moment it is reached.

### The reset period bounds a burst, not a loop

An exhausted budget used to be a shutdown: the core restores it only on a gesture
on the thermostat, so a device left alone stayed unfollowed until someone touched
it. The budget is now restored by two paths — a gesture, and the **budget reset
period** (five minutes by default) elapsing without any command the plugin
induced. The period is measured from the last command actually sent, so a policy
that keeps inducing commands keeps its window moving.

The consequence works both ways. A thermostat nobody touches recovers by itself,
which is the point. A **self-oscillating** equipment — one that keeps reporting new
setpoints on its own — now gets up to ten commands per period instead of stopping
for the day. That is the deliberate trade: the budget still bounds a burst, but it
no longer bounds it forever. Raise the period, or set it to **0** to restore the
core's behaviour exactly — from then on only a gesture gives the budget back.

### Setpoint changes during a valve recalibration are not observed

While the thermostat runs a valve recalibration, it withholds or rewrites the
underlying observations. The plugin therefore takes **no decision** for a change
reported during that operation, and deliberately does not try to compensate for
what it did not see: guessing would mean inferring a user gesture from an artefact
of the recalibration.

If you turn a radiator during a recalibration, that turn is not followed. It has
to be repeated once the recalibration is over.

## Development

### Python

```bash
python -m venv .venv
.venv/bin/pip install -e .
.venv/bin/pip install -e ../vtherm_api
.venv/bin/pytest tests
```

The suite runs standalone: `tests/conftest.py` provides the minimal Home Assistant
surface the plugin imports, and loads the **real** `vtherm_api` package whenever it
can. Every stub is skipped when a real Home Assistant is importable, so the same
suite runs under `pytest-homeassistant-custom-component` unchanged.

### Dashboard bundle

```bash
cd ui
npm install
npm run typecheck
npm test
npm run build
```

`npm run build` writes
`custom_components/vtherm_follow_device_changes/www/vtherm-follow-device-changes.js`.
The output is **committed**: a HACS installation needs no build step, and the
release archive ships the file as it is in the repository.

The build is byte-for-byte reproducible — same sources, same lockfile, same Node
major, same output — so `tests/test_bundle.py` fingerprints it with a SHA-256. The
CI job in `.github/workflows/ui.yml` runs `npm run typecheck`, `npm test`, then
rebuilds the bundle and fails when the result differs from the committed one:
forgetting to rebuild is caught there rather than by a user whose dashboard loads
a stale card.

The dashboard owns these elements and writes its props onto them with
`Object.assign`, so an own property of the same name silently *replaces* a member
of the card. A contribution must therefore never declare anything called `hass`,
`narrow`, `values`, `errors`, `proposeChanges`, `draft`, `thermostatId` or
`centralValues`. `test/config-card.test.ts` injects all of them to keep that
guard honest.

### Continuous integration

Five workflows live in `.github/workflows`:

| Workflow | Runs on | What it checks |
| --- | --- | --- |
| `pytest.yml` | push on `main`, pull request | the Python suite, from `requirements_test.txt`, on Python 3.14 |
| `ui.yml` | changes under `ui/` or the committed bundle | typecheck, UI tests, bundle freshness |
| `hassfest.yml` | push, pull request, schedule | Home Assistant's own integration validators |
| `hacs.yml` | push, pull request, schedule | the HACS integration requirements |
| `release.yml` | a version tag, or manually | builds the ZIP and attaches it to the release |

The Python suite is installed from `requirements_test.txt` rather than from
`pyproject.toml`'s `test` extra, because `tests/conftest.py` stubs Home Assistant
itself: the list is the exact one the suite needs, with no Home Assistant
distribution behind it.

### Releases

`hacs.json` declares a `zip_release`, so HACS downloads an archive rather than the
repository. `release.yml` produces it: the integration folder is zipped at the
archive root, under the name `hacs.json` expects.

A release is cut by pushing a semver tag (`git tag 0.1.4 && git push origin 0.1.4`),
and the same workflow can be started by hand from the Actions tab with the tag to
release. It rewrites `manifest.json`'s version from the tag inside its own
checkout — the committed manifest keeps the last released version, which is what
`tests/test_manifest.py` pins. A tag carrying `alpha`, `beta` or `rc` publishes a
pre-release.

## Licence

MIT — see [LICENSE](LICENSE).
