import { useState } from 'react'
import { useRankings } from './api'

const KINDS = [
  ['amount', '거래대금'],
  ['gainers', '급등'],
  ['losers', '급락'],
  ['toss', '토스 인기'],
] as const

interface Props {
  active: boolean                     // 마켓 탭이 열려 있을 때만 폴링
  watchSymbols: Set<string>
  running: boolean
  onWatch: (symbol: string) => void
  onAnalyze: (symbol: string, name: string) => void
}

function formatKrw(value: number): string {
  return Math.round(value).toLocaleString('ko-KR')
}

function formatAmount(value: number): string {
  const eok = value / 1e8
  if (eok >= 10000) return `${(eok / 10000).toFixed(1)}조`
  return `${Math.round(eok).toLocaleString('ko-KR')}억`
}

export function RankingsBoard({ active, watchSymbols, running, onWatch, onAnalyze }: Props) {
  const [kind, setKind] = useState<string>('amount')
  const items = useRankings(kind, active)

  return (
    <section className="panel rankings-panel">
      <h2>
        오늘의 시장
        <span className="rankings-tabs">
          {KINDS.map(([key, label]) => (
            <button key={key} className={kind === key ? 'chip active' : 'chip'} onClick={() => setKind(key)}>
              {label}
            </button>
          ))}
        </span>
      </h2>

      {items.length === 0 && <p className="panel-empty">랭킹 수신 대기중…</p>}

      <ul className="rankings-list">
        {items.map(item => {
          const up = item.changeRate > 0, flat = item.changeRate === 0
          const watched = watchSymbols.has(item.symbol)
          return (
            <li key={item.symbol}>
              <i className="rank-no">{item.rank}</i>
              <div className="rank-name">
                <b>{item.name}</b>
                <small>{item.symbol}</small>
              </div>
              <div className={`rank-price ${flat ? 'flat' : up ? 'up' : 'down'}`}>
                <b>{formatKrw(item.price)}</b>
                <span>{flat ? '-' : up ? '▲' : '▼'}{Math.abs(item.changeRate).toFixed(2)}%</span>
              </div>
              <span className="rank-amount">{formatAmount(item.tradingAmount)}</span>
              <div className="rank-actions">
                <button
                  className={watched ? 'rank-watch on' : 'rank-watch'}
                  title={watched ? '관심종목에 있음' : '관심종목 추가'}
                  disabled={watched}
                  onClick={() => onWatch(item.symbol)}
                >{watched ? '★' : '☆'}</button>
                <button
                  className="rank-analyze"
                  title="즉시 투자위원회 소집"
                  disabled={running}
                  onClick={() => onAnalyze(item.symbol, item.name)}
                >▶ 위원회</button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
