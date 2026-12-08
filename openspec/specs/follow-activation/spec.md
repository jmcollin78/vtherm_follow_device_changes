# follow-activation Specification

## Purpose

Gives each compatible thermostat its own switch for following changes made on the equipment,
created without any prior configuration, attached to the thermostat device, hosted by whichever
of the integration's loaded entries can carry it, and preserving the identity of the switch that
the thermostat integration used to publish.

## Requirements

### Requirement: Switch created for every compatible thermostat

For every thermostat whose declared type is `thermostat_over_climate`, the integration SHALL
publish one switch on the thermostat device without requiring a dedicated entry or any user
configuration. Valve regulation SHALL be treated as a regulation mode of that type, not as a
reason for exclusion. A thermostat declaring another type SHALL never get a switch.

#### Scenario: Switch exists without any configuration of its own

- **GIVEN** two thermostats over a climate and no dedicated entry for either
- **WHEN** the integration is set up, through the global entry alone
- **THEN** one switch exists for each of the two thermostats

#### Scenario: Valve regulation is not a reason for exclusion

- **GIVEN** a thermostat declaring `thermostat_over_climate` whose regulation mode is
  `auto_regulation_valve`
- **WHEN** the integration is set up
- **THEN** the switch exists for that thermostat

#### Scenario: Other thermostat types get no switch

- **GIVEN** a thermostat declaring `thermostat_over_switch`, one declaring `thermostat_over_valve`
  and one declaring `thermostat_central_config`
- **WHEN** the integration is set up
- **THEN** none of those thermostats gets a switch, because none drives an underlying climate
  entity for the policy to follow

#### Scenario: Thermostat added after installation

- **GIVEN** the integration is set up
- **WHEN** a new thermostat over a climate is created
- **THEN** its switch is created without reinstalling the integration

### Requirement: Switch hosted by an applicable loaded entry

The switch of a thermostat SHALL be hosted by the thermostat's dedicated entry while that entry
is loaded, otherwise by the global entry while it is loaded. A switch SHALL be hosted whenever at
least one of those two entries is loaded; when neither is loaded, no switch SHALL exist for that
thermostat, and it SHALL be created once one of them is loaded.

#### Scenario: Dedicated entry hosts its switch

- **GIVEN** a thermostat with a dedicated entry and no global entry
- **WHEN** the dedicated entry is loaded
- **THEN** the thermostat gets its switch

#### Scenario: A dedicated entry hosts only the switch of its own thermostat

- **GIVEN** two thermostats over a climate, a dedicated entry targeting one of them and no global
  entry
- **WHEN** the switches are reconciled
- **THEN** only the targeted thermostat gets a switch
- **AND** the other thermostat stays without one until a host exists for it

#### Scenario: Switch moves to the dedicated entry when it is created

- **GIVEN** a thermostat with a switch hosted by the global entry
- **WHEN** a dedicated entry is created for that thermostat
- **THEN** the switch is hosted by the dedicated entry
- **AND** its entity identifier and its on or off state are unchanged

#### Scenario: Switch returns to the global entry when the dedicated entry is removed

- **GIVEN** a thermostat with a switch hosted by its dedicated entry
- **WHEN** that dedicated entry is removed
- **THEN** the switch is hosted by the global entry
- **AND** its entity identifier and its on or off state are unchanged

#### Scenario: No switch while no entry is loaded

- **GIVEN** a thermostat and neither a dedicated nor a global entry
- **WHEN** the switches are reconciled
- **THEN** no switch exists for that thermostat

#### Scenario: Removing the global entry hands the switch back

- **GIVEN** a thermostat with a dedicated entry and a switch hosted by the global entry
- **WHEN** the global entry is removed
- **THEN** the switch is hosted by the dedicated entry
- **AND** its entity identifier and its on or off state are unchanged

### Requirement: Switch attached to the thermostat device

The switch SHALL be attached to the thermostat's existing registry device, not to a device of
the integration, and SHALL be identified by the thermostat's stable unique identifier rather than
by the thermostat name or the tail of its entity identifier.

#### Scenario: No device declared by the integration

- **GIVEN** the switch of a thermostat created by this integration
- **WHEN** the device registry is inspected
- **THEN** the switch is owned by the thermostat's device
- **AND** the integration declares no device of its own, since a declared one would appear beside
  the thermostat device as a second one

#### Scenario: Device of the thermostat

- **WHEN** the switch of a thermostat is created
- **THEN** it belongs to the device of that thermostat

#### Scenario: Same switch across every host

- **GIVEN** a thermostat whose switch was hosted by the global entry
- **WHEN** the switch is hosted by the dedicated entry instead
- **THEN** it still belongs to the device of that thermostat
- **AND** no second device is created for the integration

#### Scenario: Renaming the thermostat keeps the switch

- **WHEN** the thermostat or its device is renamed
- **THEN** the switch stays attached to the same device
- **AND** its identity does not change

### Requirement: Historical entity identifier preserved

When a switch with the historical entity identifier of the previous implementation exists on
the same device, the new switch SHALL take over that exact identifier so that existing
automations and references keep working. The takeover SHALL be performed through the entity
registry and SHALL be idempotent.

#### Scenario: Existing identifier adopted

- **GIVEN** an entity of the previous implementation on the thermostat device with the
  historical identifier
- **WHEN** the switch is created
- **THEN** the new switch uses that exact identifier

#### Scenario: Renamed identifier preserved

- **GIVEN** a historical switch whose identifier was renamed by the user
- **WHEN** the switch is created
- **THEN** the new switch uses the renamed identifier

#### Scenario: Takeover is idempotent

- **WHEN** the takeover runs several times, including across restarts
- **THEN** the identifier is the same after every run
- **AND** no second switch is created

#### Scenario: A rename made after the takeover is not undone

- **GIVEN** a switch created by a takeover whose identifier the user then renamed
- **WHEN** the takeover runs again
- **THEN** the renamed identifier is kept

### Requirement: Never take another entity's identifier

The takeover SHALL NOT take an identifier owned by another entity, and SHALL NOT accept an
identifier automatically suffixed by the platform. When the historical identifier is still held
by the previous implementation, the creation SHALL be deferred rather than falling back to a
suffixed identifier. An identifier owned by an unrelated entity SHALL fail the creation with an
explicit error naming that entity, and SHALL leave the other entity's identifier untouched.

#### Scenario: Conflict with an unrelated entity

- **GIVEN** the historical identifier is owned by an entity that is not a switch of the
  previous implementation on the same device
- **WHEN** the switch creation runs
- **THEN** the creation fails with an explicit error
- **AND** the other entity keeps its identifier

#### Scenario: No suffixed fallback

- **GIVEN** the historical identifier cannot be taken over yet
- **WHEN** the switch creation runs
- **THEN** no switch is created under an identifier suffixed by the platform
- **AND** the identifier claimed later is the historical one

### Requirement: Takeover waits for the previous implementation to release the identifier

The previous implementation's entity SHALL be recognized by its platform, its domain and the
historical unique identifier suffix. It SHALL be taken over once it publishes no state and its
thermostat entry is not being set up, since a thermostat still being set up may recreate the
entity. A legacy row left behind in the registry by an already deleted entry SHALL be taken over
too.

#### Scenario: Identifier held by the previous implementation

- **GIVEN** the previous implementation still holds the historical identifier and its thermostat
  entry is being set up
- **WHEN** the switch creation runs
- **THEN** no switch is created yet
- **AND** a retry is attempted later

#### Scenario: Identifier left behind by the previous implementation

- **GIVEN** the previous implementation's entity exists in the registry but publishes no state,
  and its thermostat entry is not being set up
- **WHEN** the switch creation runs
- **THEN** the registry row is adopted into the new platform
- **AND** the new switch uses that exact identifier

#### Scenario: Registry row left behind by a deleted entry

- **GIVEN** the previous implementation's entity was removed from the registry's live entities and
  its thermostat entry is not being set up
- **WHEN** the switch creation runs
- **THEN** that leftover row is found through its thermostat entry rather than through a device,
  which a deleted row no longer carries
- **AND** the new switch uses that exact identifier

### Requirement: Deferred takeover is retried a bounded number of times

A deferred creation SHALL be retried on a delay, without reloading the integration, so the
switch appears as soon as the identifier is released. The retries SHALL be bounded, SHALL NOT
stack for the same thermostat, and SHALL give up once the bound is reached so that an identifier
held by somebody else is not retried forever; a subsequent registry change SHALL be able to try
again.

#### Scenario: Retry succeeds once the identifier is released

- **GIVEN** a creation deferred because the previous implementation held the identifier
- **WHEN** the previous implementation releases it before the bound is reached
- **THEN** the switch is created by a retry, with the historical identifier
- **AND** the integration is not reloaded

#### Scenario: Retries stop at the bound

- **GIVEN** an identifier that stays held by somebody else
- **WHEN** the retries reach their maximum number of attempts
- **THEN** no further retry is scheduled
- **AND** the situation is logged once
- **AND** a later registry change is still allowed to try again

#### Scenario: One pending retry per thermostat

- **WHEN** the creation of the same thermostat is deferred again while a retry is already pending
- **THEN** no second retry is scheduled

#### Scenario: A definitive conflict is not retried

- **GIVEN** a creation that failed because the identifier is owned by an unrelated entity
- **WHEN** the failure is reported
- **THEN** no retry is scheduled for it

### Requirement: Off by default and restoring its state

A switch created without history SHALL be off. A switch that adopts an existing identifier
SHALL restore the state previously recorded for that identifier, resolved once when the switch is
added. The activation state SHALL NOT be stored as a configuration value.

#### Scenario: Fresh installation

- **GIVEN** a thermostat whose switch never existed
- **WHEN** its switch is created
- **THEN** the switch is off

#### Scenario: Restored state after a restart

- **GIVEN** a switch that was turned on
- **WHEN** Home Assistant restarts
- **THEN** the switch is on again

#### Scenario: Restore order decides the starting value

- **GIVEN** a switch that may have a value it stored itself, an initial value seeded
  programmatically on its thermostat's dedicated entry, and a last recorded state for its
  identifier
- **WHEN** the switch is added
- **THEN** the value it stored itself wins
- **AND** otherwise the seeded initial value wins
- **AND** otherwise the last recorded state wins
- **AND** otherwise the switch is off

#### Scenario: State preserved across a change of host

- **GIVEN** a switch that is on, hosted by one entry
- **WHEN** its hosting entry changes to another one
- **THEN** the switch is on again after the change
- **AND** neither of the two configuration entries was given an activation value by the
  integration

### Requirement: Switch gates the configuration without replacing it

The switch SHALL decide whether the policy acts on a thermostat, independently of the stored
configuration. Turning it off SHALL stop the policy for that thermostat without deleting,
resetting or modifying its effective configuration.

The policy SHALL read the switch live rather than caching it, because the switch may restore
itself after the policy existed. With no switch for a thermostat, the policy SHALL stay
inactive, including once the last configuration applicable to it is gone.

#### Scenario: Turning off keeps the configuration

- **GIVEN** a thermostat with a dedicated entry and its switch on
- **WHEN** the switch is turned off
- **THEN** the policy stops for that thermostat
- **AND** the dedicated entry still holds its values

#### Scenario: Turning off discards pending decisions

- **GIVEN** a thermostat with a pending debounced decision
- **WHEN** the switch is turned off
- **THEN** the pending decision is discarded
- **AND** no command is sent for it

#### Scenario: Turning on resumes with the stored configuration

- **GIVEN** a thermostat whose switch was turned off
- **WHEN** the switch is turned on
- **THEN** the policy applies the effective configuration of that thermostat

#### Scenario: No switch means no policy

- **GIVEN** a thermostat whose switch does not exist
- **WHEN** the policy is asked whether it is active
- **THEN** it reports itself inactive

#### Scenario: A failing policy does not revert the switch

- **GIVEN** a switch whose policy raises an error when told about a transition
- **WHEN** the switch is turned on or off
- **THEN** the switch keeps the state the user asked for
- **AND** the error is logged

#### Scenario: The policy may be notified synchronously or asynchronously

- **GIVEN** a policy whose transition hook returns either a coroutine or nothing
- **WHEN** the switch is turned on or off
- **THEN** the hook is awaited when it returns an awaitable and called only once otherwise
- **AND** the switch has published its new state before the hook runs

### Requirement: Switch cleanup when a thermostat stops being compatible

When a thermostat no longer exists or no longer has a compatible type, its switch SHALL be
removed, along with any pending takeover retry for it, and the removal SHALL NOT disturb the
switches of other thermostats.

#### Scenario: Thermostat deleted

- **WHEN** a thermostat with a switch is deleted
- **THEN** its switch is removed

#### Scenario: Thermostat reconfigured to an incompatible type

- **GIVEN** a thermostat over a climate with a switch
- **WHEN** the thermostat is reconfigured to another thermostat type
- **THEN** its switch is removed
- **AND** the switches of the other thermostats are untouched

#### Scenario: A pending retry does not survive the removal

- **GIVEN** a thermostat whose takeover is waiting for a retry
- **WHEN** that thermostat stops being compatible or is deleted
- **THEN** the pending retry is cancelled
- **AND** no switch reappears for it later

### Requirement: Absence of the dashboard is not an error

The switch and the policy SHALL work when the dashboard integration is not installed. The
absence of the dashboard SHALL NOT make the switch unavailable and SHALL NOT log an error.

#### Scenario: Dashboard not installed

- **GIVEN** the dashboard integration is absent
- **WHEN** the integration is installed and a thermostat's switch is turned on
- **THEN** the policy applies normally
- **AND** no error is logged about the absent dashboard
