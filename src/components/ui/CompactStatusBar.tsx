import React from 'react'
import { Search, AlertCircle } from 'lucide-react'

export type CompactStatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent'

export interface CompactStatusItem<T extends string = string> {
  key: T
  label: string
  count?: number | string
  tone?: CompactStatusTone
  /** Optional explicit dot class override */
  dotClassName?: string
  /** Optional tooltip / native title for supplementary detail */
  title?: string
  disabled?: boolean
  testId?: string
}

export interface CompactStatusSearchProps {
  value: string
  onChange: (value: string) => void
  placeholder: string
  ariaLabel?: string
  className?: string
}

export interface CompactStatusBarProps<T extends string = string> {
  items: CompactStatusItem<T>[]
  activeKey?: T
  onSelect?: (key: T) => void
  /** Render non-interactive read-only status pills (no button semantics or active highlight) */
  readOnly?: boolean
  /** Optional compact inline caption before pills */
  label?: string
  /** Optional integrated search input on the right cluster */
  search?: CompactStatusSearchProps
  /** Optional right-aligned controls (dropdown filters, view switcher, actions) */
  rightSlot?: React.ReactNode
  /** Optional inline supplementary content (e.g. sub-breakdown badges) placed cleanly alongside pills */
  extraSlot?: React.ReactNode
  /** Render without outer rg-holo-card shell */
  bare?: boolean
  loading?: boolean
  skeletonCount?: number
  error?: string | null
  emptyMessage?: string
  ariaLabel?: string
  className?: string
  testId?: string
}

const TONE_DOT_CLASS: Record<CompactStatusTone, string> = {
  neutral: 'bg-[var(--text-muted)]',
  success: 'bg-[var(--success)]',
  warning: 'bg-[var(--warning)]',
  danger: 'bg-[var(--danger)]',
  info: 'bg-[var(--info)]',
  accent: 'bg-[var(--accent-ink)]',
}

export function CompactStatusBar<T extends string = string>({
  items,
  activeKey,
  onSelect,
  readOnly = false,
  label,
  search,
  rightSlot,
  extraSlot,
  bare = false,
  loading = false,
  skeletonCount = 4,
  error = null,
  emptyMessage,
  ariaLabel = 'Bộ lọc trạng thái',
  className = '',
  testId,
}: CompactStatusBarProps<T>) {
  const isInteractive = !readOnly && typeof onSelect === 'function'
  const hasRightCluster = Boolean(search || rightSlot)

  const shellClass = bare
    ? `flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 min-w-0 ${className}`
    : `rg-holo-card p-3 sm:p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:gap-3 min-w-0 ${className}`

  return (
    <div className={shellClass} data-testid={testId}>
      <div
        className="flex flex-wrap items-center gap-1.5 min-w-0"
        role="group"
        aria-label={ariaLabel}
      >
        {label && (
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-muted)] mr-1 whitespace-nowrap shrink-0">
            {label}
          </span>
        )}

        {loading ? (
          Array.from({ length: skeletonCount }).map((_, idx) => (
            <span
              key={`skeleton-${idx}`}
              aria-hidden="true"
              className="h-9 w-24 rounded-xl bg-[var(--rg-surface-subtle)] border border-[var(--rg-border)] motion-safe:animate-pulse shrink-0"
            />
          ))
        ) : error ? (
          <div role="status" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--danger)] bg-[var(--danger-subtle)] border border-[var(--danger-border)]">
            <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        ) : items.length === 0 && emptyMessage ? (
          <span className="text-xs text-[var(--rg-text-muted)] px-1 py-1">{emptyMessage}</span>
        ) : (
          items.map((item) => {
            const active = isInteractive && activeKey === item.key
            const dotClass = item.tone ? TONE_DOT_CLASS[item.tone] : item.dotClassName

            const pillContent = (
              <>
                {dotClass && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${active ? 'bg-current' : dotClass}`}
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0 break-words">{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold tabular-nums leading-none shrink-0 ${
                      active
                        ? 'bg-[var(--surface-raised)] text-[var(--accent-ink)]'
                        : 'bg-[var(--rg-surface)] text-[var(--rg-text-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </>
            )

            if (!isInteractive) {
              return (
                <div
                  key={item.key}
                  title={item.title}
                  data-testid={item.testId}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 max-w-full border bg-[var(--rg-surface-subtle)] text-[var(--rg-text-secondary)] border-[var(--rg-border)] min-h-9"
                >
                  {pillContent}
                </div>
              )
            }

            return (
              <button
                key={item.key}
                type="button"
                disabled={item.disabled}
                aria-pressed={active}
                title={item.title}
                data-testid={item.testId}
                onClick={() => onSelect(item.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 max-w-full transition cursor-pointer border min-h-9 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-ink)] ${
                  active
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent-ink)] border-[var(--accent-border)]'
                    : 'bg-[var(--rg-surface-subtle)] hover:bg-[var(--rg-brand-soft)] text-[var(--rg-text-secondary)] border-[var(--rg-border)]'
                }`}
              >
                {pillContent}
              </button>
            )
          })
        )}

        {extraSlot && <div className="flex flex-wrap items-center gap-1.5 min-w-0">{extraSlot}</div>}
      </div>

      {hasRightCluster && (
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 xl:max-w-lg justify-end min-w-0">
          {search && (
            <div className={`relative flex-1 min-w-0 sm:min-w-40 ${search.className ?? ''}`}>
              <Search
                className="w-4 h-4 text-[var(--rg-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                placeholder={search.placeholder}
                aria-label={search.ariaLabel ?? search.placeholder}
                className="w-full pl-9 pr-3 py-1.5 min-h-[34px] bg-[var(--rg-surface)] text-[var(--rg-text)] placeholder-[var(--rg-text-muted)] text-xs rounded-xl border border-[var(--rg-border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-border)] focus:border-[var(--accent-ink)] transition"
              />
            </div>
          )}
          {rightSlot && <div className="flex flex-wrap items-center gap-2 min-w-0">{rightSlot}</div>}
        </div>
      )}
    </div>
  )
}
