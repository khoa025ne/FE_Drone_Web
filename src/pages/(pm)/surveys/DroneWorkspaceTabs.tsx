import React from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Calendar, PlaneTakeoff, Sparkles } from 'lucide-react'

export type DroneWorkspaceTab = 'records' | 'missions' | 'ai-results'

export const DroneWorkspaceTabs: React.FC<{ active: DroneWorkspaceTab }> = ({ active }) => {
  const [params] = useSearchParams()
  const projectId = params.get('projectId') ?? params.get('project') ?? ''

  const buildUrl = (tab: DroneWorkspaceTab) => {
    const next = new URLSearchParams()
    next.set('flightSource', tab)
    if (projectId) next.set('projectId', projectId)
    return `/pm/surveys?${next.toString()}`
  }

  const tabs: Array<{ id: DroneWorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'records', label: 'Lịch bay', icon: Calendar },
    { id: 'missions', label: 'Quản lý đợt bay', icon: PlaneTakeoff },
    { id: 'ai-results', label: 'Kết quả AI phát hiện', icon: Sparkles },
  ]

  return (
    <nav
      aria-label="Không gian khảo sát Drone"
      className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1"
    >
      {tabs.map(({ id, label, icon: Icon }) => {
        const isActive = active === id
        return (
          <Link
            key={id}
            to={buildUrl(id)}
            aria-current={isActive ? 'page' : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isActive
                ? '[background:var(--cta-bg)] text-[var(--cta-fg)] shadow-2xs'
                : 'text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--foreground)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
