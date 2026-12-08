# Issue #3 Review — `invalid_type` on every numeric field of the options form

| | |
|---|---|
| Issue | [jmcollin78/vtherm_follow_device_changes#3](https://github.com/jmcollin78/vtherm_follow_device_changes/issues/3) — "Invalid type" |
| Reporter | `geekitus` (screenshot only) |
| Confirmations | `LoloTls` ("same issue"), `Idaho947` (detailed root cause), `PilaScat` (workaround through the WebSocket command) |
| Affected releases | `0.1.0` … `0.1.3` — the integration code is byte-identical from tag `0.1.0` to `HEAD` (`git log 0.1.0..HEAD -- custom_components/` is empty) |
| Reviewer date | 2026-12-08 |
| Recommendation | **Retain — fix both defects before the next release** |

## 1. Faithful summary of the issue

Opening **Configure** (the options flow, titled *Réglages du suivi*) and pressing
**Valider** with untouched default values shows `invalid_type` under every numeric field
(`5`, `15`, `10`, `300`, `1`) and nothing is saved. No traceback appears in the log, because
the per-field error map is returned to `async_show_form(..., errors=...)` instead of being
raised.

The card is not involved: the report is against the Home Assistant options dialog, and one
commenter notes the dashboard card saves the same values without error.

## 2. Sources and evidence verified

### Repository

| File | Reference | What it shows |
|---|---|---|
| [config_store.py](../../custom_components/vtherm_follow_device_changes/config_store.py) | `value_matches_field`, l. 272–285 | `KIND_INTEGER` accepts `isinstance(value, int) and not isinstance(value, bool)` — a whole float is refused |
| [config_store.py](../../custom_components/vtherm_follow_device_changes/config_store.py) | `validate_values`, l. 287–317 | Refusal produces `ERR_INVALID_TYPE` (`"invalid_type"`) for the key |
| [config_flow.py](../../custom_components/vtherm_follow_device_changes/config_flow.py) | `field_selector`, l. 81–100 | Numeric fields are `selector.NumberSelector(...)`, `mode=BOX`, `step=field.step` |
| [config_flow.py](../../custom_components/vtherm_follow_device_changes/config_flow.py) | `async_step_reconfigure`, l. 286 | `config_store.validate_values(user_input)` on the raw submission |
| [config_flow.py](../../custom_components/vtherm_follow_device_changes/config_flow.py) | `async_step_init`, l. 379 | Same call in the options flow |
| [translations/en.json](../../custom_components/vtherm_follow_device_changes/translations/en.json) / [fr.json](../../custom_components/vtherm_follow_device_changes/translations/fr.json) | `options` object | Contains only `step`; the `error` block exists under `config` only |
| [websocket.py](../../custom_components/vtherm_follow_device_changes/websocket.py) | `ws_save_config`, l. 135–185 | Values arrive as `dict` from JSON, no schema coercion → integers stay `int`, which is why the dashboard path works |
| [manager.py](../../custom_components/vtherm_follow_device_changes/manager.py) | l. 481, 768, 882 | Consumers wrap values in `int(...)`, so a stored float would be tolerated downstream — the block is purely validation |
| [tests/test_config_flow.py](../../tests/test_config_flow.py) | l. 423–446, 546–570 | Tests hand raw `int` dicts to `async_step_init` / `async_step_reconfigure`, bypassing schema coercion |
| [tests/conftest.py](../../tests/conftest.py) | `_Selector.__call__`, l. 995–1016 | The stub returns the value unchanged; it does **not** coerce to `float` like the real selector |

### Home Assistant Core (local checkout `/Users/jmcollin/Projets/home-assistant/ha-core`)

- `homeassistant/helpers/selector.py:926-936` — `NumberSelector.__call__` returns
  `vol.Coerce(float)(data)`: **every** number selector yields a `float`, even for whole numbers.
- `homeassistant/data_entry_flow.py:286-288` — `FlowManager.async_configure` applies
  `data_schema(user_input)` *before* calling the step handler, so `async_step_init` always
  receives `5.0`, `15.0`, `10.0`, `300.0`, `1.0`.
- `script/hassfest/translations.py:158` — `vol.Optional("error")` is valid inside an `options`
  block; 34 core integrations declare one (`threshold`, `workday`, `knx`, `cast`, …), usually as
  `[%key:component::<domain>::config::error::<code>%]` references.

### Home Assistant frontend (`dev` branch)

- `src/dialogs/config-flow/show-dialog-options-flow.ts` —
  `renderShowFormStepFieldError` localises `component.<domain>.options.error.<code>` and falls back
  to the raw code. This is exactly the raw `invalid_type` on the screenshot, while the same code
  under `config.error` is translated. `show-dialog-config-flow.ts` uses `config.error`, which is
  why the *reconfigure* dialog would have shown a sentence.

## 3. Root cause

Two independent defects, both verified against source:

1. **Type contract mismatch (functional blocker).** The declared table says `KIND_INTEGER`; Home
   Assistant's number selector guarantees `float`. The validator is therefore unreachable in its
   accepted state from any form, on any installation. The failure is not environment-specific: it
   is a deterministic consequence of `vol.Coerce(float)` on every numeric field.
2. **Missing catalogue entry (presentation defect).** The options dialog resolves errors under
   `options.error`, which no catalogue declares, so the user reads the code `invalid_type` instead
   of a sentence — turning a diagnosable refusal into a seemingly random one, and hiding the first
   defect in the reports.

The test suite cannot catch either: the flow tests inject post-coercion `int`s, and the conftest
selector stub does not reproduce the core's `float` coercion.

## 4. Relevance, impacts and risks

**Relevance — retain.** *Configure* is the documented path for editing the global entry
(README: the first *Add integration* creates it and it "is edited afterwards from the
integration's options"). It is unusable today for numeric settings. The dashboard card masks
the defect because it saves over WebSocket, which skips the schema.

| Impact | Severity | Notes |
|---|---|---|
| No numeric setting can be changed from Home Assistant's UI | **High** | Boolean field is unaffected (BooleanSelector returns a real `bool`) |
| Global entry cannot be tuned at all from the UI | **High** | Dedicated entries hit the same validator through reconfigure |
| Errors are untranslated in the options dialog | Medium | Hides the true cause; costs support time |
| No data loss / no security impact | — | Validation refuses before writing; `apply_values` is atomic |
| Silent divergence between two write paths | Medium | The WS path accepts `int`, the form path accepts nothing — the "single declaration drives every path" requirement is violated in practice |

Risk of fixing: low. The change is confined to validation and the catalogue; no storage schema,
no entity, no manager behaviour changes. The main risk is drifting towards *permissive*
validation (accepting `5.5` for an integer field), which must be excluded explicitly.

## 5. Proposed scope

In scope:

1. **Accept integral floats for `KIND_INTEGER` and store them as `int`.** A value the selector
   produces must be accepted when it is integral; a non-integral value (`5.5`) stays refused as
   `invalid_type`, and `bool` stays refused (`True` is not a number for this table).
   Normalisation happens in the store, so both write paths share it and `entry.data` never
   carries `5.0`.
2. **Declare `options.error` in `en.json` and `fr.json`**, so the options dialog renders the same
   sentences as the reconfigure dialog. Reuse the existing `config.error` wording rather than
   introduce a second vocabulary.
3. **Regression tests that reproduce the real pipeline**, i.e. the submitted payload is passed
   through `build_options_schema(...)` before reaching the step, and the conftest selector stub
   coerces numbers to `float` the way the core does. Without this, the same defect can return
   unnoticed.
4. Release a patch version once 1–3 are green and hassfest passes.

Out of scope:

- Redesigning the field table, adding or renaming settings.
- The dashboard card and its WebSocket error rendering (already works).
- Any change to the follow policy, the manager or the entity layer.
- Reworking the selector mode (`BOX` stays; `SLIDER` would not address the defect).

## 6. Alternatives considered

| Alternative | Verdict |
|---|---|
| **A. Declare the fields as `float`** and cast in the managers | Rejected: the declared kind is the contract every consumer reads; declaring `float` for a seconds/commands count weakens the contract and leaves `5.5` acceptable |
| **B. Coerce in the flow only** (`int(user_input[key])` before validating) | Works, but puts the knowledge in the flow while the WebSocket path stays strict — the two paths would still disagree, and the store would no longer be the single guard |
| **C. `step` as a float and rounding in the selector** | Rejected: the selector does not round in `BOX` mode; nothing prevents `5.5` |
| **D. Accept any `float` and truncate** | Rejected: silently changes the user's value |
| **E. Normalise in the store, refuse non-integral values** (recommended) | Keeps one guard, keeps the two paths identical, keeps `5.5` refused, stores `int` |

## 7. Assumptions, decisions needed, open questions

- **Assumption (verified):** the reporters use the Home Assistant options dialog, not the
  dashboard card; the card's WebSocket path is unaffected.
- **Assumption:** no user depends on a stored `5.0` in `entry.data`; the normalisation is applied
  at write time, so existing entries written by the WS path are already `int`.
- **Decision needed (validation semantics, for the specification phase):** confirm that
  `5.5` for `ambiguity_step_ratio`/`candidate_delay_sec` must be refused rather than rounded.
  The recommended scope refuses it (error code `invalid_type`, since the *kind* is wrong).
- **Decision needed:** whether the coercion rule belongs to the declaration (a property of
  `ConfigField`) or to the validator (a rule applied to `KIND_INTEGER`). Both satisfy the
  requirement; the spec should state the behaviour, the design picks the mechanism.
- **Open question:** should the released fix also be offered to users who already worked around
  the defect through the WebSocket command? No migration is expected, since the stored values are
  already the intended ones.

## 8. Next steps and gate to development

1. User approves this report (or requests corrections and re-approves).
2. Specification update: the "One declared field table" requirement gains the numeric-input
   contract — an integral value produced by the form is accepted and stored as a whole number; a
   non-integral one is refused; and the options dialog renders the same error vocabulary as the
   configuration dialog.
3. Design: placement of the normalisation, the catalogue change, and the regression strategy
   (schema-driven test payloads + a selector stub faithful to the core).
4. Development only after step 1 and step 3 are accepted.

### Acceptance criteria (proposed)

- Submitting the options form with untouched defaults saves the values and closes the dialog.
- A whole float (`5.0`) submitted for any `KIND_INTEGER` field is accepted and stored as `5`.
- A non-integral value (`5.5`) is refused with `invalid_type`, and nothing is written.
- `True` is still refused for an integer field; `1` is still refused for the boolean field.
- The options dialog shows a translated sentence, not `invalid_type`, in both `en` and `fr`.
- The WebSocket write path keeps its current behaviour for `int` payloads.
- `pytest` and hassfest are green; the new tests fail on the pre-fix code.

## 9. Resolution

Shipped in `0.1.4` under the OpenSpec change `fix-numeric-form-rejection`. The report's recommended
option E was implemented unchanged; no decision in sections 5 to 7 was revisited.

| Report item | What ships | Pinned by |
|---|---|---|
| §5.1 accept integral floats, refuse `5.5`, store `int` | `config_store.is_whole_number` guards `KIND_INTEGER`; `config_store.normalise_values` narrows every accepted whole number to `int` before it is written | `tests/test_config_store.py::test_a_whole_number_is_accepted_whatever_type_carries_it`, `::test_a_fractional_value_is_refused`, `::test_nan_and_infinity_are_refused`, `::test_a_decimal_whole_number_is_narrowed_to_int`, `::test_normalisation_is_total_over_validated_input` |
| §5.2 declare `options.error` in both languages | the block is a literal copy of `config.error`, since this repository commits `translations/*.json` directly and has no `strings.json` for a `[%key:…%]` reference to expand from | `tests/test_manifest.py::test_translation_covers_every_validation_error`, `::test_the_two_error_catalogues_agree` |
| §5.3 regression tests reproducing the real pipeline | `tests/conftest.py`'s selector stub now coerces like the core (`NumberSelector` → `float`, `BooleanSelector` → `bool`); payloads are built by applying the step's own `data_schema` | `tests/test_config_flow.py::test_the_selector_stub_coerces_the_way_core_does`, `::test_the_form_coerces_every_declared_field_the_way_core_does`, `::test_options_flow_accepts_the_payload_core_hands_it`, `::test_reconfigure_accepts_the_payload_core_hands_it` |
| §5.4 patch release | `manifest.json`, `ui/package.json` and `ui/package-lock.json` at `0.1.4` | `tests/test_manifest.py::test_manifest_required_fields` |

Each acceptance criterion of §8 is met:

- An untouched options form now saves and closes, because `5.0` is accepted and stored as `5`.
- `5.5` is still refused as `invalid_type` and nothing is written; `True` is still refused for an
  integer field and `1` for the boolean field.
- The options dialog renders the same sentence as the reconfigure dialog in `en` and `fr`; the
  parity test fails the build on any later divergence.
- The WebSocket path is unchanged: it receives an uncoerced JSON object, so its `int` payloads keep
  their type and `normalise_values` leaves them untouched.
- Both new flow tests fail against the pre-fix `config_store.py` with
  `{'candidate_delay_sec': 'invalid_type', …}`, reproducing the reported symptom exactly; the
  store tests fail without the type guard. `config_flow.py` needed no change: it already validated
  then wrote through the store, and it never coerced user input itself.

One decision from §7 is recorded rather than resolved by this change: the coercion rule lives in
the validator side of the store (`KIND_INTEGER` in `is_whole_number`) and not on `ConfigField`, so
the declared callback table and its tests are unchanged.
