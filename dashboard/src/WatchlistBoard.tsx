import { useState } from 'react'
import type { Grade, WatchItem } from './types'

interface Props {
  items: WatchItem[]
  loaded: boolean
  selected: string
  onSelect: (symbol: string, name: string) => void
  onAdd: (symbol: string) => Promise<boolean>
  onRemove: (symbol: string) => void
}

function formatKrw(value: number): string {
  return Math.round(value).toLocaleString('ko-KR')
}

export function gradeClass(grade: Grade): string {
  if (grade === 'BUY' || grade === 'OVERWEIGHT') return 'up'
  if (grade === 'SELL' || grade === 'UNDERWEIGHT') return 'down'
  return 'flat'
}

export function WatchlistBoard({ items, loaded, selected, onSelect, onAdd, onRemove }: Props) {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const symbol = draft.trim().toUpperCase()
    if (!symbol || busy) return
    setBusy(true)
    const ok = await onAdd(symbol)
    setBusy(false)
    if (ok) setDraft('')
  }

  return (
    <section className="watchboard">
      {items.map(item => {
        const quote = item.quote
        const up = quote ? quote.changeRate > 0 : false
        const flat = quote ? quote.changeRate === 0 : true
        return (
          <article
            key={item.symbol}
            className={item.symbol === selected ? 'watch-card active' : 'watch-card'}
            onClick={() => onSelect(item.symbol, item.name)}
          >
            <header>
              <b>{item.name}</b>
              <button
                className="watch-remove"
                title="관심종목에서 제거"
                onClick={e => { e.stopPropagation(); onRemove(item.symbol) }}
              >✕</button>
            </header>
            <small>{item.symbol} · {item.market}</small>
            {quote ? (
              <p className={flat ? 'watch-price flat' : up ? 'watch-price up' : 'watch-price down'}>
                <strong>{formatKrw(quote.price)}</strong>
                <span>{flat ? '-' : up ? '▲' : '▼'}{Math.abs(quote.changeRate).toFixed(2)}%</span>
              </p>
            ) : (
              <p className="watch-price flat"><strong>—</strong></p>
            )}
            <footer>
              {item.lastRun ? (
                <>
                  <i className={`grade-badge ${gradeClass(item.lastRun.grade)}`}>{item.lastRun.grade}</i>
                  <time>{new Date(item.lastRun.createdAt).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })} 위원회</time>
                </>
              ) : (
                <time className="no-run">분석 이력 없음</time>
              )}
            </footer>
          </article>
        )
      })}

      {loaded && items.length === 0 && (
        <p className="watch-empty">관심종목을 추가하면 시세와 위원회 등급을 한눈에 볼 수 있습니다.</p>
      )}

      <div className="watch-add">
        <input
          value={draft}
          placeholder="종목코드 (예: 005930)"
          spellCheck={false}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') submit() }}
        />
        <button disabled={busy || !draft.trim()} onClick={submit}>{busy ? '…' : '+ 추가'}</button>
      </div>
    </section>
  )
}
