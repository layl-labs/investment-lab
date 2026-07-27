import { useEffect, useRef, useState } from 'react'
import { PAL } from './palette'
import type { Candle, MarketSnapshot } from './types'

const CHART_W = 296, CHART_H = 150, VOLUME_H = 34
const INVESTOR_W = 296, INVESTOR_H = 96

function formatKrw(value: number): string {
  return Math.round(value).toLocaleString('ko-KR')
}

function CandleChart({ candles, onHover }: { candles: Candle[]; onHover: (c: Candle | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [cursor, setCursor] = useState<number | null>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, CHART_W, CHART_H + VOLUME_H)
    if (candles.length === 0) return

    const slice = candles.slice(-90)
    let min = Infinity, max = -Infinity, maxVolume = 0
    for (const c of slice) { min = Math.min(min, c.low); max = Math.max(max, c.high); maxVolume = Math.max(maxVolume, c.volume) }
    const span = max - min || 1
    const cw = CHART_W / slice.length
    const priceTop = 6, priceBottom = CHART_H - 6
    const y = (v: number) => priceBottom - ((v - min) / span) * (priceBottom - priceTop)

    // 가격 그리드 (4분할)
    ctx.font = '9px Galmuri7, monospace'
    for (let i = 0; i <= 3; i++) {
      const value = min + span * (i / 3)
      const gy = Math.round(y(value)) + 0.5
      ctx.strokeStyle = '#eef1f4'
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(CHART_W, gy); ctx.stroke()
      ctx.fillStyle = '#8b95a1'
      ctx.fillText(formatKrw(value), 3, i === 3 ? gy + 10 : gy - 3)
    }

    slice.forEach((c, i) => {
      const cx = i * cw
      const rise = c.close >= c.open
      const color = rise ? PAL.up : PAL.down
      ctx.fillStyle = color
      // 심지
      ctx.fillRect(Math.round(cx + cw / 2) - 0.5, Math.round(y(c.high)), 1, Math.max(1, Math.round(y(c.low) - y(c.high))))
      // 몸통
      const bodyTop = y(Math.max(c.open, c.close))
      const bodyH = Math.max(1, Math.abs(y(c.open) - y(c.close)))
      ctx.fillRect(Math.round(cx + 1), Math.round(bodyTop), Math.max(1, Math.floor(cw - 2)), Math.round(bodyH))
      // 거래량
      ctx.globalAlpha = 0.55
      const vh = (c.volume / maxVolume) * (VOLUME_H - 4)
      ctx.fillRect(Math.round(cx + 1), CHART_H + VOLUME_H - vh, Math.max(1, Math.floor(cw - 2)), vh)
      ctx.globalAlpha = 1
    })

    // 현재가 점선
    const lastClose = slice[slice.length - 1].close
    ctx.strokeStyle = '#f5a623'
    ctx.setLineDash([3, 3])
    ctx.beginPath(); ctx.moveTo(0, y(lastClose) + 0.5); ctx.lineTo(CHART_W, y(lastClose) + 0.5); ctx.stroke()
    ctx.setLineDash([])

    if (cursor !== null) {
      const index = Math.min(slice.length - 1, Math.max(0, Math.floor(cursor / cw)))
      const cx = Math.round(index * cw + cw / 2) + 0.5
      ctx.strokeStyle = 'rgba(25,31,40,0.3)'
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, CHART_H + VOLUME_H); ctx.stroke()
    }
  }, [candles, cursor])

  return (
    <canvas
      ref={ref}
      width={CHART_W}
      height={CHART_H + VOLUME_H}
      onMouseMove={e => {
        const rect = e.currentTarget.getBoundingClientRect()
        const x = (e.clientX - rect.left) * CHART_W / rect.width
        setCursor(x)
        const slice = candles.slice(-90)
        const index = Math.min(slice.length - 1, Math.max(0, Math.floor(x / (CHART_W / slice.length))))
        onHover(slice[index] ?? null)
      }}
      onMouseLeave={() => { setCursor(null); onHover(null) }}
    />
  )
}

function InvestorChart({ market }: { market: MarketSnapshot }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    ctx.clearRect(0, 0, INVESTOR_W, INVESTOR_H)
    const rows = market.investors.slice(-12)
    if (rows.length === 0) return
    let peak = 0
    for (const row of rows) peak = Math.max(peak, Math.abs(row.foreign), Math.abs(row.institution), Math.abs(row.individual))
    if (peak === 0) peak = 1
    const mid = INVESTOR_H / 2
    const groupW = INVESTOR_W / rows.length
    const barW = Math.max(2, Math.floor((groupW - 6) / 3))
    const colors: [keyof typeof rows[0], string][] = [['foreign', '#3182f6'], ['institution', '#f5a623'], ['individual', '#b0b8c1']]

    ctx.strokeStyle = '#dde2e8'
    ctx.beginPath(); ctx.moveTo(0, mid + 0.5); ctx.lineTo(INVESTOR_W, mid + 0.5); ctx.stroke()

    rows.forEach((row, i) => {
      colors.forEach(([key, color], j) => {
        const value = row[key] as number
        const h = Math.round(Math.abs(value) / peak * (mid - 6))
        ctx.fillStyle = color
        const x = Math.round(i * groupW + 2 + j * (barW + 1))
        if (value >= 0) ctx.fillRect(x, mid - h, barW, Math.max(1, h))
        else ctx.fillRect(x, mid + 1, barW, Math.max(1, h))
      })
    })
  }, [market])
  return <canvas ref={ref} width={INVESTOR_W} height={INVESTOR_H} />
}

export function MarketPanel({ market }: { market: MarketSnapshot | null }) {
  const [hovered, setHovered] = useState<Candle | null>(null)

  if (!market) {
    return (
      <div className="panel market-panel">
        <h2>시세 단말기</h2>
        <p className="panel-empty">백엔드 시세 수신 대기중…<br />uvicorn app.main:app 을 확인하세요.</p>
      </div>
    )
  }

  const { price } = market
  const up = price.change > 0, flat = price.change === 0
  const trendClass = flat ? 'flat' : up ? 'up' : 'down'

  return (
    <div className="panel market-panel">
      <h2>
        시세 단말기
        <span className={market.source === 'toss' ? 'source live' : 'source'}>
          {market.source === 'toss' ? '● LIVE 토스증권' : '○ DEMO'}
        </span>
      </h2>

      <div className="quote-head">
        <div className="quote-name">
          <b>{market.name}</b>
          <small>{market.symbol} · {market.market}</small>
        </div>
        <div className={`quote-price ${trendClass}`}>
          <strong>{formatKrw(price.current)}</strong>
          <span>{flat ? '-' : up ? '▲' : '▼'} {formatKrw(Math.abs(price.change))} ({Math.abs(price.changeRate).toFixed(2)}%)</span>
        </div>
      </div>

      <div className="quote-ohlc">
        {hovered ? (
          <>
            <span>{hovered.date}</span>
            <span>시 {formatKrw(hovered.open)}</span>
            <span>고 {formatKrw(hovered.high)}</span>
            <span>저 {formatKrw(hovered.low)}</span>
            <span>종 {formatKrw(hovered.close)}</span>
          </>
        ) : (
          <>
            <span>시 {formatKrw(price.open)}</span>
            <span>고 {formatKrw(price.high)}</span>
            <span>저 {formatKrw(price.low)}</span>
            <span>거래량 {formatKrw(price.volume)}</span>
          </>
        )}
      </div>

      <CandleChart candles={market.candles} onHover={setHovered} />

      <h3>투자자별 순매수 <small>(억원 · {market.market})</small></h3>
      <div className="investor-legend">
        <i style={{ background: '#3182f6' }} /> 외국인
        <i style={{ background: '#f5a623' }} /> 기관
        <i style={{ background: '#b0b8c1' }} /> 개인
      </div>
      <InvestorChart market={market} />

      <h3>DART 최근 공시 {market.filingsSource === 'demo' && <small>(샘플)</small>}</h3>
      <ul className="filings">
        {market.filings.slice(0, 5).map((filing, i) => (
          <li key={i}>
            <time>{filing.date}</time>
            <span>{filing.title}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
