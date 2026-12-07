# Contributing

Thanks for looking. This is a small plugin on purpose: it plugs into Versatile
Thermostat through `vtherm_api`, and everything it decides is either a documented
setting or a documented limitation. Keeping it that way is easier with a matching
suite than with more code.

Before you start, an issue describing what you intend to change is worth more than
a patch that has to be redesigned — some behaviours here are deliberate and are
listed under *Accepted limitations* in the
[README](README.md#accepted-limitations).

## Getting a working environment

### Python

```bash
python -m venv .venv
.venv/bin/pip install -e .
.venv/bin/pip install -e ../vtherm_api
.venv/bin/pytest tests
```

The suite runs standalone: `tests/conftest.py` provides the minimal Home Assistant
surface the plugin imports, and loads the **real** `vtherm_api` package whenever it
can. Every stub is skipped when a real Home Assistant is importable, so the same
suite runs under `pytest-homeassistant-custom-component` unchanged.

`../vtherm_api` is a checkout of
[`vtherm_api`](https://github.com/jmcollin78/vtherm_api) next to this repository. If
it is not there, install it from PyPI instead (`pip install "vtherm_api>=0.14.1"`)
and the tests that need the real package are the ones to watch.

### Dashboard bundle

```bash
cd ui
npm install
npm run typecheck
npm test
npm run build
```

`npm run build` writes
`custom_components/vtherm_follow_device_changes/www/vtherm-follow-device-changes.js`.
The output is **committed**: a HACS installation needs no build step, and the
release archive ships the file as it is in the repository.

The build is byte-for-byte reproducible — same sources, same lockfile, same Node
major, same output — so `tests/test_bundle.py` fingerprints it with a SHA-256. The
CI job in `.github/workflows/ui.yml` runs `npm run typecheck`, `npm test`, then
rebuilds the bundle and fails when the result differs from the committed one:
forgetting to rebuild is caught there rather than by a user whose dashboard loads
a stale card.

Rebuilding on another platform therefore means rebuilding the whole bundle, not
hand-editing it: commit the file `npm run build` produced, and update
`EXPECTED_SHA256` in `tests/test_bundle.py` in the same commit. Node **20.19** or
later is required; CI uses Node 22.

A clean checkout may need `npm ci` rather than `npm install` when `node_modules`
was installed on another platform: the native rollup binaries are
platform-specific, and `vitest` fails with a missing
`@rollup/rollup-<platform>` module until they are reinstalled.

### Writing a widget

The dashboard owns these elements and writes its props onto them with
`Object.assign`, so an own property of the same name silently *replaces* a member
of the card. A contribution must therefore never declare anything called `hass`,
`narrow`, `values`, `errors`, `proposeChanges`, `draft`, `thermostatId` or
`centralValues`. `test/config-card.test.ts` injects all of them to keep that
guard honest.

The card the dashboard draws around a contribution carries the border, the radius,
the background and the tone, but **no padding**: a contribution supplies its own,
which is what keeps the title of one widget aligned with the title of the next. The
sibling plugins (`vtherm_heating_failure_detection`, `vtherm_pellet_stove`) do the
same in their `:host`. `ui/test/widget.test.ts` asserts it here.

## What the suites check

| Suite | Where | Covers |
| --- | --- | --- |
| Python | `tests/` | the policy, the manager, the config flow, the manifest, the README, the committed bundle |
| UI | `ui/test/` | the widget, the configuration card, the contribution contract |
| Home Assistant | `.github/workflows/hassfest.yml` | Home Assistant's own integration validators |
| HACS | `.github/workflows/hacs.yml` | the HACS integration requirements |

Some of these are contract tests rather than unit tests, and it is deliberate: the
settings table in the README is *parsed* and compared key by key with
`CONFIG_FIELDS` and `DEFAULT_OPTIONS`, so a new setting that is not documented fails
the suite; the manifest's requirements must appear verbatim in the documentation;
every `npm run` command the documentation shows must exist in `ui/package.json`.
Documentation drifting from the code is the failure mode this project chooses to
make impossible rather than to review.

## Continuous integration

Five workflows live in `.github/workflows`:

| Workflow | Runs on | What it checks |
| --- | --- | --- |
| `pytest.yml` | push on `main`, pull request | the Python suite, from `requirements_test.txt`, on Python 3.14 |
| `ui.yml` | changes under `ui/` or the committed bundle | typecheck, UI tests, bundle freshness |
| `hassfest.yml` | push, pull request, schedule | Home Assistant's own integration validators |
| `hacs.yml` | push, pull request, schedule | the HACS integration requirements |
| `release.yml` | a version tag, or manually | builds the ZIP and attaches it to the release |

The Python suite is installed from `requirements_test.txt` rather than from
`pyproject.toml`'s `test` extra, because `tests/conftest.py` stubs Home Assistant
itself: the list is the exact one the suite needs, with no Home Assistant
distribution behind it.

## Releases

`hacs.json` declares a `zip_release`, so HACS downloads an archive rather than the
repository. `release.yml` produces it: the integration folder is zipped at the
archive root, under the name `hacs.json` expects.

A release is cut by pushing a semver tag (`git tag 0.1.4 && git push origin 0.1.4`),
and the same workflow can be started by hand from the Actions tab with the tag to
release. It rewrites `manifest.json`'s version from the tag inside its own
checkout — the committed manifest keeps the last released version, which is what
`tests/test_manifest.py` pins. A tag carrying `alpha`, `beta` or `rc` publishes a
pre-release.

## Sending a change

1. Run the two local suites — `pytest tests` and, under `ui/`,
   `npm run typecheck && npm test` — and rebuild the bundle if you touched `ui/`.
2. Keep a behaviour change and its documentation in the same commit: the README
   table, the limitation it introduces if it is deliberate, and the test that pins
   it.
3. Say *why* in the commit message. The *what* is the diff.

## Licence

By contributing you agree that your contribution is licensed under the MIT licence
of this repository — see [LICENSE](LICENSE).
