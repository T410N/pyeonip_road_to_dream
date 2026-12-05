"""Verified publisher metadata for the daily briefing."""

import logging
import re
import subprocess
import unicodedata
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from urllib.parse import urlsplit, urlunsplit


ECONOMIST = "The Economist"
GUARDIAN = "The Guardian"
FEEDS = {
    ECONOMIST: tuple(
        f"https://www.economist.com/{section}/rss.xml"
        for section in (
            "leaders", "briefing", "united-states", "finance-and-economics",
            "business", "international", "science-and-technology", "latest",
        )
    ),
    GUARDIAN: ("https://www.theguardian.com/world/rss", "https://www.theguardian.com/environment/rss"),
}
DOMAINS = {ECONOMIST: "economist.com", GUARDIAN: "theguardian.com"}
ECONOMIST_PATH = re.compile(
    r"/(?:interactive/)?([a-z-]+)/(\d{4}/\d{2}/\d{2})/[a-z0-9-]+"
)
SKIP_SECTIONS = {"podcasts", "audio", "films", "cartoons", "obituary", "by-invitation-newsletter"}
ACCESS = "공식 RSS의 제목과 소개문으로 확인 · 기사 전문 미확인"


class FeedDescription(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def clean_text(value):
    parser = FeedDescription()
    parser.feed(value)
    parser.close()
    return " ".join(" ".join(parser.parts).split())


def normalized_title(title):
    return re.sub(r"[^\w]+", "", unicodedata.normalize("NFKC", title).casefold())


def normalized_url(value):
    try:
        url = urlsplit(value.strip())
        host = (url.hostname or "").removeprefix("www.").lower()
        if url.scheme not in {"http", "https"} or not host or url.username or url.port:
            return ""
        return urlunsplit(("https", host, url.path.rstrip("/"), "", ""))
    except ValueError:
        return ""


def read_feed(url, source, target, cutoff):
    result = subprocess.run(
        ["curl", "--disable", "--fail", "--silent", "--show-error", "--proto", "=https",
         "--connect-timeout", "8", "--max-time", "15", "--max-filesize", "5000000", url],
        check=True, capture_output=True, timeout=18,
    )
    return parse_feed(result.stdout, source, target, cutoff)


def parse_feed(xml, source, target, cutoff):
    root = ET.fromstring(xml)
    channel = root.find("channel")
    if channel is None:
        raise ValueError("RSS channel missing")
    candidates = []
    for item in channel.findall("item"):
        url = (item.findtext("link") or "").strip()
        canonical = normalized_url(url)
        path = urlsplit(canonical).path
        if not canonical or urlsplit(canonical).hostname != DOMAINS[source]:
            continue
        title = clean_text(item.findtext("title") or "")
        context = clean_text(item.findtext("description") or "")[:420]
        if not title or not context or "newsletter" in title.casefold():
            continue
        try:
            stamp = parsedate_to_datetime(item.findtext("pubDate") or "")
        except (ValueError, TypeError, OverflowError):
            continue
        if stamp.tzinfo is None or stamp > cutoff:
            continue
        published = stamp.date()
        section = path.split("/")[1] if path.startswith("/") else ""
        if source == ECONOMIST:
            match = ECONOMIST_PATH.fullmatch(path)
            if not match or match[1] in SKIP_SECTIONS:
                continue
            section = match[1]
        if published.year < 2026 or published > target:
            continue
        candidates.append({
            "source": source, "title": title, "published": published.isoformat(),
            "url": url, "section": section, "context": context,
        })
    return candidates


def select_candidates(target, cutoff, known_urls, known_titles):
    candidates = {source: {} for source in FEEDS}
    for source, feeds in FEEDS.items():
        for feed in feeds:
            try:
                found = read_feed(feed, source, target, cutoff)
            except (subprocess.SubprocessError, ET.ParseError, ValueError) as error:
                logging.warning("RSS 실패 %s (%s)", feed, error)
                continue
            for item in found:
                url = normalized_url(item["url"])
                title = normalized_title(item["title"])
                if url not in known_urls and title not in known_titles:
                    candidates[source].setdefault(url, item)
    result = []
    for source, items in candidates.items():
        rows = sorted(items.values(), key=lambda item: item["published"], reverse=True)
        if source == ECONOMIST:
            recent = [item for item in rows if (target - date.fromisoformat(item["published"])).days <= 14]
            older = rows[len(recent):]
            # Limit each publication week so older issues can enter the shortlist.
            per_week = {}
            for item in older:
                week = date.fromisoformat(item["published"]).isocalendar()[:2]
                per_week.setdefault(week, []).append(item)
            result.extend(recent[:28] + [item for week in per_week.values() for item in week[:2]][:20])
        else:
            result.extend(rows[:5])
    return result


def source_cutoff(target, now):
    end_of_day_kst = datetime.combine(target, datetime.max.time(), now.tzinfo)
    return min(now, end_of_day_kst).astimezone(timezone.utc)
