# Spec Delta

## Purpose

Gives each compatible thermostat its own switch for following changes made on the equipment,
created without any prior configuration, attached to the thermostat device, and preserving the
identity of the switch that the thermostat integration used to publish.

## ADDED Requirements

### Requirement: Switch created for every compatible thermostat

For every thermostat whose type is a thermostat over a climate, the integration SHALL publish
one switch on the thermostat device as soon as the integration is installed, without requiring
a dedicated entry or any user configuration. Valve-regulated thermostats SHALL be included.
A thermostat over a switch or over a valve SHALL never get a switch: it drives no underlying
climate entity, so there is nothing for the policy to follow.

#### Scenario: Switch exists right after installation

- **GIVEN** two thermostats over a climate and no configuration of this integration beyond the
  global entry
- **WHEN** the integration is installed
- **THEN** one switch exists for each of the two thermostats

#### Scenario: Valve regulation is not a reason for exclusion

- **GIVEN** a thermostat over a climate with valve regulation
- **WHEN** the integration is installed
- **THEN** the switch exists for that thermostat

#### Scenario: Other thermostat types get no switch

- **GIVEN** a thermostat over a switch and a thermostat over a valve
- **WHEN** the integration is installed
- **THEN** neither thermostat gets a switch

#### Scenario: Thermostat added after installation

- **GIVEN** the integration is installed
- **WHEN** a new thermostat over a climate is created
- **THEN** its switch is created without reinstalling the integration

### Requirement: Switch attached to the thermostat device

The switch SHALL be attached to the device of its thermostat, not to a device of the
integration, and SHALL be identified by the thermostat's stable unique identifier rather than
by the thermostat name or the tail of its entity identifier.

#### Scenario: Device of the thermostat

- **WHEN** the switch of a thermostat is created
- **THEN** it belongs to the device of that thermostat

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

### Requirement: Never take another entity's identifier

The takeover SHALL NOT take an identifier owned by another entity, and SHALL NOT accept an
identifier automatically suffixed by the platform. When the historical identifier is still
held by the previous implementation, the creation SHALL be deferred and retried rather than
falling back to a suffixed identifier.

#### Scenario: Identifier held by the previous implementation

- **GIVEN** the previous implementation still holds the historical identifier
- **WHEN** the switch creation runs
- **THEN** no switch is created yet
- **AND** a retry is attempted later

#### Scenario: Conflict with an unrelated entity

- **GIVEN** the historical identifier is owned by an entity that is not a switch of the
  previous implementation on the same device
- **WHEN** the switch creation runs
- **THEN** the creation fails with an explicit error
- **AND** the other entity keeps its identifier

### Requirement: Off by default and restoring its state

A switch created without history SHALL be off. A switch that adopts an existing identifier
SHALL restore the state previously recorded for that identifier.

#### Scenario: Fresh installation

- **GIVEN** a thermostat whose switch never existed
- **WHEN** its switch is created
- **THEN** the switch is off

#### Scenario: Restored state after a restart

- **GIVEN** a switch that was turned on
- **WHEN** Home Assistant restarts
- **THEN** the switch is on again

### Requirement: Switch gates the configuration without replacing it

The switch SHALL decide whether the policy acts on a thermostat, independently of the stored
configuration. Turning it off SHALL stop the policy for that thermostat without deleting,
resetting or modifying its effective configuration.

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

### Requirement: Switch cleanup when a thermostat stops being compatible

When a thermostat no longer exists or no longer has a compatible type, its switch SHALL be
removed, and the removal SHALL NOT disturb the switches of other thermostats.

#### Scenario: Thermostat deleted

- **WHEN** a thermostat with a switch is deleted
- **THEN** its switch is removed

#### Scenario: Thermostat reconfigured to an incompatible type

- **GIVEN** a thermostat over a climate with a switch
- **WHEN** the thermostat is reconfigured to another thermostat type
- **THEN** its switch is removed
- **AND** the switches of the other thermostats are untouched

### Requirement: Absence of the dashboard is not an error

The switch and the policy SHALL work when the dashboard integration is not installed. The
absence of the dashboard SHALL NOT make the switch unavailable and SHALL NOT log an error.

#### Scenario: Dashboard not installed

- **GIVEN** the dashboard integration is absent
- **WHEN** the integration is installed and a thermostat's switch is turned on
- **THEN** the policy applies normally
- **AND** no error is logged about the absent dashboard
