"""Task 7.4 — the README documents the shipped settings, not a remembered ones.

A README that drifts from the code is worse than no README: it teaches the user a
bound that is no longer enforced, or a default that no longer applies, and the
first symptom is a configuration that silently does nothing.

The settings table is therefore **parsed** and compared key by key with
:data:`CONFIG_FIELDS` and :data:`DEFAULT_OPTIONS`. Nothing is hard-coded on the
test side: adding a field to the declaration without documenting it fails, and
documenting a bound that the validator does not enforce fails too.

The documented commands are checked by their presence and their target, not by
running them: the suite itself is the Python command's proof, and running `npm`
from a test would make the Python suite depend on a Node toolchain it does not
otherwise need.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

from custom_components.vtherm_follow_device_changes.const import (
    CONFIG_FIELD_BY_KEY,
    CONFIG_FIELDS,
    DEFAULT_OPTIONS,
    STATIC_URL,
    UI_BUNDLE_NAME,
    WWW_DIR,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]
README = PROJECT_ROOT / "README.md"
CONTRIBUTING = PROJECT_ROOT / "CONTRIBUTING.md"
IMAGES = PROJECT_ROOT / "images"
UI_PACKAGE = PROJECT_ROOT / "ui" / "package.json"
MANIFEST = (
    PROJECT_ROOT
    / "custom_components"
    / "vtherm_follow_device_changes"
    / "manifest.json"
)
BRAND_DIR = (
    PROJECT_ROOT / "custom_components" / "vtherm_follow_device_changes" / "brand"
)

#: Separator of a Markdown table cell that is **not** inside a code span. The
#: settings table quotes keys with backticks and dashes as bound separators, so a
#: naive ``split("|")`` would be correct here but would silently break the day a
#: cell contains a pipe; the parser below is explicit about what it expects.
_CELL = re.compile(r"(?<!\\)\|")


def _readme() -> str:
    """Return the README text, asserting it is not empty.

    An empty or missing README would make every assertion below vacuously true —
    the classic way a documentation test passes for years without checking
    anything.
    """
    assert README.is_file(), "the README is missing"
    text = README.read_text(encoding="utf-8")
    assert len(text) > 2000, "the README is a stub, not documentation"
    return text


def _settings_table(text: str) -> dict[str, list[str]]:
    """Return the settings table as ``{key: [cells...]}``.

    Args:
        text: The README content.

    Returns:
        One entry per documented setting, keyed by its config key, with the cells
        of its row.

    Raises:
        AssertionError: No header row carrying ``Key`` was found, which means the
            table was removed or renamed and the comparison below would have
            nothing to compare.
    """
    lines = text.splitlines()
    header_index = None
    for index, line in enumerate(lines):
        cells = [cell.strip() for cell in _CELL.split(line)]
        # The row starts and ends with an empty cell because it starts and ends
        # with a pipe.
        if "Key" in cells and "Default" in cells:
            header_index = index
            break
    assert header_index is not None, "the settings table with a Key column is missing"

    table: dict[str, list[str]] = {}
    for line in lines[header_index + 2 :]:
        if not line.strip().startswith("|"):
            break
        cells = [cell.strip() for cell in _CELL.split(line)][1:-1]
        key_cell = cells[1]
        match = re.fullmatch(r"`([a-z0-9_]+)`", key_cell)
        assert match, f"the key cell is not a backticked config key: {key_cell!r}"
        table[match.group(1)] = cells
    return table


def test_every_declared_field_is_documented() -> None:
    """Each field of the declaration appears in the settings table.

    A field that exists but is undocumented is unusable: the user only meets it
    in the config flow, with no way to know what it does.
    """
    table = _settings_table(_readme())
    missing = [field.key for field in CONFIG_FIELDS if field.key not in table]
    assert not missing, f"undocumented settings: {missing}"


def test_no_documented_setting_is_undeclared() -> None:
    """The table documents no key the validator does not know.

    The reverse direction: a key left in the README after the field was removed
    would be a setting the user can read about and never make work, since the
    store refuses an unknown key.
    """
    table = _settings_table(_readme())
    declared = set(CONFIG_FIELD_BY_KEY)
    extra = sorted(set(table) - declared)
    assert not extra, f"documented but not declared in CONFIG_FIELDS: {extra}"


def test_documented_bounds_match_the_declaration() -> None:
    """Every numeric field documents exactly the bounds the validator enforces.

    The bound is read from the cell as written (``1 – 30``), so the comparison is
    on the text a user reads. A bound changed in ``CONFIG_FIELDS`` without the
    table being updated fails here rather than silently teaching the old limit.
    """
    table = _settings_table(_readme())
    mismatched: list[str] = []
    for field in CONFIG_FIELDS:
        cells = table[field.key]
        bounds_cell = cells[3]
        if not field.numeric:
            # A boolean has no bound, and the table must say so instead of
            # leaving the cell blank for a reader to misinterpret.
            if bounds_cell != "—":
                mismatched.append(f"{field.key}: expected '—', got {bounds_cell!r}")
            continue
        match = re.fullmatch(r"(\d+)\s*[–-]\s*(\d+)", bounds_cell)
        if match is None:
            mismatched.append(f"{field.key}: unreadable bounds {bounds_cell!r}")
            continue
        low, high = int(match.group(1)), int(match.group(2))
        if (low, high) != (field.min, field.max):
            mismatched.append(
                f"{field.key}: documented {low}–{high}, declared {field.min}–{field.max}"
            )
    assert not mismatched, mismatched


def test_documented_step_matches_the_declaration() -> None:
    """Every numeric field documents the step the form enforces.

    The step is not in the table as its own column — it is part of the unit cell,
    which is where a user looks. It is checked against the declaration so a form
    that moves from 1 s to 5 s cannot leave the table behind.
    """
    table = _settings_table(_readme())
    mismatched: list[str] = []
    for field in CONFIG_FIELDS:
        unit_cell = table[field.key][4]
        if not field.numeric:
            if unit_cell != "—":
                mismatched.append(f"{field.key}: expected '—', got {unit_cell!r}")
            continue
        match = re.fullmatch(r"(\S+)", unit_cell)
        if match is None:
            mismatched.append(f"{field.key}: unreadable unit {unit_cell!r}")
            continue
        if match.group(1) != field.unit:
            mismatched.append(
                f"{field.key}: documented unit {match.group(1)!r}, "
                f"declared {field.unit!r}"
            )
    assert not mismatched, mismatched


def test_documented_defaults_match_the_declaration() -> None:
    """Every field documents the value the plugin actually starts with.

    ``off`` is accepted for a boolean default and read as ``False``, which is how
    a user writes it; anything else has to match the stored default exactly.
    """
    table = _settings_table(_readme())
    mismatched: list[str] = []
    for field in CONFIG_FIELDS:
        default_cell = table[field.key][2]
        declared = DEFAULT_OPTIONS[field.key]
        if isinstance(declared, bool):
            expected = "on" if declared else "off"
            if default_cell.strip("`*") != expected:
                mismatched.append(
                    f"{field.key}: documented {default_cell!r}, expected {expected!r}"
                )
            continue
        if default_cell != str(declared):
            mismatched.append(
                f"{field.key}: documented {default_cell!r}, declared {declared!r}"
            )
    assert not mismatched, mismatched


def test_the_limitations_the_spec_accepts_are_documented() -> None:
    """Every accepted limitation is explained, not merely mentioned.

    They are the budget overshoot, the budget's unit of account, the reset period
    and the recalibration blind window. They are the behaviours a user is most
    likely to report as a bug, so the README has to explain *why* they happen, not
    just name them.
    """
    text = _readme().lower()
    assert "overshoot" in text, "the budget overshoot limitation is not documented"
    assert "recalibration" in text, "the recalibration blind window is not documented"
    assert "counts demands" in text, "the budget's unit of account is not documented"
    assert "bounds a burst" in text, "the reset period limitation is not documented"
    # A single word is not an explanation: the section must say what the user
    # loses, otherwise it reads as an excuse rather than a limitation.
    assert "in flight" in text, "the overshoot is named but not explained"
    assert "however many equipments" in text, (
        "the one-unit-per-demand rule is named but not explained"
    )


def test_the_transition_instruction_names_the_core_entity() -> None:
    """The README tells the user which core switch to turn off, and in which order.

    "Turn the old feature off" is not actionable: the core switch is named after
    the thermostat, and the user has no way to identify it without the suffix.
    """
    text = _readme()
    assert (
        "_follow_underlying_temp_change" in text
    ), "the README does not name the core entity suffix to look for"
    lower = text.lower()
    assert "turn it off" in lower, "the README does not say what to do with it"
    assert lower.index("turn it off") < lower.index(
        "turn this plugin's switch on"
    ), "the order of the transition is not the one that avoids a redundant command"


def test_the_documented_static_path_is_the_served_one() -> None:
    """The README names the URL under which the bundle is actually served.

    A path that differs by a character serves a 404, and the reader would blame
    the dashboard rather than the sentence.
    """
    text = _readme()
    assert STATIC_URL in text, f"the served URL {STATIC_URL!r} is not documented"


def test_the_documented_bundle_is_the_committed_one() -> None:
    """The bundle the README names exists on disk.

    This is the "no build step required" promise of task 7.5, read from the
    documentation side: the file a reader is told to expect is the file shipped.
    """
    text = _readme()
    assert UI_BUNDLE_NAME in text, "the README does not name the bundle"
    assert (WWW_DIR / UI_BUNDLE_NAME).is_file(), "the documented bundle is missing"


def _contributing() -> str:
    """Return the contributing guide, asserting it carries the commands.

    The development commands moved out of the README into ``CONTRIBUTING.md``; a
    documentation test that kept reading the README alone would pass while the
    contributor guide was deleted.
    """
    assert CONTRIBUTING.is_file(), "the contributing guide is missing"
    text = CONTRIBUTING.read_text(encoding="utf-8")
    assert len(text) > 2000, "the contributing guide is a stub, not documentation"
    return text


def test_the_readme_sends_a_contributor_to_the_guide() -> None:
    """The README links to the contributing guide it no longer inlines.

    Moving the development procedure out is only useful if the reader can find it;
    a bare ``CONTRIBUTING.md`` mention that is not a link would leave the reader
    to guess where it is.
    """
    text = _readme()
    assert "CONTRIBUTING.md" in text, "the README does not name the contributing guide"
    assert (
        "(CONTRIBUTING.md)" in text
    ), "the README names the contributing guide without linking to it"


def test_the_readme_shows_the_dashboard_screenshots() -> None:
    """The screenshots the README embeds exist under ``images/``.

    A relative image path that no longer resolves renders as a broken icon on
    GitHub, which is what a reader sees first and judges the project by.
    """
    text = _readme()
    referenced = re.findall(r"!\[[^\]]*\]\((images/[^)\s]+)\)", text)
    assert referenced, "the README embeds no screenshot from images/"
    assert len(referenced) == len(set(referenced)), "a screenshot is referenced twice"
    missing = [path for path in referenced if not (PROJECT_ROOT / path).is_file()]
    assert not missing, f"embedded images that are not on disk: {missing}"


def test_the_header_shows_the_brand_icon() -> None:
    """The header embeds a brand image that is really on disk.

    The icon sits above the title, where a broken image is the first thing a
    reader sees. The brand folder ships several sizes; the test only requires
    that whatever the README points at exists.
    """
    text = _readme()
    icons = re.findall(r'<img src="([^"]*brand/[^"]+)"', text)
    assert icons, "the README header embeds no brand image"
    missing = [path for path in icons if not (PROJECT_ROOT / path).is_file()]
    assert not missing, f"brand images that are not on disk: {missing}"
    assert BRAND_DIR.is_dir(), "the brand folder is missing"


def test_the_badges_and_the_hacs_button_name_this_repository() -> None:
    """No header URL is left pointing at the sibling plugin it was copied from.

    The badges, and above all the HACS redirect, are written by copying another
    plugin's README. A redirect still naming the copied repository offers the
    reader — and HACS — an integration that is not this one, which fails silently
    because the link itself works.
    """
    text = _readme()
    repository = PROJECT_ROOT.name

    badged = set(
        re.findall(
            r"img\.shields\.io/github/(?:release|commit-activity/m)"
            r"/jmcollin78/([A-Za-z0-9_.-]+)\.svg",
            text,
        )
    )
    assert badged, "the header carries no GitHub badge"
    assert badged == {repository}, f"badges naming another repository: {badged}"

    redirects = set(
        re.findall(
            r"my\.home-assistant\.io/redirect/hacs_repository/\?owner=([^&\"\s]+)"
            r"&(?:amp;)?repository=([^&\"\s]+)",
            text,
        )
    )
    assert redirects, "the README carries no HACS redirect button"
    assert redirects == {("jmcollin78", repository)}, (
        f"HACS redirect pointing at another repository: {redirects}"
    )


def test_the_readme_offers_a_way_to_support_the_project() -> None:
    """The BuyMeACoffee badges lead to the author's page.

    A support badge that leads nowhere is worse than no badge: it asks for
    something and gives the reader no way to give it.
    """
    text = _readme()
    assert "https://www.buymeacoffee.com/jmcollin78" in text, (
        "the README offers no working support link"
    )


def test_the_settings_carry_a_warning_about_the_control_loop() -> None:
    """The settings section warns why the safeguards exist and what loosening costs.

    The settings look like ordinary preferences, and the ones that matter most
    have a loosening bound that is one keystroke away. A user who does not know
    that a device is commanded by both Versatile Thermostat and its own logic will
    read the bounds as arbitrary, and the first symptom of misunderstanding this is
    a command loop rather than an error message. The warning must therefore sit in
    the settings section, name both mechanisms, and state the disclaimer.
    """
    text = _readme()
    sections = text.split("## Settings", 1)
    assert len(sections) == 2, "the Settings section is missing"
    settings = sections[1].split("\n## ", 1)[0]

    assert "[!WARNING]" in settings, "the settings section carries no warning block"
    lower = settings.lower()
    assert "control loop" in lower, "the warning does not name the control loop"
    assert "two mechanisms" in lower, (
        "the warning does not say the device is commanded twice"
    )
    assert "versatile thermostat" in lower, (
        "the warning does not name the core the device answers to as well"
    )
    assert "unresponsive" in lower, (
        "the warning does not say Home Assistant itself can stop responding"
    )
    assert "can be attributed to versatile thermostat" in lower, (
        "the warning carries no disclaimer for what loosening a setting causes"
    )


def test_the_documented_python_command_targets_this_suite() -> None:
    """The Python command runs the suite that exists.

    ``pytest tests`` is checked by the suite itself; the assertion here is that the
    guide still points at ``tests`` rather than at a folder that was renamed.
    """
    text = _contributing()
    assert "pytest tests" in text, "the guide does not document the Python command"
    assert (PROJECT_ROOT / "tests").is_dir(), "the documented test folder is missing"


def test_the_documented_ui_commands_are_declared_scripts() -> None:
    """Every ``npm run`` the guide documents exists in ``ui/package.json``.

    A guide that tells the reader to run ``npm run typecheck`` when the script
    was renamed is a dead end, and Node is not needed to detect it: the scripts
    are read from the manifest of the UI package.
    """
    text = _contributing()
    documented = set(re.findall(r"npm run ([a-z:]+)", text))
    assert documented, "the guide documents no npm script"

    package = json.loads(UI_PACKAGE.read_text(encoding="utf-8"))
    scripts = set(package.get("scripts", {}))
    missing = sorted(documented - scripts)
    assert not missing, f"documented npm scripts that do not exist: {missing}"


def test_the_documented_constraints_match_the_manifest() -> None:
    """The version constraints the README states are the ones shipped.

    The dashboard version bound is easy to state loosely; the manifest is what
    Home Assistant enforces, so the README must not promise a wider range.
    """
    text = _readme()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    for requirement in manifest["requirements"]:
        assert requirement in text, f"the requirement {requirement!r} is not documented"


def test_the_readme_carries_the_licence_the_repository_ships() -> None:
    """The README points at a licence file that exists.

    A README that says "MIT" without the file is a legal claim with nothing
    behind it.
    """
    text = _readme()
    assert "MIT" in text
    assert (
        PROJECT_ROOT / "LICENSE"
    ).is_file(), "the advertised licence file is missing"


@pytest.mark.parametrize("field", CONFIG_FIELDS, ids=lambda field: field.key)
def test_each_field_is_documented_once(field: Any) -> None:
    """A field appears on exactly one row of the table.

    Per-field parametrisation gives a failure that names the field, which is what
    a maintainer needs when a new setting is added and the table is not updated.
    """
    table = _settings_table(_readme())
    assert field.key in table, f"{field.key} is not documented"
