"""Integrity checks for the archived, standalone visit-timeline demo."""

import json
import re
import unittest
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
LEGACY = ROOT / "docs" / "legacy"


def embedded_json(html, element_id):
    match = re.search(
        rf'<script id="{element_id}" type="application/json">(.*?)</script>', html, re.S
    )
    if match is None:
        raise AssertionError(f"Missing embedded {element_id}")
    return json.loads(match.group(1))


class VisitTimelineDemoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.demo = (LEGACY / "visit-timeline.html").read_text(encoding="utf-8")

    def test_demo_matches_public_synthetic_visits(self):
        fixture = json.loads((ROOT / "examples/demo_history.json").read_text(encoding="utf-8"))
        data = embedded_json(self.demo, "timeline-data")
        visits, events = fixture["visits"], data["events"]
        self.assertEqual(fixture["dataset_kind"], "demo")
        self.assertEqual(data["dataset_kind"], "demo")
        self.assertEqual(len(events), 27)
        self.assertEqual(len(visits), len(events))
        for key in ("start_time", "end_time", "event_count", "status"):
            self.assertEqual(data[key], fixture[key])
        self.assertEqual(data["event_count"], len(events))
        self.assertEqual({event["profile"] for event in events}, {"Demo"})
        self.assertEqual(
            {event["domain"] for event in events},
            {"arxiv.org", "kyutai.org", "github.com", "gitee.com", "chatgpt.com",
             "www.bing.com", "www.feishu.cn", "www.bilibili.com"},
        )
        for visit, event in zip(visits, events):
            with self.subTest(visit=visit["visit_id"]):
                for key in ("profile", "visit_id", "title", "topic_id", "topic_label", "kind"):
                    self.assertEqual(event[key], visit[key])
                self.assertEqual(event["time"], visit["visit_time"])
                url = urlsplit(event["url"])
                self.assertEqual(url.hostname, event["domain"])
                self.assertEqual(url.scheme, "https")
                self.assertEqual(url.path, urlsplit(visit["url"]).path)
                self.assertFalse(url.query or url.fragment or url.username or url.password)

    def test_public_demo_is_self_contained(self):
        self.assertNotRegex(self.demo, r"""<(?:script|link|img)[^>]+(?:src|href)=['"]https?://""")
        self.assertIn("connect-src 'none'", self.demo)
        self.assertNotIn("<!--TIMELINE_DATA-->", self.demo)
        self.assertNotIn("/*TIMELINE_THEME*/", self.demo)
        self.assertIn('<style id="timeline-theme">', self.demo)

    def test_demo_bundles_site_icons(self):
        icons = embedded_json(self.demo, "site-icons")["icons"]
        self.assertIn("github.com", icons)
        self.assertIn("arxiv.org", icons)
        for domain, icon in icons.items():
            with self.subTest(domain=domain):
                self.assertRegex(
                    icon["data_url"],
                    r"^data:image/(png|x-icon|vnd.microsoft.icon|jpeg|webp);base64,",
                )
        for remote in ("fetch(", "google.com/s2/favicons", "favicon.yandex"):
            self.assertNotIn(remote, self.demo)

    def test_template_opens_as_an_empty_offline_preview(self):
        html = (LEGACY / "edge_history_timeline.template.html").read_text(encoding="utf-8")
        self.assertEqual(embedded_json(html, "timeline-data"), {"dataset_kind": "preview"})
        self.assertNotIn("<!--TIMELINE_DATA-->", html)
        self.assertNotIn("/*TIMELINE_THEME*/", html)
        self.assertNotRegex(html, r"<(?:script|link)[^>]+(?:src|href)=")


if __name__ == "__main__":
    unittest.main()
