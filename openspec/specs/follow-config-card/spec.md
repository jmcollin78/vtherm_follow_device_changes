# follow-config-card Specification

## Purpose

Lets a user read and edit the follow settings of a thermostat from the dashboard, and see, from
the values currently in the form, what the policy would do with a fixed sequence of events
before anything is saved.

## Requirements

### Requirement: Configuration card contributed to the thermostat configuration

The integration SHALL contribute a configuration card for a thermostat, placed among the
thermostat configuration sections, shown only for a thermostat the policy supports — a
thermostat over a climate, valve regulation included.

#### Scenario: Card shown for a supported thermostat

- **GIVEN** a thermostat over a climate, valve regulation included
- **WHEN** its configuration is displayed
- **THEN** the card of this integration is offered

#### Scenario: Card hidden for an unsupported thermostat

- **GIVEN** a thermostat over a switch, or a thermostat over a valve
- **WHEN** its configuration is displayed
- **THEN** the card of this integration is not offered

#### Scenario: Missing anchor does not hide the card

- **GIVEN** the section the card is placed after is absent
- **WHEN** its configuration is displayed
- **THEN** the card is shown at the end of the sections

### Requirement: Configuration page contributed to the central configuration

The integration SHALL contribute a configuration page to the central configuration of the
dashboard, under the optional-features group, so the installation-wide settings are reachable
without opening a thermostat. That page SHALL edit the global entry of the integration and
SHALL be distinct from the page of a thermostat: it SHALL offer no action that makes the
values specific to one thermostat. Since the global entry is optional, the page SHALL remain
read-only while no global entry exists, state that no installation-wide settings are
configured, and create no entry.

#### Scenario: Page offered in the central configuration

- **WHEN** the central configuration of the dashboard is displayed
- **THEN** the page of this integration is offered, under the optional features group
- **AND** it is offered whatever thermostats the installation holds

#### Scenario: The page writes to the global entry

- **GIVEN** the global entry exists
- **WHEN** a value is saved from the page
- **THEN** the value is written to the global entry
- **AND** no dedicated entry is created

#### Scenario: Page read-only while no global entry exists

- **GIVEN** no global entry exists
- **WHEN** the page is displayed
- **THEN** its fields are read-only
- **AND** it states that no installation-wide settings are configured
- **AND** it creates no entry, an entry being created only through the configuration flow

#### Scenario: No scope action on the page

- **WHEN** the page is displayed
- **THEN** it states where the values come from
- **AND** it offers no action to make them specific to a thermostat

#### Scenario: Nothing to write to

- **GIVEN** no configuration entry of the integration exists
- **WHEN** the page is displayed
- **THEN** the values are shown read-only, with the reason stated
- **AND** no write is attempted

#### Scenario: Distinct from the page of a thermostat

- **GIVEN** the configuration of a thermostat is displayed
- **WHEN** the page of this integration is shown there
- **THEN** it remains the page of that thermostat, which may edit a dedicated entry
- **AND** the central page is not shown in its place

### Requirement: Card edits a draft, not the stored configuration

The card SHALL edit a draft built from the effective configuration of the thermostat and SHALL
apply nothing until the user saves. Discarding SHALL restore the draft to the effective values,
and a reload SHALL NOT apply an unsaved draft.

#### Scenario: Draft starts from the effective values

- **GIVEN** a thermostat resolved from a dedicated entry
- **WHEN** the card is opened
- **THEN** every field shows the effective value
- **AND** the card indicates the scope those values come from

#### Scenario: Discard restores the effective values

- **GIVEN** a draft with modified fields
- **WHEN** the user discards
- **THEN** every field shows its effective value again
- **AND** nothing was written

#### Scenario: Unsaved draft is not applied

- **GIVEN** a draft with modified fields
- **WHEN** the page is reloaded without saving
- **THEN** the thermostat still uses its effective configuration

### Requirement: Thermostat page switches between central and dedicated configuration

The thermostat page SHALL display inherited central values read-only and offer an explicit
action to personalize them. Dedicated values SHALL be editable on the thermostat page. The
central page SHALL remain the only dashboard page that edits the global entry, and SHALL be
read-only while that entry does not exist.

#### Scenario: Personalizing preserves effective values

- **GIVEN** a thermostat inheriting the global entry, or one with no entry at all using the
  built-in defaults
- **WHEN** an administrator chooses to personalize it
- **THEN** its dedicated entry copies the currently stored effective values
- **AND** the card becomes editable without changing either thermostat's effective values

#### Scenario: Returning to central requires confirmation

- **GIVEN** a thermostat with dedicated settings
- **WHEN** an administrator confirms returning to central
- **THEN** only that dedicated entry is removed and the current central values take effect
- **AND** the other thermostats and the activation switch are unchanged
- **AND** cancelling the confirmation keeps the entry and any draft unchanged

#### Scenario: Scope and value changes are separate

- **WHEN** the administrator changes scope
- **THEN** the action takes effect independently of Save and Discard
- **AND** a dirty draft is not discarded without an explicit warning and confirmation

### Requirement: Asynchronous responses stay with their originating form

Responses to reads, saves and scope changes SHALL NOT update a form after its target changes
or the form is detached. An in-flight mutation SHALL prevent new edits and conflicting
actions. The card SHALL isolate form events from the dashboard's draft and show a useful
loading or unavailable state when Home Assistant controls cannot be used.

#### Scenario: An old read cannot overwrite a new target

- **GIVEN** a read is pending for thermostat A
- **WHEN** the user navigates to thermostat B and the old read completes
- **THEN** B's form retains B's values

### Requirement: Saving writes only the edited fields

Saving SHALL send the changed fields only, SHALL NOT write a field the user did not edit, and
SHALL report a refused write without discarding the draft.

#### Scenario: Only changed fields are written

- **GIVEN** a draft where one field was edited
- **WHEN** the user saves
- **THEN** only that field is written
- **AND** the other fields keep their stored values

#### Scenario: Refused save keeps the draft

- **GIVEN** a draft containing a value outside its bounds
- **WHEN** the user saves
- **THEN** the save is refused
- **AND** the field is marked in error
- **AND** the draft keeps the values the user entered

### Requirement: Three settings per row

The card SHALL lay out its settings three per row on a wide container, in the declared field
order, and SHALL reduce the number of columns rather than shrinking fields below a readable
width on a narrow container.

#### Scenario: Wide container

- **GIVEN** a container wide enough for three columns
- **WHEN** the card is displayed
- **THEN** the settings are laid out three per row
- **AND** their order follows the declared field order

#### Scenario: Narrow container

- **GIVEN** a container too narrow for three columns
- **WHEN** the card is displayed
- **THEN** the settings use fewer columns
- **AND** no field is clipped horizontally

### Requirement: Save and discard actions aligned to the right

The action row of the card SHALL place its non-destructive actions against the right edge of
the card, and this alignment SHALL be a computed layout property, not an assumption about the
DOM order.

#### Scenario: Actions at the right edge

- **WHEN** the card is displayed
- **THEN** the action row is laid out with its content pushed to the right
- **AND** save is the rightmost action

#### Scenario: Alignment asserted on computed style

- **WHEN** the layout of the action row is verified by a test
- **THEN** the test asserts the computed horizontal alignment of the row
- **AND** it does not assert only the order of the rendered children

#### Scenario: Destructive action isolated on the left

- **GIVEN** a card offering a destructive action
- **WHEN** the card is displayed
- **THEN** that action stays at the left edge of the row
- **AND** the other actions remain at the right edge

### Requirement: One fixed scenario drawn at the bottom of the card

The card SHALL draw, once, at its bottom above the action row, the outcome of the policy for a
fixed scenario built from the values currently in the draft. The drawing SHALL be a pure
function of those values: no data is loaded, no history is queried and no decision is recorded,
and the scenario SHALL NOT change between two renderings for the same values.

#### Scenario: Drawing reflects an unsaved edit

- **GIVEN** the card opened with the effective values
- **WHEN** the user changes a field without saving
- **THEN** the drawing reflects the new value immediately

#### Scenario: Drawing is stable

- **WHEN** the card is rendered twice with the same values
- **THEN** the drawing is identical

#### Scenario: Drawing needs no recorded decision

- **GIVEN** a thermostat that never produced a decision
- **WHEN** the card is displayed
- **THEN** the drawing is displayed in full

### Requirement: Scenario shows device reports and thermostat commands

The drawing SHALL place time on the horizontal axis, SHALL represent every event of the
scenario reported by the equipment as an upward marker, and every command sent by the
thermostat to the equipment as a downward marker, with one verdict attached to every
upward marker and listed in a keyed legend that remains legible at narrow widths.

#### Scenario: Upward markers for device reports

- **WHEN** the drawing is rendered
- **THEN** each report of the scenario is drawn as an upward marker positioned by its time

#### Scenario: Downward markers for commands

- **WHEN** the drawing is rendered
- **THEN** each command of the scenario is drawn as a downward marker positioned by its time

#### Scenario: A replaced candidate never produces a command

- **GIVEN** a different admissible report arrives before a candidate's deadline
- **WHEN** the drawing is rendered
- **THEN** only the surviving candidate can produce a command or consume budget

#### Scenario: The diagram is visible in the dashboard

- **WHEN** the card is opened in a browser with the dashboard's light or dark theme
- **THEN** the axis, markers and active window are visible inside the card
- **AND** the labels and drawing remain legible on a narrow screen

#### Scenario: A verdict per report

- **WHEN** the drawing is rendered
- **THEN** every upward marker has exactly one verdict label and a matching visible legend entry

#### Scenario: Budget counter on commands

- **WHEN** the drawing is rendered
- **THEN** each downward marker shows how many units of the budget it consumed
- **AND** the drawing attributes one unit to a demand, never one unit per equipment the demand
  reaches

### Requirement: Verdicts of the drawing use the closed vocabulary

The verdicts shown in the drawing SHALL be the verdicts the policy actually reports, and each
SHALL be written in the active language of the dashboard rather than hard-coded.

#### Scenario: Verdict labels are translated

- **GIVEN** the dashboard in a supported language
- **WHEN** the drawing is rendered
- **THEN** every verdict label is written in that language
- **AND** no label is inlined in the drawing code

#### Scenario: Echo reported as echo

- **GIVEN** a scenario where the equipment repeats the last commanded value
- **WHEN** the drawing is rendered
- **THEN** that report is labelled as an echo

#### Scenario: Delayed report reported as delayed then applied

- **GIVEN** a scenario where a report is adopted after the debounce
- **WHEN** the drawing is rendered
- **THEN** the report is labelled as delayed
- **AND** the command that follows it is drawn

### Requirement: Drawing reacts to every configuration field

The drawing SHALL change visibly when a field changes in a way that changes the outcome, so
that the card teaches the effect of each field. The inactivity period after which the budget is
restored SHALL be the one declared exception: the scenario spans far less than its default, so
the drawing SHALL NOT attempt to model it.

#### Scenario: Debounce changes the delay

- **WHEN** the debounce delay changes
- **THEN** the interval between the report and its command changes visibly

#### Scenario: Post-off window changes

- **WHEN** the post-off delay changes
- **THEN** the extent of the ignored window changes visibly
- **AND** the window is absent at zero

#### Scenario: Budget changes the number of commands

- **WHEN** the budget changes
- **THEN** the number of downward markers changes accordingly
- **AND** no command is drawn at zero

#### Scenario: Ambiguity changes the tolerance

- **WHEN** the ambiguity ratio changes
- **THEN** a report drawn as ambiguous becomes applied, or the reverse

#### Scenario: Duplicate restart changes the outcome

- **WHEN** the duplicate restart setting changes
- **THEN** the outcome drawn for a repeated identical report changes

#### Scenario: Delay beyond the hold limit is flagged

- **GIVEN** a debounce delay beyond the hold limit of the thermostat
- **WHEN** the drawing is rendered
- **THEN** the corresponding interval is flagged as exceeding that limit

#### Scenario: The inactivity period leaves the drawing unchanged

- **GIVEN** two renderings differing only by the inactivity period
- **WHEN** both drawings are rendered
- **THEN** they are identical
- **AND** the scenario is not annotated with a budget restoration it cannot show

### Requirement: Inactive cases stay drawn and are annotated

An event whose outcome is neutralized by the current values SHALL remain drawn in a visually
recessive way and SHALL be annotated as disabled by the current value, so that the scenario
layout does not jump when a field is edited.

#### Scenario: Neutralized event stays in place

- **GIVEN** a scenario event neutralized by a zero value
- **WHEN** the drawing is rendered
- **THEN** the event is still drawn at its position
- **AND** it is annotated as disabled by the current value
- **AND** it is visually recessive compared with an active event

### Requirement: Drawing uses theme colors and formatted numbers only

The drawing SHALL use the theme of the dashboard for all its colors and SHALL format every
number with the locale of the interface, so that it stays legible in every theme and language
without duplicated styling.

#### Scenario: No hard-coded color

- **WHEN** the drawing is rendered in a dark theme then a light theme
- **THEN** every stroke and fill follows the theme
- **AND** no color is defined in the drawing itself

#### Scenario: Numbers follow the locale

- **GIVEN** an interface language using a decimal comma
- **WHEN** a decimal value is written in the drawing
- **THEN** it uses the decimal separator of that language

### Requirement: Drawing degrades without breaking the card

When a value is missing or outside its bounds, the drawing SHALL render a bounded fallback
state marked as an example rather than failing, and the fields of the card SHALL remain usable.

#### Scenario: Out-of-bounds value

- **GIVEN** a draft value outside the bounds used by the drawing
- **WHEN** the drawing is rendered
- **THEN** it renders with the nearest bounds value
- **AND** that value is marked as an example
- **AND** the card remains editable

#### Scenario: Missing value

- **GIVEN** a field with no value
- **WHEN** the drawing is rendered
- **THEN** it renders a fallback state
- **AND** the card reports the field as incomplete
