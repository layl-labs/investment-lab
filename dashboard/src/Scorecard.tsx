import { gradeClass } from './WatchlistBoard'
import type { Scorecard as ScorecardData } from './types'

function formatKrw(value: number): string {
  return Math.round(value).toLocaleString('ko-KR')
}

export function Scorecard({ card }: { card: ScorecardData | null }) {
  if (!card || card.entries.length === 0) {
    return (
      <div className="panel scorecard-panel">
        <h2>위원회 성적표</h2>
        <p className="panel-empty">위원회 결정이 쌓이면<br />적중률과 수익률이 집계됩니다.</p>
      </div>
    )
  }

  const { stats } = card
  return (
    <div className="panel scorecard-panel">
      <h2>위원회 성적표</h2>
      <div className="score-stats">
        <div>
          <small>방향 적중률</small>
          <b>{stats.hitRate !== null ? `${stats.hitRate}%` : '—'}</b>
          <span>{stats.directionalCalls > 0 ? `${stats.hits}/${stats.directionalCalls}건` : '방향 콜 없음'}</span>
        </div>
        <div>
          <small>평균 수익률</small>
          <b className={stats.avgReturnPct === null ? '' : stats.avgReturnPct > 0 ? 'up' : stats.avgReturnPct < 0 ? 'down' : ''}>
            {stats.avgReturnPct !== null ? `${stats.avgReturnPct > 0 ? '+' : ''}${stats.avgReturnPct}%` : '—'}
          </b>
          <span>결정 {stats.totalDecisions}건</span>
        </div>
      </div>
      <ul className="score-list">
        {card.entries.slice(0, 10).map(entry => {
          const up = (entry.returnPct ?? 0) > 0
          return (
            <li key={entry.id}>
              <i className={`grade-badge ${gradeClass(entry.grade!)}`}>{entry.grade}</i>
              <div>
                <b>{entry.name}</b>
                <small>
                  {entry.priceAtRun ? formatKrw(entry.priceAtRun) : '—'}
                  {' → '}
                  {entry.currentPrice ? formatKrw(entry.currentPrice) : '—'}
                </small>
              </div>
              <div className="score-return">
                {entry.returnPct !== null && (
                  <b className={up ? 'up' : entry.returnPct < 0 ? 'down' : ''}>
                    {up ? '+' : ''}{entry.returnPct}%
                  </b>
                )}
                {entry.hit !== null && <span className={entry.hit ? 'hit' : 'miss'}>{entry.hit ? '적중' : '빗나감'}</span>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
