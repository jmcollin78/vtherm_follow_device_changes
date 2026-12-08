# follow-observability Specification

## Purpose

Records, for a bounded recent period, what the policy decided for every change it saw, and
shows those real verdicts and the state of the induced-command budget on the thermostat
overview — including the time left before that budget is restored — so that a user can tell
why a value reported by the equipment was or was not followed, how much of its loop
protection is left, and when it comes back.

## Requirements

### Requirement: Bounded decision trace per thermostat

The policy SHALL keep, per thermostat, a bounded trace of the decisions it took, each entry
carrying at least the equipment, the observed value, the verdict, the reason and the time. The
trace SHALL be bounded and SHALL discard its oldest entries rather than growing without limit
or losing the most recent ones.

#### Scenario: Trace holds the most recent decisions

- **GIVEN** a trace with a maximum number of entries
- **WHEN** more decisions are taken than the maximum
- **THEN** the trace keeps the most recent ones
- **AND** its size never exceeds the maximum

#### Scenario: Trace entries carry the verdict and its reason

- **WHEN** a decision is recorded
- **THEN** the entry names the equipment, the observed value, the verdict and the reason

### Requirement: One verdict vocabulary

Every decision SHALL be reported with a verdict taken from one closed vocabulary, and a verdict
SHALL mean the same thing in the trace, in the logs and in the diagram shown in the
configuration card. The vocabulary SHALL NOT grow for a restoration of the budget: restoring it
decides nothing about an observed change, so it produces no trace entry.

#### Scenario: Applied verdict

- **WHEN** a change becomes an intention of the thermostat
- **THEN** the verdict is applied

#### Scenario: Ignored verdicts are distinguished

- **WHEN** a change is not followed
- **THEN** the verdict distinguishes an echo, an ambiguous value, a value inside the post-off
  window, a value out of bounds, a value beyond the budget, and an alignment refusal

#### Scenario: Restoring the budget records no decision

- **GIVEN** a consumed budget and no observed change
- **WHEN** the configured inactivity period elapses and the budget is restored
- **THEN** the trace receives no entry
- **AND** no verdict is reported for the restoration

### Requirement: Trace published as an attribute of the thermostat

The trace SHALL be readable from the thermostat state without a dedicated call, so that the
dashboard can show it with the data it already holds, and the trace SHALL disappear cleanly
when the policy is disabled or removed.

#### Scenario: Attribute present while the policy is enabled

- **GIVEN** a thermostat whose switch is on
- **WHEN** its state is read
- **THEN** the trace is available under an attribute key owned by this integration

#### Scenario: Attribute absent while the policy is disabled

- **GIVEN** a thermostat whose switch is off
- **WHEN** its state is read
- **THEN** no trace of this integration is published

#### Scenario: Trace does not impersonate the thermostat integration

- **WHEN** the trace is published
- **THEN** it is carried under a key of this integration
- **AND** it does not reuse or emulate a key of the thermostat integration

### Requirement: Budget published alongside the trace

The induced-command budget state SHALL be readable from the thermostat state under its own
attribute key of this integration. It SHALL expose the consumed count, the maximum, whether
the budget is exhausted, the current reason and, while an inactivity window is armed, the
instant of the next restore. It SHALL NOT expose a precomputed remainder, nor a precomputed
remaining time.

#### Scenario: Budget carries the counts and the reason

- **WHEN** the budget state is published
- **THEN** it carries the consumed count, the maximum, the exhausted flag and the reason
- **AND** it carries no precomputed remainder
- **AND** it carries no precomputed remaining time
- **AND** no display can derive a negative quantity from an accepted overshoot

#### Scenario: Budget states when the next restore happens

- **GIVEN** a consumed budget with an inactivity window armed
- **WHEN** the budget state is published
- **THEN** it carries the instant at which the budget will be restored
- **AND** it carries that instant rather than a remaining duration
- **AND** the instant is stated by the integration, not derived by the reader from the period

#### Scenario: No restore instant while no window is armed

- **GIVEN** a thermostat whose budget is untouched, or whose inactivity period is zero
- **WHEN** the budget state is published
- **THEN** the budget is still published
- **AND** it states no restore instant
- **AND** it does not state an instant that has already passed

#### Scenario: Restoring or rearming withdraws the stale instant

- **GIVEN** a published budget carrying a restore instant
- **WHEN** the budget is restored or the window is disarmed without a new window being armed
- **THEN** the published budget states no restore instant
- **AND** no instant from the previous window survives the change

#### Scenario: Budget present while the policy is enabled

- **GIVEN** a thermostat whose switch is on
- **WHEN** its state is read
- **THEN** the budget state is available under an attribute key owned by this integration
- **AND** that key is distinct from the key carrying the trace

#### Scenario: Budget absent while the policy is disabled

- **GIVEN** a thermostat whose switch is off
- **WHEN** its state is read
- **THEN** no budget state of this integration is published

#### Scenario: Budget with a zero maximum is exhausted, not missing

- **GIVEN** a thermostat whose configured maximum is zero
- **WHEN** its state is read
- **THEN** the published budget reports an exhausted state
- **AND** it is not reported as an absent or unknown value

#### Scenario: Restoring the budget republishes it

- **GIVEN** a published budget reporting a consumed count greater than zero
- **WHEN** the budget is restored to its full allowance without any new decision being taken
- **THEN** the published budget reports the restored count
- **AND** the trace is left unchanged by that restore

#### Scenario: Rearming the budget republishes it

- **GIVEN** an exhausted published budget
- **WHEN** the budget is rearmed on an external command
- **THEN** the published budget reports the rearmed state and its reason
- **AND** the published budget states no restore instant
- **AND** no decision entry is recorded for the rearm alone

### Requirement: Overview widget shows real verdicts

The integration SHALL contribute a widget on the thermostat overview showing the recent
decisions of that thermostat and the state of its induced-command budget, visible only for a
thermostat where the policy is enabled, and SHALL show a missing value explicitly rather than
an invented one.

#### Scenario: Widget visible when the policy is enabled

- **GIVEN** a compatible thermostat whose switch is on
- **WHEN** the overview of that thermostat is displayed
- **THEN** the widget of this integration is shown

#### Scenario: Widget hidden when the policy is disabled

- **GIVEN** a compatible thermostat whose switch is off
- **WHEN** the overview of that thermostat is displayed
- **THEN** the widget of this integration is not shown

#### Scenario: Missing data is shown as missing

- **GIVEN** a thermostat with no recorded decision
- **WHEN** the widget is shown
- **THEN** it displays an explicit empty state
- **AND** it does not display a zero or a fabricated value

#### Scenario: Widget shows the consumed budget against its maximum

- **GIVEN** a thermostat with a published budget
- **WHEN** the widget is shown
- **THEN** it displays the consumed count against the maximum
- **AND** it marks the budget as exhausted once the consumed count reaches the maximum

#### Scenario: Widget never shows a negative remainder

- **GIVEN** a published budget whose consumed count exceeds its maximum
- **WHEN** the widget is shown
- **THEN** the display remains a consumed count against a maximum
- **AND** no negative quantity is displayed

#### Scenario: Budget missing is shown as missing

- **GIVEN** a thermostat whose state carries no published budget
- **WHEN** the widget is shown
- **THEN** it displays a missing value explicitly
- **AND** it does not display a zero budget

#### Scenario: Widget counts down to the next restore

- **GIVEN** a published budget carrying a restore instant in the future
- **WHEN** the widget is shown
- **THEN** it displays the time left before that restore, alongside the counts
- **AND** the time left is derived from the instant the integration stated
- **AND** it is refreshed as the time passes, not only when the next decision is taken

#### Scenario: The countdown never shows a negative time

- **GIVEN** a published budget whose restore instant has just passed
- **WHEN** the widget is shown before the new budget state arrives
- **THEN** the time left reads as nothing left rather than a negative duration
- **AND** no quantity grows as the instant recedes

#### Scenario: No countdown while no window is armed

- **GIVEN** a published budget stating no restore instant
- **WHEN** the widget is shown
- **THEN** it displays no countdown
- **AND** it does not display a zero or an infinite time left

#### Scenario: Dashboard entry identifier resolves to the thermostat state

- **GIVEN** the dashboard provides the VTherm config-entry ID, not its climate entity ID
- **WHEN** the widget is considered for that thermostat
- **THEN** its visibility and content use the climate entity found through the VTherm device registry
- **AND** absent registries or an unavailable thermostat do not produce a misleading empty trace

#### Scenario: Trace and language refresh without remounting

- **GIVEN** the widget is mounted in the dashboard's own widget frame
- **WHEN** the trace, the published budget or the interface language changes
- **THEN** the widget updates without reloading the overview
- **AND** the widget does not add a second card frame

### Requirement: Widget survives the absence of the dashboard

The widget contribution SHALL be declared only when the dashboard is present, and its absence
SHALL NOT affect the policy, the switch or the configuration.

#### Scenario: Dashboard installed later

- **GIVEN** the integration installed without the dashboard
- **WHEN** the dashboard is installed and the integration is set up again
- **THEN** the contribution is declared
- **AND** the policy keeps working as before

#### Scenario: No declaration without the dashboard

- **GIVEN** the dashboard is absent
- **WHEN** the integration is set up
- **THEN** no contribution is declared
- **AND** no error is logged for that absence alone

### Requirement: Declared contributions are removed cleanly

The contributions declared to the dashboard SHALL be removed when the integration is unloaded,
and SHALL be declared again on a reload without duplication.

#### Scenario: Unload removes the contribution

- **WHEN** the integration is unloaded
- **THEN** its contribution is no longer declared

#### Scenario: Reload declares it once

- **WHEN** the integration is reloaded
- **THEN** its contribution is declared exactly once
