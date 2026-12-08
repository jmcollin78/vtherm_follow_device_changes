# follow-policy Specification

## Purpose

Decides, for every change an equipment reports, whether it becomes an intention of the
thermostat, and sends the resulting command through the normal thermostat path when it does,
with a bounded debounce, an echo filter, a post-off window and a budget against command loops —
a budget of ten by default, restored on a user gesture and after a configured period without any
induced command.

## Requirements

### Requirement: Acting only on a real delivered transition

The policy SHALL act only on a change between two usable states of the same equipment that
belongs to the thermostat, and SHALL ignore the state that completes the initialization, a
restored state, an unavailable state and a disappearance.

#### Scenario: Initialization is not a change

- **WHEN** an equipment delivers its first usable state
- **THEN** no decision is taken and no command is sent

#### Scenario: Real transition is a change

- **GIVEN** an initialized equipment delivering one usable state
- **WHEN** it delivers a different usable state
- **THEN** the change is evaluated

#### Scenario: Disappearance invalidates pending state

- **GIVEN** a pending decision for an equipment
- **WHEN** that equipment disappears or becomes unavailable
- **THEN** the pending decision is discarded
- **AND** no command is sent for it

### Requirement: Echo of the last sent setpoint is not a change

When the setpoint reported by the equipment equals the setpoint the thermostat last sent or
last recorded as present, the report SHALL be treated as the echo of that command and SHALL
NOT become a new intention.

#### Scenario: Identical setpoint ignored

- **GIVEN** the thermostat last sent a setpoint
- **WHEN** the equipment reports that same setpoint
- **THEN** no decision is taken
- **AND** no command is sent

#### Scenario: First change without a reference is admissible

- **GIVEN** the thermostat never sent a setpoint to that equipment
- **WHEN** the equipment reports a distinct usable setpoint
- **THEN** the report is evaluated as a candidate

### Requirement: Reports within one step of the last sent setpoint are ambiguous

A reported setpoint that differs from the last sent setpoint by no more than the configured
fraction of the equipment step SHALL be treated as ambiguous and SHALL NOT become a new
intention. The step SHALL come from the equipment, or from the thermostat when the equipment
publishes none.

#### Scenario: Half a step is ambiguous

- **GIVEN** a configured ambiguity ratio of one
- **AND** the equipment step is half a degree
- **WHEN** the equipment reports a setpoint half a degree from the last sent one
- **THEN** the report is ignored as ambiguous

#### Scenario: Ratio of zero keeps only the exact echo

- **GIVEN** a configured ambiguity ratio of zero
- **WHEN** the equipment reports a setpoint distinct from the last sent one but inside one step
- **THEN** the report is evaluated as a candidate

#### Scenario: Step of the thermostat used as fallback

- **GIVEN** an equipment that publishes no setpoint step
- **WHEN** an ambiguity is evaluated
- **THEN** the step of the thermostat is used for the comparison

### Requirement: Usable setpoint is numeric and inside the thermostat bounds

A setpoint candidate SHALL be a finite number, and SHALL be refused when the thermostat has
bounds and the value lies outside them. A refused candidate SHALL leave the pending state
unchanged.

#### Scenario: Non-finite value refused

- **WHEN** the equipment reports a non-numeric or non-finite setpoint
- **THEN** the report is refused
- **AND** no pending decision is created

#### Scenario: Value outside the thermostat bounds refused

- **GIVEN** a thermostat with bounds
- **WHEN** the equipment reports a setpoint outside those bounds
- **THEN** the report is refused
- **AND** no pending decision is created

### Requirement: Setpoint adopted after a stable debounce

An admissible setpoint candidate SHALL be applied only after the configured debounce delay,
SHALL be dropped if it becomes obsolete before the delay elapses, and a repeated identical
report SHALL NOT restart the delay. Applying the candidate SHALL use the manual-gesture
semantics of the thermostat, and the adopted value SHALL be recorded as already present on the
equipment so that it is not sent back.

#### Scenario: Candidate applied after the delay

- **GIVEN** a debounce delay
- **WHEN** an admissible setpoint is reported and stays unchanged for that delay
- **THEN** the setpoint is applied to the thermostat with the manual-gesture semantics
- **AND** it is recorded as already present on the equipment

#### Scenario: Repeated identical report does not restart the delay

- **GIVEN** a pending candidate for a setpoint
- **WHEN** the same setpoint is reported again before the delay elapses
- **THEN** the delay is not restarted
- **AND** the candidate applies at its original deadline

#### Scenario: Obsolete candidate dropped

- **GIVEN** a pending candidate
- **WHEN** the intention of the thermostat changes before the delay elapses
- **THEN** the candidate is dropped
- **AND** it is not applied

#### Scenario: Changed setpoint replaces the candidate

- **GIVEN** a pending candidate for a setpoint
- **WHEN** a different admissible setpoint is reported
- **THEN** the previous candidate is replaced
- **AND** the delay restarts for the new value

### Requirement: Setpoint reported shortly after an off command is ignored

A setpoint reported to an equipment to which the thermostat sent an off command within the
configured post-off delay SHALL be ignored, whatever order the off report and the setpoint
report arrive in. This SHALL be the only effect of the off state: an off state alone SHALL NOT
prevent a setpoint held before that off from being followed.

#### Scenario: Setpoint moved by the equipment after off

- **GIVEN** the thermostat sent off to the equipment
- **WHEN** the equipment reports a new setpoint within the configured post-off delay
- **THEN** the report is ignored
- **AND** no pending decision is created

#### Scenario: Setpoint before the off report

- **GIVEN** the thermostat sent off to the equipment
- **WHEN** the equipment reports its new setpoint before reporting the off state
- **THEN** the report is ignored

#### Scenario: Setpoint after the post-off delay is followed

- **GIVEN** the thermostat sent off to the equipment longer ago than the configured delay
- **WHEN** the equipment reports a usable distinct setpoint
- **THEN** the report is evaluated as a candidate

#### Scenario: Zero delay disables the window

- **GIVEN** a configured post-off delay of zero
- **WHEN** the equipment reports a setpoint right after an off command
- **THEN** the report is evaluated as a candidate

#### Scenario: Thermostat turned off does not block a setpoint

- **GIVEN** a thermostat in the off state, with no off command sent recently
- **WHEN** the equipment reports a usable distinct setpoint
- **THEN** the report is evaluated as a candidate
- **AND** adopting it does not turn the thermostat on

### Requirement: Hvac mode adopted only for a real transition towards an offered mode

An HVAC mode reported by the equipment SHALL become an intention only when it differs from
both the effective mode and the requested mode of the thermostat and is a mode the thermostat
offers. A mode equal to the effective mode, including one forced by a protection, SHALL NOT
overwrite a different requested mode.

#### Scenario: Equipment switched to a mode offered by the thermostat

- **GIVEN** a thermostat requesting heat and effectively heating
- **WHEN** the equipment reports that it is cooling and the thermostat offers cooling
- **THEN** the requested mode becomes cooling

#### Scenario: Mode forced by a protection is an echo

- **GIVEN** a thermostat requesting heat while a protection forces the effective mode to off
- **WHEN** the equipment reports off
- **THEN** the requested mode stays heat

#### Scenario: Mode not offered by the thermostat is ignored

- **WHEN** the equipment reports a mode the thermostat does not offer
- **THEN** no mode intention is created

#### Scenario: Mode change cancels pending setpoint candidates

- **GIVEN** a pending setpoint candidate
- **WHEN** an HVAC mode is adopted
- **THEN** the pending setpoint candidate is discarded

### Requirement: Mode adoption requires the other equipments to be aligned

When a thermostat drives several equipments, an HVAC mode reported by one of them SHALL be
adopted only when every other equipment reports the effective mode of the thermostat.

#### Scenario: All other equipments aligned

- **GIVEN** a thermostat driving three equipments
- **WHEN** one reports a new mode while the other two report the effective mode
- **THEN** the mode is adopted

#### Scenario: Another equipment misaligned

- **GIVEN** a thermostat driving three equipments
- **WHEN** one reports a new mode while another reports a different mode
- **THEN** the mode is not adopted

#### Scenario: Single equipment

- **GIVEN** a thermostat driving one equipment
- **WHEN** that equipment reports a new mode offered by the thermostat
- **THEN** the mode is adopted without an alignment check

### Requirement: A mixed report applies its mode before its setpoint

When one report carries both an HVAC mode change and a setpoint change, the mode SHALL be
evaluated before the setpoint, and a refused mode SHALL NOT prevent the setpoint from being
evaluated.

#### Scenario: Both changes in one report

- **GIVEN** a report carrying a new mode and a new setpoint
- **WHEN** the report is evaluated
- **THEN** the mode is evaluated first
- **AND** the setpoint is evaluated after

#### Scenario: Refused mode does not block the setpoint

- **GIVEN** a report carrying a mode the thermostat does not offer and a usable setpoint
- **WHEN** the report is evaluated
- **THEN** no mode intention is created
- **AND** the setpoint is evaluated as a candidate

### Requirement: Induced commands are bounded by a per-thermostat budget

The number of commands the policy induces on one thermostat SHALL be bounded by the configured
budget, counted per thermostat and shared between adopted changes and induced sends. The budget
SHALL default to ten induced commands when no value is configured. Once the budget is exhausted,
no further command SHALL be induced and the policy SHALL report the reason. Ordinary commands of
the thermostat SHALL NOT be counted.

#### Scenario: Budget bounds the induced commands

- **GIVEN** a configured budget of one
- **WHEN** one command is induced and another admissible change arrives
- **THEN** the second command is not induced
- **AND** the reason is reported

#### Scenario: Zero budget suspends induced commands

- **GIVEN** a configured budget of zero
- **WHEN** an admissible change arrives
- **THEN** no command is induced

#### Scenario: An unconfigured budget allows ten demands

- **GIVEN** a thermostat whose budget was never configured, so the built-in default applies
- **WHEN** admissible changes arrive in a row
- **THEN** ten demands are induced
- **AND** the eleventh is reported as beyond the budget

#### Scenario: Ordinary commands are not counted

- **GIVEN** an exhausted budget
- **WHEN** the user changes the setpoint on the thermostat itself
- **THEN** that command is applied normally

#### Scenario: Counting happens after the send

- **GIVEN** a demand submitted by the policy
- **WHEN** the thermostat reports that a command of that demand was sent
- **THEN** one unit of the budget is consumed for that demand
- **AND** a demand whose commands were all left unsent consumes no unit

### Requirement: One demand consumes one unit of the budget

The budget SHALL be counted in induced demands, not in the commands a demand produces: a demand
SHALL consume at most one unit, however many equipments it reaches, and every report describing
one of its commands SHALL be charged to that unit. A thermostat driving several equipments SHALL
therefore exhaust its budget at the same rate as a thermostat driving one. The rule SHALL NOT
weaken the protection, since a loop still requires a fresh admitted demand per step.

#### Scenario: A demand reaching four equipments consumes one unit

- **GIVEN** a thermostat driving four equipments and a configured budget of ten
- **WHEN** one adopted change produces a demand and the four equipments each report a sent command
- **THEN** one unit of the budget is consumed
- **AND** nine further demands are still admitted

#### Scenario: A demand reaching ten equipments consumes one unit

- **GIVEN** a thermostat driving ten equipments and a configured budget of one
- **WHEN** one adopted change produces a demand and every equipment reports a sent command
- **THEN** the whole demand is executed
- **AND** the budget is reported as exhausted only afterwards

#### Scenario: Each further demand consumes its own unit

- **GIVEN** a demand whose commands were all sent, so one unit is consumed
- **WHEN** a second adopted change produces a second demand
- **THEN** a second unit is consumed

#### Scenario: A demand whose commands were not sent consumes no unit

- **GIVEN** a demand the core refused, blocked, shed or found already in place
- **WHEN** its reports carry an outcome other than sent
- **THEN** the budget is unchanged

#### Scenario: A report without a demand identifier is counted on its own

- **GIVEN** a sent command whose report carries no demand identifier, so the policy cannot
  attribute it to a demand it submitted
- **WHEN** that report arrives
- **THEN** it consumes one unit
- **AND** the counting errs towards loop protection, never towards a free command

#### Scenario: The rate of exhaustion does not depend on the number of equipments

- **GIVEN** a thermostat driving four equipments and a configured budget of ten
- **WHEN** three adopted changes are followed in a row, each reaching all four equipments
- **THEN** three units are consumed
- **AND** seven further demands are still admitted

### Requirement: The budget is restored after a period without induced command

The policy SHALL restore the budget once a configured period has elapsed without any command
induced by the policy on that thermostat. The period SHALL default to five minutes, and a period
of zero SHALL disable the automatic reset. Only an induced command SHALL restart the elapsed
period; the reset SHALL discard no pending decision and SHALL send no command.

#### Scenario: The budget is restored once the period elapses

- **GIVEN** a partly or fully consumed budget
- **WHEN** the configured period elapses without any command induced by the policy
- **THEN** the budget is restored
- **AND** the next admissible change is no longer bounded by the budget spent before

#### Scenario: Induced commands postpone the reset

- **GIVEN** a partly consumed budget
- **WHEN** the policy induces another command before the period elapses
- **THEN** the period restarts from that command
- **AND** the budget is not restored while induced commands keep arriving

#### Scenario: A pending decision survives the reset

- **GIVEN** a pending decision and a partly consumed budget
- **WHEN** the configured period elapses
- **THEN** the pending decision is kept as it was
- **AND** no command is sent by the reset itself

#### Scenario: The user's own commands do not trigger the reset

- **GIVEN** a consumed budget and less than the configured period since the last induced command
- **WHEN** the user changes the setpoint or the mode of the thermostat
- **THEN** the budget is restored by the accepting gesture, not by the period
- **AND** a stale reset left armed by the previous period does not fire inside the next one
- **AND** the next consumed budget is then restored by a full period again

#### Scenario: A zero period disables the reset

- **GIVEN** a configured period of zero and a consumed budget
- **WHEN** no further command is induced and time passes
- **THEN** the budget stays consumed
- **AND** only a user gesture restores it

#### Scenario: Re-enabling the policy does not restart the period

- **GIVEN** a consumed budget and the switch turned off before the period elapsed
- **WHEN** the switch is turned on again and the period then elapses
- **THEN** the budget is restored at that point
- **AND** turning the switch on has not postponed the restoration

### Requirement: A new intention rearms the policy

An accepted command on the thermostat SHALL discard the pending decisions of the policy and
SHALL restore the budget, while an internal operation of the thermostat SHALL NOT be treated
as a user intention.

#### Scenario: User command rearms

- **GIVEN** pending decisions and a partly consumed budget
- **WHEN** the user changes the setpoint or the mode of the thermostat
- **THEN** pending decisions are discarded
- **AND** the budget is restored

#### Scenario: Internal operation does not rearm

- **GIVEN** a partly consumed budget
- **WHEN** the thermostat performs an internal operation such as a valve recalibration
- **THEN** the budget is not restored

#### Scenario: Turning the switch off does not restore the budget

- **GIVEN** a partly consumed budget
- **WHEN** the switch is turned off and on again
- **THEN** the stored configuration is unchanged
- **AND** the budget is not restored by the switch itself

### Requirement: Timed-preset expiration cannot win against the debounce

While a setpoint candidate is pending, the policy SHALL suspend the processing of the timed
preset expiration for the duration of the debounce and SHALL release that suspension when the
candidate is decided or discarded, so that an expiration falling during the debounce cannot
silently replace the pending decision.

#### Scenario: Suspension during the debounce

- **GIVEN** an active timed preset whose expiration falls inside the debounce delay
- **WHEN** a setpoint candidate becomes pending
- **THEN** the expiration is not processed while the candidate is pending
- **AND** it is processed once the candidate is decided or discarded

#### Scenario: Suspension bounded by the thermostat

- **WHEN** the policy requests a suspension
- **THEN** the thermostat applies its own maximum duration
- **AND** the policy releases the suspension when it no longer needs it

### Requirement: Adopted setpoint behaves as a manual gesture

A setpoint adopted from the equipment SHALL follow the manual-gesture semantics of the
thermostat: with a configured override duration it starts an override that returns to the
previous preset, otherwise the preset becomes none and an active timed preset is cancelled
without restoring its previous demand.

#### Scenario: Override started with a configured duration

- **GIVEN** a thermostat with a configured manual override duration and a preset in force
- **WHEN** a setpoint is adopted from the equipment
- **THEN** an override starts from the preset in force
- **AND** that preset returns when the override ends

#### Scenario: Timed preset cancelled without restoration

- **GIVEN** an active timed preset and no configured override duration
- **WHEN** a setpoint is adopted from the equipment
- **THEN** the preset becomes none
- **AND** the timed preset is cancelled without restoring its previous demand

### Requirement: Policy failures never block the thermostat

An error or a timeout raised while the policy evaluates a change SHALL be logged and SHALL NOT
prevent the thermostat from applying its own behaviour.

#### Scenario: Policy error is contained

- **WHEN** the policy raises an error while evaluating a change
- **THEN** the error is logged
- **AND** the thermostat handles the change normally

#### Scenario: Disabled switch means no action

- **GIVEN** a thermostat whose switch is off
- **WHEN** its equipment reports a usable change
- **THEN** no decision is taken
- **AND** no command is induced

### Requirement: Valve recalibration window is not observed

While the thermostat runs a valve recalibration, the policy SHALL take no decision on changes
reported during that operation, and SHALL NOT attempt to compensate for the observations the
thermostat withholds.

#### Scenario: No adoption during recalibration

- **GIVEN** a thermostat running a valve recalibration
- **WHEN** its equipment reports a setpoint change
- **THEN** no decision is taken for that change
