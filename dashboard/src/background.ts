// 여의도 증권사 오피스 — 정적 배경 레이어.
// 오프스크린 캔버스에 1회만 렌더하고, 시간대(낮/석양/밤) 버킷이 바뀔 때만 다시 그린다.

import { PAL, shade } from './palette'

export const WORLD = { width: 1024, height: 640 }

// 렌더러/동선이 공유하는 지오메트리
export const GEO = {
  skyline: { x: 0, y: 0, w: WORLD.width, h: 88 },
  ledBoard: { x: 96, y: 96, w: 916, h: 30 },
  clock: { x: 48, y: 111, r: 13 },
  floorTop: 134,

  analystZone: { x: 24, y: 150, w: 320, h: 250, label: '기업분석팀' },
  warRoom: { x: 368, y: 150, w: 320, h: 240, label: '투자위원회' },
  dealingZone: { x: 712, y: 150, w: 288, h: 140, label: '딜링 데스크' },
  researchZone: { x: 368, y: 430, w: 320, h: 180, label: '리서치센터' },
  riskZone: { x: 712, y: 320, w: 288, h: 100, label: '리스크관리팀' },
  pmOffice: { x: 780, y: 450, w: 220, h: 160, label: '운용총괄' },
  breakroom: { x: 24, y: 440, w: 180, h: 170, label: '탕비실' },

  bigScreen: { x: 432, y: 168, w: 248, h: 70 },
  confTable: { x: 424, y: 268, w: 208, h: 56 },
  monitorWall: { x: 744, y: 156, w: 224, h: 54 },

  desks: {
    '시장 분석가': { x: 70, y: 200 },
    '공시 분석가': { x: 210, y: 200 },
    '수급 분석가': { x: 70, y: 310 },
    '뉴스 분석가': { x: 210, y: 310 },
    '강세 연구원': { x: 380, y: 480 },
    '약세 연구원': { x: 500, y: 480 },
    '리서치 매니저': { x: 620, y: 480 },
    '트레이더': { x: 800, y: 214 },
    '보수적 리스크': { x: 716, y: 340 },
    '중립 리스크': { x: 812, y: 340 },
    '공격적 리스크': { x: 908, y: 340 },
    '포트폴리오 매니저': { x: 856, y: 508 },
  } as Record<string, { x: number; y: number }>,

  // 투자위원회 회의석 (토론 페이즈에 모이는 자리)
  meetingSeats: [
    { x: 452, y: 252, facing: 'down' }, { x: 512, y: 252, facing: 'down' }, { x: 572, y: 252, facing: 'down' },
    { x: 452, y: 352, facing: 'up' }, { x: 512, y: 352, facing: 'up' }, { x: 572, y: 352, facing: 'up' },
    { x: 412, y: 300, facing: 'right' }, { x: 644, y: 300, facing: 'left' },
  ] as { x: number; y: number; facing: 'down' | 'up' | 'left' | 'right' }[],
  podium: { x: 556, y: 262 }, // 대형 스크린 앞 발표 위치
}

export const DESK = { w: 64, h: 40 }

export type DayPhase = 'day' | 'sunset' | 'night'

export function dayPhaseOf(hour: number): DayPhase {
  if (hour >= 7 && hour < 17) return 'day'
  if (hour >= 17 && hour < 20) return 'sunset'
  return 'night'
}

type Ctx = CanvasRenderingContext2D
const px = (ctx: Ctx, x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h) }

// ---------- 창밖: 여의도 스카이라인 ----------

function drawSkyline(ctx: Ctx, phase: DayPhase) {
  const { w, h } = GEO.skyline
  const sky: Record<DayPhase, [string, string]> = {
    day: ['#69aede', '#cfe8f6'],
    sunset: ['#6a5490', '#f09a62'],
    night: ['#141a36', '#242e52'],
  }
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  gradient.addColorStop(0, sky[phase][0]); gradient.addColorStop(1, sky[phase][1])
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h)

  if (phase === 'night') {
    // 별 + 달
    for (let i = 0; i < 40; i++) {
      const sx = (i * 173 + 31) % w, sy = (i * 97 + 11) % 40
      px(ctx, sx, sy, 1, 1, i % 5 === 0 ? '#cfd8ea' : '#6a7590')
    }
    px(ctx, 906, 10, 10, 10, '#e8e4cf'); px(ctx, 904, 12, 2, 6, '#e8e4cf'); px(ctx, 916, 12, 2, 6, '#e8e4cf')
    px(ctx, 908, 12, 3, 3, '#cfc9ae')
  } else if (phase === 'sunset') {
    px(ctx, 150, 30, 14, 14, '#f5c96a'); px(ctx, 148, 34, 18, 6, '#f5c96a')
    px(ctx, 0, 44, w, 2, '#e8a06a'); px(ctx, 0, 52, w, 1, '#d88a5e')
  } else {
    // 낮 구름
    for (const [cx, cy, cw] of [[120, 14, 40], [420, 22, 56], [700, 10, 34], [880, 26, 44]] as const) {
      px(ctx, cx, cy, cw, 6, '#e6eef4'); px(ctx, cx + 6, cy - 4, cw - 16, 4, '#eef4f8'); px(ctx, cx + 4, cy + 6, cw - 8, 3, '#d4e2ec')
    }
  }

  const dark = phase === 'day' ? 0 : phase === 'sunset' ? -30 : -70
  const building = (bx: number, by: number, bw: number, bh: number, base: string, litRatio: number) => {
    px(ctx, bx, by, bw, bh, shade(base, dark))
    px(ctx, bx, by, 2, bh, shade(base, dark - 14))
    for (let wy = by + 3; wy < by + bh - 2; wy += 4) {
      for (let wx = bx + 2; wx < bx + bw - 2; wx += 4) {
        const seed = (wx * 7 + wy * 13) % 10
        const lit = phase === 'night' ? seed < litRatio * 10 : false
        px(ctx, wx, wy, 2, 2, lit ? (seed % 3 === 0 ? '#f0c974' : '#c9d8e8') : shade(base, dark + (phase === 'day' ? -26 : -8)))
      }
    }
  }

  // 국회의사당 — 낮고 넓은 몸체 + 청록 돔
  px(ctx, 36, 46, 118, 16, shade('#c8c4b8', dark))
  px(ctx, 36, 46, 118, 2, shade('#dcd8cc', dark))
  for (let i = 0; i < 8; i++) px(ctx, 44 + i * 14, 48, 3, 14, shade('#9a968c', dark))
  ctx.fillStyle = shade('#4e8a80', dark)
  ctx.beginPath(); ctx.arc(95, 46, 17, Math.PI, 0); ctx.fill()
  px(ctx, 93, 27, 4, 3, shade('#4e8a80', dark))

  // LG트윈타워 / 아파트 / IFC 3개 동
  building(180, 22, 26, 40, '#5a6470', 0.5); building(212, 22, 26, 40, '#5a6470', 0.4)
  building(258, 40, 22, 22, '#8a8478', 0.3)
  building(300, 8, 30, 54, '#4a5a6e', 0.6); building(338, 16, 26, 46, '#4a5a6e', 0.5); building(370, 26, 24, 36, '#4a5a6e', 0.4)
  building(430, 38, 20, 24, '#8a8478', 0.3); building(456, 32, 22, 30, '#7a746a', 0.3)
  building(500, 28, 26, 34, '#6a7480', 0.4); building(540, 42, 30, 20, '#8a8478', 0.2)
  building(600, 20, 24, 42, '#5a6470', 0.5); building(630, 34, 28, 28, '#7a746a', 0.3)
  building(680, 30, 22, 32, '#6a7480', 0.4); building(710, 44, 34, 18, '#8a8478', 0.2)

  // 63빌딩 — 금색 슬랩, 상단 사선
  const gold = phase === 'night' ? '#8a6f3a' : phase === 'sunset' ? '#d8a44e' : '#c9a55e'
  px(ctx, 800, 6, 34, 56, gold)
  px(ctx, 800, 6, 6, 56, shade(gold, -30))
  for (let wy = 9; wy < 58; wy += 4) px(ctx, 808, wy, 24, 1, shade(gold, phase === 'night' ? 34 : -18))
  px(ctx, 800, 6, 34, 2, shade(gold, 26))
  ctx.fillStyle = shade(gold, -20); ctx.beginPath()
  ctx.moveTo(834, 6); ctx.lineTo(834, 20); ctx.lineTo(842, 20); ctx.closePath(); ctx.fill()

  building(860, 36, 26, 26, '#7a746a', 0.3); building(892, 28, 22, 34, '#6a7480', 0.4)
  // 남산타워 (원경)
  px(ctx, 952, 30, 3, 22, shade('#8a8ea0', dark)); px(ctx, 949, 26, 9, 5, shade('#b8bcc8', dark))
  px(ctx, 953, 18, 1, 8, shade('#c86a5a', phase === 'night' ? 20 : 0))
  px(ctx, 930, 48, 60, 14, shade('#3e5a44', dark)) // 남산 능선

  // 한강 + 마포대교
  const water = phase === 'night' ? '#1c2a4a' : phase === 'sunset' ? '#8a6280' : '#4f8ac2'
  px(ctx, 0, 62, w, 26, water)
  for (let i = 0; i < 34; i++) {
    const rx = (i * 61 + 13) % w, ry = 66 + ((i * 29) % 18)
    px(ctx, rx, ry, 6, 1, shade(water, phase === 'night' ? 22 : 18))
  }
  if (phase === 'night') { px(ctx, 806, 64, 22, 20, '#3a3420'); px(ctx, 810, 66, 14, 16, '#4a422a') } // 63빌딩 반영
  // 다리
  px(ctx, 0, 64, w, 3, shade('#6a7280', dark))
  for (let bx = 20; bx < w; bx += 56) px(ctx, bx, 67, 4, 8, shade('#565e6a', dark))
  for (let bx = 8; bx < w; bx += 28) px(ctx, bx, 62, 1, 3, phase === 'night' ? '#f0c974' : shade('#8a92a0', dark)) // 가로등
}

// ---------- 유리 커튼월 + 벽 ----------

function drawWindowWall(ctx: Ctx, phase: DayPhase) {
  const { w, h } = GEO.skyline
  ctx.globalAlpha = phase === 'day' ? 0.08 : 0.14
  px(ctx, 0, 0, w, h, phase === 'night' ? '#1a2438' : '#dce8f0')
  ctx.globalAlpha = 1
  // 유리 반사 사선
  ctx.globalAlpha = 0.07
  for (let gx = -40; gx < w; gx += 160) {
    ctx.fillStyle = '#ffffff'
    ctx.beginPath(); ctx.moveTo(gx, h); ctx.lineTo(gx + 50, 0); ctx.lineTo(gx + 66, 0); ctx.lineTo(gx + 16, h); ctx.closePath(); ctx.fill()
  }
  ctx.globalAlpha = 1
  // 멀리언(창틀)
  for (let mx = 0; mx <= w; mx += 128) px(ctx, mx === w ? w - 3 : mx, 0, 3, h, PAL.glassFrame)
  px(ctx, 0, 0, w, 2, PAL.glassFrame)
  // 창턱 + 벽 밴드
  px(ctx, 0, h, w, 8, shade(PAL.wallTop, 10))
  px(ctx, 0, h + 8, w, GEO.floorTop - h - 8, PAL.wallTop)
  px(ctx, 0, GEO.floorTop - 6, w, 6, PAL.baseboard)
}

function drawLedFrame(ctx: Ctx) {
  const { x, y, w, h } = GEO.ledBoard
  px(ctx, x - 4, y - 4, w + 8, h + 8, PAL.ledFrame)
  px(ctx, x - 4, y - 4, w + 8, 2, shade(PAL.ledFrame, 18))
  px(ctx, x, y, w, h, PAL.ledBg)
  // 벽시계 본체 (바늘은 동적 레이어)
  const c = GEO.clock
  ctx.fillStyle = '#d8d4c8'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.stroke()
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    px(ctx, Math.round(c.x + Math.cos(a) * (c.r - 3)), Math.round(c.y + Math.sin(a) * (c.r - 3)), 1, 1, '#3a3f4a')
  }
}

// ---------- 바닥 ----------

function drawFloor(ctx: Ctx) {
  const top = GEO.floorTop
  for (let ty = top; ty < WORLD.height; ty += 32) {
    for (let tx = 0; tx < WORLD.width; tx += 32) {
      const alt = ((tx + ty) / 32) % 2 === 0
      px(ctx, tx, ty, 32, 32, alt ? PAL.carpetA : PAL.carpetB)
      px(ctx, tx, ty, 32, 1, PAL.carpetLine)
      px(ctx, tx, ty, 1, 32, PAL.carpetLine)
    }
  }
}

function zoneDecal(ctx: Ctx, zone: { x: number; y: number; w: number; h: number; label: string }, tint: string) {
  // 밝은 바닥 위 파스텔 존 + 진한 톤 라벨
  ctx.globalAlpha = 0.14
  px(ctx, zone.x, zone.y, zone.w, zone.h, tint)
  ctx.globalAlpha = 1
  px(ctx, zone.x, zone.y, zone.w, 2, tint)
  ctx.fillStyle = shade(tint, -60)
  ctx.font = '10px Galmuri9, monospace'
  ctx.fillText(zone.label, zone.x + 8, zone.y + 14)
}

function glassPartition(ctx: Ctx, zone: { x: number; y: number; w: number; h: number }, doorSide: 'bottom' | 'left' | 'top') {
  const { x, y, w, h } = zone
  const frame = PAL.glassFrame
  const wall = (wx: number, wy: number, ww: number, wh: number, skip?: [number, number]) => {
    px(ctx, wx, wy, ww, wh, frame)
    ctx.globalAlpha = 0.35
    if (ww > wh) px(ctx, wx, wy - 8, ww, 8, PAL.glassTint)
    ctx.globalAlpha = 1
    if (skip) px(ctx, skip[0], wy, skip[1], wh, 'rgba(0,0,0,0)')
  }
  // 상/좌/우 벽, doorSide에 출입구
  wall(x, y, w, 3)
  px(ctx, x, y, 3, h, frame)
  px(ctx, x + w - 3, y, 3, h, frame)
  if (doorSide === 'bottom') {
    px(ctx, x, y + h - 3, Math.floor(w / 2) - 26, 3, frame)
    px(ctx, x + Math.floor(w / 2) + 26, y + h - 3, Math.ceil(w / 2) - 26, 3, frame)
  } else {
    px(ctx, x, y + h - 3, w, 3, frame)
  }
  if (doorSide === 'left') {
    ctx.clearRect(x, y + Math.floor(h / 2) - 24, 3, 48)
    px(ctx, x, y + Math.floor(h / 2) - 24, 3, 48, PAL.carpetA)
  }
  if (doorSide === 'top') {
    px(ctx, x + Math.floor(w / 2) - 26, y, 52, 3, PAL.carpetA)
  }
}

// ---------- 가구/소품 ----------

export function drawDesk(ctx: Ctx, x: number, y: number, opts: { monitors?: 1 | 2; papers?: boolean; mug?: boolean } = {}) {
  const { w, h } = DESK
  const monitors = opts.monitors ?? 2
  // 상판 + 앞면
  px(ctx, x, y, w, h - 10, PAL.wood)
  px(ctx, x, y, w, 2, PAL.woodLight)
  px(ctx, x, y + h - 10, w, 6, PAL.woodDark)
  px(ctx, x + 2, y + h - 4, 4, 4, PAL.metalDark); px(ctx, x + w - 6, y + h - 4, 4, 4, PAL.metalDark)
  // 모니터 (화면이 아래 = 사용자 쪽)
  const mw = monitors === 2 ? 22 : 30
  const positions = monitors === 2 ? [x + 8, x + w - 8 - mw] : [x + (w - mw) / 2]
  for (const mx of positions) {
    px(ctx, mx + mw / 2 - 2, y + 2, 4, 3, PAL.metalDark)
    px(ctx, mx, y + 4, mw, 14, '#20242c')
    px(ctx, mx + 2, y + 6, mw - 4, 10, PAL.screenDark)
    px(ctx, mx + 3, y + 7, mw - 6, 2, shade(PAL.screenDark, 16))
  }
  // 키보드 + 마우스
  px(ctx, x + 18, y + 22, 20, 5, PAL.metalDark)
  px(ctx, x + 19, y + 23, 18, 1, PAL.metal)
  px(ctx, x + 44, y + 23, 4, 5, '#d8d4c8')
  if (opts.papers !== false) { px(ctx, x + 4, y + 21, 10, 7, PAL.paper); px(ctx, x + 5, y + 23, 8, 1, '#b0aa98'); px(ctx, x + 5, y + 25, 6, 1, '#b0aa98') }
  if (opts.mug) { px(ctx, x + 55, y + 20, 5, 5, '#a8524e'); px(ctx, x + 60, y + 21, 2, 2, '#a8524e') }
}

function drawChair(ctx: Ctx, x: number, y: number, facing: 'down' | 'up' | 'left' | 'right' = 'down') {
  px(ctx, x, y, 12, 12, '#3a3e46')
  px(ctx, x + 1, y + 1, 10, 10, '#4a4f58')
  if (facing === 'down') px(ctx, x, y - 3, 12, 4, '#33363e')
  if (facing === 'up') px(ctx, x, y + 11, 12, 4, '#33363e')
  if (facing === 'left') px(ctx, x + 11, y, 4, 12, '#33363e')
  if (facing === 'right') px(ctx, x - 3, y, 4, 12, '#33363e')
}

function drawConfTable(ctx: Ctx) {
  const { x, y, w, h } = GEO.confTable
  px(ctx, x + 4, y + h, w - 8, 5, 'rgba(0,0,0,0.25)')
  px(ctx, x, y, w, h, PAL.wood)
  px(ctx, x, y, w, 2, PAL.woodLight)
  px(ctx, x + 2, y + 2, w - 4, h - 8, shade(PAL.wood, 10))
  px(ctx, x, y + h - 6, w, 6, PAL.woodDark)
  // 서류 + 마이크 스피커
  px(ctx, x + 20, y + 12, 12, 8, PAL.paper); px(ctx, x + 24, y + 10, 12, 8, '#dcd6c4')
  px(ctx, x + w - 36, y + 14, 12, 8, PAL.paper)
  px(ctx, x + w / 2 - 5, y + h / 2 - 4, 10, 6, PAL.metalDark); px(ctx, x + w / 2 - 2, y + h / 2 - 6, 4, 2, PAL.metal)
  // 의자 8개 — 캐릭터 발 위치 아래에 깔리도록 (캐릭터가 나중에 그려져 덮는다)
  for (const seat of GEO.meetingSeats) drawChair(ctx, seat.x - 6, seat.y - 9, seat.facing)
}

function drawBigScreenFrame(ctx: Ctx) {
  const { x, y, w, h } = GEO.bigScreen
  px(ctx, x - 5, y - 5, w + 10, h + 10, '#2a2e38')
  px(ctx, x - 5, y - 5, w + 10, 2, shade('#2a2e38', 20))
  px(ctx, x, y, w, h, PAL.screenDark)
  px(ctx, x + w / 2 - 14, y + h + 5, 28, 4, PAL.metalDark) // 받침
}

function drawMonitorWallFrame(ctx: Ctx) {
  const { x, y, w, h } = GEO.monitorWall
  // 딜링 데스크: 3×2 모니터 월 (내용은 동적)
  px(ctx, x - 4, y - 4, w + 8, h + 8, '#262a33')
  const mw = Math.floor((w - 12) / 3), mh = Math.floor((h - 6) / 2)
  for (let row = 0; row < 2; row++) for (let col = 0; col < 3; col++) {
    px(ctx, x + col * (mw + 6), y + row * (mh + 6), mw, mh, PAL.screenDark)
  }
  // 아래 긴 데스크
  px(ctx, x - 12, y + h + 12, w + 24, 26, PAL.wood)
  px(ctx, x - 12, y + h + 12, w + 24, 2, PAL.woodLight)
  px(ctx, x - 12, y + h + 32, w + 24, 6, PAL.woodDark)
  for (let kx = x + 10; kx < x + w - 20; kx += 70) { px(ctx, kx, y + h + 20, 20, 5, PAL.metalDark) }
}

function drawPlant(ctx: Ctx, x: number, y: number) {
  px(ctx, x - 6, y - 2, 13, 10, '#8a6248'); px(ctx, x - 6, y - 2, 13, 2, '#a07454'); px(ctx, x - 5, y + 8, 11, 2, '#6a4a36')
  px(ctx, x - 7, y - 14, 5, 13, '#3e6a4a'); px(ctx, x + 2, y - 18, 5, 17, '#4a7a54')
  px(ctx, x - 2, y - 22, 4, 14, '#56885e'); px(ctx, x - 4, y - 10, 3, 6, '#345a40')
  px(ctx, x + 1, y - 20, 1, 4, '#6a9a6e')
}

function drawCoffeeCorner(ctx: Ctx) {
  const z = GEO.breakroom
  // 카운터 (라벨을 가리지 않게 존 상단에서 아래로 내림)
  px(ctx, z.x + 8, z.y + 40, 120, 34, '#8a7a64'); px(ctx, z.x + 8, z.y + 40, 120, 3, '#a4947a'); px(ctx, z.x + 8, z.y + 66, 120, 8, '#6a5c48')
  // 커피머신 (카운터 우측)
  px(ctx, z.x + 96, z.y + 20, 24, 24, '#38343a'); px(ctx, z.x + 98, z.y + 22, 20, 8, '#4a4650')
  px(ctx, z.x + 104, z.y + 30, 8, 6, '#181518'); px(ctx, z.x + 106, z.y + 38, 4, 3, '#c8beb0')
  px(ctx, z.x + 99, z.y + 23, 6, 2, '#7dd87d')
  // 컵 타워 + 전자레인지
  px(ctx, z.x + 74, z.y + 32, 6, 10, '#e0dcd0'); px(ctx, z.x + 81, z.y + 36, 6, 6, '#e0dcd0')
  px(ctx, z.x + 14, z.y + 24, 30, 18, '#c8c4ba'); px(ctx, z.x + 18, z.y + 28, 14, 10, '#2a2e2a'); px(ctx, z.x + 36, z.y + 28, 5, 3, '#8a8680')
  // 정수기
  px(ctx, z.x + 140, z.y + 22, 22, 52, '#d8d8d4'); px(ctx, z.x + 144, z.y + 26, 14, 12, '#8ac4dc')
  px(ctx, z.x + 145, z.y + 42, 5, 4, '#4d7fe5'); px(ctx, z.x + 152, z.y + 42, 5, 4, '#e5484d')
  // 라운드 테이블 + 스툴
  px(ctx, z.x + 40, z.y + 96, 52, 34, PAL.woodLight); px(ctx, z.x + 40, z.y + 96, 52, 3, shade(PAL.woodLight, 20)); px(ctx, z.x + 40, z.y + 124, 52, 6, PAL.wood)
  px(ctx, z.x + 52, z.y + 104, 10, 8, '#a8524e'); px(ctx, z.x + 70, z.y + 106, 10, 6, PAL.paper)
  px(ctx, z.x + 20, z.y + 104, 12, 12, '#4a4f58'); px(ctx, z.x + 102, z.y + 104, 12, 12, '#4a4f58')
  // 냉장고
  px(ctx, z.x + 8, z.y + 132, 26, 36, '#b8bcc4'); px(ctx, z.x + 8, z.y + 132, 26, 3, '#d0d4dc'); px(ctx, z.x + 30, z.y + 140, 3, 10, '#8a8e96')
  // 준법 표어 포스터
  px(ctx, z.x + 120, z.y + 130, 52, 36, '#e8e2d0'); px(ctx, z.x + 120, z.y + 130, 52, 3, '#b8524e')
  ctx.fillStyle = '#5a5648'; ctx.font = '8px Galmuri7, monospace'
  ctx.fillText('원칙있는 운용', z.x + 126, z.y + 146)
  ctx.fillText('안전한 자산', z.x + 128, z.y + 158)
}

function drawCopierCorner(ctx: Ctx) {
  // 분석팀과 탕비실 사이 통로: 복합기 + 캐비닛 + 신문 거치대
  px(ctx, 232, 452, 34, 30, '#c0bcb2'); px(ctx, 232, 452, 34, 3, '#d4d0c6'); px(ctx, 236, 458, 24, 6, '#3a3e46')
  px(ctx, 238, 448, 20, 4, PAL.paper)
  px(ctx, 280, 444, 46, 40, '#6a6458'); px(ctx, 280, 444, 46, 3, '#7e786a')
  px(ctx, 284, 450, 38, 14, '#585246'); px(ctx, 284, 468, 38, 12, '#585246')
  // 신문 거치대
  px(ctx, 232, 500, 60, 8, PAL.woodDark)
  px(ctx, 234, 492, 26, 8, PAL.paper); px(ctx, 262, 492, 26, 8, '#d8d2c0')
  ctx.fillStyle = '#8a8478'; ctx.font = '8px Galmuri7, monospace'; ctx.fillText('每經', 240, 499)
}

function drawPmOffice(ctx: Ctx) {
  const z = GEO.pmOffice
  glassPartition(ctx, z, 'top')
  // 대형 데스크 + 명패 + 책장
  const dx = GEO.desks['포트폴리오 매니저'].x, dy = GEO.desks['포트폴리오 매니저'].y
  px(ctx, dx - 8, dy - 4, DESK.w + 16, DESK.h + 4, PAL.woodDark)
  drawDesk(ctx, dx, dy, { monitors: 1, mug: true })
  px(ctx, dx + 6, dy + 22, 14, 5, '#c9a84c'); // 금색 명패
  px(ctx, z.x + 12, z.y + 14, 30, 56, '#5a4a38'); px(ctx, z.x + 14, z.y + 18, 26, 10, '#7a5a40')
  px(ctx, z.x + 14, z.y + 32, 26, 10, '#6a5a48'); px(ctx, z.x + 14, z.y + 46, 26, 10, '#7a6248')
  for (let by = z.y + 18; by < z.y + 56; by += 14) for (let bx = z.x + 15; bx < z.x + 38; bx += 5) px(ctx, bx, by, 3, 9, ['#a8524e', '#4e6a8c', '#8c7d5e', '#4a7a54'][((bx + by) / 5 | 0) % 4])
  drawPlant(ctx, z.x + 196, z.y + 136)
  // 골프백 (부장님 디테일)
  px(ctx, z.x + 180, z.y + 24, 14, 30, '#7a4a3e'); px(ctx, z.x + 180, z.y + 24, 14, 4, '#8f5a4a')
  px(ctx, z.x + 183, z.y + 14, 2, 12, PAL.metal); px(ctx, z.x + 187, z.y + 12, 2, 14, PAL.metal); px(ctx, z.x + 191, z.y + 15, 2, 11, PAL.metal)
}

// ---------- 메인 ----------

export function renderBackground(phase: DayPhase): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = WORLD.width
  canvas.height = WORLD.height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false

  drawSkyline(ctx, phase)
  drawWindowWall(ctx, phase)
  drawLedFrame(ctx)
  drawFloor(ctx)

  // 존 데칼
  zoneDecal(ctx, GEO.analystZone, '#3182f6')
  zoneDecal(ctx, GEO.warRoom, '#f5a623')
  zoneDecal(ctx, GEO.dealingZone, '#0fa3a3')
  zoneDecal(ctx, GEO.researchZone, '#f0703c')
  zoneDecal(ctx, GEO.riskZone, '#e0565e')
  zoneDecal(ctx, GEO.pmOffice, '#d9a62e')
  zoneDecal(ctx, GEO.breakroom, '#8b95a1')

  glassPartition(ctx, GEO.warRoom, 'bottom')

  // 가구
  drawBigScreenFrame(ctx)
  drawConfTable(ctx)
  drawMonitorWallFrame(ctx)
  for (const role of ['시장 분석가', '공시 분석가', '수급 분석가', '뉴스 분석가', '강세 연구원', '약세 연구원', '리서치 매니저']) {
    const d = GEO.desks[role]
    drawDesk(ctx, d.x, d.y, { monitors: 2, mug: role === '뉴스 분석가' })
  }
  for (const role of ['보수적 리스크', '중립 리스크', '공격적 리스크']) {
    const d = GEO.desks[role]
    drawDesk(ctx, d.x, d.y, { monitors: 1 })
  }
  drawPmOffice(ctx)
  drawCoffeeCorner(ctx)
  drawCopierCorner(ctx)

  // 화분 배치
  drawPlant(ctx, 348, 178)
  drawPlant(ctx, 700, 178)
  drawPlant(ctx, 348, 596)
  drawPlant(ctx, 700, 596)
  drawPlant(ctx, 986, 306)

  return canvas
}
