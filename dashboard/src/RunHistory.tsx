import { gradeClass } from './WatchlistBoard'
import type { RunSummary } from './types'

interface Props {
  runs: RunSummary[]
  activeRunId: string | null
  disabled: boolean         // 라이브 위원회 진행 중에는 리플레이 열기 방지
  onOpen: (run: RunSummary) => void
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function RunHistory({ runs, activeRunId, disabled, onOpen }: Props) {
  return (
    <div className="panel history-panel">
      <h2>지난 위원회</h2>
      {runs.length === 0 && <p className="panel-empty">완료된 위원회가 아직 없습니다.</p>}
      <ul className="history-list">
        {runs.map(run => (
          <li
            key={run.id}
            className={run.id === activeRunId ? 'active' : disabled ? 'disabled' : undefined}
            onClick={() => { if (!disabled) onOpen(run) }}
          >
            {run.grade
              ? <i className={`grade-badge ${gradeClass(run.grade)}`}>{run.grade}</i>
              : <i className={`grade-badge ${run.status === 'running' ? 'running' : 'flat'}`}>{run.status === 'running' ? '진행중' : run.status === 'error' ? '오류' : '—'}</i>}
            <div>
              <b>{run.companyName || run.symbol}</b>
              <small>{run.symbol}{run.priceAtRun ? ` · ${Math.round(run.priceAtRun).toLocaleString('ko-KR')}원` : ''}</small>
            </div>
            <time>{formatWhen(run.createdAt)}</time>
          </li>
        ))}
      </ul>
    </div>
  )
}
