# Spec Delta

## Purpose

Lets an installation hold one set of follow settings for every thermostat, and per-thermostat
overrides that fully replace them, with a single validated vocabulary of settings shared by
the configuration forms and the dashboard write path.

## ADDED Requirements

### Requirement: Global defaults entry created on install

The integration SHALL create exactly one global configuration entry automatically, the first
time it is set up, holding installation-wide default values. The global entry SHALL be
identified by a fixed, installation-wide unique identifier rather than by its title.

#### Scenario: First installation creates the global entry

- **WHEN** the integration is set up and no entry of the integration exists
- **THEN** one global entry is created with the built-in default values
- **AND** no dedicated entry is created

#### Scenario: Global entry is not duplicated

- **WHEN** the integration is set up again while the global entry already exists
- **THEN** no second global entry is created
- **AND** the existing entry keeps its stored values

### Requirement: Dedicated override per thermostat

The integration SHALL allow at most one dedicated entry per thermostat, selected by the
thermostat's unique identifier, and SHALL reject a second entry targeting the same thermostat.

#### Scenario: Dedicated entry creation

- **WHEN** a user creates a dedicated entry and selects a thermostat that has none
- **THEN** one dedicated entry is created for that thermostat

#### Scenario: Duplicate dedicated entry refused

- **WHEN** a user selects a thermostat that already has a dedicated entry
- **THEN** the flow aborts without creating an entry
- **AND** the existing dedicated entry keeps its values

#### Scenario: Unknown target refused

- **WHEN** the selected entity is not a thermostat of the thermostat integration
- **THEN** the flow shows an error at the target field
- **AND** no entry is created

### Requirement: Resolution order dedicated then global then defaults

The effective configuration of a thermostat SHALL be its dedicated entry when one exists,
otherwise the global entry when one exists, otherwise the built-in defaults. Resolution SHALL
be complete: a dedicated entry SHALL NOT inherit any value from the global entry.

#### Scenario: Dedicated entry fully replaces the global values

- **GIVEN** a global entry with one value changed from its default
- **AND** a dedicated entry for a thermostat with every value left at its default
- **WHEN** the effective configuration of that thermostat is resolved
- **THEN** every value comes from the dedicated entry
- **AND** no value comes from the global entry

#### Scenario: Fallback to defaults without any entry

- **WHEN** a thermostat is resolved and neither a dedicated nor a global entry exists
- **THEN** every value is the built-in default
- **AND** the resolution reports no owning entry

### Requirement: Dedicated entry seeded with the global effective values

Creating a dedicated entry SHALL seed it with the effective values in force for that
thermostat at that moment, so that creating an override does not change the behaviour of the
thermostat before the user edits anything.

#### Scenario: Seeding copies the effective values

- **GIVEN** a global entry with three values differing from the defaults
- **WHEN** a dedicated entry is created for a thermostat without one
- **THEN** the new dedicated entry holds those three values
- **AND** every other value holds the global effective value, or the default when the global
  entry does not exist

#### Scenario: Seeding requires a global entry

- **WHEN** a dedicated entry is created while no global entry exists
- **THEN** the creation is refused
- **AND** no entry is created

### Requirement: One declared field table

Every setting SHALL be declared once with its type, bounds, step and unit, and that single
declaration SHALL drive the configuration forms, the options form and the programmatic write
path. A write that does not conform to the declaration SHALL be refused without writing
anything.

#### Scenario: Forms show the declared bounds

- **WHEN** a configuration form is built
- **THEN** every field uses the bounds, step and unit of the declaration
- **AND** the field order follows the declaration order

#### Scenario: Unknown field refused

- **WHEN** a programmatic write contains a key that is not declared
- **THEN** the write is refused
- **AND** the refusal names that key
- **AND** no value is written

#### Scenario: Out-of-range value refused for every faulty field

- **WHEN** a programmatic write contains two values outside their declared bounds
- **THEN** the write is refused
- **AND** both keys are reported as faulty
- **AND** no value is written

### Requirement: Debounce delay bounded by the hold limit of the thermostat

The debounce delay setting SHALL be bounded to the maximum duration for which the thermostat
accepts to suspend a timed-preset expiration, so that a configured delay can never exceed the
guarantee the thermostat provides.

#### Scenario: Delay above the hold limit refused

- **WHEN** a user enters a debounce delay longer than the hold limit of the thermostat
- **THEN** the value is refused as out of range
- **AND** the previous value is kept

#### Scenario: Delay at the hold limit accepted

- **WHEN** a user enters exactly the hold limit
- **THEN** the value is accepted and stored

### Requirement: Stored values are the only source of the configuration

Configuration values SHALL be read from the entry data, and obsolete option storage SHALL NOT
be able to override them. Reconfiguring an entry SHALL preserve its target thermostat when it
has one.

#### Scenario: Reconfigure preserves the target

- **GIVEN** a dedicated entry targeting a thermostat
- **WHEN** the user reconfigures that entry
- **THEN** the target thermostat is unchanged
- **AND** the submitted values replace the stored ones

#### Scenario: Obsolete options do not override the data

- **GIVEN** an entry storing a value in its data and a different obsolete value in its options
- **WHEN** the effective configuration is resolved
- **THEN** the value from the data is used
