import { useCallback, useEffect, useRef, useState } from 'react'
import type { DebateEvent, MarketSnapshot, RankingItem, RunSummary, Scorecard, WatchItem } from './types'

// 백엔드(8000)가 정적 서빙하는 경우엔 같은 오리진, vite dev(517x)에선 같은 호스트의 8000 포트.
export const API = import.meta.env.VITE_API_URL
  || (window.location.port === '8000' || window.location.port === ''
    ? ''
    : `http://${window.location.hostname}:8000`)

const POLL_MS = 30000 // 백엔드 캐시 TTL과 동일

export function useMarket(symbol: string, market: string, name: string): MarketSnapshot | null {
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null)
  const timer = useRef<number>(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const params = new URLSearchParams({ market, name })
        const response = await fetch(`${API}/api/market/${symbol}?${params}`)
        if (!response.ok) return
        const data = await response.json() as MarketSnapshot
        if (!cancelled) setSnapshot(data)
      } catch {
        // 백엔드 미기동 시 조용히 재시도
      }
    }
    load()
    timer.current = window.setInterval(load, POLL_MS)
    return () => { cancelled = true; window.clearInterval(timer.current) }
  }, [symbol, market, name])

  return snapshot
}

// ---------- 워치리스트 ----------

export function useWatchlist() {
  const [items, setItems] = useState<WatchItem[]>([])
  const [loaded, setLoaded] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${API}/api/watchlist`)
      if (!response.ok) return
      const data = await response.json()
      setItems(data.items)
      setLoaded(true)
    } catch { /* 백엔드 대기 */ }
  }, [])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  const add = useCallback(async (symbol: string) => {
    const response = await fetch(`${API}/api/watchlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol }),
    })
    if (response.ok) await refresh()
    return response.ok
  }, [refresh])

  const remove = useCallback(async (symbol: string) => {
    await fetch(`${API}/api/watchlist/${symbol}`, { method: 'DELETE' })
    await refresh()
  }, [refresh])

  return { items, loaded, refresh, add, remove }
}

// ---------- 런 히스토리 ----------

export async function fetchRuns(limit = 20): Promise<RunSummary[]> {
  try {
    const response = await fetch(`${API}/api/runs?limit=${limit}`)
    if (!response.ok) return []
    return (await response.json()).runs
  } catch {
    return []
  }
}

export async function fetchRunEvents(runId: string): Promise<DebateEvent[]> {
  const response = await fetch(`${API}/api/runs/${runId}`)
  if (!response.ok) return []
  return (await response.json()).events
}

export function useRankings(kind: string, active: boolean): RankingItem[] {
  const [items, setItems] = useState<RankingItem[]>([])
  useEffect(() => {
    if (!active) return
    let cancelled = false
    const load = async () => {
      try {
        const response = await fetch(`${API}/api/rankings?kind=${kind}`)
        if (!response.ok) return
        const data = await response.json()
        if (!cancelled) setItems(data.items)
      } catch { /* 백엔드 대기 */ }
    }
    load()
    const timer = window.setInterval(load, 60000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [kind, active])
  return items
}

export function useScorecard(refreshKey: number): Scorecard | null {
  const [card, setCard] = useState<Scorecard | null>(null)
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const response = await fetch(`${API}/api/scorecard`)
        if (!response.ok) return
        const data = await response.json()
        if (!cancelled) setCard(data)
      } catch { /* 백엔드 대기 */ }
    }
    load()
    const timer = window.setInterval(load, 60000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [refreshKey])
  return card
}
