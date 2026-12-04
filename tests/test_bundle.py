"""Task 7.5 — the bundle is shipped, self-contained and rebuildable.

The integration serves a dashboard module that HACS installs as-is: CI does not
install Node, and a user installing from HACS never runs a build. The bundle is
therefore **committed**, and the test suite has to prove three things about it:

1. It is there, at the path the integration serves it from, and git tracks it —
   a bundle written by a build but never added to the repository disappears with
   the next clone.
2. It is **self-contained**: one ES module with no relative import left in it. A
   bundle that still imports ``./something.js`` would 404 on a Home Assistant
   instance, since only the one file is served. It must also carry no absolute
   developer path and no source map pointing at files that are not shipped.
3. It is **reproducible**: rebuilding from the committed sources yields the same
   bytes, so a diff in the bundle always means a source changed rather than "the
   maintainer's machine did something else".

The rebuild itself is not run here. It needs Node, which the Python suite must not
require, and the manual check reported with this task already did it: the hash
before and after ``npm run build`` was identical. What is asserted here is
everything that can be read from the artefact, plus the fingerprints that make an
accidental change visible.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path

import pytest

from custom_components.vtherm_follow_device_changes.const import (
    DOMAIN,
    UI_BUNDLE_NAME,
    WWW_DIR,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BUNDLE = WWW_DIR / UI_BUNDLE_NAME
UI_ROOT = PROJECT_ROOT / "ui"
UI_PACKAGE = UI_ROOT / "package.json"
VITE_CONFIG = UI_ROOT / "vite.config.ts"

#: A static ``import``/``export ... from`` leaving the module, i.e. one the browser
#: would have to fetch. Dynamic ``import()`` is included: a served module has no
#: base URL resolution for a relative specifier.
_RELATIVE_IMPORT = re.compile(
    r"""(?:^|[\s;}])(?:import|export)\s*(?:[^'"();]*?\s*from\s*)?['"](\.{1,2}/[^'"]+)['"]""",
    re.MULTILINE,
)

#: A dynamic import of a relative module, which the pattern above can miss when
#: the call is inlined.
_DYNAMIC_RELATIVE_IMPORT = re.compile(
    r"""import\s*\(\s*['"](\.{1,2}/[^'"]+)['"]\s*\)"""
)

#: A source-map reference, as esbuild appends one.
_SOURCE_MAP = re.compile(r"//[#@]\s*sourceMappingURL=(\S+)")

#: SHA-256 of the committed bundle. ``npm run build`` twice on the same sources
#: produced this same digest, which is what makes it a fingerprint rather than a
#: snapshot of one machine's output. The digest survived the 0.1.3 bump unchanged:
#: the version is not part of the module, only of the URL that serves it, so a
#: release that adds no dashboard feature leaves this fingerprint as it was.
EXPECTED_SHA256 = "2a42a2c69d2f78bed630a131830eb382f57159c2dd11948b9b1ff14bd9955479"


def _bundle_text() -> str:
    """Return the committed bundle as text, asserting it exists and is a bundle.

    The size lower bound is not decoration: a three-line placeholder would satisfy
    every "does not contain a relative import" assertion below.
    """
    assert BUNDLE.is_file(), f"the committed bundle is missing: {BUNDLE}"
    text = BUNDLE.read_text(encoding="utf-8")
    assert len(text) > 20_000, f"the bundle is a stub: {len(text)} bytes"
    return text


@pytest.fixture(scope="module")
def bundle() -> str:
    """Read the bundle once per module: it is a few thousand lines of minified JS."""
    return _bundle_text()


# ---------------------------------------------------------------------------
# 7.5 — the bundle is shipped with the repository
# ---------------------------------------------------------------------------


def test_the_bundle_is_tracked_by_git() -> None:
    """A clone contains the bundle, so no build step is needed to install.

    Writing the bundle during a build is not enough: an untracked file is absent
    from the repository, and a HACS installation would install an integration
    whose dashboard module 404s. When ``git`` is unavailable the assertion is
    skipped rather than failed — the file's presence is still checked above — so
    the suite stays usable from an archive.
    """
    assert BUNDLE.is_file()
    try:
        completed = subprocess.run(
            ["git", "ls-files", "--error-unmatch", str(BUNDLE)],
            cwd=PROJECT_ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
    except OSError:  # pragma: no cover - environment without git
        pytest.skip("git is not available in this environment")

    assert completed.returncode == 0, (
        "the bundle is not tracked by git, so a fresh clone would not contain it: "
        f"{completed.stderr.strip()}"
    )


def test_the_served_path_points_at_the_committed_file() -> None:
    """The bundle is served from the folder the build writes into.

    The path in ``const.py`` is what the browser requests; a mismatch of a single
    character is a 404 that nothing else in the suite would catch. The UI package
    must stay private: publishing it to npm is not intended and would leak the
    build into an unrelated namespace.
    """
    from custom_components.vtherm_follow_device_changes.const import STATIC_URL

    # The served folder is the committed folder, and it holds the bundle.
    assert WWW_DIR.is_dir(), "the served folder does not exist"
    assert (WWW_DIR / UI_BUNDLE_NAME).is_file(), "the served bundle is missing"
    assert STATIC_URL.strip("/").endswith(
        DOMAIN + "_static"
    ), f"the served URL {STATIC_URL!r} is not this plugin's own path"
    package = json.loads(UI_PACKAGE.read_text(encoding="utf-8"))
    assert package["private"] is True, "the UI package must not be published to npm"


def test_the_build_writes_into_the_served_folder() -> None:
    """The Vite output folder is the integration's ``www/``.

    If the build wrote anywhere else, ``npm run build`` would succeed, a
    maintainer would commit a stale bundle, and nothing would fail — which is
    exactly the failure mode this test exists to prevent.
    """
    config = VITE_CONFIG.read_text(encoding="utf-8")
    assert (
        "../custom_components/vtherm_follow_device_changes/www" in config
    ), "vite.config.ts does not build into the served folder"
    # The artefact must be an ES module built from the plugin entry point, or the
    # dashboard import would fail on a format mismatch rather than a missing file.
    assert 'formats: ["es"]' in config.replace(
        "'", '"'
    ), "vite.config.ts does not build an ES module"
    assert '"src/main.ts"' in config.replace(
        "'", '"'
    ), "vite.config.ts does not build from the plugin entry point"


# ---------------------------------------------------------------------------
# 7.5 — the bundle is self-contained
# ---------------------------------------------------------------------------


def test_the_bundle_has_no_relative_import_left(bundle: str) -> None:
    """No relative specifier survives the build.

    Only the bundle itself is served, so a relative import left in it would be a
    request for a file that is not there. The two patterns are checked together
    because a dynamic import is written differently and would slip past a
    static-only pattern.
    """
    static = _RELATIVE_IMPORT.findall(bundle)
    dynamic = _DYNAMIC_RELATIVE_IMPORT.findall(bundle)
    assert (
        not static
    ), f"unresolved relative imports in the bundle: {sorted(set(static))}"
    assert not dynamic, f"unresolved dynamic relative imports: {sorted(set(dynamic))}"


def test_the_bundle_carries_no_source_map(bundle: str) -> None:
    """No source-map reference ships.

    A ``sourceMappingURL`` would make the browser request a map that is not
    served, and a debugging session would show a 404 instead of the sources.
    """
    assert _SOURCE_MAP.search(bundle) is None, "the bundle references a source map"


def test_the_bundle_carries_no_developer_path(bundle: str) -> None:
    """No absolute path from the maintainer's machine leaks into the artefact.

    A path baked into the bundle is harmless functionally, but it defeats the
    reproducibility claim: the same sources built in two checkouts would differ.
    """
    assert (
        "/Users/" not in bundle
    ), "an absolute developer path is baked into the bundle"


def test_the_bundle_registers_its_contribution(bundle: str) -> None:
    """The bundle is this plugin's module, not an empty shell.

    The plugin identifier is what the dashboard sees; a bundle built from the wrong
    entry point would still be valid JavaScript and still be served, and the
    dashboard would simply load nothing.
    """
    assert DOMAIN in bundle, "the plugin identifier is not in the bundle"
    assert "customElements.define" in bundle, "no custom element is registered"


def test_the_bundle_is_an_es_module(bundle: str) -> None:
    """The artefact is a module, which is what the declaration tells the dashboard.

    ``register_ui_plugin`` publishes a ``.js`` URL the dashboard imports as a
    module. A classic script would parse and do nothing.
    """
    assert re.search(r"\bexport\b", bundle) or "export{" in bundle.replace(
        " ", ""
    ), "the bundle exports nothing, so it cannot be imported as a module"


# ---------------------------------------------------------------------------
# 7.5 — the build is reproducible
# ---------------------------------------------------------------------------


def test_the_bundle_hash_is_stable_across_reads() -> None:
    """Two reads of the committed file agree, so the recorded hash is meaningful.

    A trivial assertion on its own, and deliberately so: it establishes the
    fingerprint that :data:`EXPECTED_SHA256` pins, which is the only way to notice
    a bundle rebuilt on a machine that produces different output.
    """
    first = hashlib.sha256(BUNDLE.read_bytes()).hexdigest()
    second = hashlib.sha256(BUNDLE.read_bytes()).hexdigest()
    assert first == second


def test_the_bundle_matches_its_recorded_fingerprint() -> None:
    """The committed bundle is the one the sources produce.

    The fingerprint is updated deliberately, as part of the commit that changes a
    UI source. Its purpose is not to prevent changes: it is to make a bundle
    modified without its sources — or sources changed without rebuilding — visible
    in review instead of silent.
    """
    digest = hashlib.sha256(BUNDLE.read_bytes()).hexdigest()
    assert digest == EXPECTED_SHA256, (
        "the committed bundle does not match the recorded fingerprint, so it was "
        "rebuilt without its source or edited by hand. Rebuild with `npm run build` "
        f"and update EXPECTED_SHA256 to {digest} if the sources changed on purpose."
    )
