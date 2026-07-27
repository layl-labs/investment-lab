# 맥미니 배포 가이드

AI리더 투자연구소 대시보드를 맥미니에서 상시 구동하기 위한 최소 절차.

## 1. 이전

```bash
git clone <repo> ~/ai-leader-investment-lab && cd ~/ai-leader-investment-lab
# 기존 머신에서 .env 복사 (레포 루트에)
# 기존 분석 기록도 옮기려면 data/ai_leader.db 파일도 복사
bash deploy/setup-macmini.sh
```

스크립트가 하는 일: brew 의존성 확인 → venv + pip install → 대시보드 빌드 →
launchd 자동시작 등록(`com.ai-leader.investment-lab`) → 헬스체크.

빌드된 프론트는 **uvicorn이 직접 서빙**하므로 상시 프로세스는 하나뿐이다:
`http://<맥미니>:8000` 하나로 대시보드+API 모두 접근.

## 2. .env 체크리스트

| 키 | 용도 |
|---|---|
| `OPENAI_API_KEY` | 위원회 LLM |
| `TOSS_CLIENT_ID` / `TOSS_CLIENT_SECRET` | 시세 |
| `DART_API_KEY` | 공시 |
| `TELEGRAM_BOT_TOKEN` | 리포트 알림 (봇에게 /start 보낸 사람 자동 구독) |
| `DASHBOARD_URL` | 텔레그램 리포트의 링크 (Tailscale 주소 권장, 포트 8000) |
| `AUTO_ANALYSIS_HOUR` / `MINUTE` | 정기 분석 시각 (기본 16:10 KST, 평일만) |
| `DATABASE_URL` | 기본 SQLite. Postgres로 바꿀 때만 설정 |

## 3. 외부 접속 (Tailscale)

```bash
brew install --cask tailscale   # 로그인 후 메뉴바에서 실행
```
폰(본인+여자친구)에도 Tailscale 앱 설치 → 같은 계정/공유 → `http://<맥미니-ts주소>:8000`.

## 4. 잠자기 방지

시스템 설정 → 에너지 → "디스플레이가 꺼져 있을 때 자동으로 잠자기 방지" 켜기.
(터미널: `sudo pmset -a sleep 0`)

## 5. 운영 명령어

```bash
tail -f logs/ai-leader.log                                        # 로그
launchctl kickstart -k gui/$(id -u)/com.ai-leader.investment-lab         # 재시작
launchctl unload ~/Library/LaunchAgents/com.ai-leader.investment-lab.plist  # 중지
```

코드 업데이트 시: `git pull && .venv/bin/pip install -e . && (cd dashboard && npm run build)` 후 재시작.

백업: `data/ai_leader.db` 파일 하나가 전체 DB (Time Machine 대상에 포함시킬 것).
