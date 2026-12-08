# Tasks

## 1. Fix the numeric type contract in the store

- [x] 1.1 In `config_store.py`, relax the `KIND_INTEGER` acceptance rule so a whole number is
  accepted whether it arrives as `int` or as an integral `float`, while `bool` stays refused and
  a non-integral value stays refused as `invalid_type`. Verify with new cases in
  `tests/test_config_store.py`: `5 is accepted`, `5.0 is accepted`, `5.5 is refused`,
  `True is refused`, `NaN and inf are refused`.
- [x] 1.2 Add `normalise_values(changes)` to `config_store.py` returning, for every numeric key,
  the value as `int`, leaving boolean and unknown keys untouched. Verify with tests asserting
  `normalise_values({CONF_CANDIDATE_DELAY_SEC: 5.0}) == {CONF_CANDIDATE_DELAY_SEC: 5}` and that
  the result type is `int`, not `bool`.
- [x] 1.3 Route the write paths through it: `apply_values` validates, then normalises, then
  merges; `build_entry_data` normalises the values it copies. Verify with a test that
  `apply_values` stores `5` (an `int`) when handed `5.0`, and a test that a seeded entry built
  from a decimal value holds an `int`.
- [x] 1.4 Assert the invariant that makes the fix durable: for every batch `validate_values`
  accepts, `normalise_values` produces an `int` for every `KIND_INTEGER` key. Verify with a test
  iterating `CONFIG_FIELDS` over accepted batches, so a future field cannot bypass the rule.

## 2. Translate the options dialog errors

- [x] 2.1 Add an `options.error` block to `translations/en.json` and `translations/fr.json`,
  declaring every error code the store can produce with the same wording as `config.error`. Use
  literal text, not `[%key:…%]` references — this repository ships `translations/*.json`
  directly and has no `strings.json` to expand them. Verify by loading both files and comparing
  the two blocks code by code.
- [x] 2.2 Extend `tests/test_manifest.py::test_translation_covers_every_validation_error` so it
  walks `config.error` **and** `options.error` for every code in `VALIDATION_ERRORS`, so a
  catalogue that translates only one dialog fails. Verify the test fails when the
  `options.error` block is removed from one file.
- [x] 2.3 Add the parity test guarding against drift: assert `config.error` and `options.error`
  declare the same key set with identical values in each language. Verify it fails on an
  intentional one-character divergence.

## 3. Make the test pipeline reproduce Home Assistant

- [x] 3.1 In `tests/conftest.py`, make the `NumberSelector` stub coerce its value to `float` the
  way core's `NumberSelector.__call__` does, and make the `BooleanSelector` stub coerce to
  `bool`; leave the other selectors passing values through. Verify with a test asserting the
  stubbed `NumberSelector` returns `5.0` for `5` and the stubbed `BooleanSelector` returns a
  real `bool`.
- [x] 3.2 Add options-flow and reconfigure-flow regression tests that build the submitted payload
  by applying the step's own `data_schema` to the values before submitting them, exactly as
  `async_configure` does. Verify the options test asserts the entry data holds `int` values after
  saving untouched defaults, and that both new tests fail against the pre-fix `config_store.py`
  (check by temporarily reverting task 1.1).

## 4. Catalogue and flow scaffolding stay consistent

- [x] 4.1 Confirm no flow code change is needed: the options and reconfigure steps keep calling
  `validate_values` for per-field errors then `apply_values` for the write. Verify by running
  `tests/test_config_flow.py` unchanged and asserting no step re-implements type coercion (grep
  the flow for `int(`/`float(` on user input and confirm no match).
- [x] 4.2 Extend the anti-drift form test in `tests/test_config_flow.py` so the schema-routed
  payload reproduces the core's coercion for every declared field, driven by `CONFIG_FIELDS`
  rather than a hand-written list. Verify the test passes and names the offending field on
  failure.

## 5. Release preparation

- [x] 5.1 Bump `custom_components/vtherm_follow_device_changes/manifest.json` to `0.1.4` and
  update the literal in `tests/test_manifest.py` in the same commit. Verify
  `tests/test_manifest.py` passes.
- [x] 5.2 Update `documentation/tech-docs/issue-3-review.md` with a short "Resolution" section
  recording what shipped, and reference it from the change proposal. Verify the document links
  resolve and the described behaviour matches the implemented tests.

## 6. Integration verification

- [x] 6.1 Run the full suite with `.venv/bin/python -m pytest -q` and confirm every test passes,
  including the pre-existing ones that were relying on the non-coercing stub.
- [x] 6.2 Run `openspec validate fix-numeric-form-rejection --strict` and confirm the change
  validates without warnings.

## Workflow follow-up

- Archive this change only after `add-vtherm-follow-plugin` has been archived, since both declare
  deltas on the same `follow-configuration` capability.
- After archiving, verify the merged `openspec/specs/follow-configuration/spec.md` contains both
  the "One declared field table" requirement and the two requirements added here.
