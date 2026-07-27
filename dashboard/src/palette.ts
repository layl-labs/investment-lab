// 공용 제한 팔레트 + 색 유틸. 모든 픽셀 아트는 여기 램프에서 파생한다.

export function shade(hex: string, amount: number): string {
  // amount > 0 밝게, < 0 어둡게 (선형 RGB 이동)
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.max(0, Math.min(255, v + amount))
  const r = ch(n >> 16), g = ch((n >> 8) & 255), b = ch(n & 255)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

export const PAL = {
  // 한국 증시 컨벤션 (토스 톤)
  up: '#f04452',
  upDim: '#b23640',
  down: '#3182f6',
  downDim: '#2a63b8',
  flat: '#8b95a1',

  // LED 전광판 (밝은 오피스 속 대비 포인트로 어둡게 유지)
  ledBg: '#0d0f14',
  ledFrame: '#2a2f3a',
  ledAmber: '#ffc06a',
  ledGreen: '#84e08c',

  // 오피스 기본 — 밝은 낮 사무실
  carpetA: '#e3e7ed',
  carpetB: '#dce1e8',
  carpetLine: '#d2d8e0',
  wallLow: '#c4cbd6',
  wallTop: '#ced5df',
  baseboard: '#a9b2c0',
  glassFrame: '#9aa5b6',
  glassTint: '#c2e2ec',
  woodDark: '#8a6a43',
  wood: '#b08a58',
  woodLight: '#d1ab78',
  metal: '#9aa4b2',
  metalDark: '#6b7585',
  screenDark: '#10151c',
  screenGlow: '#8fe0d6',
  screenBlue: '#8cc0f0',
  paper: '#fbf8f0',

  // 피부/머리 램프
  skin: ['#f2c9a1', '#e3b088', '#d9a06e'],
  skinShadow: ['#d9a878', '#c69065', '#b8824e'],
  hairBlack: '#2b2622',
  hairBrown: '#5a4130',
  hairDarkBrown: '#3d2f24',
  hairGray: '#8d8d93',

  blush: '#eda3a0',
  eye: '#1f1d1b',
  mouth: '#a05348',
} as const

// 페이즈별 색 (대화 로그 칩, 진행 바, 말풍선 테두리 공용)
export const PHASE_COLORS: Record<string, { label: string; color: string }> = {
  system: { label: '시스템', color: '#8b95a1' },
  data: { label: '데이터', color: '#0fa3a3' },
  analysis: { label: '분석', color: '#3182f6' },
  research_debate: { label: '리서치 토론', color: '#f5a623' },
  research_decision: { label: '리서치 결정', color: '#f0703c' },
  trade_plan: { label: '매매 계획', color: '#8b5cf6' },
  risk_debate: { label: '리스크 심의', color: '#e0565e' },
  final_decision: { label: '최종 결정', color: '#f04452' },
}

export function phaseInfo(phase: string) {
  return PHASE_COLORS[phase] ?? { label: phase, color: '#8b95a1' }
}
