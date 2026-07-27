import { useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { phaseInfo } from './palette'
import { getSprite, variantIndexOf } from './sprites'
import { stripMarkdown } from './text'
import type { DebateEvent } from './types'

interface Props {
  events: DebateEvent[]
  selected: string | null
  onHover: (name: string | null) => void
  onSelectAgent: (name: string | null) => void
}

const PHASE_FILTERS = ['all', 'analysis', 'research_debate', 'research_decision', 'trade_plan', 'risk_debate', 'final_decision'] as const

function avatarUrl(role: string): string {
  return getSprite(variantIndexOf(role), 'down', 'idle').toDataURL()
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
}

export function ChatLog({ events, selected, onHover, onSelectAgent }: Props) {
  const [phaseFilter, setPhaseFilter] = useState<string>('all')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [pinned, setPinned] = useState(true)   // 바닥 고정 스크롤
  const [unseen, setUnseen] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)

  const avatars = useMemo(() => {
    const map = new Map<string, string>()
    for (const event of events) {
      if (event.agent && !map.has(event.agent)) map.set(event.agent, avatarUrl(event.agent))
    }
    return map
  }, [events])

  const visible = useMemo(() => events.filter(event => {
    if (phaseFilter !== 'all' && event.phase !== phaseFilter) return false
    if (selected && event.agent && event.agent !== selected) return false
    return true
  }), [events, phaseFilter, selected])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (pinned) {
      el.scrollTop = el.scrollHeight
      setUnseen(0)
    } else {
      setUnseen(n => n + 1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible.length])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24
    setPinned(atBottom)
    if (atBottom) setUnseen(0)
  }

  const toggleExpand = (id: string) => {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  return (
    <section className="chatlog">
      <header className="chatlog-head">
        <h2>투자위원회 대화록</h2>
        <div className="chatlog-filters">
          {PHASE_FILTERS.map(phase => (
            <button
              key={phase}
              className={phaseFilter === phase ? 'chip active' : 'chip'}
              style={phase !== 'all' ? { ['--chip' as string]: phaseInfo(phase).color } : undefined}
              onClick={() => setPhaseFilter(phase)}
            >
              {phase === 'all' ? '전체' : phaseInfo(phase).label}
            </button>
          ))}
          {selected && (
            <button className="chip agent-chip active" onClick={() => onSelectAgent(null)}>
              {selected} ✕
            </button>
          )}
        </div>
      </header>

      <div className="chatlog-scroll" ref={scrollRef} onScroll={onScroll}>
        {visible.length === 0 && (
          <p className="chatlog-empty">
            {events.length === 0
              ? '투자위원회를 소집하면 이곳에 실시간 대화가 기록됩니다.'
              : '필터에 해당하는 발언이 없습니다.'}
          </p>
        )}
        {visible.map(event => {
          const info = phaseInfo(event.phase)
          const isSystem = !event.agent
          const long = event.content.length > 180
          const isOpen = expanded.has(event.id)
          return (
            <article
              key={event.id}
              className={isSystem ? 'msg system' : event.agent === selected ? 'msg focused' : 'msg'}
              onMouseEnter={() => event.agent && onHover(event.agent)}
              onMouseLeave={() => onHover(null)}
            >
              {!isSystem && (
                <img
                  className="avatar"
                  src={avatars.get(event.agent!) ?? avatarUrl(event.agent!)}
                  alt={event.agent!}
                  onClick={() => onSelectAgent(event.agent)}
                />
              )}
              <div className="msg-body">
                <div className="msg-meta">
                  {!isSystem && <b onClick={() => onSelectAgent(event.agent)}>{event.agent}</b>}
                  <span className="phase-chip" style={{ ['--chip' as string]: info.color }}>{info.label}</span>
                  {typeof event.metadata.model === 'string' && <span className="model-tag">{event.metadata.model}</span>}
                  <time>{timeOf(event.created_at)}</time>
                </div>
                {long && !isOpen ? (
                  <p className="clamped">{stripMarkdown(event.content)}</p>
                ) : (
                  <div className="md">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{event.content}</ReactMarkdown>
                  </div>
                )}
                {long && (
                  <button className="expand" onClick={() => toggleExpand(event.id)}>
                    {isOpen ? '접기 ▲' : '전체 보기 ▼'}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {!pinned && unseen > 0 && (
        <button
          className="jump-latest"
          onClick={() => {
            const el = scrollRef.current
            if (el) el.scrollTop = el.scrollHeight
            setPinned(true); setUnseen(0)
          }}
        >
          새 발언 {unseen}건 ↓
        </button>
      )}
    </section>
  )
}
