import { useCallback, useEffect, useMemo, useState } from 'react'
import { API, fetchRunEvents, fetchRuns, useMarket, useScorecard, useWatchlist } from './api'
import { ChatLog } from './ChatLog'
import { MarketPanel } from './MarketPanel'
import { applyEvent, createAgents } from './office'
import { phaseInfo } from './palette'
import { PixelOffice } from './PixelOffice'
import { RankingsBoard } from './RankingsBoard'
import { RunHistory } from './RunHistory'
import { Scorecard } from './Scorecard'
import { WatchlistBoard } from './WatchlistBoard'
import type { DebateEvent, Decision, Grade, OfficeAgent, RunSummary } from './types'
import './style.css'

const EVENT_TYPES = ['run.started', 'agent.message', 'tool.call', 'decision', 'risk.check', 'run.finished', 'error'] as const
const PHASE_STEPS = ['analysis', 'research_debate', 'research_decision', 'trade_plan', 'risk_debate', 'final_decision'] as const

type View = 'floor' | 'market' | 'history'
const VIEWS: [View, string][] = [['floor', '트레이딩 플로어'], ['market', '마켓'], ['history', '기록']]

function viewFromHash(): View {
  const hash = window.location.hash.replace('#', '')
  return hash === 'market' || hash === 'history' ? hash : 'floor'
}

function extractGrade(content: string): Grade | null {
  const match = content.slice(0, 120).match(/\b(BUY|OVERWEIGHT|HOLD|UNDERWEIGHT|SELL)\b/)
  return match ? match[1] as Grade : null
}

export default function App() {
  const [view, setView] = useState<View>(viewFromHash)
  const [active, setActive] = useState({ symbol: '005930', name: '삼성전자' })
  const [events, setEvents] = useState<DebateEvent[]>([])
  const [agents, setAgents] = useState<OfficeAgent[]>(createAgents)
  const [selected, setSelected] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [viewingRunId, setViewingRunId] = useState<string | null>(null)
  const [health, setHealth] = useState<{ tradingMode: string } | null>(null)
  const [schedule, setSchedule] = useState<{ enabled: boolean; nextRunAt: string; running: boolean; telegramConfigured: boolean; subscriberCount: number } | null>(null)
  const [scoreKey, setScoreKey] = useState(0)

  const watchlist = useWatchlist()
  const market = useMarket(active.symbol, 'KOSPI', active.name)
  const scorecard = useScorecard(scoreKey)

  const refreshRuns = useCallback(() => {
    fetchRuns().then(setRuns)
    setScoreKey(key => key + 1)
  }, [])

  // 해시 ↔ 뷰 동기화 (뒤로가기/딥링크 지원)
  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = (next: View) => {
    setView(next)
    window.location.hash = next === 'floor' ? '' : next
  }

  useEffect(() => {
    fetch(`${API}/api/health`).then(r => r.json()).then(setHealth).catch(() => setHealth(null))
    const loadSchedule = () => fetch(`${API}/api/schedule`).then(r => r.json()).then(setSchedule).catch(() => setSchedule(null))
    loadSchedule()
    const timer = window.setInterval(loadSchedule, 60000)
    refreshRuns()
    return () => window.clearInterval(timer)
  }, [refreshRuns])

  // 워치리스트 로드 후 첫 종목 자동 선택
  useEffect(() => {
    if (watchlist.loaded && watchlist.items.length > 0) {
      const exists = watchlist.items.some(item => item.symbol === active.symbol)
      if (!exists) {
        const first = watchlist.items[0]
        setActive({ symbol: first.symbol, name: first.name })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchlist.loaded, watchlist.items])

  const start = async (symbol = active.symbol, name = active.name) => {
    if (running) return
    setRunning(true)
    setEvents([])
    setDecision(null)
    setViewingRunId(null)
    setAgents(createAgents())
    setActive({ symbol, name })
    try {
      const response = await fetch(`${API}/api/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, company_name: name, market: 'KOSPI' }),
      })
      const { runId } = await response.json()
      refreshRuns()
      const source = new EventSource(`${API}/api/runs/${runId}/events`)
      for (const type of EVENT_TYPES) {
        source.addEventListener(type, raw => {
          const event = JSON.parse((raw as MessageEvent).data) as DebateEvent
          setEvents(prev => [...prev, event])
          setAgents(prev => applyEvent(prev, event))
          if (event.type === 'decision') {
            const grade = extractGrade(event.content)
            if (grade) setDecision({ grade, content: event.content })
          }
          if (event.type === 'run.finished' || event.type === 'error') {
            setRunning(false)
            source.close()
            refreshRuns()
            watchlist.refresh()
          }
        })
      }
    } catch {
      setRunning(false)
    }
  }

  // 마켓 탭에서 원클릭 위원회 → 플로어로 전환해서 회의 구경
  const analyzeNow = (symbol: string, name: string) => {
    go('floor')
    start(symbol, name)
  }

  // 지난 위원회 리플레이
  const openRun = async (run: RunSummary) => {
    const history = await fetchRunEvents(run.id)
    if (history.length === 0) return
    setViewingRunId(run.id)
    setActive({ symbol: run.symbol, name: run.companyName || run.symbol })
    setEvents(history)
    setAgents(createAgents())
    const decided = history.find(event => event.type === 'decision')
    const grade = decided ? extractGrade(decided.content) : null
    setDecision(decided && grade ? { grade, content: decided.content } : null)
    go('floor')
  }

  const pick = useCallback((agentName: string | null) => setSelected(agentName), [])

  const selectWatch = (symbol: string, name: string) => {
    if (running) return
    setActive({ symbol, name })
    setViewingRunId(null)
  }

  const currentPhase = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      if ((PHASE_STEPS as readonly string[]).includes(events[i].phase)) return events[i].phase
    }
    return null
  }, [events])
  const phaseIndex = currentPhase ? PHASE_STEPS.indexOf(currentPhase as typeof PHASE_STEPS[number]) : -1

  const watchSymbols = useMemo(() => new Set(watchlist.items.map(item => item.symbol)), [watchlist.items])

  return (
    <main>
      <header className="masthead">
        <div className="brand">
          <span className="logo"><img src="/harbor-otter-logo.png" alt="AI리더 투자연구소" /></span>
          <div>
            <b>AI리더 투자연구소 AI LEADER INVESTMENT LAB</b>
            <small>AI 투자위원회 · 여의도 트레이딩 플로어</small>
          </div>
        </div>

        <nav className="nav-tabs">
          {VIEWS.map(([key, label]) => (
            <button key={key} className={view === key ? 'active' : undefined} onClick={() => go(key)}>
              {label}
              {key === 'floor' && running && <i className="live-dot" />}
            </button>
          ))}
        </nav>

        <div className="masthead-status">
          <span className={health ? 'dot on' : 'dot'} />
          {health ? `${health.tradingMode.toUpperCase()} MODE` : '백엔드 연결 대기'}
          {market && <em>{market.source === 'toss' ? '토스증권 시세 연동' : '데모 시세'}</em>}
        </div>
      </header>

      {view === 'floor' && (
        <>
          <section className="controls">
            <div className="active-target">
              <small>분석 대상</small>
              <b>{active.name} <span>{active.symbol}</span></b>
              {viewingRunId && <i className="replay-tag">지난 위원회 열람 중</i>}
            </div>
            <button className="start" disabled={running} onClick={() => start()}>
              {running ? '위원회 진행 중…' : '▶ 투자위원회 소집'}
            </button>

            <ol className="phase-track">
              {PHASE_STEPS.map((step, i) => {
                const info = phaseInfo(step)
                const state = phaseIndex === -1 ? '' : i < phaseIndex ? 'done' : i === phaseIndex ? 'active' : ''
                return (
                  <li key={step} className={state} style={{ ['--chip' as string]: info.color }}>
                    {info.label}
                  </li>
                )
              })}
            </ol>

            {decision && (
              <span className={`verdict ${decision.grade === 'BUY' || decision.grade === 'OVERWEIGHT' ? 'up' : decision.grade === 'HOLD' ? 'flat' : 'down'}`}>
                최종 {decision.grade}
              </span>
            )}
          </section>

          <WatchlistBoard
            items={watchlist.items}
            loaded={watchlist.loaded}
            selected={active.symbol}
            onSelect={selectWatch}
            onAdd={watchlist.add}
            onRemove={watchlist.remove}
          />

          <div className="workspace">
            <section className="office">
              <PixelOffice
                agents={agents}
                selected={selected}
                hovered={hovered}
                onSelect={pick}
                market={market}
                decision={decision}
              />
              <div className="hint">캐릭터를 클릭하면 해당 담당자의 발언만 모아 볼 수 있습니다</div>
            </section>

            <aside>
              <MarketPanel market={market} />
              <div className="panel safety">
                <h2>ORDER GATE</h2>
                <p><span>MODE</span><b>{health?.tradingMode.toUpperCase() ?? 'PAPER'}</b></p>
                <p><span>LIVE ORDER</span><b className="off">LOCKED</b></p>
                <p><span>USER APPROVAL</span><b>REQUIRED</b></p>
                <p><span>자동 분석</span><b>
                  {schedule
                    ? schedule.running
                      ? '배치 진행 중…'
                      : schedule.enabled
                        ? new Date(schedule.nextRunAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                        : 'OFF'
                    : '—'}
                </b></p>
                <p><span>텔레그램 알림</span><b className={schedule?.telegramConfigured ? '' : 'off'}>
                  {schedule?.telegramConfigured ? `ON · 구독 ${schedule.subscriberCount}명` : '미설정'}
                </b></p>
              </div>
            </aside>
          </div>

          <ChatLog events={events} selected={selected} onHover={setHovered} onSelectAgent={pick} />
        </>
      )}

      {view === 'market' && (
        <div className="market-view">
          <WatchlistBoard
            items={watchlist.items}
            loaded={watchlist.loaded}
            selected={active.symbol}
            onSelect={selectWatch}
            onAdd={watchlist.add}
            onRemove={watchlist.remove}
          />
          <RankingsBoard
            active={view === 'market'}
            watchSymbols={watchSymbols}
            running={running}
            onWatch={watchlist.add}
            onAnalyze={analyzeNow}
          />
        </div>
      )}

      {view === 'history' && (
        <div className="history-view">
          <Scorecard card={scorecard} />
          <RunHistory runs={runs} activeRunId={viewingRunId} disabled={running} onOpen={openRun} />
        </div>
      )}
    </main>
  )
}
