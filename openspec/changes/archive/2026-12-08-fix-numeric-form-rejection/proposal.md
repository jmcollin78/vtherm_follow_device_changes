# Proposal

## Why

Issue #3: every numeric field of the options dialog is rejected with `invalid_type` as soon as
the user saves, so the follow settings cannot be edited from the Home Assistant interface at
all. Four independent reporters hit it, on releases 0.1.0 through 0.1.3, and the owner could not
reproduce it because the dashboard configuration card uses a different write path that does not
go through the selector.

Two defects combine:

1. **Type contract mismatch.** The declared field table says the numeric settings are
   `KIND_INTEGER`, and the validator requires a real `int`. But the options form and the
   reconfigure form build their schema with `NumberSelector`, and Home Assistant coerces every
   `NumberSelector` value to `float` **before** the step handler runs. So the flow validates
   `5.0` against a rule that only accepts `5`, and refuses values the user never typed as a
   float. The WebSocket path used by the dashboard takes the JSON payload as-is and therefore
   keeps `int`, which is exactly why the same values are accepted there.
2. **Missing `options.error` translations.** The options dialog looks its error messages up
   under `component.vtherm_follow_device_changes.options.error.<code>`, which does not exist, so
   it falls back to printing the raw code. That is why the screenshot shows the token
   `invalid_type` and not a sentence. The reconfigure dialog reads `config.error`, which does
   exist, and would have shown readable text.

The two must be fixed together: fixing only the validator removes the refusal, fixing only the
translations makes the refusal readable. Neither alone makes the settings editable and
understandable.

## What Changes

- **The numeric contract becomes "a whole number", not "a Python `int`".** A value submitted
  for a `KIND_INTEGER` field is accepted when it is a whole number — whether it arrives as
  `5` or as `5.0` — and is **normalised to `int` before being written**, so an entry never
  stores `5.0`. A non-integral value (`5.5`) is still refused as `invalid_type`, because the
  declared kind is a count or a whole number of seconds and silently truncating it would
  change what the user asked for. `bool` is still refused for a numeric field, and a number is
  still refused for the boolean field.
- **The normalisation lives in the single store guard**, not in a flow, so the options form, the
  reconfigure form and the dashboard WebSocket write path keep validating against the same
  table and now also *store the same thing*. The two paths must not be able to disagree.
- **`options.error` is declared** in `en.json` and `fr.json`, reusing the existing `config.error`
  wording so there is one error vocabulary and not two.
- **The regression is made reproducible by tests, not by luck.** The test payloads go through
  the real `build_options_schema(...)` before reaching the step, and the `conftest` selector
  stub coerces numbers to `float` the way Home Assistant Core does. Without both, the current
  suite would keep passing on the broken code.
- **A patch release** (`0.1.4`) publishes the fix; `hassfest` must stay green.

Not a breaking change: no setting is renamed, added, removed or re-bounded, no entry is
migrated, and the stored value of every existing entry is already an `int`.

## Capabilities

### New Capabilities

None. The behaviour belongs to the configuration capability that already owns the field table.

### Modified Capabilities

- `follow-configuration`: the existing **One declared field table** requirement gains the
  numeric-input contract (whole numbers accepted and stored as `int`, non-integral values
  refused, `bool` still excluded) and a new requirement states that **every dialog that edits
  the settings renders a translated message for every documented error code**, so a raw code
  can never be shown to the user again.

  Note: this capability is currently declared by the in-progress change
  `add-vtherm-follow-plugin` and has not been archived into `openspec/specs/` yet, so this
  change must be archived **after** it.

## Impact

- `custom_components/vtherm_follow_device_changes/config_store.py` — the type guard and the
  normalisation applied to validated values; `build_entry_data` and `apply_values` keep their
  signatures.
- `custom_components/vtherm_follow_device_changes/config_flow.py` — unchanged behaviour; the
  options and reconfigure steps keep validating then writing through the store, which now
  returns normalised values.
- `custom_components/vtherm_follow_device_changes/translations/en.json` and `fr.json` — new
  `options.error` block.
- `tests/conftest.py` — the selector stub must coerce like the core, otherwise the defect stays
  invisible.
- `tests/test_config_flow.py`, `tests/test_config_store.py`, `tests/test_manifest.py` — payloads
  routed through the real schema, new regression cases, `options.error` coverage check.
- `custom_components/vtherm_follow_device_changes/manifest.json` and `tests/test_manifest.py` —
  version `0.1.4`.
- No impact on the follow policy, the managers, the entities, the dashboard card or any other
  integration.
- Reference: `documentation/tech-docs/issue-3-review.md`, whose "Resolution" section records what
  shipped against each recommendation of the review.
