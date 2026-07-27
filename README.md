# AI Leader Investment Lab

TradingAgents의 멀티 에이전트 투자위원회 구조를 한국 시장에 맞게 확장하고,
토스증권 Open API 및 픽셀 오피스 대시보드에 연결하는 프로젝트입니다.

AI리더 투자연구소의 수달 로고와 시그널 크루 로봇은 이 저장소를 위해 새로 만든 독자 디자인입니다.
이 프로젝트는 교육·연구용이며, 토스증권 및 기타 제3자와 제휴하거나 보증받지 않았습니다.

![AI리더 투자연구소 대시보드](docs/images/dashboard.png)

## 교육 목표: 멀티 에이전트 시스템을 내재화하기

이 프로젝트는 [TradingAgents](https://github.com/TauricResearch/TradingAgents)의
분석가 → 연구원 → 트레이더 → 리스크 관리 → 포트폴리오 매니저 구조를 참고해,
한국 주식 시장용 데이터와 실시간 관찰 UI에 맞게 재구성한 교육용 구현입니다.

학생은 단순히 여러 LLM을 호출하는 것을 넘어 다음을 실습합니다.

- **역할 분해**: 시장·공시·수급·뉴스 분석가가 서로 다른 책임과 데이터 범위를 가진다.
- **오케스트레이션**: 독립 분석은 병렬로 실행하고, 앞선 발언을 검토해야 하는 토론과 최종 결정은 순차로 실행한다.
- **컨텍스트 설계**: 역할별 데이터 뷰와 이전 토론 기록을 필요한 범위로만 전달해 근거 없는 결론과 컨텍스트 낭비를 줄인다.
- **관찰 가능성**: FastAPI + SSE 이벤트와 대시보드를 통해 누가, 어느 단계에서, 어떤 근거로 발언했는지 추적한다.
- **도메인 어댑터**: 토스증권 시세·계좌 데이터와 DART 공시를 멀티 에이전트의 입력으로 정규화한다.
- **안전한 실행**: `paper → approval → live` 단계와 주문 제한으로, 판단 에이전트와 실행 권한을 분리한다.

현재 공개 버전의 실행 루프는 이 저장소의 `DebateRunner`가 담당합니다. TradingAgents 그래프를
직접 연결하는 지점은 확장 과제로 남겨 두었으며, 이를 통해 업스트림 오픈소스의 구조를 읽고
도메인 요구에 맞는 오케스트레이터·데이터 어댑터·관찰 UI로 발전시키는 과정을 학습할 수 있습니다.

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

## 토스증권 Open API 신청 및 연결

토스증권 연동은 선택 사항입니다. 키가 없어도 대시보드와 멀티 에이전트 흐름은 데모 데이터로 실행할 수 있습니다.

1. 먼저 [토스증권 Open API 사전신청](https://corp.tossinvest.com/ko/open-api)에서 이용 신청을 합니다.
2. 승인 후 토스증권 계정으로 **토스증권 WTS**에 로그인합니다.
3. **설정 → Open API**에서 새 클라이언트를 등록합니다. 메뉴 이름이나 자격 요건은 토스증권 정책에 따라 달라질 수 있으므로, 화면의 최신 안내와 약관을 확인합니다.
4. 발급된 `Client ID`와 `Client Secret`을 복사합니다. Secret은 다시 확인할 수 없을 수 있으므로 안전한 비밀 저장소에 보관합니다.
5. 레포 루트에서 `cp .env.example .env`를 실행한 후 아래 값을 채웁니다.
6. 계좌가 하나면 `TOSS_ACCOUNT_SEQ`는 비워둘 수 있습니다. 여러 계좌가 있으면 WTS/Open API 응답의 계좌 순번을 명시해야 합니다.

```bash
cp .env.example .env
```

`.env`는 `.gitignore`에 포함되어 있으므로 **절대 Git에 커밋하거나 수강생과 공유하지 마세요.**

```dotenv
TOSS_CLIENT_ID=...
TOSS_CLIENT_SECRET=...
TOSS_ACCOUNT_SEQ=... # 단일 계좌면 비워둘 수 있음
OPENAI_API_KEY=...
DART_API_KEY=...
QUICK_MODEL=gpt-5.6-luna
DEEP_MODEL=gpt-5.6-terra
TRADING_MODE=paper
LIVE_TRADING_ENABLED=false
ORDER_APPROVAL_REQUIRED=true
```

연결 후 `http://localhost:8000/api/health`에서 `"tossConfigured": true`인지 확인합니다.
처음에는 반드시 `paper` 모드로 시세·공시·토론 흐름만 확인하세요.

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
