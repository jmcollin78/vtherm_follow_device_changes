"""Skeleton and manifest checks: identity, manifest contract, translations.

Three things are asserted here, and each one guards a distinct failure:

1. **Manifest contract** — the integration's dependency shape is what the design
   requires: ``versatile_thermostat`` is a hard dependency (the feature-manager
   factory lives there), ``http`` and ``vtherm_dashboard`` are
   ``after_dependencies`` only (the plugin works without the dashboard), and
   ``vtherm_api`` carries the ``>=0.14.1`` floor that publishes the contracts
   the policy consumes.
2. **Translation parity** — ``en.json`` and ``fr.json`` must expose the exact
   same key set, recursively. A key added to one language and forgotten in the
   other renders as a raw key in Home Assistant, which the check prevents before
   it ships.
3. **Dashboard independence** — importing the package works and setup succeeds
   with ``vtherm_dashboard`` absent, without any error mentioning it.

Only the skeleton is exercised: ``async_setup_entry`` and the switch platform do
not exist yet, so the last section asserts what is true today (importability and
dashboard-free setup) rather than faking wiring that lands later.
"""

from __future__ import annotations

import asyncio
import importlib
import inspect
import json
import re
from pathlib import Path
from typing import Any

import pytest

from custom_components.vtherm_follow_device_changes import config_flow, const

PROJECT_ROOT = Path(__file__).resolve().parents[1]
INTEGRATION_DIR = PROJECT_ROOT / "custom_components" / "vtherm_follow_device_changes"
MANIFEST_PATH = INTEGRATION_DIR / "manifest.json"
EN_PATH = INTEGRATION_DIR / "translations" / "en.json"
FR_PATH = INTEGRATION_DIR / "translations" / "fr.json"
HACS_PATH = PROJECT_ROOT / "hacs.json"


def _load_json(path: Path) -> Any:
    """Load a JSON file, failing the test with the path on a syntax error."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except OSError as err:  # pragma: no cover - a missing file is a test bug
        pytest.fail(f"{path} is missing: {err}")


# ---------------------------------------------------------------------------
# Task 1.1 — package layout and domain constant
# ---------------------------------------------------------------------------


def test_package_layout_exists() -> None:
    """The integration package and its translations live where HA expects."""
    assert MANIFEST_PATH.is_file(), f"{MANIFEST_PATH} missing"
    assert EN_PATH.is_file(), f"{EN_PATH} missing"
    assert FR_PATH.is_file(), f"{FR_PATH} missing"
    assert (INTEGRATION_DIR / "__init__.py").is_file()
    assert (INTEGRATION_DIR / "const.py").is_file()
    assert (INTEGRATION_DIR / "www").is_dir(), "www/ must exist for the bundle"


def test_domain_constant_is_the_manifest_domain() -> None:
    """``const.DOMAIN`` and the manifest ``domain`` are one value, not two."""
    assert const.DOMAIN == "vtherm_follow_device_changes"
    assert _load_json(MANIFEST_PATH)["domain"] == const.DOMAIN


def test_const_declares_the_identity_and_the_field_table() -> None:
    """The skeleton grew the field table: assert its shape, not its absence.

    This assertion used to pin the empty skeleton of task 1.1. Task 2.1 added the
    declared fields, so the test now guards what the module *must* expose: the
    integration identity, the declared table and one default per declared key.
    """
    assert const.DOMAIN == "vtherm_follow_device_changes"
    assert const.VT_DOMAIN == "versatile_thermostat"
    assert const.GLOBAL_ENTRY_UNIQUE_ID == const.DOMAIN

    declared_keys = [field.key for field in const.CONFIG_FIELDS]
    assert declared_keys, "CONFIG_FIELDS must declare the settings"
    assert set(declared_keys) == set(
        const.DEFAULT_OPTIONS
    ), "every declared field needs a default, and no default may be undeclared"


# ---------------------------------------------------------------------------
# Task 1.2 — manifest contract
# ---------------------------------------------------------------------------


def test_manifest_required_fields() -> None:
    """Every field the design fixes is present with its exact value."""
    manifest = _load_json(MANIFEST_PATH)

    assert manifest["domain"] == "vtherm_follow_device_changes"
    assert manifest["name"] == "VTherm Follow Device Changes"
    assert manifest["codeowners"] == ["@jmcollin78"]
    assert manifest["version"] == "0.1.4"
    assert manifest["config_flow"] is True
    assert manifest["integration_type"] == "service"
    assert manifest["iot_class"] == "calculated"

    assert manifest["documentation"] == (
        "https://github.com/jmcollin78/vtherm_follow_device_changes"
    )
    assert manifest["issue_tracker"] == (
        "https://github.com/jmcollin78/vtherm_follow_device_changes/issues"
    )


def test_manifest_dependencies_shape() -> None:
    """The thermostat is required; the dashboard and http are after-only."""
    manifest = _load_json(MANIFEST_PATH)

    assert manifest["dependencies"] == ["versatile_thermostat"]
    assert sorted(manifest["after_dependencies"]) == ["http", "vtherm_dashboard"]

    # The dashboard must never be a hard dependency: the policy works without it.
    assert "vtherm_dashboard" not in manifest["dependencies"]


def test_manifest_requires_the_vtherm_api_floor() -> None:
    """0.14.1 is the first release publishing the contracts the policy uses."""
    manifest = _load_json(MANIFEST_PATH)

    assert manifest["requirements"] == ["vtherm_api>=0.14.1"]


def test_manifest_omits_quality_scale() -> None:
    """The sibling plugin declares none, and vault/HACS validation is unchanged."""
    manifest = _load_json(MANIFEST_PATH)
    assert "quality_scale" not in manifest


def test_hacs_manifest_mirrors_the_sibling_shape() -> None:
    """``hacs.json`` is the release packaging contract, not a duplicate manifest."""
    hacs = _load_json(HACS_PATH)

    assert hacs["name"] == "VTherm Follow Device Changes"
    assert hacs["content_in_root"] is False
    assert hacs["render_readme"] is True
    assert hacs["hide_default_branch"] is False
    assert hacs["zip_release"] is True
    assert hacs["filename"] == "vtherm_follow_device_changes.zip"
    assert hacs["homeassistant"] == "2026.11.0"


# ---------------------------------------------------------------------------
# Task 1.1 — translation parity
# ---------------------------------------------------------------------------


def _key_paths(value: Any, prefix: str = "") -> set[str]:
    """Flatten a translation tree into dotted leaf paths.

    Only leaves are compared: a language that keeps an extra empty section would
    pass a naive key-set comparison while rendering nothing, so the nesting
    structure is part of the assertion.
    """
    if isinstance(value, dict):
        paths: set[str] = set()
        for key, child in value.items():
            child_prefix = f"{prefix}.{key}" if prefix else key
            paths |= _key_paths(child, child_prefix)
        return paths
    return {prefix}


def test_translation_files_are_valid_json() -> None:
    """Both catalogues parse; a trailing comma would ship broken translations."""
    assert isinstance(_load_json(EN_PATH), dict)
    assert isinstance(_load_json(FR_PATH), dict)


def test_translation_key_sets_are_identical() -> None:
    """``en.json`` and ``fr.json`` expose the same leaves, recursively."""
    en_paths = _key_paths(_load_json(EN_PATH))
    fr_paths = _key_paths(_load_json(FR_PATH))

    assert en_paths == fr_paths, (
        f"missing in fr.json: {sorted(en_paths - fr_paths)}; "
        f"missing in en.json: {sorted(fr_paths - en_paths)}"
    )


def test_translation_leaves_are_non_empty_strings() -> None:
    """A translated leaf is a string, and never an empty one."""
    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)

        def _walk(value: Any, prefix: str = "") -> None:
            if isinstance(value, dict):
                for key, child in value.items():
                    _walk(child, f"{prefix}.{key}" if prefix else key)
                return
            assert isinstance(value, str) and value.strip(), f"{path.name}:{prefix}"

        _walk(catalogue)


def test_translation_scaffolding_for_the_config_flow() -> None:
    """The steps the config flow will render are declared in both languages."""
    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)

        step_ids = catalogue["config"]["step"]
        assert "thermostat" in step_ids
        assert "user" not in step_ids, "the entry point renders no step of its own"
        assert "config" in catalogue
        assert "options" in catalogue
        assert "init" in catalogue["options"]["step"]
        assert catalogue["config"]["abort"], "abort reasons must be declared"
        assert "follow_device_changes" in catalogue["entity"]["switch"]


# ---------------------------------------------------------------------------
# Task 7.3 — the integration catalogue covers every key the code can produce
# ---------------------------------------------------------------------------

#: The fields the options and reconfigure forms draw, taken from the single
#: declared table rather than written again here. A new field reaches both forms
#: without this test changing, and a form that forgets to translate it fails.
FIELD_KEYS = tuple(field.key for field in const.CONFIG_FIELDS)

#: The error codes ``config_store.validate_values`` can put in the ``errors`` map
#: and ``websocket.py`` can report. Declared here so a catalogue that misses one
#: fails even before a user triggers it.
VALIDATION_ERRORS = (
    const.ERR_UNKNOWN_FIELD,
    const.ERR_INVALID_TYPE,
    const.ERR_OUT_OF_RANGE,
    const.ERR_INVALID_VALUES,
)


def test_translation_covers_every_declared_field() -> None:
    """Each field of the declared table has a label and a description.

    ``CONFIG_FIELDS`` is the single description of a setting: the options form,
    the reconfigure form and the dashboard write path all read it. A field that
    the catalogue does not translate renders as its raw snake-case key in the
    options dialog, which is exactly what this test refuses.
    """
    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)
        for form in ("reconfigure", "init"):
            step = (
                catalogue["config"]["step"][form]
                if form == "reconfigure"
                else catalogue["options"]["step"][form]
            )
            for key in FIELD_KEYS:
                assert key in step.get("data", {}), f"{path.name}:{form}.data.{key}"
                assert key in step.get(
                    "data_description", {}
                ), f"{path.name}:{form}.data_description.{key}"


def test_translation_covers_every_validation_error() -> None:
    """A refused write has a sentence in the user's language.

    Home Assistant renders a missing error key as the raw code, so a user would
    read ``out_of_range`` instead of being told the value is out of bounds.

    Both dialogs are walked: an options-flow refusal is shown from
    ``options.error`` and a reconfigure refusal from ``config.error``. A
    catalogue that translates only one of them leaves the other dialog showing
    raw codes, which is the bug this test exists to prevent.
    """
    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)
        for branch, block in (("config", catalogue["config"]), ("options", catalogue["options"])):
            for code in VALIDATION_ERRORS:
                assert code in block.get("error", {}), f"{path.name}:{branch}.error.{code}"


def test_the_two_error_catalogues_agree() -> None:
    """``config.error`` and ``options.error`` hold the same sentences.

    The same refusal is reported by the reconfigure dialog and the options
    dialog, so the two blocks are read from one another in practice. Keeping
    them identical means one wording for one condition, and makes a stale
    duplicate visible here rather than in a dialog.
    """
    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)
        assert catalogue["options"]["error"] == catalogue["config"]["error"], path.name


def test_translation_covers_every_abort_reason() -> None:
    """Every ``async_abort`` reason of the flow is translated.

    The reasons are read from the source rather than listed by hand: a new abort
    branch that nobody translates is then caught here instead of showing an
    empty dialog.
    """
    source = (INTEGRATION_DIR / "config_flow.py").read_text(encoding="utf-8")
    reasons = set(re.findall(r'async_abort\(reason="([a-z_]+)"', source))
    assert reasons, "no abort reason found — did the flow change shape?"

    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)
        declared = catalogue["config"]["abort"]
        for reason in sorted(reasons):
            assert reason in declared, f"{path.name}:config.abort.{reason}"


def test_translation_covers_every_form_step() -> None:
    """Every ``async_show_form`` step is translated, in the branch it belongs to."""
    source = (INTEGRATION_DIR / "config_flow.py").read_text(encoding="utf-8")
    steps = set(re.findall(r'async_show_form\(\s*step_id="([a-z_]+)"', source))
    assert steps, "no form step found — did the flow change shape?"

    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)
        # A step is either a creation form (``config``) or an options form
        # (``options``); the flow decides which, so either place is accepted.
        declared = set(catalogue["config"]["step"]) | set(catalogue["options"]["step"])
        for step in sorted(steps):
            assert step in declared, f"{path.name}: no translation for step {step}"


def test_the_translations_declare_no_menu() -> None:
    """The flow shows no menu, so no catalogue may declare one.

    The menu this replaces needed four strings per language — two option labels
    and two descriptions — and an installation whose entry point no longer asks
    anything would render none of them. Left behind, they would read as a
    description of a step that no longer exists.
    """
    for path in (EN_PATH, FR_PATH):
        catalogue = _load_json(path)
        for step_id, step in catalogue["config"]["step"].items():
            for menu_key in ("menu_options", "menu_option_descriptions"):
                where = f"{path.name}:config.step.{step_id}.{menu_key}"
                assert menu_key not in step, where

        # The abort reason of the removed default-settings step must go too: an
        # untranslated reachable path is a bug, a translated unreachable one is
        # a lie about what the integration can do.
        assert "global_already_configured" not in catalogue["config"]["abort"]


def test_every_declared_step_constant_is_a_step_of_the_flow() -> None:
    """A ``STEP_`` constant names a step the flow really defines.

    The constants exist so the step ids are written once. A constant left behind
    by a removed step names nothing, and the next form built from it would fail
    at the user's first click.
    """
    steps = [
        value
        for name, value in vars(config_flow).items()
        if name.startswith("STEP_") and isinstance(value, str)
    ]
    assert steps, "the flow declares no step constant"

    for step in steps:
        assert hasattr(
            config_flow.FollowDeviceChangesConfigFlow, f"async_step_{step}"
        ), f"the constant {step} names no async_step_{step}"


# ---------------------------------------------------------------------------
# Task 1.2 — setup succeeds with the dashboard absent
# ---------------------------------------------------------------------------


def test_integration_package_imports() -> None:
    """The package imports under the stub surface, re-exporting the domain."""
    module = importlib.import_module("custom_components.vtherm_follow_device_changes")

    assert module.DOMAIN == const.DOMAIN
    # ``async_setup`` is the only entry point the skeleton declares; the entry
    # wiring (``async_setup_entry``) is added by the platform task, and this
    # test deliberately says nothing about its presence either way.
    assert callable(module.async_setup)


def test_dashboard_absence_is_not_an_error() -> None:
    """Setup reports a coroutine, and the dashboard guard reads absence safely."""
    module = importlib.import_module("custom_components.vtherm_follow_device_changes")

    from homeassistant.core import HomeAssistant

    hass = HomeAssistant()
    # The stub core has no ``components`` set at all, which is the strictest
    # form of absence: the component registry cannot even be inspected.
    assert module.dashboard_available(hass) is False

    result = module.async_setup(hass, {})
    assert inspect.isawaitable(result)
    # Close the coroutine: nothing awaits it in this test, and an un-awaited
    # coroutine would raise at garbage collection.
    result.close()


@pytest.mark.asyncio
async def test_dashboard_absence_is_not_an_error_awaited() -> None:
    """The same setup path when awaited, as Home Assistant runs it."""
    module = importlib.import_module("custom_components.vtherm_follow_device_changes")

    from homeassistant.core import HomeAssistant

    hass = HomeAssistant()
    assert await module.async_setup(hass, {}) is True


def test_dashboard_availability_is_read_from_the_loaded_components() -> None:
    """The conditional is real: a loaded dashboard is detected, not ignored.

    Without this assertion :func:`dashboard_available` could stay ``False``
    forever and every dashboard guard would silently never run.
    """
    module = importlib.import_module("custom_components.vtherm_follow_device_changes")

    from homeassistant.core import HomeAssistant

    hass = HomeAssistant()
    hass.config.components = {"vtherm_dashboard"}
    assert module.dashboard_available(hass) is True

    hass.config.components = {"versatile_thermostat"}
    assert module.dashboard_available(hass) is False


def test_dashboard_absence_logs_no_error(caplog: pytest.LogCaptureFixture) -> None:
    """No log record at ERROR or above mentions the dashboard during setup."""
    module = importlib.import_module("custom_components.vtherm_follow_device_changes")

    from homeassistant.core import HomeAssistant

    hass = HomeAssistant()

    async def _setup() -> bool:
        assert await module.async_setup(hass, {}) is True
        return True

    assert asyncio.run(_setup()) is True

    offending = [
        record
        for record in caplog.records
        if record.levelname in {"ERROR", "CRITICAL"}
        and "dashboard" in record.getMessage().lower()
    ]
    assert not offending, offending
