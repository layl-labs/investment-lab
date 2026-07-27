// 독자 디자인 "시그널 크루" 스프라이트 생성기.
// 모든 에이전트는 기하학적 배지와 색상으로만 구분되는 오리지널 업무용 로봇이다.

export const SPRITE_W = 16
export const SPRITE_H = 24
export const SPRITE_SCALE = 2

export type Facing = 'down' | 'up' | 'left' | 'right'
export type SpriteFrame = 'idle' | 'walk1' | 'walk2' | 'talk1' | 'talk2' | 'type1' | 'type2'

export type CrewKind =
  | 'ember' | 'mint' | 'violet' | 'amber' | 'coral' | 'slate'
  | 'sky' | 'lime' | 'plum' | 'sand' | 'rose' | 'navy'

export interface CharacterVariant { role: string; kind: CrewKind; badge: 'bar' | 'dot' | 'arrow' | 'wave' }

// 투자위원회 역할별 오리지널 로봇 배지.
export const VARIANTS: CharacterVariant[] = [
  { role: '시장 분석가', kind: 'sky', badge: 'wave' },
  { role: '공시 분석가', kind: 'mint', badge: 'bar' },
  { role: '수급 분석가', kind: 'lime', badge: 'arrow' },
  { role: '뉴스 분석가', kind: 'coral', badge: 'dot' },
  { role: '강세 연구원', kind: 'ember', badge: 'arrow' },
  { role: '약세 연구원', kind: 'slate', badge: 'wave' },
  { role: '리서치 매니저', kind: 'violet', badge: 'bar' },
  { role: '트레이더', kind: 'amber', badge: 'dot' },
  { role: '보수적 리스크', kind: 'sand', badge: 'bar' },
  { role: '중립 리스크', kind: 'plum', badge: 'dot' },
  { role: '공격적 리스크', kind: 'rose', badge: 'arrow' },
  { role: '포트폴리오 매니저', kind: 'navy', badge: 'wave' },
]

interface Palette { shell: string; dark: string; screen: string; glow: string }
const COLORS: Record<CrewKind, Palette> = {
  ember:  { shell: '#e8793f', dark: '#b9512b', screen: '#fff1c4', glow: '#ffd166' },
  mint:   { shell: '#46b99a', dark: '#27866f', screen: '#d8fff2', glow: '#8cf0cb' },
  violet: { shell: '#8f73d4', dark: '#644ea7', screen: '#efe6ff', glow: '#c6b1ff' },
  amber:  { shell: '#d5a23f', dark: '#9e7020', screen: '#fff3bd', glow: '#ffdc71' },
  coral:  { shell: '#dd7070', dark: '#a94a55', screen: '#ffe7de', glow: '#ffac94' },
  slate:  { shell: '#60748c', dark: '#3f5269', screen: '#e2edf6', glow: '#a8c7e5' },
  sky:    { shell: '#5297c7', dark: '#3473a0', screen: '#e0f5ff', glow: '#90d7ff' },
  lime:   { shell: '#92aa4a', dark: '#657b30', screen: '#f0facd', glow: '#cae871' },
  plum:   { shell: '#9b648e', dark: '#6d4265', screen: '#f7e4f5', glow: '#e8aede' },
  sand:   { shell: '#b38f65', dark: '#806143', screen: '#fff1df', glow: '#efc28a' },
  rose:   { shell: '#c56d91', dark: '#8f4768', screen: '#ffe4ee', glow: '#f6a9c8' },
  navy:   { shell: '#3f628f', dark: '#294363', screen: '#e0edff', glow: '#8ec5ff' },
}

const INK = '#202938'
const cache = new Map<string, HTMLCanvasElement>()

export function getSprite(variantIndex: number, facing: Facing, frame: SpriteFrame): HTMLCanvasElement {
  const key = `${variantIndex}:${facing}:${frame}`
  let sprite = cache.get(key)
  if (!sprite) {
    sprite = render(VARIANTS[variantIndex % VARIANTS.length], facing, frame)
    cache.set(key, sprite)
  }
  return sprite
}

export function variantIndexOf(role: string): number {
  const index = VARIANTS.findIndex(v => v.role === role)
  return index === -1 ? 0 : index
}

function render(v: CharacterVariant, facing: Facing, frame: SpriteFrame): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = SPRITE_W
  canvas.height = SPRITE_H
  const ctx = canvas.getContext('2d')!
  if (facing === 'left') { ctx.translate(SPRITE_W, 0); ctx.scale(-1, 1) }
  draw(ctx, v, facing === 'left' ? 'right' : facing, frame)
  return canvas
}

type Fc = Exclude<Facing, 'left'>
type P = (x: number, y: number, w: number, h: number, color: string) => void

function draw(ctx: CanvasRenderingContext2D, v: CharacterVariant, facing: Fc, frame: SpriteFrame) {
  const p: P = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h) }
  const c = COLORS[v.kind]
  const walking = frame === 'walk1' || frame === 'walk2'
  const bob = frame === 'walk2' || frame === 'talk2' ? 1 : 0
  const step = frame === 'walk1' ? 1 : 0
  ctx.save(); ctx.translate(0, bob)

  // 자석식 부츠와 둥근 업무용 본체.
  p(3, 21 + (walking && step ? 1 : 0), 4, 3 - (walking && step ? 1 : 0), c.dark)
  p(9, 21 + (walking && !step ? 1 : 0), 4, 3 - (walking && !step ? 1 : 0), c.dark)
  p(3, 13, 10, 8, c.shell); p(3, 13, 1, 8, c.dark)
  p(4, 20, 8, 1, c.dark)

  // 기계 팔: 타이핑, 발언, 보행 상태별로 움직인다.
  if (frame === 'type1' || frame === 'type2') {
    const tap = frame === 'type2' ? 1 : 0
    p(1, 15, 2, 3, c.dark); p(13, 15, 2, 3, c.shell)
    p(3, 17 + tap, 3, 1, c.shell); p(10, 17 - tap, 3, 1, c.shell)
  } else if (frame === 'talk1' || frame === 'talk2') {
    p(1, 15, 2, 3, c.dark); p(13, 11, 2, 4, c.shell)
    if (frame === 'talk2') p(14, 10, 1, 1, c.glow)
  } else {
    const swing = walking ? (step ? 1 : -1) : 0
    p(1, 15 + swing, 2, 4, c.dark); p(13, 15 - swing, 2, 4, c.shell)
  }

  // 머리는 동물형 실루엣이 아닌 사각 헬멧과 유리 바이저로 구성한다.
  p(4, 1, 8, 1, c.shell); p(3, 2, 10, 10, c.shell)
  p(2, 4, 12, 6, c.shell); p(2, 4, 1, 6, c.dark)
  p(4, 4, 8, 5, INK); p(5, 5, 6, 3, c.screen)
  p(5, 5, 6, 1, c.glow)
  p(4, 11, 8, 2, c.dark)
  p(1, 5, 1, 4, c.dark); p(14, 5, 1, 4, c.dark)
  p(0, 6, 1, 2, c.glow); p(15, 6, 1, 2, c.glow)

  if (facing !== 'up') drawFace(p, facing, frame, c)
  drawBadge(p, v.badge, c)
  ctx.restore()
}

function drawFace(p: P, facing: Fc, frame: SpriteFrame, c: Palette) {
  if (facing === 'down') {
    p(6, 6, 1, 1, INK); p(9, 6, 1, 1, INK)
    p(7, 8, 2, frame === 'talk2' ? 1 : 0, c.dark)
  } else {
    p(9, 6, 1, 1, INK)
    p(9, 8, frame === 'talk2' ? 1 : 0, 1, c.dark)
  }
}

function drawBadge(p: P, badge: CharacterVariant['badge'], c: Palette) {
  p(6, 15, 4, 4, INK); p(7, 16, 2, 2, c.screen)
  if (badge === 'bar') { p(7, 17, 1, 1, c.glow); p(8, 16, 1, 2, c.glow) }
  if (badge === 'dot') p(7, 16, 2, 2, c.glow)
  if (badge === 'arrow') { p(7, 17, 1, 1, c.glow); p(8, 16, 1, 2, c.glow); p(9, 16, 1, 1, c.glow) }
  if (badge === 'wave') { p(7, 17, 1, 1, c.glow); p(8, 16, 1, 1, c.glow); p(9, 17, 1, 1, c.glow) }
}
