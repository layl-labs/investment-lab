export type EventType = 'run.started' | 'agent.message' | 'tool.call' | 'decision' | 'risk.check' | 'run.finished' | 'error'

export interface DebateEvent {
  id: string
  run_id: string
  type: EventType
  agent: string | null
  phase: string
  content: string
  metadata: Record<string, unknown>
  created_at: string
}

export type AgentState = 'idle' | 'walk' | 'work' | 'talk' | 'meet'
export type AgentFacing = 'down' | 'up' | 'left' | 'right'

export interface OfficeAgent {
  name: string
  role: string
  variant: number                    // sprites.ts VARIANTS 인덱스
  standAt: { x: number; y: number }  // 자기 자리 (책상 앞)
  position: { x: number; y: number }
  target: { x: number; y: number }
  targetFacing: AgentFacing          // 도착 후 바라볼 방향
  facing: AgentFacing
  state: AgentState
  message: string
  messageAt: number                  // epoch ms, 말풍선 수명 관리
  phase: string
}

// ---------- 시세 (백엔드 /api/market 정규화 스키마) ----------

export interface Candle { date: string; open: number; high: number; low: number; close: number; volume: number }
export interface InvestorRow { date: string; foreign: number; institution: number; individual: number }
export interface TickerItem { symbol: string; name: string; price: number; changeRate: number }
export interface Filing { title: string; date: string; filer: string }

export interface MarketSnapshot {
  symbol: string
  market: string
  name: string
  source: 'toss' | 'demo'
  price: {
    current: number; prevClose: number; open: number; high: number; low: number
    change: number; changeRate: number; volume: number
  }
  candles: Candle[]
  investors: InvestorRow[]
  ticker: TickerItem[]
  filings: Filing[]
  filingsSource: 'dart' | 'demo'
}

export type Grade = 'BUY' | 'OVERWEIGHT' | 'HOLD' | 'UNDERWEIGHT' | 'SELL'
export interface Decision { grade: Grade; content: string }

// ---------- 워치리스트 / 런 히스토리 ----------

export interface WatchItem {
  symbol: string
  name: string
  market: string
  quote: { symbol: string; name: string; price: number; changeRate: number } | null
  lastRun: { runId: string; grade: Grade; priceAtRun: number | null; createdAt: string } | null
}

export interface RunSummary {
  id: string
  symbol: string
  companyName: string
  market: string
  status: 'running' | 'finished' | 'error'
  grade: Grade | null
  priceAtRun: number | null
  createdAt: string
  finishedAt: string | null
}

export interface RankingItem {
  rank: number
  symbol: string
  name: string
  price: number
  changeRate: number
  tradingAmount: number
  tradingVolume: number
}

export interface ScorecardEntry extends RunSummary {
  name: string
  currentPrice: number | null
  returnPct: number | null
  hit: boolean | null
}

export interface Scorecard {
  entries: ScorecardEntry[]
  stats: {
    totalDecisions: number
    directionalCalls: number
    hits: number
    hitRate: number | null
    avgReturnPct: number | null
  }
}
