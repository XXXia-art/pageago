"""Verify the distributable extension using synthetic files in an isolated build."""

import importlib.util
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import shutil
import unittest
import uuid
import zipfile
from contextlib import contextmanager
from html.parser import HTMLParser
from pathlib import Path
from datetime import date, datetime, timedelta, timezone
from unittest.mock import Mock, patch


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT
spec = importlib.util.spec_from_file_location("pageago_build", SOURCE / "build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


@contextmanager
def package_workspace():
    # Keep synthetic builds inside the checkout, including on systems where
    # tempfile's private-directory permissions prevent child-process access.
    parent = (ROOT / "output" / "package-tests").resolve()
    parent.mkdir(parents=True, exist_ok=True)
    workspace = parent / uuid.uuid4().hex
    workspace.mkdir()
    try:
        yield workspace
    finally:
        resolved = workspace.resolve()
        if resolved.parent != parent or resolved.name != workspace.name:
            raise RuntimeError("Refusing to clean a package test path outside its workspace")
        shutil.rmtree(resolved)


class DashboardAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and "src" in attrs:
            self.paths.add(attrs["src"])
        if tag == "link" and attrs.get("rel") in {"stylesheet", "icon"}:
            self.paths.add(attrs["href"])


class ExtensionPackageTests(unittest.TestCase):
    def test_community_registry_is_scoped_to_one_build_time_origin(self):
        for registry in ("https://raw.githubusercontent.com/XXXia-art/pageago/main/community/themes.json",
                         "http://127.0.0.1:8787/themes.json", "http://localhost:8787/community/themes.json"):
            self.assertEqual(build.parse_theme_registry(registry), registry)
        for invalid in ("https://themes.example.org/themes.json", "https://raw.githubusercontent.com.evil.example/a.json",
                        "https://raw.githubusercontent.com:444/a/b.json", "http://example.org/themes.json",
                        "https://raw.githubusercontent.com/a/themes.json?x=1", "https://raw.githubusercontent.com/a/themes.json#x",
                        "https://user:pass@raw.githubusercontent.com/a.json", "https://raw.githubusercontent.com/a/../b.json",
                        "https://raw.githubusercontent.com/a/themes.txt", "https://raw.githubusercontent.com/themes.json; img-src *",
                        "https://raw.githubusercontent.com/", "https://*.githubusercontent.com/a.json"):
            with self.subTest(invalid=invalid), self.assertRaises(argparse.ArgumentTypeError):
                build.parse_theme_registry(invalid)
        with package_workspace() as root:
            registry = build.DEFAULT_THEME_REGISTRY
            stage_base = build.DEFAULT_THEME_STAGE_BASE
            origin = "https://raw.githubusercontent.com"
            stage_origin = "https://xxxia-art.github.io"
            build.main(root)
            with zipfile.ZipFile(root / "output/pageago-extension.zip") as archive:
                manifest = json.loads(archive.read("manifest.json"))
                self.assertNotIn("host_permissions", manifest)
                self.assertIn(f"connect-src {origin}; frame-src {stage_origin};",
                              manifest["content_security_policy"]["extension_pages"])
                html = archive.read("dashboard.html").decode()
                self.assertIn(f'name="pageago-theme-registry" content="{registry}"', html)
                self.assertIn(f'name="pageago-theme-stage-base" content="{stage_base}"', html)
                self.assertIn(f"connect-src {origin}; frame-src {stage_origin};", html)
                self.assertLess(html.index('src="theme-package.js"'), html.index('src="theme-stage.js"'))
                self.assertLess(html.index('src="theme-stage.js"'), html.index('src="theme-library.js"'))
        for valid_stage in ("https://xxxia-art.github.io/pageago/stages/", "http://127.0.0.1:8787/stages/"):
            self.assertEqual(build.parse_theme_stage_base(valid_stage), valid_stage)
        for bad_stage in ("https://evil.example/stages/", "https://xxxia-art.github.io/stages",
                          "https://xxxia-art.github.io:444/stages/", "https://xxxia-art.github.io/a/../stages/",
                          "https://xxxia-art.github.io/stages/?x=1", "http://example.org/stages/"):
            with self.subTest(bad_stage=bad_stage), self.assertRaises(argparse.ArgumentTypeError):
                build.parse_theme_stage_base(bad_stage)

    def test_offline_build_allows_no_network_connections(self):
        self.assertIsNone(build.parse_args(["--in-place", "--no-theme-registry"]).theme_registry)
        with package_workspace() as root:
            build.main(root, theme_registry=None)
            with zipfile.ZipFile(root / "output/pageago-extension.zip") as archive:
                manifest = json.loads(archive.read("manifest.json"))
                policy = manifest["content_security_policy"]["extension_pages"]
                self.assertIn("connect-src 'none';", policy)
                self.assertNotIn("frame-src", policy)
                html = archive.read("dashboard.html").decode()
                self.assertIn('name="pageago-theme-registry" content=""', html)
                self.assertIn('name="pageago-theme-stage-base" content=""', html)

    def test_cli_requires_explicit_destination_before_writing(self):
        with package_workspace() as root:
            sentinel = root / "synthetic.txt"
            sentinel.write_bytes(b"synthetic existing work\n")
            for arguments in ([], ["--output-dir", str(root), "--in-place"]):
                with self.subTest(arguments=arguments):
                    result = subprocess.run(
                        [sys.executable, "-X", "utf8", str(SOURCE / "build.py"), *arguments],
                        cwd=root, capture_output=True, text=True, encoding="utf-8",
                    )
                    self.assertEqual(result.returncode, 2, result.stderr)
                    self.assertIn("--output-dir", result.stderr)
                    self.assertIn("--in-place", result.stderr)
                    self.assertEqual(list(root.iterdir()), [sentinel])
                    self.assertEqual(sentinel.read_bytes(), b"synthetic existing work\n")

    def test_cli_in_place_is_explicit_repository_destination(self):
        # Parse only: never run an in-place build against the user's checkout.
        args = build.parse_args(["--in-place", "--demo-date", "2026-12-02"])
        self.assertEqual(args.output_dir, ROOT)
        self.assertEqual(args.demo_date, date(2026, 12, 2))

    def test_cli_builds_in_requested_output_directory(self):
        with package_workspace() as temp:
            root = Path(temp)
            cli_root = root / "cli output"
            result = subprocess.run(
                [sys.executable, "-X", "utf8", str(SOURCE / "build.py"), "--output-dir", str(cli_root),
                 "--demo-date", "2026-12-02"],
                cwd=root, capture_output=True, text=True, encoding="utf-8",
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            api_root = root / "api"
            build.main(api_root, demo_date=date(2026, 12, 2))
            def snapshot(folder):
                return {p.relative_to(folder).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                        for p in folder.rglob("*") if p.is_file()}
            cli_files = snapshot(cli_root)
            self.assertEqual(cli_files, snapshot(api_root))
            self.assertIn("output/pageago.html", cli_files)
            self.assertIn("output/pageago-extension.zip", cli_files)
            self.assertIn("extension/manifest.json", cli_files)
            self.assertEqual({p.name for p in root.iterdir()}, {"cli output", "api"})

    def test_demo_date_validation(self):
        self.assertEqual(build.parse_demo_date("2026-12-02"), date(2026, 12, 2))
        self.assertEqual(build.parse_demo_date("0001-01-08"), date(1, 1, 8))
        for value in ("2026-02-30", "20261202", "2026-W49-3", "0001-01-07", "today", ""):
            with self.subTest(value=value), self.assertRaises(argparse.ArgumentTypeError):
                build.parse_demo_date(value)

    def test_default_demo_keeps_recent_local_days(self):
        local_zone = timezone(timedelta(hours=8))

        class LocalDatetime(datetime):
            def astimezone(self, tz=None):
                if self.tzinfo is None:
                    return self.replace(tzinfo=local_zone).astimezone(tz or local_zone)
                return super().astimezone(tz or local_zone)

        local_date = Mock(wraps=date)
        local_date.today.return_value = date(2026, 12, 2)
        with patch.multiple(build, date=local_date, datetime=LocalDatetime):
            fixture = build.demo()
        starts = [datetime.fromisoformat(s["start"]).astimezone(local_zone) for s in fixture["sessions"]]
        self.assertEqual(min(s.date() for s in starts), date(2026, 11, 25))
        self.assertEqual(max(s.date() for s in starts), date(2026, 12, 1))
        self.assertEqual((starts[0].hour, starts[0].minute), (8, 35))
        self.assertEqual(fixture["source"], "synthetic-demo")
        self.assertFalse(fixture["recording"])

    def test_fixed_date_full_build_ignores_local_clock_and_zone(self):
        with package_workspace() as temp:
            snapshots = []
            for index, (today, offset) in enumerate(((date(2026, 12, 2), 8), (date(2027, 1, 1), -7))):
                local_zone = timezone(timedelta(hours=offset))

                class LocalDatetime(datetime):
                    def astimezone(self, tz=None):
                        if self.tzinfo is None:
                            return self.replace(tzinfo=local_zone).astimezone(tz or local_zone)
                        return super().astimezone(tz or local_zone)

                local_date = Mock(wraps=date)
                local_date.today.return_value = today
                root = Path(temp) / str(index)
                with patch.multiple(build, date=local_date, datetime=LocalDatetime):
                    build.main(root, demo_date=date(2026, 12, 2))
                local_date.today.assert_not_called()
                snapshots.append({p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                                  for p in root.rglob("*") if p.is_file()})
                with zipfile.ZipFile(root / "output/pageago-extension.zip") as archive:
                    self.assertIsNone(archive.testzip())
                    script = archive.read("demo.js").decode()
                    fixture = json.loads(script.removeprefix("window.TRACE_DEMO=").strip().removesuffix(";"))
                    self.assertEqual(fixture["sessions"][0]["start"], "2026-12-01T08:35:00+00:00")
                    self.assertEqual(len(fixture["sessions"]), 120)
                    self.assertEqual(fixture["source"], "synthetic-demo")
                    self.assertEqual(fixture["status"], "paused")
                    self.assertFalse(fixture["recording"])
            self.assertEqual(*snapshots)
            self.assertIn("output/pageago.html", snapshots[0])
            self.assertIn("output/pageago-extension.zip", snapshots[0])

    def synthetic_extension(self, root):
        extension = root / "extension"
        extension.mkdir()
        names = {
            *build.EXTENSION_STATIC, "dashboard.html", "dashboard.css", "demo.js",
            *build.VENDOR_NOTICES, *(f"pageago-{size}.png" for size in build.ICON_SIZES),
        }
        for name in names:
            (extension / name).write_bytes(f"synthetic {name}\n".encode())
        return extension, names

    def test_zip_is_independent_of_file_timestamps(self):
        with package_workspace() as temp:
            root = Path(temp)
            extension, names = self.synthetic_extension(root)
            archives = []
            for index, timestamp in enumerate((1700000000, 1800000000)):
                for name in names:
                    os.utime(extension / name, (timestamp, timestamp))
                # A private-looking sentinel is synthetic and must stay excluded.
                (extension / "history-export.json").write_text('{"synthetic":true}')
                destination = root / f"package-{index}.zip"
                build.write_extension_zip(extension, destination, ["demo.js"])
                archives.append(destination.read_bytes())
            self.assertEqual(*archives)
            with zipfile.ZipFile(root / "package-1.zip") as archive:
                self.assertEqual(archive.namelist(), sorted(names))
                self.assertIsNone(archive.testzip())
                for info in archive.infolist():
                    self.assertEqual(info.date_time, (1980, 1, 1, 0, 0, 0))
                    self.assertEqual(info.create_system, 3)
                    self.assertEqual(info.external_attr >> 16, 0o100644)
                    self.assertEqual(info.compress_type, zipfile.ZIP_DEFLATED)
                    self.assertEqual(archive.read(info), (extension / info.filename).read_bytes())

    def test_failed_packaging_preserves_existing_zip(self):
        with package_workspace() as temp:
            root = Path(temp)
            extension, _ = self.synthetic_extension(root)
            destination = root / "package.zip"
            build.write_extension_zip(extension, destination, ["demo.js"])
            previous = destination.read_bytes()
            (extension / "demo.js").unlink()
            before = set(root.iterdir())
            with self.assertRaises(FileNotFoundError):
                build.write_extension_zip(extension, destination, ["demo.js"])
            self.assertEqual(destination.read_bytes(), previous)
            self.assertEqual(set(root.iterdir()), before)

    def test_zip_contains_only_declared_assets(self):
        with package_workspace() as temp:
            root = Path(temp)
            extension = root / "extension"
            extension.mkdir(parents=True)
            for name in ("history-export.json", "debug.log", "scratch.js", "pageago-256.png"):
                (extension / name).write_bytes(b"synthetic test sentinel")
            (extension / "scratch").mkdir()
            (extension / "scratch" / "notes.txt").write_bytes(b"synthetic test sentinel")

            build.main(root)

            with zipfile.ZipFile(root / "output" / "pageago-extension.zip") as archive:
                manifest = json.loads(archive.read("manifest.json"))
                worker = manifest["background"]["service_worker"]
                source = archive.read(worker).decode()
                imports = re.findall(r"""from\s+['"]\./([^'"]+)['"]""", source)
                entries = set(re.findall(r"""runtime\.getURL\(['"]([^'"]+\.html)['"]\)""", source))
                self.assertIn("recorder-core.mjs", imports)
                self.assertIn("dashboard.html", entries)
                assets = DashboardAssets()
                for name in entries:
                    assets.feed(archive.read(name).decode())
                self.assertTrue({"dashboard.js", "dashboard.css", "pageago-32.png"} <= assets.paths)
                notices = {"tldts.LICENSE", "tldts.NOTICE.json", "three.LICENSE", "three.NOTICE.json"}
                expected = {
                    "manifest.json", "RECORDER.md", worker, *entries, *imports, *assets.paths,
                    *manifest["icons"].values(), *manifest["action"]["default_icon"].values(), *notices,
                }
                self.assertCountEqual(archive.namelist(), expected)
                for name in expected:
                    self.assertEqual(archive.read(name), (extension / name).read_bytes(), name)
                for name in notices:
                    self.assertEqual(archive.read(name), (SOURCE / "vendor" / name).read_bytes(), name)
                for name in manifest["icons"].values():
                    self.assertEqual(archive.read(name), (SOURCE / "assets" / "pageago" / name).read_bytes(), name)
                for name in {"RECORDER.md", worker, *imports}:
                    self.assertEqual(archive.read(name), (SOURCE / "src" / name).read_bytes(), name)
                source_manifest = json.loads((SOURCE / "src" / "manifest.json").read_text(encoding="utf-8"))
                expected_policy = source_manifest["content_security_policy"]["extension_pages"].replace(
                    "connect-src 'none'",
                    "connect-src https://raw.githubusercontent.com; frame-src https://xxxia-art.github.io",
                )
                source_manifest["content_security_policy"]["extension_pages"] = expected_policy
                self.assertEqual(manifest, source_manifest)


if __name__ == "__main__":
    unittest.main()
