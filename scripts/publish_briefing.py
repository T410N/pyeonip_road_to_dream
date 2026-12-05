"""Generate, validate and publish one Road to Dream archive day."""

import argparse
import fcntl
import hashlib
import json
import logging
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from briefing_sources import (
    ACCESS, ECONOMIST, normalized_title, normalized_url, select_candidates, source_cutoff,
)


REMOTE = "https://github.com/T410N/pyeonip_road_to_dream.git"
PAGES = "https://t410n.github.io/pyeonip_road_to_dream/"
BRANCH = "main"
KST = ZoneInfo("Asia/Seoul")
DATE_FILE = re.compile(r"\d{4}-\d{2}-\d{2}\.json")
WORDS = re.compile(r"[A-Za-z0-9]+(?:[’'-][A-Za-z0-9]+)*")
HANGUL = re.compile(r"[가-힣]")
PARAGRAPH = re.compile(r"\n\s*\n")
CONTENT_FIELDS = ("koTitle", "category", "summary", "passage", "translation", "question", "explanation")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=4) + "\n", encoding="utf-8")


def schema_object(properties):
    return {"type": "object", "properties": properties, "required": list(properties),
            "additionalProperties": False}


def output_schema():
    string = {"type": "string"}
    text_pair = schema_object({"text": string, "meaning": string})
    article = schema_object({
        **dict.fromkeys((*CONTENT_FIELDS, "url"), string),
        "vocab": {"type": "array", "items": text_pair},
        "grammar": {"type": "array", "items": text_pair},
        "options": {"type": "array", "items": string},
        "answer": {"type": "integer"},
    })
    return schema_object({"articles": {"type": "array", "items": article}})


def command(args, cwd, *, timeout=90, env=None, input_text=None, include_stderr=False):
    result = subprocess.run(
        args, cwd=cwd, text=True, input=input_text, capture_output=True, timeout=timeout, env=env,
    )
    if result.returncode:
        # Avoid writing CLI output containing headers, credentials or model input to the journal.
        diagnostic = (result.stderr.strip() or result.stdout.strip()).splitlines()
        details = diagnostic[-1][:240] if diagnostic and args[0] in {"git", "curl"} else ""
        raise ValueError(f"{args[0]} {args[1]} 실패 (exit={result.returncode}) {details}".strip())
    return result.stdout + result.stderr if include_stderr else result.stdout


def archive(data):
    files = read_json(data / "index.json")
    if not isinstance(files, list) or not all(isinstance(file, str) and DATE_FILE.fullmatch(file) for file in files):
        raise ValueError("data/index.json의 파일명 형식 오류")
    if len(files) != len(set(files)):
        raise ValueError("data/index.json에 파일명 중복")
    actual = {path.name for path in data.glob("*.json")} - {"index.json"}
    if actual != set(files):
        raise ValueError(f"data/index.json과 날짜별 파일 불일치: {sorted(actual ^ set(files))}")
    ids, urls, titles = set(), set(), set()
    for file in files:
        day = file[:-5]
        date.fromisoformat(day)
        rows = read_json(data / file)
        if not isinstance(rows, list) or not rows:
            raise ValueError(f"{file}에 기사 배열 없음")
        for row in rows:
            if (not isinstance(row, dict) or row.get("date") != day
                    or not all(isinstance(row.get(key), str) and row[key].strip()
                               for key in ("id", "title", "url"))):
                raise ValueError(f"{file}의 기사 ID·날짜·제목·URL 오류")
            if row["id"] in ids:
                raise ValueError(f"{file}의 기사 ID 중복: {row['id']}")
            ids.add(row["id"])
            urls.add(normalized_url(row["url"]))
            titles.add(normalized_title(row["title"]))
    return files, ids, urls, titles


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def validate_pairs(pairs, passage, field, lower, upper):
    if not isinstance(pairs, list) or not lower <= len(pairs) <= upper:
        raise ValueError(f"{field} 항목 수 오류")
    result = []
    for pair in pairs:
        if not isinstance(pair, dict) or not all(nonempty(pair.get(key)) for key in ("text", "meaning")):
            raise ValueError(f"{field} 항목 형식 오류")
        text, meaning = pair["text"].strip(), pair["meaning"].strip()
        if not HANGUL.search(meaning):
            raise ValueError(f"{field}의 한국어 설명 누락")
        if field == "vocab":
            present = re.search(r"(?<!\w)" + re.escape(text) + r"(?!\w)", passage, re.IGNORECASE)
        else:
            present = text in passage
        if not present:
            raise ValueError(f"{field}에 지문과 일치하지 않는 표현: {text}")
        result.append([text, meaning])
    if len({pair[0].casefold() for pair in result}) != len(result):
        raise ValueError(f"{field} 중복")
    return result


def validate_briefing(draft, evidence, target, known_ids, known_urls, known_titles):
    rows = draft.get("articles") if isinstance(draft, dict) else None
    if not isinstance(rows, list) or len(rows) not in (2, 3):
        raise ValueError("하루에 기사 2–3편 필요")
    by_url = {row["url"]: row for row in evidence}
    ids, urls, titles = set(known_ids), set(known_urls), set(known_titles)
    articles = []
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("url"), str) or row["url"] not in by_url:
            raise ValueError("공식 RSS에서 확인되지 않은 기사 URL")
        proof = by_url[row["url"]]
        url = normalized_url(proof["url"])
        title = normalized_title(proof["title"])
        identifier = f"{target}-{hashlib.sha256(url.encode()).hexdigest()[:16]}"
        if identifier in ids or url in urls or title in titles:
            raise ValueError(f"중복 기사: {proof['title']}")
        ids.add(identifier)
        urls.add(url)
        titles.add(title)

        if not all(nonempty(row.get(field)) for field in CONTENT_FIELDS):
            raise ValueError(f"필수 콘텐츠 누락: {proof['title']}")
        content = {field: row[field].strip() for field in CONTENT_FIELDS}
        for field in ("koTitle", "category", "summary", "translation", "explanation"):
            if not HANGUL.search(content[field]):
                raise ValueError(f"{field}에 한국어 콘텐츠 누락")
        passage = content["passage"]
        passage_words = WORDS.findall(passage.lower())
        if not 250 <= len(passage_words) <= 350:
            raise ValueError(f"독해 지문 길이 {len(passage_words)}단어: {proof['title']}")
        paragraphs = PARAGRAPH.split(passage)
        translated = PARAGRAPH.split(content["translation"])
        if not 3 <= len(paragraphs) <= 5 or len(translated) != len(paragraphs) or not all(
            HANGUL.search(paragraph) for paragraph in translated
        ):
            raise ValueError(f"지문과 전체 해석의 문단 수 또는 형식 오류: {proof['title']}")
        source_words = WORDS.findall(proof["context"].lower())
        source_phrases = {tuple(source_words[n:n + 9]) for n in range(len(source_words) - 8)}
        if any(tuple(passage_words[n:n + 9]) in source_phrases for n in range(len(passage_words) - 8)):
            raise ValueError(f"지문에 공식 소개문 연속 복사: {proof['title']}")

        options = row.get("options")
        answer = row.get("answer")
        if (not isinstance(options, list) or len(options) != 5 or not all(map(nonempty, options))
                or len({normalized_title(option) for option in options}) != 5
                or type(answer) is not int or not 0 <= answer < 5):
            raise ValueError(f"객관식 문제·선택지·정답 형식 오류: {proof['title']}")
        if not all(WORDS.search(text) and not HANGUL.search(text) for text in (content["question"], *options)):
            raise ValueError(f"문제 또는 선택지가 영어가 아님: {proof['title']}")
        articles.append({
            "id": identifier, "date": target.isoformat(), "published": proof["published"],
            "source": proof["source"], "category": content["category"], "title": proof["title"],
            "koTitle": content["koTitle"], "url": proof["url"], "access": ACCESS, "summary": content["summary"],
            "passage": passage, "translation": content["translation"],
            "vocab": validate_pairs(row.get("vocab"), passage, "vocab", 5, 8),
            "grammar": validate_pairs(row.get("grammar"), passage, "grammar", 2, 4),
            "question": content["question"], "options": [option.strip() for option in options],
            "answer": answer, "explanation": content["explanation"], "excerpt": "",
        })
    if sum(row["source"] == ECONOMIST for row in articles) < 2:
        raise ValueError("The Economist 기사 최소 2편 필요")
    return sorted(articles, key=lambda row: row["source"] != ECONOMIST)


def generate(evidence, target, scratch):
    env = os.environ.copy()
    for key in ("OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL", "CODEX_ACCESS_TOKEN"):
        env.pop(key, None)
    login = command(["codex", "login", "status"], scratch, env=env, include_stderr=True)
    if "Logged in using ChatGPT" not in login:
        raise ValueError("codex login에서 ChatGPT 계정 로그인이 필요합니다")
    schema = scratch / "schema.json"
    output = scratch / "draft.json"
    write_json(schema, output_schema())
    prompt = Path(__file__).with_name("briefing_prompt.md").read_text(encoding="utf-8")
    request = json.dumps({"briefing_date": target.isoformat(), "candidates": evidence}, ensure_ascii=False)
    response = command([
        "codex", "--search", "-a", "never", "exec", "--ignore-user-config", "--ignore-rules",
        "--ephemeral", "--sandbox", "read-only", "--disable", "shell_tool", "--skip-git-repo-check",
        "--json", "--color", "never", "--output-schema", str(schema), "-o", str(output), "-",
    ], scratch, timeout=900, env=env, input_text=f"{prompt}\n\nPublisher data:\n{request}\n")
    live_search = any(
        event.get("type") == "item.completed" and event.get("item", {}).get("type") == "web_search"
        for event in (json.loads(line) for line in response.splitlines() if line.startswith("{"))
    )
    if not live_search:
        raise ValueError("Codex 실시간 웹 검색 완료 기록 없음")
    return read_json(output)


def git(repo, *args):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    return command(["git", *args], repo, env=env).strip()


def publish(repo, files, target_file, articles):
    write_json(repo / "data" / target_file, articles)
    write_json(repo / "data" / "index.json", sorted([*files, target_file]))
    paths = (f"data/{target_file}", "data/index.json")
    git(repo, "add", "--", *paths)
    if set(git(repo, "diff", "--cached", "--name-only").splitlines()) != set(paths):
        raise ValueError("커밋 대상 파일 검증 실패")
    git(repo, "commit", "-m", f"Publish Road to Dream briefing {target_file[:-5]}")
    commit = git(repo, "rev-parse", "HEAD")
    git(repo, "push", "origin", f"HEAD:refs/heads/{BRANCH}")
    return commit


def wait_for_pages(repo, target_file, commit):
    expected = read_json(repo / "data" / target_file)
    deadline = time.monotonic() + 180
    while True:
        try:
            for path in ("index.json", target_file):
                body = command(["curl", "--disable", "--fail", "--silent", "--show-error",
                                "--max-time", "10", "-H", "Cache-Control: no-cache",
                                f"{PAGES}data/{path}?commit={commit}&probe={int(time.time())}"], repo)
                parsed = json.loads(body)
                if (path == "index.json" and target_file not in parsed) or (path != "index.json" and parsed != expected):
                    raise ValueError(f"Pages의 {path}가 아직 갱신되지 않았습니다")
            return
        except ValueError as error:
            if time.monotonic() >= deadline:
                raise ValueError(f"Pages 공개 확인 시간 초과 ({commit}): {error}") from error
        time.sleep(10)


def run(target, now, mode):
    stage = "GitHub main 읽기"
    try:
        with tempfile.TemporaryDirectory(prefix="road-to-dream-") as directory:
            scratch = Path(directory)
            git(scratch, "clone", "--quiet", "--depth=1", "--branch", BRANCH, REMOTE, "repo")
            repo = scratch / "repo"

            stage = "기존 아카이브 검증"
            files, ids, urls, titles = archive(repo / "data")
            target_file = f"{target}.json"
            if target_file in files:
                logging.info("%s 게시본이 이미 main에 있습니다", target_file)
                if mode == "publish":
                    stage = "기존 게시본의 Pages 반영 확인"
                    wait_for_pages(repo, target_file, git(repo, "rev-parse", "HEAD"))
                    logging.info("Pages 공개 데이터 일치 확인: %s", target_file)
                return

            stage = "공식 RSS 검색 및 메타데이터 확인"
            evidence = select_candidates(target, source_cutoff(target, now), urls, titles)
            economist_count = sum(row["source"] == ECONOMIST for row in evidence)
            logging.info("%s 후보 %d편 (The Economist %d편)", target, len(evidence), economist_count)
            if economist_count < 2:
                raise ValueError("미소개 The Economist 기사 후보가 2편 미만입니다")
            if mode == "check":
                return

            stage = "Codex 콘텐츠 생성 및 검증"
            for attempt in range(2):
                try:
                    draft = generate(evidence, target, scratch)
                    articles = validate_briefing(draft, evidence, target, ids, urls, titles)
                    break
                except ValueError as error:
                    if attempt:
                        raise
                    logging.warning("초안 검증 실패, 재생성합니다 (%s)", error)
            logging.info("검증 통과: %s", " / ".join(row["title"] for row in articles))
            if mode == "dry-run":
                print(json.dumps(articles, ensure_ascii=False, indent=4))
                return

            stage = "Git commit 및 push"
            commit = publish(repo, files, target_file, articles)
            logging.info("GitHub main 반영: %s", commit)
            stage = "GitHub Pages 반영 확인"
            wait_for_pages(repo, target_file, commit)
            logging.info("Pages 공개 데이터 일치 확인: %s", target_file)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        logging.error("%s 실패 [%s] %s", target, stage, error)
        raise SystemExit(1) from None


def scheduled_date(now):
    return now.date() - timedelta(days=1) if now.hour < 6 else now.date()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_const", const="check", dest="mode", help="check publisher candidates")
    mode.add_argument("--dry-run", action="store_const", const="dry-run", dest="mode", help="generate JSON without publishing")
    parser.set_defaults(mode="publish")
    day = parser.add_mutually_exclusive_group()
    day.add_argument("--date", type=date.fromisoformat, help="briefing date in KST")
    day.add_argument("--scheduled", action="store_true", help="use the date of the latest 06:00 KST slot")
    args = parser.parse_args()
    now = datetime.now(KST)
    target = args.date or (scheduled_date(now) if args.scheduled else now.date())
    if args.mode == "publish" and target > now.date():
        parser.error("cannot publish a future briefing date")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    state = Path.home() / ".local/state/road-to-dream"
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (state / "publish.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            logging.error("다른 브리핑 실행이 진행 중입니다")
            raise SystemExit(1) from None
        run(target, now, args.mode)


if __name__ == "__main__":
    main()
