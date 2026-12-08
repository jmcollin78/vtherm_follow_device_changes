# Design

## Context

See `proposal.md` — Why, and `documentation/tech-docs/issue-3-review.md` for the full evidence.

The relevant current state:

- `config_store.validate_values` is the single guard both dialogs and the WebSocket write path
  go through. `apply_values` validates, then merges the batch into `entry.data`. The options and
  reconfigure steps in `config_flow.py` also call `validate_values` first, only to render
  per-field errors while the form stays open.
- `value_matches_field` decides acceptance. For `KIND_INTEGER` it requires a real `int` and
  excludes `bool`.
- Home Assistant applies the step's `data_schema` to `user_input` **before** the step handler
  runs (`data_entry_flow.py`), and `NumberSelector.__call__` is `vol.Coerce(float)`. So the
  flows receive `5.0`, never `5`.
- The translation catalogues are committed directly as `translations/en.json` and
  `translations/fr.json`; this repository has **no `strings.json`**, so the `[%key:…%]`
  reference syntax that core integrations use for shared wording is **not** resolved here — it
  is expanded by the build-time translation tooling from `strings.json` only. A reference
  written by hand would reach the user as literal text.
- `tests/conftest.py` stubs `homeassistant.helpers.selector`; its `_Selector.__call__` returns
  the value unchanged, so the stub pipeline accepts `5` and the defect stays invisible.
- `tests/test_manifest.py::test_translation_covers_every_validation_error` only inspects
  `config.error`, which is why the missing `options.error` block was never caught.

## Goals / Non-Goals

**Goals:**

- Make the two existing write paths agree on what a numeric setting is, and make them store the
  same thing, without adding a third validation vocabulary.
- Keep the refusal strict where strictness is meaningful: a fractional value is refused, not
  silently truncated.
- Make the regression impossible to reintroduce silently: the test pipeline must reproduce the
  core's coercion and the catalogue check must cover both dialogs.

**Non-Goals:**

- Changing the selector mode, the bounds, the steps, the field list or the follow policy.
- Introducing a migration for existing entries.
- Reworking how the dashboard card renders errors, or moving validation into the frontend.
- Extracting shared wording through `strings.json`; that would introduce a build step for a
  two-string duplication (see Decision 3).

## Decisions

### Decision 1 — Normalise in the store, next to the guard, after validation

`validate_values` stays the single place that decides accept-or-refuse; a new
`normalise_values(changes)` turns an accepted batch into the mapping that is actually stored.
`apply_values` becomes *validate → normalise → merge*, and `build_entry_data` normalises too, so
a seeded entry carries `int` from the start.

Why here rather than in the flow:

- **Alternative B — coerce in the flow (`int(user_input[key])`)** was rejected in the review:
  the WebSocket path would keep a different rule, and the store would stop being the single
  guard the spec requires.
- **Coercing inside `value_matches_field`** conflates a predicate with a transformation; the
  flow calls it during validation, so the flows would end up storing unnormalised values while
  the store normalised them elsewhere.
- **Coercing in the declaration** (a `ConfigField` method) is viable but puts behaviour in a
  frozen data structure whose only job is to describe; the rule is identical for every
  integer field, so a per-field hook buys nothing.

`normalise_values` is deliberately *total* over validated input — it cannot refuse anything —
so it cannot become a second validator that disagrees with the first. A test asserts the
invariant directly: every batch `validate_values` accepts produces an `int` for every integer
field after `normalise_values`.

### Decision 2 — Acceptance rule: integral numbers only

For `KIND_INTEGER`, the accepted set is: real `int` (excluding `bool`), plus `float` whose value
is integral. Everything else is refused with `invalid_type`. Consequences worth stating because
they are load-bearing:

- `bool` is checked **before** `int`, since `bool` is a subclass of `int`.
- `NaN` and `±inf` are refused for free: `float.is_integer()` is `False` for both, and they are
  also outside any declared bound.
- Bound checking is unchanged and still runs after type acceptance, so `5.0` and `5` produce the
  same `out_of_range` verdict.
- Error code stays `invalid_type` for `5.5`: the *kind* of the value is wrong. This resolves the
  decision left open in the review (§7) in favour of refusal over rounding.

### Decision 3 — Duplicate the wording, and pin it with a test

`options.error` is added to both catalogues as literal text identical to `config.error`, and a
test asserts the two blocks are equal key-by-key and value-by-value.

The reference syntax used by core integrations (`[%key:component::domain::config::error::code%]`)
was examined and **rejected for this repository**: references are expanded only by the
build-time translation tooling that reads `strings.json`, which does not exist here; the
committed `translations/*.json` are the runtime source. A reference would be shipped verbatim.

Duplication is therefore accepted, and the drift risk it creates is neutralised by the equality
test rather than by a mechanism. This is what makes the second spec requirement ("one error
vocabulary") testable.

### Decision 4 — The test pipeline reproduces the core, instead of testing around it

Two changes to the test scaffolding, so the suite exercises the real coercion:

- `tests/conftest.py`'s `_Selector` gains a per-kind coercion: the `NumberSelector` factory
  produces a selector that applies `float(...)` the way core does, `BooleanSelector` applies
  `bool(...)`, and the other selectors keep passing values through.
- New flow tests build the form payload by applying the step's own `data_schema` to the values
  before submitting them, i.e. `result["data_schema"](values)`, which is exactly what
  `async_configure` does.

Existing tests that hand raw `int` dicts straight to the step are left as they are: they still
describe a legitimate path (the WebSocket one). The regression is covered by the new
schema-routed cases, which fail on the pre-fix code.

**Alternative considered — a lint-style test asserting `KIND_INTEGER` never meets a selector:**
rejected, it would encode an implementation detail instead of the behaviour.

## Risks / Trade-offs

- **The stub change ripples into unrelated flow tests** (integers become floats wherever a form
  payload is submitted) → Run the whole suite; any test that starts failing was previously
  passing only because the stub diverged from core, and the pre-fix code makes that visible.
- **Losing the strictness signal**: accepting `5.0` for a count could be read as "floats are
  fine now" → The spec and the tests keep `5.5` and `bool` explicitly refused; the refusal is
  asserted per kind, not just once.
- **`build_entry_data` now transforms values silently** → It only receives validated or
  built-in values; normalisation there is idempotent, so an already-`int` value is unchanged.
- **Catalogue duplication can drift on a future edit** → The equality test fails the build on
  divergence, so drift cannot ship.
- **Patch-release bookkeeping**: `manifest.json` and `tests/test_manifest.py` assert the same
  version literal; bumping only one breaks the suite → Bump both in the same commit.

## Migration Plan

1. Ship as `0.1.4`. No entry migration: every value written so far by either path is already an
   `int`, and `5.0` cannot have been stored because it was refused.
2. Users who worked around the defect through the dashboard card need no action; their stored
   values are already the intended ones.
3. Rollback is the previous tag. Because no data shape changes, a rollback to `0.1.3` restores
   the old refusal only.

## Coordination note

The `follow-configuration` capability is declared by the in-progress change
`add-vtherm-follow-plugin` and is not yet in `openspec/specs/`. This change therefore adds its
requirements as `ADDED` deltas rather than `MODIFIED` ones, so nothing depends on which change is
archived first. On archive, both deltas land in the same capability spec; the "One declared field
table" requirement from the earlier change and these new requirements describe complementary
behaviour and do not contradict each other.
