# Road to Dream 유지보수 안내

## 프론트엔드

- `index.html`은 페이지 구조와 가져오기 대화상자입니다.
- `assets/css/style.css`는 사이트 스타일과 반응형 레이아웃을 정의합니다. 독해 지문은 Times New Roman 계열, 14–15px, 줄 간격 1.6을 사용합니다.
- `assets/js/app.js`는 시작, 검색, 날짜 필터, 백업과 아카이브 동기화를 담당합니다.
- `assets/js/article.js`는 기사별 학습 섹션을 표시합니다.
- `assets/js/vocabulary.js`는 어휘 행의 뜻 보기, 입력 채점과 오답 필터를 표시합니다. `assets/js/vocab-grading.js`는 답을 정규화하고 채점합니다.
- `assets/js/store.js`는 기존 `daily-briefing-v1` 저장소의 데이터 검증, 로딩과 병합을 담당합니다.
- `assets/js/archive.js`는 날짜별 JSON을 읽고 날짜 일부를 읽지 못해도 나머지를 불러옵니다.
- `assets/js/dom.js`는 공통 DOM 생성, URL 검사와 클립보드 기능을 제공합니다.

## 브리핑 자동화

- `scripts/briefing_sources.py`에서 공식 RSS를 읽고 발행사 URL, 발행일과 이전 게시 여부를 검사합니다.
- `scripts/briefing_prompt.md`에 기사 선정, 저작권, 요약과 문제 생성 기준을 기록합니다.
- `scripts/publish_briefing.py`가 Codex의 JSON 응답을 검증하고, 필요한 두 데이터 파일만 격리된 임시 체크아웃에서 커밋합니다. 일반 Git 푸시를 사용하므로 동시에 다른 작업이 `main`을 갱신하면 강제 병합 없이 재시도합니다. 컨텐츠가 `main`에는 있어도 공개 사이트의 데이터 확인이 지연되면 후속 실행에서 다시 확인합니다.
- `scripts/systemd/`는 매일 06:00 KST에 실행되는 사용자 서비스와 타이머 원본입니다. 설치와 수동 실행은 [README](README.md)를 참조하세요.

## 로컬 미리보기와 테스트

```bash
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
python3 -m http.server 8000
```

`http://localhost:8000/`에서 사이트를 확인합니다. ES modules와 JSON의 HTTP 요청을 사용합니다. 테스트에서는 임시 로컬 Git 원격만 사용합니다. 실제 발행사와 Codex는 `--dry-run`으로 검증할 수 있습니다.
