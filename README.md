# AI Leader Investment Lab

TradingAgents의 멀티 에이전트 투자위원회 구조를 한국 시장에 맞게 확장하고,
토스증권 Open API 및 픽셀 오피스 대시보드에 연결하는 프로젝트입니다.

AI리더 투자연구소의 수달 로고와 시그널 크루 로봇은 이 저장소를 위해 새로 만든 독자 디자인입니다.
이 프로젝트는 교육·연구용이며, 토스증권 및 기타 제3자와 제휴하거나 보증받지 않았습니다.

## 현재 구현

- FastAPI + SSE 실시간 에이전트 이벤트 API
- 한국형 역할: 시장·공시·수급·뉴스 분석, 강세/약세 연구, 3개 리스크 관점
- 토스증권 OAuth 2.0, 종목, 잔고, 주문 REST 클라이언트
- `paper`, `approval`, `live` 주문 모드와 주문 금액/승인 게이트
- React + Canvas 2D 픽셀 증권사 오피스
- 에이전트 이동, 말풍선, 실시간 토론 피드, 주문 잠금 상태 표시

토론은 실제 OpenAI Responses API를 사용합니다. 분석·토론 역할은
`gpt-5.6-luna`(effort 차등), 최종 결정은 `gpt-5.6-terra`를 사용합니다.
토스증권 현재가·일봉·시장 수급·계좌 보유내역과 DART 최근 공시·연결재무,
중요 공시 HTML/XML 원문 및 표, OpenAI 웹 검색 기반 뉴스를 분석 컨텍스트로 사용합니다.
자동 분석은 오류 가능성이 있으므로 투자 판단이나 주문 신호로 단독 사용하지 마세요.
실주문은 기본적으로 잠겨 있습니다.

## 실행

```bash
cp .env.example .env
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/uvicorn app.main:app --reload
```

다른 터미널에서:

```bash
cd dashboard
npm install --cache /tmp/npm-cache-trading
npm run dev
```

브라우저에서 `http://localhost:5173`을 엽니다. API 문서는
`http://localhost:8000/docs`에서 확인할 수 있습니다.

## 토스증권 설정

토스증권 WTS의 설정 > Open API에서 클라이언트를 등록한 뒤 `.env`에 입력합니다.

```dotenv
TOSS_CLIENT_ID=...
TOSS_CLIENT_SECRET=...
TOSS_ACCOUNT_SEQ=...
OPENAI_API_KEY=...
DART_API_KEY=...
QUICK_MODEL=gpt-5.6-luna
DEEP_MODEL=gpt-5.6-terra
TRADING_MODE=paper
LIVE_TRADING_ENABLED=false
ORDER_APPROVAL_REQUIRED=true
```

안전한 승격 순서:

1. `paper`: 실제 API 주문을 호출하지 않습니다.
2. `approval`: 계좌 연동 후 매 주문에 사용자 승인 토큰을 요구합니다.
3. `live`: `LIVE_TRADING_ENABLED=true`까지 명시해야 실제 주문이 가능합니다.

## 다음 연결 지점

- `app/services/debate.py`: TradingAgents LangGraph 콜백을 `DebateEvent`로 변환
- `app/services/toss.py`: 토스 시세·계좌·주문 어댑터
- `app/services/risk.py`: 포지션 비중, 일일 손실, 중복 주문, 가격 이탈 규칙 추가
- DART OpenAPI: 공시·재무 분석가 도구
- 한국 뉴스 및 KRX/NXT 수급 데이터: 뉴스·수급 분석가 도구

## 테스트

```bash
.venv/bin/pytest -q
cd dashboard && npm run build
```
