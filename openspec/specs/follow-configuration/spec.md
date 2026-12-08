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
