# Road to Dream — 유지보수 안내

기존 GitHub Pages 사이트를 위한 교체 패키지입니다. `data/`는 포함하지 않으므로 기존 기사 데이터와 매일 생성되는 JSON 파일을 덮어쓰지 않습니다.

## 구조

- `index.html`: 페이지 구조 및 대화상자. 인라인 CSS·JS와 기사 데이터 없음.
- `assets/css/style.css`: 전체 스타일. `.passage`에서 영어 본문 크기, 줄 간격 조정.
- `assets/js/app.js`: 앱 시작, 검색/날짜 필터, 이벤트 연결, 가져오기/백업, 서버 동기화.
- `assets/js/article.js`: 기사 카드 및 요약, 지문, 해석, 어휘, 구문, 문제, 기록, 출처 UI.
- `assets/js/store.js`: 데이터 검증, 저장, 병합, 검색. 기존 `daily-briefing-v1` 키 유지.
- `assets/js/archive.js`: `data/index.json`과 날짜별 JSON 로딩 및 부분 실패 처리.
- `assets/js/dom.js`: 공통 DOM 생성, URL 검증, 클립보드.
- `tests/store.test.js`: Node.js 기본 테스트 러너로 저장/검증/동기화 테스트.
- `package.json`: ES modules 및 테스트 명령. 외부 패키지 없음.

## 적용

기존 저장소 루트에서 ZIP을 풀고 `index.html`, `assets/`, `package.json`, `tests/`, `REFACTOR.md`를 커밋합니다. 기존 `data/`, `.nojekyll`, `README.md`는 유지하세요.

```bash
git pull --ff-only origin main
unzip -o ~/Downloads/road-to-dream-refactor.zip -d .
npm test
git add index.html assets/ package.json tests/ REFACTOR.md
git commit -m "Refactor briefing frontend into maintainable modules"
git push origin main
```

Node.js 20 이상에서 `npm test`를 실행할 수 있습니다. npm install은 필요 없습니다.

## 로컬 미리보기

ES modules와 JSON fetch를 사용하므로 HTML을 직접 더블클릭하지 말고 저장소 루트에서 실행합니다.

```bash
python3 -m http.server 8000
```

브라우저에서 `http://localhost:8000/`을 엽니다. GitHub Pages는 기존 main/(root) 설정을 그대로 사용합니다.

## 데이터와 기록

날짜별 데이터는 `data/YYYY-MM-DD.json`, 파일명 목록은 `data/index.json`의 문자열 배열에 있습니다. 기사 ID 및 localStorage 키를 변경하지 않았으므로 동일한 사이트 주소/브라우저에서는 기존 기록이 보존됩니다. 서버 로딩 실패 시 이전에 저장된 데이터가 있으면 계속 표시합니다. 최초 방문 때 서버 로딩에 실패하면 빈 목록을 표시합니다. 개인 기록은 GitHub에 게시되지 않습니다.
