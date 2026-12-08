# follow-configuration Specification

## Purpose

Lets an installation hold one set of follow settings for every thermostat, and per-thermostat
overrides that fully replace them, with a single validated vocabulary of settings shared by
the configuration forms and the dashboard write path.

Every settings dialog presents the same vocabulary and submits it through the same validator,
whether it is reached from the configuration flow, the options dialog or the dashboard, and
whatever type the transport delivers a number in. A rejected value is reported back to the user
in their own language rather than as a raw error code.

## Requirements

### Requirement: Whole numbers accepted for numeric settings

A value submitted for a numeric setting SHALL be accepted when it is a whole number, whether the
submitting path delivers it as an integer or as an equivalent decimal, and SHALL be stored as a
whole number. A value that is not a whole number SHALL be refused as `invalid_type`, and a
boolean SHALL never be accepted as a number. Every write path SHALL apply the same rule, so a
value accepted by one dialog is accepted by the other and by a programmatic write.

#### Scenario: Untouched defaults saved from the options dialog

- **WHEN** the user opens the options dialog and saves it without changing any value
- **THEN** every value is accepted
- **AND** the dialog closes without reporting any error
- **AND** the stored values are unchanged

#### Scenario: A decimal form value is accepted and stored as a whole number

- **WHEN** a submitted numeric setting carries a whole number in decimal form, for example `5.0`
- **THEN** the value is accepted
- **AND** the stored value is the whole number, for example `5`
- **AND** reading the setting back returns the whole number

#### Scenario: A non-integral value is refused

- **WHEN** a submitted numeric setting carries a value with a fractional part, for example `5.5`
- **THEN** the value is refused as `invalid_type`
- **AND** no value is stored
- **AND** the previous value is kept

#### Scenario: A boolean is still not a number

- **WHEN** a submitted numeric setting carries `true` or `false`
- **THEN** the value is refused as `invalid_type`
- **AND** no value is stored

#### Scenario: A number is still not a boolean

- **WHEN** a submitted boolean setting carries `0` or `1`
- **THEN** the value is refused as `invalid_type`
- **AND** no value is stored

#### Scenario: Both write paths accept the same value

- **GIVEN** a numeric setting with a declared maximum
- **WHEN** a whole number within the declared bounds is submitted through the options dialog, the
  reconfigure dialog and a programmatic write
- **THEN** all three accept it
- **AND** all three store the same value

#### Scenario: Bounds still apply to accepted values

- **WHEN** a whole number outside the declared bounds of a numeric setting is submitted
- **THEN** the value is refused as `out_of_range`
- **AND** no value is stored

#### Scenario: Several faulty values are reported in one refusal

- **WHEN** a submitted payload carries a non-integral value and an out-of-bounds value
- **THEN** the write is refused
- **AND** both settings are reported as faulty in the same refusal
- **AND** nothing is stored

### Requirement: Every settings dialog renders a translated error

Every error code the configuration store can produce SHALL have a user-facing message in every
supported language, and each dialog that edits the settings SHALL display that message instead of
the raw code. The options dialog and the configuration dialog SHALL use one error vocabulary, not
two, so a message cannot exist for one dialog and be missing for the other.

#### Scenario: Options dialog reports a refusal in words

- **GIVEN** a value that the store refuses
- **WHEN** the options dialog shows the refusal
- **THEN** the message shown is the translated sentence for the error code
- **AND** the raw error code is never shown to the user

#### Scenario: Every supported language covers every error code

- **WHEN** the translation catalogue of a supported language is inspected
- **THEN** it declares a message for each error code the store can produce, under the options
  dialog as well as under the configuration dialog
- **AND** a missing message fails the test suite rather than reaching a user

#### Scenario: The two dialogs share one wording

- **WHEN** the same error code is displayed by the options dialog and by the configuration dialog
- **THEN** both show the same wording
- **AND** neither dialog introduces a second error vocabulary

#### Scenario: A refusal names the faulty settings

- **WHEN** a submitted payload is refused
- **THEN** the dialog marks each faulty setting
- **AND** the settings that were not faulty are not marked

### Requirement: Global defaults entry created by the configuration flow, never by setup

Setting up the integration SHALL never create an entry, so an installation that has created
nothing resolves every thermostat to the built-in defaults. When the configuration flow runs
while no global entry exists, it SHALL create one with the built-in default values, without
asking any question first. The global entry SHALL be optional, at most one SHALL exist, and it
SHALL be identified by a fixed, installation-wide unique identifier rather than by its title.

#### Scenario: Setup creates no entry

- **WHEN** the integration is set up and no entry of the integration exists
- **THEN** no global entry is created and no dedicated entry is created
- **AND** every thermostat resolves to the built-in defaults

#### Scenario: Configuration flow creates the missing global entry

- **WHEN** a user starts the configuration flow while no global entry exists
- **THEN** one global entry is created with the built-in default values
- **AND** the flow creates it without offering the user any choice about it

#### Scenario: Global entry is not duplicated

- **WHEN** the integration is set up again while the global entry already exists
- **THEN** no second global entry is created
- **AND** the existing entry keeps its stored values

#### Scenario: Global entry is the one the central page edits

- **GIVEN** the global entry exists
- **WHEN** the central configuration page of the dashboard reads or writes values
- **THEN** the values read and written are those of the global entry
- **AND** no dedicated entry is created or touched

#### Scenario: Central page when no global entry exists

- **GIVEN** no global entry exists
- **WHEN** the central configuration page of the dashboard is opened
- **THEN** it states that no installation-wide settings are configured
- **AND** it writes nothing and creates no entry

#### Scenario: The global entry carries no master switch

- **GIVEN** the global entry exists
- **WHEN** the switches of the thermostats are inspected
- **THEN** each thermostat has its own switch, hosted by the global entry when nothing else can
  host it
- **AND** the global entry provides default values only, with no switch of its own that would
  enable or disable the whole installation at once

### Requirement: Entry point creates the missing global entry, then configures a thermostat

The configuration flow SHALL have one visible entry point and SHALL NOT show a menu. With no
global entry, the entry point SHALL create it with the built-in default values and end the flow
there. With the global entry in place, the entry point SHALL open the dedicated configuration
form for one thermostat directly. No path through the entry point SHALL reach a step that can
only abort.

#### Scenario: First add creates the default settings and stops there

- **WHEN** a user starts the configuration flow and no global entry exists
- **THEN** one global entry is created with the built-in default values
- **AND** the flow ends without showing a thermostat form
- **AND** no dedicated entry is created

#### Scenario: A second add configures a thermostat

- **GIVEN** the global entry was created by a previous run of the flow
- **WHEN** the user starts the configuration flow again
- **THEN** the flow opens the configuration for one thermostat directly, without a menu
- **AND** selecting an eligible thermostat creates one dedicated entry for it

#### Scenario: No menu is ever shown

- **WHEN** the configuration flow is started, with or without a global entry
- **THEN** its entry point returns either the created global entry or the dedicated form
- **AND** it never returns a menu
- **AND** the two choices the old menu offered — create the default settings, configure one
  thermostat — are never both possible at once, since an installation with no global entry has
  no thermostat configuration to offer and an installation with one has no default settings to
  create

#### Scenario: Dedicated entry added while the global entry exists

- **GIVEN** the global entry exists
- **WHEN** the user selects a thermostat without a dedicated configuration
- **THEN** one dedicated entry is created for that thermostat
- **AND** the global entry keeps its stored values

#### Scenario: Dedicated configuration refused while no global entry exists

- **GIVEN** no global entry exists
- **WHEN** the dedicated configuration step is reached regardless of the entry point
- **THEN** the flow creates no dedicated entry
- **AND** it sends the user back to the step that creates the global entry, which is what the
  entry point would have done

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

### Requirement: Target restricted to a thermostat the policy can drive

A target SHALL be a thermostat declaring `thermostat_over_climate` only, valve regulation
included. A thermostat declaring any other type SHALL be refused. The flow SHALL enforce the
refusal whatever way the target was submitted, because the thermostat integration publishes a
`climate` entity for every type, so the selector cannot narrow by type.

#### Scenario: Selector narrows to the thermostat integration

- **GIVEN** a thermostat over a switch and a thermostat over a climate
- **WHEN** the target of a dedicated entry is chosen
- **THEN** the selector offers the `climate` entities of the thermostat integration
- **AND** it cannot exclude the thermostat over a switch by type

#### Scenario: Thermostat over a switch submitted as target

- **GIVEN** a thermostat declaring `thermostat_over_switch`, which drives no underlying climate
  entity
- **WHEN** it is submitted as the target
- **THEN** the flow shows an error at the target field saying the thermostat type is not supported
- **AND** no entry is created

#### Scenario: Thermostat declaring no type refused

- **GIVEN** an entity of the thermostat integration that resolves to no thermostat entry, or to an
  entry declaring no type
- **WHEN** it is submitted as the target
- **THEN** the flow shows an error at the target field, naming the type as unknown
- **AND** no entry is created

#### Scenario: Valve-regulated thermostat over a climate accepted

- **GIVEN** a thermostat over a climate with valve regulation, its type being
  `thermostat_over_climate` with `auto_regulation_valve`
- **WHEN** it is submitted as the target
- **THEN** the entry is created

#### Scenario: Valve regulation does not make a thermostat over a valve

- **GIVEN** a thermostat declaring `thermostat_over_climate` whose regulation mode is
  `auto_regulation_valve`
- **WHEN** its type is read to decide whether the policy can drive it
- **THEN** the regulation mode is not read as a thermostat type
- **AND** the thermostat is accepted

#### Scenario: Thermostat over a valve submitted as target

- **GIVEN** a thermostat declaring `thermostat_over_valve`, which drives no underlying climate
  entity
- **WHEN** it is submitted as the target
- **THEN** the flow shows an error at the target field saying the thermostat type is not supported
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

### Requirement: Dedicated entry seeded with the effective values

Creating a dedicated entry SHALL seed it with the effective values in force for that thermostat
at that moment — the global settings — so that creating an override does not change the
behaviour of the thermostat before the user edits anything. A dedicated entry SHALL only be
created while a global entry exists: the central configuration is the baseline every dedicated
entry is seeded from, so the flow creates the missing global entry before offering the
dedicated form.

#### Scenario: Seeding copies the effective values

- **GIVEN** a global entry with three values differing from the defaults
- **WHEN** a dedicated entry is created for a thermostat without one
- **THEN** the new dedicated entry holds those three values
- **AND** every other value holds the global effective value

#### Scenario: No dedicated entry without a global entry

- **GIVEN** no global entry exists
- **WHEN** a dedicated entry is requested
- **THEN** no dedicated entry is created
- **AND** the flow leads back to the creation of the global entry

### Requirement: Dashboard configuration commands enforce authorization and scope

Every dashboard configuration command SHALL require an administrator. A named target SHALL
identify a compatible VTherm config entry. A thermostat write SHALL target that thermostat's
dedicated entry, and an installation-wide write SHALL be explicitly addressed to the central
configuration. A mutation SHALL verify the owning entry and scope the caller loaded and SHALL
reject a stale or invalid target without changing any entry.

#### Scenario: An unauthorized session cannot read or change configuration

- **WHEN** a non-administrator reads, saves or changes scope
- **THEN** the command is refused without accessing or mutating the settings

#### Scenario: A stale dedicated write cannot affect the global entry

- **GIVEN** a card read a dedicated entry that is subsequently removed or replaced
- **WHEN** the card saves against the original entry
- **THEN** the save is refused
- **AND** neither the global entry nor any replacement is changed

### Requirement: Entry changes propagate to the affected runtime managers

An active manager SHALL re-resolve its settings when its effective entry is edited, created
or removed, without requiring the thermostat or its activation switch to be reloaded. A
dashboard mutation SHALL report persistence and runtime application accurately. It SHALL NOT
report a full success if runtime application fails.

#### Scenario: Editing central settings changes only inheriting thermostats

- **GIVEN** two active thermostats, one inheriting and one dedicated
- **WHEN** the administrator saves new central values
- **THEN** the inheriting manager uses the new central values
- **AND** the dedicated manager keeps its own values

#### Scenario: Removing a dedicated entry applies the current global values

- **GIVEN** a running manager whose dedicated settings differ from the current central values
- **WHEN** its dedicated entry is removed, from the dashboard or Home Assistant
- **THEN** the manager uses the current central values without a restart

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

### Requirement: Bounded inactivity period for the budget reset

The period after which the policy restores its induced-command budget SHALL be a declared
setting expressed in seconds, its declaration SHALL accept zero as the value that disables the
automatic reset, and it SHALL appear in the same field table as every other setting so that both
configuration forms and the programmatic write path accept it without any separate declaration.

#### Scenario: The period is offered by every configuration path

- **WHEN** a configuration form or the options form is built
- **THEN** the inactivity period is offered with its declared default and bounds
- **AND** a programmatic write accepts it like any other declared setting

#### Scenario: The period can be disabled

- **GIVEN** a configured inactivity period
- **WHEN** the user sets it to zero
- **THEN** the value is accepted and stored
- **AND** the automatic reset of the budget is disabled

#### Scenario: Period above its bound refused

- **WHEN** a user enters an inactivity period above the declared maximum
- **THEN** the value is refused as out of range
- **AND** the previous value is kept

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
