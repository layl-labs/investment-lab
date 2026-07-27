#!/usr/bin/env bash
# AI리더 투자연구소 맥미니 셋업 — 레포 루트 어디서 실행해도 된다.
#   bash deploy/setup-macmini.sh
# 하는 일: 의존성 확인 → venv/빌드 → launchd 자동시작 등록 → 헬스체크
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLIST_LABEL="com.ai-leader.investment-lab"
PLIST_DST="$HOME/Library/LaunchAgents/$PLIST_LABEL.plist"

say() { printf "\033[1;36m▸ %s\033[0m\n" "$*"; }
fail() { printf "\033[1;31m✗ %s\033[0m\n" "$*"; exit 1; }

[ "$(uname)" = "Darwin" ] || fail "이 스크립트는 macOS 전용입니다. (개발 머신에서는 uvicorn을 직접 실행하세요)"

# ---------- 1. 필수 도구 ----------
say "필수 도구 확인"
command -v brew >/dev/null || fail "Homebrew가 필요합니다 → https://brew.sh"

if ! command -v python3 >/dev/null || ! python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)'; then
  say "python3.12 설치 (brew)"
  brew install python@3.12
fi
command -v npm >/dev/null || { say "node 설치 (brew)"; brew install node; }

# ---------- 2. .env ----------
if [ ! -f "$REPO/.env" ]; then
  cat <<'EOF'
✗ .env 파일이 없습니다. 기존 머신의 .env를 레포 루트로 복사한 뒤 다시 실행하세요.
  필요한 키:
    OPENAI_API_KEY=...
    TOSS_CLIENT_ID=... / TOSS_CLIENT_SECRET=...
    DART_API_KEY=...
    TELEGRAM_BOT_TOKEN=...
    DASHBOARD_URL=http://<맥미니-tailscale-주소>:8000   # 텔레그램 리포트 링크
EOF
  exit 1
fi
grep -q "^DASHBOARD_URL=" "$REPO/.env" || \
  say "⚠ .env에 DASHBOARD_URL이 없습니다 — 텔레그램 링크가 localhost로 나갑니다. (예: DASHBOARD_URL=http://macmini.tail1234.ts.net:8000)"

# ---------- 3. 백엔드 ----------
say "파이썬 가상환경 + 의존성"
cd "$REPO"
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -e .

# ---------- 4. 프론트 빌드 (uvicorn이 정적 서빙) ----------
say "대시보드 빌드"
cd "$REPO/dashboard"
npm install --silent
npm run build --silent
cd "$REPO"

mkdir -p data logs

# ---------- 5. launchd 등록 ----------
say "launchd 자동시작 등록 ($PLIST_LABEL)"
mkdir -p "$HOME/Library/LaunchAgents"
sed "s|__REPO__|$REPO|g" "$REPO/deploy/$PLIST_LABEL.plist.template" > "$PLIST_DST"
plutil -lint "$PLIST_DST" >/dev/null || fail "plist 문법 오류"
launchctl unload "$PLIST_DST" 2>/dev/null || true
launchctl load "$PLIST_DST"

# ---------- 6. 헬스체크 ----------
say "서버 기동 대기"
for i in $(seq 1 15); do
  sleep 2
  if curl -sf localhost:8000/api/health >/dev/null 2>&1; then
    say "✓ 서버 정상 기동!"
    curl -s localhost:8000/api/health
    echo
    cat <<EOF

────────────────────────────────────────────
✓ 셋업 완료. 이제:
  · 대시보드:  http://localhost:8000  (같은 네트워크/Tailscale에선 http://<맥미니-주소>:8000)
  · 로그:      tail -f $REPO/logs/ai-leader.log
  · 재시작:    launchctl kickstart -k gui/\$(id -u)/$PLIST_LABEL
  · 중지:      launchctl unload $PLIST_DST

남은 것:
  1. Tailscale 설치 (brew install --cask tailscale) → 로그인 → 폰에도 설치
  2. 시스템 설정 → 에너지 → "디스플레이가 꺼져 있을 때 자동으로 잠자기 방지" 켜기
     (또는: sudo pmset -a sleep 0)
  3. .env의 DASHBOARD_URL을 Tailscale 주소로 갱신 후 재시작
────────────────────────────────────────────
EOF
    exit 0
  fi
done
fail "서버가 30초 내에 뜨지 않았습니다. 로그 확인: tail -50 $REPO/logs/ai-leader.err.log"
