#!/usr/bin/env python3
"""Build and validate Chrome and Firefox MV3 packages using Python stdlib only."""

from __future__ import annotations

import copy
import json
import re
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
DIST_DIR = ROOT / "dist"
BASE_MANIFEST_PATH = SRC_DIR / "manifest.base.json"

FIREFOX_GECKO_ID = "snu-sugang-reload@rekhet.github.io"
FIREFOX_MIN_VERSION = "140.0"
CHROME_MIN_VERSION = "119"
DEVELOPER_NAME = "Jason"
DEVELOPER_URL = "https://rekhet.github.io/snu-sugang-reload/"

COPY_FILES = [
    "background.js",
    "content.js",
    "popup.html",
    "popup.css",
    "popup.js",
]
COPY_DIRS = [
    "lib",
    "_locales",
    "icons",
]

MSG_PATTERN = re.compile(r"__MSG_([A-Za-z0-9_@]+)__")


def collect_msg_keys(obj: object) -> set[str]:
    keys: set[str] = set()
    if isinstance(obj, str):
        keys.update(MSG_PATTERN.findall(obj))
    elif isinstance(obj, list):
        for item in obj:
            keys.update(collect_msg_keys(item))
    elif isinstance(obj, dict):
        for value in obj.values():
            keys.update(collect_msg_keys(value))
    return keys


def collect_referenced_files(manifest: dict) -> set[str]:
    refs: set[str] = set()

    for icon_path in manifest.get("icons", {}).values():
        refs.add(icon_path)

    action = manifest.get("action", {})
    if "default_popup" in action:
        refs.add(action["default_popup"])
    default_icon = action.get("default_icon")
    if isinstance(default_icon, str):
        refs.add(default_icon)
    elif isinstance(default_icon, dict):
        refs.update(default_icon.values())

    background = manifest.get("background", {})
    if "service_worker" in background:
        refs.add(background["service_worker"])
    for script_path in background.get("scripts", []):
        refs.add(script_path)

    for entry in manifest.get("content_scripts", []):
        for js_path in entry.get("js", []):
            refs.add(js_path)
        for css_path in entry.get("css", []):
            refs.add(css_path)

    return refs


def validate_manifest(target: str, manifest: dict, out_dir: Path, locales: dict[str, dict]) -> None:
    if manifest.get("manifest_version") != 3:
        raise ValueError(f"{target}: manifest_version must be 3")

    permissions = manifest.get("permissions", [])
    if "tabs" in permissions:
        raise ValueError(f"{target}: 'tabs' permission should not be requested")
    if "cookies" not in permissions:
        raise ValueError(f"{target}: 'cookies' permission is required")

    if manifest.get("host_permissions") != ["*://sugang.snu.ac.kr/*"]:
        raise ValueError(f"{target}: unexpected host_permissions: {manifest.get('host_permissions')}")
    if manifest.get("homepage_url") != DEVELOPER_URL:
        raise ValueError(f"{target}: homepage_url must be {DEVELOPER_URL}")

    if target == "chrome":
        if manifest.get("minimum_chrome_version") != CHROME_MIN_VERSION:
            raise ValueError(f"{target}: minimum_chrome_version must be {CHROME_MIN_VERSION}")
        if manifest.get("background", {}).get("service_worker") != "background.js":
            raise ValueError(f"{target}: background.service_worker must be background.js")
        if "browser_specific_settings" in manifest:
            raise ValueError(f"{target}: must not contain browser_specific_settings")
        if "author" in manifest or "developer" in manifest:
            raise ValueError(f"{target}: must not contain author/developer keys")
    elif target == "firefox":
        if manifest.get("background", {}).get("scripts") != ["background.js"]:
            raise ValueError(f"{target}: background.scripts must be ['background.js']")
        if manifest.get("developer", {}).get("name") != DEVELOPER_NAME:
            raise ValueError(f"{target}: developer.name must be {DEVELOPER_NAME}")
        if manifest.get("developer", {}).get("url") != DEVELOPER_URL:
            raise ValueError(f"{target}: developer.url must be {DEVELOPER_URL}")
        gecko = manifest.get("browser_specific_settings", {}).get("gecko", {})
        if gecko.get("id") != FIREFOX_GECKO_ID:
            raise ValueError(f"{target}: unexpected gecko.id: {gecko.get('id')}")
        if gecko.get("strict_min_version") != FIREFOX_MIN_VERSION:
            raise ValueError(f"{target}: unexpected strict_min_version: {gecko.get('strict_min_version')}")
        if gecko.get("data_collection_permissions", {}).get("required") != ["none"]:
            raise ValueError(f"{target}: data_collection_permissions.required must be ['none']")
    else:
        raise ValueError(f"Unknown target: {target}")

    for ref in sorted(collect_referenced_files(manifest)):
        ref_path = out_dir / ref
        if not ref_path.is_file():
            raise FileNotFoundError(f"{target}: referenced file missing: {ref}")

    msg_keys = collect_msg_keys(manifest)
    for locale_code, messages in locales.items():
        missing = sorted(key for key in msg_keys if key not in messages)
        if missing:
            raise ValueError(f"{target}: locale '{locale_code}' missing manifest keys: {missing}")


def copy_assets(out_dir: Path) -> None:
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    for rel_file in COPY_FILES:
        src = SRC_DIR / rel_file
        if not src.is_file():
            raise FileNotFoundError(f"Missing source file: {src}")
        shutil.copy2(src, out_dir / rel_file)

    for rel_dir in COPY_DIRS:
        src = SRC_DIR / rel_dir
        if not src.is_dir():
            raise FileNotFoundError(f"Missing source directory: {src}")
        shutil.copytree(src, out_dir / rel_dir)


def create_zip(source_dir: Path, zip_path: Path) -> None:
    if zip_path.exists():
        zip_path.unlink()

    files = sorted(p for p in source_dir.rglob("*") if p.is_file())
    with zipfile.ZipFile(zip_path, mode="w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file_path in files:
            arcname = file_path.relative_to(source_dir).as_posix()
            info = zipfile.ZipInfo(arcname)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.date_time = (2026, 1, 1, 0, 0, 0)
            info.external_attr = 0o644 << 16
            zf.writestr(info, file_path.read_bytes())


def load_locales() -> dict[str, dict]:
    locales: dict[str, dict] = {}
    for locale_code in ("ko", "en"):
        path = SRC_DIR / "_locales" / locale_code / "messages.json"
        locales[locale_code] = json.loads(path.read_text(encoding="utf-8"))
    return locales


def build_target(target: str, base_manifest: dict, locales: dict[str, dict]) -> Path:
    out_dir = DIST_DIR / target
    copy_assets(out_dir)

    manifest = copy.deepcopy(base_manifest)
    if target == "chrome":
        manifest["minimum_chrome_version"] = CHROME_MIN_VERSION
        manifest["background"] = {
            "service_worker": "background.js",
            "type": "module",
        }
    elif target == "firefox":
        manifest["developer"] = {
            "name": DEVELOPER_NAME,
            "url": DEVELOPER_URL,
        }
        manifest["background"] = {
            "scripts": ["background.js"],
            "type": "module",
        }
        manifest["browser_specific_settings"] = {
            "gecko": {
                "id": FIREFOX_GECKO_ID,
                "strict_min_version": FIREFOX_MIN_VERSION,
                "data_collection_permissions": {
                    "required": ["none"],
                },
            }
        }
    else:
        raise ValueError(f"Unsupported target: {target}")

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    validate_manifest(target, manifest, out_dir, locales)

    version = manifest["version"]
    zip_path = DIST_DIR / f"snu-sugang-reload-{target}-v{version}.zip"
    create_zip(out_dir, zip_path)
    return zip_path


def main() -> None:
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    base_manifest = json.loads(BASE_MANIFEST_PATH.read_text(encoding="utf-8"))
    locales = load_locales()

    for target in ("chrome", "firefox"):
        zip_path = build_target(target, base_manifest, locales)
        print(f"Built {target}: {zip_path.relative_to(ROOT)} ({zip_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
