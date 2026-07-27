// 에이전트 동선: 페이즈에 따라 자리·회의석·발표 위치로 이동한다.

import { DESK, GEO } from './background'
import { variantIndexOf } from './sprites'
import type { AgentFacing, DebateEvent, OfficeAgent } from './types'

export { WORLD } from './background'

// 회의석 배정 (토론 참가자 → GEO.meetingSeats 인덱스)
const MEETING_SEAT: Record<string, number> = {
  '강세 연구원': 0,
  '중립 리스크': 1,
  '트레이더': 2,
  '약세 연구원': 3,
  '보수적 리스크': 4,
  '공격적 리스크': 5,
  '리서치 매니저': 6,
  '포트폴리오 매니저': 7,
}
const MEETING_PHASES = new Set(['research_debate', 'research_decision', 'risk_debate', 'trade_plan'])

function standingSpot(role: string): { x: number; y: number } {
  const desk = GEO.desks[role]
  // 발 위치가 책상 하단보다 충분히 아래여야 "책상 앞에 앉은" 실루엣이 된다
  return { x: desk.x + DESK.w / 2, y: desk.y + DESK.h + 34 }
}

export function createAgents(): OfficeAgent[] {
  return Object.keys(GEO.desks).map(role => {
    const standAt = standingSpot(role)
    return {
      name: role,
      role,
      variant: variantIndexOf(role),
      standAt,
      position: { ...standAt },
      target: { ...standAt },
      targetFacing: 'up' as AgentFacing,
      facing: 'up' as AgentFacing,
      state: 'work' as const,
      message: '',
      messageAt: 0,
      phase: '',
    }
  })
}

function seatOf(name: string): { x: number; y: number; facing: AgentFacing } | null {
  const index = MEETING_SEAT[name]
  if (index === undefined) return null
  const seat = GEO.meetingSeats[index]
  return { x: seat.x, y: seat.y, facing: seat.facing }
}

export function applyEvent(agents: OfficeAgent[], event: DebateEvent): OfficeAgent[] {
  const now = Date.now()

  if (event.type === 'run.started') {
    return agents.map(agent => ({
      ...agent,
      target: { ...agent.standAt }, targetFacing: 'up' as AgentFacing,
      state: 'work' as const, message: '', phase: event.phase,
    }))
  }
  if (event.type === 'run.finished' || event.type === 'error') {
    return agents.map(agent => {
      // 최종 의견을 발표 중인 사람은 스크린 앞에 남겨 연출을 유지한다
      if (agent.state === 'talk' && agent.phase === 'final_decision') return agent
      return {
        ...agent,
        target: { ...agent.standAt }, targetFacing: 'up' as AgentFacing,
        state: 'work' as const,
      }
    })
  }

  return agents.map(agent => {
    if (agent.name !== event.agent) {
      // 발언이 끝난 사람은 그 자리에서 업무/경청으로 전환
      if (agent.state === 'talk') {
        const listening = MEETING_PHASES.has(event.phase) && MEETING_SEAT[agent.name] !== undefined
        return { ...agent, state: listening ? 'meet' as const : 'work' as const }
      }
      return agent
    }

    // 발언자 위치 결정
    if (event.phase === 'final_decision') {
      // PM은 대형 스크린 앞에서 발표
      return {
        ...agent,
        target: { ...GEO.podium }, targetFacing: 'down' as AgentFacing,
        state: 'talk' as const, message: event.content, messageAt: now, phase: event.phase,
      }
    }
    const seat = MEETING_PHASES.has(event.phase) ? seatOf(agent.name) : null
    if (seat) {
      return {
        ...agent,
        target: { x: seat.x, y: seat.y }, targetFacing: seat.facing,
        state: 'talk' as const, message: event.content, messageAt: now, phase: event.phase,
      }
    }
    // 자기 자리에서 발언 (카메라 쪽으로 돌아섬)
    return {
      ...agent,
      target: { ...agent.standAt }, targetFacing: 'down' as AgentFacing,
      state: 'talk' as const, message: event.content, messageAt: now, phase: event.phase,
    }
  })
}
