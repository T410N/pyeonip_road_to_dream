# Road to Dream

2027학년도 대학 편입 영어 대비를 위한 시사 독해 사이트입니다. GitHub Pages의 배포 원본은 `main` 브랜치의 루트입니다.

## 운영

Linux의 사용자 systemd 타이머가 매일 오전 6시(한국 시간)에 실행됩니다. 공식 발행사 RSS에서 후보를 수집하고 ChatGPT 계정으로 로그인한 Codex CLI가 시사 해설과 학습 자료를 작성합니다. 검증을 통과한 브리핑은 `main`에 푸시되며, GitHub Pages가 배포한 뒤 새 JSON의 공개 여부까지 확인합니다. 오전 6시는 생성 시작 시각입니다.

```bash
# 오늘 날짜 수동 실행과 게시
python3 scripts/publish_briefing.py

# RSS 후보 점검
python3 scripts/publish_briefing.py --check

# 생성과 전체 검증을 실행하고 JSON을 표준 출력으로 받기
python3 scripts/publish_briefing.py --dry-run --date YYYY-MM-DD

# 지정 날짜를 수동 게시하기
python3 scripts/publish_briefing.py --date YYYY-MM-DD
```

이미 게시한 날짜는 기존 브리핑을 유지합니다. 기본 실행은 그 날짜의 Pages 데이터만 재확인합니다. `--dry-run`으로 미게시 날짜를 지정하면 실제 기사로 전체 생성을 시험할 수 있습니다.

### Linux 타이머 설치와 로그

먼저 Python 3, curl, Git, Codex CLI를 준비합니다. GitHub 쓰기 권한이 있는 계정으로 `gh auth login`, `gh auth setup-git`을 실행하고 Git 작성자 이름과 이메일을 설정합니다. `codex login`에서 ChatGPT 계정을 선택합니다. 이미 로그인한 기기에서는 `gh auth status`, `codex login status`로 확인합니다. 구독 사용량 한도는 적용됩니다.

저장소 루트에서 실행합니다.

```bash
systemctl --user link "$PWD/scripts/systemd/road-to-dream@.service" "$PWD/scripts/systemd/road-to-dream@.timer"
systemctl --user daemon-reload
timer=$(systemd-escape --path --template=road-to-dream@.timer "$PWD")
service=$(systemd-escape --path --template=road-to-dream@.service "$PWD")
systemctl --user enable --now "$timer"
systemctl --user list-timers "$timer"
journalctl --user -u "$service" -n 100 --no-pager
```

타이머는 이 컴퓨터의 사용자 서비스입니다. 오전 6시에 바로 실행하려면 기기가 켜져 있고 깨어 있으며 사용자 서비스와 로그인 인증이 작동해야 합니다. 타이머 시작 후 놓친 시각은 사용자 서비스가 재개될 때 한 번 보충합니다. 실패 시 오류 단계와 원인을 저널에 기록하고 최대 두 번 재시도합니다. 제한에 도달하면 `systemctl --user reset-failed "$service"` 뒤 `systemctl --user start "$service"`로 다시 실행할 수 있습니다. 타이머 중지는 `systemctl --user disable --now "$timer"`입니다.

### 출처와 공개 범위

- 새 브리핑에는 The Economist 최소 2편과 필요에 따라 The Guardian 최대 1편을 싣습니다. RSS에서 확인한 영문 제목, 발행일, 출처와 URL을 사용하고 원문 접근 범위를 표시합니다. 기사 전문 미확인 시 요약은 공식 제목과 공개 소개문에 한정하며 원문 인용란은 비워 둡니다.
- 기사 재선정은 추적 매개변수를 제외한 URL, 정규화한 제목과 ID로 검사합니다. 당일 브리핑을 구성할 수 없거나 검증에 실패하면 해당 날짜의 파일을 게시하지 않습니다.
- `data/YYYY-MM-DD.json`과 `data/index.json`을 하나의 커밋으로 추가합니다. 기존 2026-12-05 자료에는 이전 브리핑의 출처 미검증 안내가 표시됩니다.
## 어휘 시험

기사의 **어휘 시험 및 오답 노트**에서 단어 뜻을 입력하고 Enter 또는 **정답 확인**을 누릅니다. 뜻에 포함된 여러 답과 공백·구두점 차이를 처리합니다. 자동 채점에서 인정하지 않은 동의어는 **내 답도 정답으로 인정**을 눌러 이후에도 정답으로 처리할 수 있습니다. **오답만 다시 시험**은 해당 기사에서 마지막에 틀린 단어를 다시 냅니다.

어휘 결과, 인정한 답, 학습 진도, 객관식 답안과 붙여넣은 원문은 해당 브라우저에 저장됩니다. 다른 브라우저로 옮길 때는 사이트의 백업 내보내기와 가져오기를 사용합니다.

개발 구조와 테스트 방법은 [유지보수 안내](REFACTOR.md)를 참조하세요.
