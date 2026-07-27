import { useEffect, useMemo, useRef } from 'react'
import { GEO, WORLD, dayPhaseOf, renderBackground, type DayPhase } from './background'
import { PAL, shade } from './palette'
import { getSprite, type SpriteFrame } from './sprites'
import { stripMarkdown } from './text'
import type { Decision, MarketSnapshot, OfficeAgent } from './types'

const WALK_SPEED = 0.09 // px/ms

interface Props {
  agents: OfficeAgent[]
  selected: string | null
  hovered: string | null
  onSelect: (name: string | null) => void
  market: MarketSnapshot | null
  decision: Decision | null
}

interface LedSegment { text: string; color: string; blink?: boolean }

function gradeColor(grade: string): string {
  if (grade === 'BUY' || grade === 'OVERWEIGHT') return PAL.up
  if (grade === 'SELL' || grade === 'UNDERWEIGHT') return PAL.down
  return PAL.ledAmber
}

function formatKrw(value: number): string {
  return Math.round(value).toLocaleString('ko-KR')
}

function ledSegments(market: MarketSnapshot | null, decision: Decision | null): LedSegment[] {
  const segments: LedSegment[] = []
  if (decision) {
    segments.push({ text: `★ 투자위원회 최종의견 ${decision.grade} ★`, color: gradeColor(decision.grade), blink: true })
  }
  if (!market) {
    segments.push({ text: 'AI LEADER LAB · KOSPI · KOSDAQ · NXT — 시세 수신 대기중', color: PAL.ledAmber })
    return segments
  }
  for (const item of market.ticker) {
    const up = item.changeRate > 0, flat = item.changeRate === 0
    segments.push({ text: item.name, color: PAL.ledAmber })
    segments.push({
      text: `${formatKrw(item.price)} ${flat ? '-' : up ? '▲' : '▼'}${Math.abs(item.changeRate).toFixed(2)}%`,
      color: flat ? PAL.flat : up ? PAL.up : PAL.down,
    })
  }
  segments.push({ text: market.source === 'toss' ? 'LIVE · 토스증권' : 'DEMO FEED', color: PAL.ledGreen })
  return segments
}

function frameFor(agent: OfficeAgent, moving: boolean, now: number): SpriteFrame {
  if (moving) return (now / 160 | 0) % 2 === 0 ? 'walk1' : 'walk2'
  if (agent.state === 'talk') return (now / 300 | 0) % 2 === 0 ? 'talk1' : 'talk2'
  if (agent.state === 'work') return (now / 340 | 0) % 2 === 0 ? 'type1' : 'type2'
  return 'idle'
}

function drawClock(ctx: CanvasRenderingContext2D) {
  const { x, y, r } = GEO.clock
  const now = new Date()
  const minute = now.getMinutes() + now.getSeconds() / 60
  const hour = (now.getHours() % 12) + minute / 60
  ctx.strokeStyle = '#2c303a'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(x, y)
  ctx.lineTo(x + Math.cos(hour / 6 * Math.PI - Math.PI / 2) * (r - 6), y + Math.sin(hour / 6 * Math.PI - Math.PI / 2) * (r - 6))
  ctx.stroke()
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(x, y)
  ctx.lineTo(x + Math.cos(minute / 30 * Math.PI - Math.PI / 2) * (r - 3), y + Math.sin(minute / 30 * Math.PI - Math.PI / 2) * (r - 3))
  ctx.stroke()
}

function drawLed(ctx: CanvasRenderingContext2D, segments: LedSegment[], now: number) {
  const { x, y, w, h } = GEO.ledBoard
  ctx.save()
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip()
  ctx.fillStyle = PAL.ledBg; ctx.fillRect(x, y, w, h)
  ctx.font = '14px Galmuri9, monospace'
  ctx.textBaseline = 'middle'

  const gap = 28
  const widths = segments.map(s => ctx.measureText(s.text).width + gap)
  const total = widths.reduce((a, b) => a + b, 0) || 1
  let cursor = x + w - ((now * 0.06) % (total + w))
  const blinkOn = (now / 500 | 0) % 2 === 0
  for (let loop = 0; loop < 2; loop++) {
    let cx = cursor + loop * total
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]
      if (cx > x + w) { cx += widths[i]; continue }
      if (cx + widths[i] > x) {
        ctx.fillStyle = seg.blink && !blinkOn ? shade(seg.color, -90) : seg.color
        ctx.fillText(seg.text, cx, y + h / 2 + 1)
      }
      cx += widths[i]
    }
  }
  // LED 도트 질감
  ctx.fillStyle = 'rgba(13,15,20,0.4)'
  for (let gx = x; gx < x + w; gx += 2) ctx.fillRect(gx, y, 1, h)
  for (let gy = y; gy < y + h; gy += 2) ctx.fillRect(x, gy, w, 1)
  ctx.restore()
  ctx.textBaseline = 'alphabetic'
}

function drawBigScreen(ctx: CanvasRenderingContext2D, market: MarketSnapshot | null, decision: Decision | null, now: number) {
  const { x, y, w, h } = GEO.bigScreen
  ctx.fillStyle = PAL.screenDark; ctx.fillRect(x, y, w, h)
  if (!market) {
    ctx.fillStyle = '#3a4450'; ctx.font = '10px Galmuri9, monospace'
    ctx.fillText('MARKET FEED…', x + 12, y + h / 2 + 3)
    return
  }
  const up = market.price.changeRate >= 0
  ctx.font = '8px Galmuri7, monospace'
  ctx.fillStyle = '#8fa0b4'
  ctx.fillText(`${market.name} ${market.symbol}`, x + 6, y + 10)
  ctx.fillStyle = up ? PAL.up : PAL.down
  ctx.fillText(`${formatKrw(market.price.current)}  ${up ? '▲' : '▼'}${Math.abs(market.price.changeRate).toFixed(2)}%`, x + w - 110, y + 10)

  const candles = market.candles.slice(-48)
  const top = y + 15, bottom = y + h - 5
  let min = Infinity, max = -Infinity
  for (const c of candles) { min = Math.min(min, c.low); max = Math.max(max, c.high) }
  const span = max - min || 1
  const cw = Math.floor((w - 12) / candles.length)
  const scaleY = (v: number) => bottom - ((v - min) / span) * (bottom - top)
  candles.forEach((c, i) => {
    const cx = x + 6 + i * cw
    const rise = c.close >= c.open
    ctx.fillStyle = rise ? PAL.up : PAL.down
    ctx.fillRect(cx + Math.floor(cw / 2), Math.round(scaleY(c.high)), 1, Math.max(1, Math.round(scaleY(c.low) - scaleY(c.high))))
    const bodyTop = scaleY(Math.max(c.open, c.close))
    ctx.fillRect(cx, Math.round(bodyTop), Math.max(2, cw - 2), Math.max(1, Math.round(Math.abs(scaleY(c.open) - scaleY(c.close)))))
  })

  if (decision) {
    ctx.fillStyle = 'rgba(16,21,28,0.72)'; ctx.fillRect(x, y, w, h)
    const on = (now / 600 | 0) % 2 === 0
    ctx.fillStyle = on ? gradeColor(decision.grade) : shade(gradeColor(decision.grade), -70)
    ctx.font = '22px Galmuri11, Galmuri9, monospace'
    const label = decision.grade
    ctx.fillText(label, x + w / 2 - ctx.measureText(label).width / 2, y + h / 2 + 4)
    ctx.font = '8px Galmuri7, monospace'
    ctx.fillStyle = '#c9d2de'
    const sub = '투자위원회 최종의견'
    ctx.fillText(sub, x + w / 2 - ctx.measureText(sub).width / 2, y + h - 8)
  }
}

function drawMonitorWall(ctx: CanvasRenderingContext2D, market: MarketSnapshot | null, now: number) {
  const { x, y, w, h } = GEO.monitorWall
  const mw = Math.floor((w - 12) / 3), mh = Math.floor((h - 6) / 2)
  const closes = market ? market.candles.map(c => c.close) : null
  for (let row = 0; row < 2; row++) for (let col = 0; col < 3; col++) {
    const index = row * 3 + col
    const sx = x + col * (mw + 6), sy = y + row * (mh + 6)
    ctx.fillStyle = PAL.screenDark; ctx.fillRect(sx, sy, mw, mh)
    const flicker = 0.75 + 0.25 * Math.sin(now / 900 + index * 1.7)
    ctx.globalAlpha = flicker
    if (closes && closes.length > 12) {
      // 화면마다 다른 구간의 스파크라인
      const slice = closes.slice(-(16 + index * 14), closes.length - index * 6)
      let min = Infinity, max = -Infinity
      for (const v of slice) { min = Math.min(min, v); max = Math.max(max, v) }
      const span = max - min || 1
      ctx.strokeStyle = index % 2 === 0 ? PAL.screenGlow : PAL.screenBlue
      ctx.lineWidth = 1
      ctx.beginPath()
      slice.forEach((v, i) => {
        const lx = sx + 2 + (i / (slice.length - 1)) * (mw - 4)
        const ly = sy + mh - 3 - ((v - min) / span) * (mh - 6)
        if (i === 0) ctx.moveTo(lx, ly); else ctx.lineTo(lx, ly)
      })
      ctx.stroke()
    } else {
      ctx.fillStyle = '#2a3644'
      for (let gy = sy + 3; gy < sy + mh - 2; gy += 4) ctx.fillRect(sx + 3, gy, mw - 6, 1)
    }
    ctx.globalAlpha = 1
  }
}

export function PixelOffice({ agents, selected, hovered, onSelect, market, decision }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const live = useRef(agents)
  live.current = agents
  const marketRef = useRef(market); marketRef.current = market
  const decisionRef = useRef(decision); decisionRef.current = decision
  const selectedRef = useRef(selected); selectedRef.current = selected
  const hoveredRef = useRef(hovered); hoveredRef.current = hovered
  const bubbleNodes = useRef(new Map<string, HTMLDivElement>())
  const backgroundRef = useRef<{ phase: DayPhase | null; canvas: HTMLCanvasElement | null }>({ phase: null, canvas: null })

  // 발언 중인 에이전트의 말풍선 (내용은 React, 위치는 rAF에서 직접 갱신)
  const talkers = useMemo(
    () => agents.filter(a => a.state === 'talk' && a.message),
    [agents],
  )

  useEffect(() => {
    // Galmuri 로드 후 배경 라벨을 다시 그린다
    document.fonts.ready.then(() => { backgroundRef.current.phase = null })
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    let raf = 0
    let last = performance.now()

    const draw = (now: number) => {
      const dt = Math.min(48, now - last); last = now
      ctx.imageSmoothingEnabled = false

      // 배경 (시간대 버킷이 바뀔 때만 재렌더)
      const phase = dayPhaseOf(new Date().getHours())
      if (backgroundRef.current.phase !== phase) {
        backgroundRef.current = { phase, canvas: renderBackground(phase) }
      }
      ctx.drawImage(backgroundRef.current.canvas!, 0, 0)

      drawLed(ctx, ledSegments(marketRef.current, decisionRef.current), now)
      drawClock(ctx)
      drawBigScreen(ctx, marketRef.current, decisionRef.current, now)
      drawMonitorWall(ctx, marketRef.current, now)

      // 이동 + 렌더 (y 정렬)
      const sorted = [...live.current].sort((a, b) => a.position.y - b.position.y)
      for (const agent of sorted) {
        const dx = agent.target.x - agent.position.x
        const dy = agent.target.y - agent.position.y
        const dist = Math.hypot(dx, dy)
        const moving = dist > 2
        if (moving) {
          agent.position.x += dx / dist * dt * WALK_SPEED
          agent.position.y += dy / dist * dt * WALK_SPEED
          agent.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
        } else {
          agent.position.x = agent.target.x
          agent.position.y = agent.target.y
          agent.facing = agent.targetFacing
        }

        const px = Math.round(agent.position.x), py = Math.round(agent.position.y)
        // 그림자
        ctx.fillStyle = 'rgba(45,55,72,0.20)'
        ctx.beginPath(); ctx.ellipse(px, py + 1, 11, 4, 0, 0, Math.PI * 2); ctx.fill()

        const frame = frameFor(agent, moving, now)
        ctx.drawImage(getSprite(agent.variant, agent.facing, frame), px - 16, py - 48, 32, 48)

        // 선택 브래킷 / 호버 링
        if (agent.name === selectedRef.current) {
          ctx.strokeStyle = '#3182f6'; ctx.lineWidth = 2
          const bx = px - 18, by = py - 51, bw = 36, bh = 55, s = 7
          ctx.beginPath()
          ctx.moveTo(bx, by + s); ctx.lineTo(bx, by); ctx.lineTo(bx + s, by)
          ctx.moveTo(bx + bw - s, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + s)
          ctx.moveTo(bx + bw, by + bh - s); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw - s, by + bh)
          ctx.moveTo(bx + s, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + bh - s)
          ctx.stroke()
        }
        if (agent.name === hoveredRef.current && agent.name !== selectedRef.current) {
          const pulse = 0.5 + 0.5 * Math.sin(now / 220)
          ctx.strokeStyle = `rgba(49,130,246,${0.35 + pulse * 0.5})`
          ctx.lineWidth = 2
          ctx.beginPath(); ctx.ellipse(px, py + 1, 14 + pulse * 2, 6 + pulse, 0, 0, Math.PI * 2); ctx.stroke()
        }
        // 이름표 (선택/호버 시)
        if (agent.name === selectedRef.current || agent.name === hoveredRef.current) {
          ctx.font = '10px Galmuri9, monospace'
          const tw = ctx.measureText(agent.name).width
          ctx.fillStyle = 'rgba(25,31,40,0.88)'
          ctx.fillRect(px - tw / 2 - 5, py + 7, tw + 10, 15)
          ctx.fillStyle = '#ffffff'
          ctx.fillText(agent.name, px - tw / 2, py + 18)
        }
      }

      // 말풍선 위치 동기화 (DOM) — 다음 발언자가 나올 때까지 유지된다
      for (const [name, node] of bubbleNodes.current) {
        const agent = live.current.find(a => a.name === name)
        if (!agent) continue
        node.style.opacity = '1'
        // 캔버스 가장자리에서 말풍선이 잘리지 않게 클램프
        const leftPct = Math.min(88, Math.max(12, agent.position.x / WORLD.width * 100))
        node.style.left = `${leftPct}%`
        node.style.top = `${(agent.position.y - 52) / WORLD.height * 100}%`
      }

      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)

    const click = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      const x = (e.clientX - rect.left) * WORLD.width / rect.width
      const y = (e.clientY - rect.top) * WORLD.height / rect.height
      const hit = [...live.current]
        .sort((a, b) => b.position.y - a.position.y)
        .find(a => Math.abs(a.position.x - x) < 20 && y > a.position.y - 52 && y < a.position.y + 6)
      onSelect(hit ? (hit.name === selectedRef.current ? null : hit.name) : null)
    }
    canvas.addEventListener('click', click)
    return () => { cancelAnimationFrame(raf); canvas.removeEventListener('click', click) }
  }, [onSelect])

  return (
    <div className="office-viewport" ref={wrapRef}>
      <canvas ref={canvasRef} width={WORLD.width} height={WORLD.height} />
      <div className="bubble-layer">
        {talkers.map(agent => (
          <div
            key={`${agent.name}:${agent.messageAt}`}
            className="bubble"
            data-phase={agent.phase}
            ref={node => {
              if (node) bubbleNodes.current.set(agent.name, node)
              else bubbleNodes.current.delete(agent.name)
            }}
            onClick={() => onSelect(agent.name)}
          >
            <b>{agent.name}</b>
            <p>{stripMarkdown(agent.message)}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
