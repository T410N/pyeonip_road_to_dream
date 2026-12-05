import json
import sys
import tempfile
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from briefing_sources import ECONOMIST, normalized_title, normalized_url, parse_feed, source_cutoff
from publish_briefing import KST, archive, git, publish, scheduled_date, validate_briefing, write_json


TARGET = date(2026, 12, 6)


def fixture(index):
    url = f"https://www.economist.com/leaders/2026/12/03/article-{index}"
    sentence = "An ostensibly prudent strategy privileges present incentives over durable institutions."
    paragraphs = "\n\n".join([" ".join([sentence] * 10)] * 3)
    evidence = {"url": url, "title": f"Article {index}", "source": ECONOMIST,
                "published": "2026-12-03", "context": "Publisher introduction."}
    draft = {"url": url, "koTitle": "검증 시험", "category": "경제", "summary": "공식 소개문 요약",
             "passage": paragraphs, "translation": "첫 문단\n\n둘째 문단\n\n셋째 문단",
             "vocab": [{"text": x, "meaning": "뜻"} for x in ("ostensibly", "prudent", "strategy", "durable", "institutions")],
             "grammar": [{"text": x, "meaning": "설명"} for x in ("An ostensibly prudent strategy", "over durable institutions")],
             "question": "What is the argument?", "options": ["First", "Second", "Third", "Fourth", "Fifth"],
             "answer": 0, "explanation": "정답 근거"}
    return evidence, draft


class SourcesTest(unittest.TestCase):
    def test_valid_feed_metadata_and_cutoff(self):
        def item(url, published):
            return f"""<item><title> Policy &amp; trade </title><link>{escape(url)}</link>
            <description>&lt;p&gt;Public introduction&lt;/p&gt;</description><pubDate>{published}</pubDate></item>"""

        primary = "https://www.economist.com/leaders/2026/12/03/policy-and-trade"
        date_string = "Thu, 03 Dec 2026 15:00:00 GMT"
        entries = [item(primary, date_string), item(primary.replace("www.economist.com", "example.org"), date_string),
                   item(primary.replace("/leaders/", "/podcasts/"), date_string),
                   item(primary, "Mon, 07 Dec 2026 00:00:00 GMT"), item(primary, "Thu, 03 Dec 2026 15:00:00")]
        rows = parse_feed(f"<rss><channel>{''.join(entries)}</channel></rss>", ECONOMIST, TARGET,
                          datetime(2026, 12, 6, tzinfo=timezone.utc))
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["title"], rows[0]["published"], rows[0]["context"]),
                         ("Policy & trade", "2026-12-03", "Public introduction"))

    def test_duplicate_normalization_removes_tracking_and_spacing(self):
        self.assertEqual(normalized_url("https://www.economist.com/article/?utm_medium=rss#summary"),
                         normalized_url("http://economist.com/article"))
        self.assertEqual(normalized_title("State’s new rôle?"), normalized_title("STATE'S NEW RÔLE."))

    def test_scheduled_date_and_source_cutoff_use_kst(self):
        self.assertEqual(scheduled_date(datetime(2026, 12, 6, 5, 59, tzinfo=KST)), date(2026, 12, 5))
        self.assertEqual(scheduled_date(datetime(2026, 12, 6, 6, 0, tzinfo=KST)), TARGET)
        now = datetime(2026, 12, 7, 9, tzinfo=KST)
        self.assertEqual(source_cutoff(TARGET, now).isoformat(), "2026-12-06T14:59:59.999999+00:00")


class ValidationTest(unittest.TestCase):
    def setUp(self):
        first, first_draft = fixture(1)
        second, second_draft = fixture(2)
        self.evidence = [first, second]
        self.draft = {"articles": [first_draft, second_draft]}

    def validate(self, *, urls=(), titles=()):
        return validate_briefing(self.draft, self.evidence, TARGET, (), urls, titles)

    def test_emits_existing_website_shape_and_stable_ids(self):
        articles = self.validate()
        self.assertEqual(articles, self.validate())
        self.assertEqual(articles[0]["title"], self.evidence[0]["title"])
        self.assertEqual(articles[0]["date"], TARGET.isoformat())
        self.assertEqual(articles[0]["vocab"][0], ["ostensibly", "뜻"])
        self.assertEqual(len(articles[0]["options"]), 5)
        self.assertEqual(articles[0]["excerpt"], "")

    def test_rejects_duplicate_urls_and_syndicated_titles(self):
        for kwargs in ({"urls": {"https://economist.com/leaders/2026/12/03/article-1"}},
                       {"titles": {normalized_title("Article 1")}}):
            with self.subTest(kwargs=kwargs), self.assertRaisesRegex(ValueError, "중복 기사"):
                self.validate(**kwargs)

    def test_rejects_unverified_url(self):
        self.draft["articles"][0]["url"] = "https://www.economist.com/unverified"
        with self.assertRaisesRegex(ValueError, "확인되지 않은"):
            self.validate()

    def test_rejects_incomplete_content(self):
        for field, value in (("translation", "해석"), ("answer", True), ("passage", "Too short."),
                             ("grammar", [{"text": "absent", "meaning": "뜻"}] * 2)):
            with self.subTest(field=field):
                row = self.draft["articles"][0]
                original = row[field]
                row[field] = value
                try:
                    with self.assertRaises(ValueError):
                        self.validate()
                finally:
                    row[field] = original


class GitPublicationTest(unittest.TestCase):
    def test_commit_adds_both_files_to_local_remote_and_preserves_previous_date(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            git(root, "init", "--quiet", "--bare", "--initial-branch=main", "remote.git")
            git(root, "clone", "--quiet", str(root / "remote.git"), "work")
            repo = root / "work"
            git(repo, "config", "user.name", "Test")
            git(repo, "config", "user.email", "test@example.invalid")
            data = repo / "data"
            data.mkdir()
            first_day = "2026-12-05.json"
            old_rows = [{"id": "legacy-id", "date": "2026-12-05", "title": "Legacy", "url": "https://example.org/"}]
            write_json(data / first_day, old_rows)
            write_json(data / "index.json", [first_day])
            git(repo, "add", "data")
            git(repo, "commit", "--quiet", "-m", "Seed archive")
            git(repo, "push", "--quiet", "origin", "main")

            files, _, _, _ = archive(data)
            new_day = f"{TARGET}.json"
            commit = publish(repo, files, new_day, [{"id": "new-id", "date": TARGET.isoformat(),
                                                    "title": "Verified", "url": "https://example.org/new"}])
            self.assertEqual(git(root / "remote.git", "rev-parse", "main"), commit)
            self.assertEqual(set(git(repo, "show", "--pretty=format:", "--name-only", "HEAD").splitlines()),
                             {f"data/{new_day}", "data/index.json"})
            self.assertEqual(json.loads((data / first_day).read_text()), old_rows)
            self.assertEqual(archive(data)[0], [first_day, new_day])

    def test_rejects_orphaned_archive_file(self):
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory)
            write_json(data / "index.json", [])
            write_json(data / "2026-12-05.json", [])
            with self.assertRaisesRegex(ValueError, "불일치"):
                archive(data)
