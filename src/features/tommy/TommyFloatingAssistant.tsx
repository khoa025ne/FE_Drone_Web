import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useReducedMotion } from 'motion/react'
import { ArrowUpRight, Compass, Maximize2, Minus, Send, Square, X } from 'lucide-react'
import { TextShimmer } from '@/components/arc/text-shimmer/text-shimmer'
import { ToggleGroup, ToggleGroupItem } from '@/components/arc/toggle-group/toggle-group'
import { WaveText } from '@/components/arc/wave-text/wave-text'
import { useTommyStore } from './tommyStore'
import { TommyAvatar } from './TommyAvatar'
import { TommyLiveAuthBar } from './TommyLiveAuthBar'
import { TommyMarkdown } from './TommyMarkdown'
import type { TommyMessage, TommyMode, TommyNavigationAction } from './types'

export function TommyFloatingAssistant() {
  const navigate = useNavigate()
  const reduced = useReducedMotion() ?? false

  const viewMode = useTommyStore((s) => s.viewMode)
  const setViewMode = useTommyStore((s) => s.setViewMode)
  const mode = useTommyStore((s) => s.mode)
  const setMode = useTommyStore((s) => s.setMode)
  const messages = useTommyStore((s) => s.messages)
  const draftText = useTommyStore((s) => s.draftText)
  const setDraftText = useTommyStore((s) => s.setDraftText)
  const executionPhase = useTommyStore((s) => s.executionPhase)
  const sendMessage = useTommyStore((s) => s.sendMessage)
  const cancelExecution = useTommyStore((s) => s.cancelExecution)
  const executeNavigationAction = useTommyStore((s) => s.executeNavigationAction)
  const appContext = useTommyStore((s) => s.appContext)

  const panelRef = useRef<HTMLElement | null>(null)
  const launcherRef = useRef<HTMLButtonElement | null>(null)
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const animRef = useRef<Animation | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)
  const [contentVisible, setContentVisible] = useState(true)
  const [isComposing, setIsComposing] = useState(false)

  const isRunning =
    executionPhase === 'understanding' ||
    executionPhase === 'planning' ||
    executionPhase === 'executing' ||
    executionPhase === 'synthesizing'

  // Auto-scroll to latest message
  useEffect(() => {
    if (viewMode === 'floating') {
      endRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'end' })
    }
  }, [messages.length, viewMode, isRunning, reduced])

  // Escape closes floating panel and returns focus to launcher (only when focus is inside panel or body)
  useEffect(() => {
    if (viewMode !== 'floating') return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const active = document.activeElement
      const insidePanel = panelRef.current && active && panelRef.current.contains(active)
      const isTypingElsewhere =
        !insidePanel &&
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      if (isTypingElsewhere) return
      e.preventDefault()
      transitionTo('minimized', true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [viewMode])

  // Empty shell overlay animation via getBoundingClientRect (translate + scale only, no layoutId!)
  const runShellMorph = useCallback(
    (fromRect: DOMRect | null, toMode: 'floating' | 'minimized') => {
      if (reduced || !fromRect || !overlayRef.current) return
      animRef.current?.cancel()
      const overlay = overlayRef.current

      requestAnimationFrame(() => {
        const targetEl = toMode === 'floating' ? panelRef.current : launcherRef.current
        const toRect = targetEl?.getBoundingClientRect()
        if (!toRect || toRect.width === 0 || toRect.height === 0) {
          setContentVisible(true)
          return
        }

        const scaleX = fromRect.width / toRect.width
        const scaleY = fromRect.height / toRect.height
        const dx = fromRect.left - toRect.left
        const dy = fromRect.top - toRect.top

        overlay.style.display = 'block'
        overlay.style.left = `${toRect.left}px`
        overlay.style.top = `${toRect.top}px`
        overlay.style.width = `${toRect.width}px`
        overlay.style.height = `${toRect.height}px`
        overlay.style.transformOrigin = 'top left'
        overlay.style.borderRadius = toMode === 'floating' ? '16px' : '9999px'

        const duration = toMode === 'floating' ? 260 : 230
        setContentVisible(false)

        const anim = overlay.animate(
          [
            { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scaleX}, ${scaleY})`, opacity: 0.92 },
            { transform: 'translate3d(0, 0, 0) scale(1, 1)', opacity: 0 },
          ],
          {
            duration,
            easing: 'cubic-bezier(.22,.85,.32,1)',
            fill: 'forwards',
          },
        )
        animRef.current = anim
        window.setTimeout(() => setContentVisible(true), 100)
        anim.onfinish = () => {
          overlay.style.display = 'none'
          setContentVisible(true)
        }
        anim.oncancel = () => {
          overlay.style.display = 'none'
          setContentVisible(true)
        }
      })
    },
    [reduced],
  )

  const transitionTo = useCallback(
    (nextMode: 'floating' | 'minimized', returnFocusToLauncher = false) => {
      const fromEl = viewMode === 'floating' ? panelRef.current : launcherRef.current
      const fromRect = fromEl?.getBoundingClientRect() ?? null
      setViewMode(nextMode)
      runShellMorph(fromRect, nextMode)
      if (nextMode === 'minimized' && returnFocusToLauncher) {
        requestAnimationFrame(() => launcherRef.current?.focus())
      }
    },
    [viewMode, setViewMode, runShellMorph],
  )

  const handleExpandFullPage = () => {
    const target = appContext?.basePath === '/sup' ? '/sup/tommy' : '/pm/tommy'
    setViewMode('full')
    navigate(target)
  }

  const handleClickAction = (act: TommyNavigationAction) => {
    executeNavigationAction(act, (path) => navigate(path))
  }

  const handleSubmit = () => {
    const text = draftText.trim()
    if (!text || isRunning) return
    void sendMessage(text)
  }

  const renderMessageBody = (msg: TommyMessage) => {
    if (msg.role === 'user') {
      return <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.text}</p>
    }
    if (msg.parts && msg.parts.length > 0) {
      const actionMap = new Map((msg.navigationActions ?? []).map((a) => [a.actionId, a]))
      return (
        <p className="text-sm leading-relaxed text-[var(--foreground)]">
          {msg.parts.map((part, idx) => {
            if (part.type === 'action_link') {
              const act = actionMap.get(part.actionId)
              if (act && act.authorized) {
                return (
                  <button
                    key={`${part.actionId}-${idx}`}
                    type="button"
                    aria-label={part.ariaLabel || `Mở ${part.label}`}
                    onClick={() => handleClickAction(act)}
                    className="inline font-semibold text-[var(--accent-ink)] underline decoration-[var(--accent)] underline-offset-2 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
                  >
                    {part.label}
                  </button>
                )
              }
              return <strong key={idx}>{part.label}</strong>
            }
            return <React.Fragment key={idx}>{part.text}</React.Fragment>
          })}
        </p>
      )
    }
    return <TommyMarkdown content={msg.text} />
  }

  const panelStyle = useMemo(
    () => ({
      transition: reduced ? 'none' : 'opacity 100ms ease',
      opacity: contentVisible ? 1 : 0.85,
    }),
    [reduced, contentVisible],
  )

  return (
    <>
      {/* Empty shell morph overlay (pointer-events none, aria-hidden, zero text/avatar scaling) */}
      <div
        ref={overlayRef}
        aria-hidden="true"
        style={{ display: 'none' }}
        className="pointer-events-none fixed z-50 border border-[var(--border)] bg-[var(--surface-raised)] shadow-2xl"
      />

      <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end sm:bottom-5 sm:right-5 pb-[env(safe-area-inset-bottom)]">
        {viewMode === 'floating' ? (
          <section
            ref={panelRef}
            aria-label="Trợ lý nổi Tommy AI"
            className="flex h-[min(600px,calc(100dvh-2rem))] w-[min(400px,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] shadow-2xl"
          >
            {/* Header */}
            <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <TommyAvatar size="header" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[var(--foreground)]">Tommy</span>
                    {isRunning && (
                      <WaveText text="Đang xử lý" className="text-[11px] font-semibold text-[var(--accent)]" />
                    )}
                  </div>
                  <div className="flex items-center gap-1 truncate text-[11px] text-[var(--text-muted)]">
                    <Compass className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                    <span className="truncate">{appContext?.pageTitle || 'RoadGuard'}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleExpandFullPage}
                  title="Mở toàn màn hình Tommy"
                  aria-label="Mở toàn màn hình Tommy"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => transitionTo('minimized', true)}
                  title="Thu nhỏ"
                  aria-label="Thu nhỏ Tommy"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => transitionTo('minimized', true)}
                  title="Đóng cửa sổ nổi"
                  aria-label="Đóng cửa sổ nổi"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            {/* Mode switcher + Standalone-only AuthBar (null in integrated web) */}
            <div className="shrink-0 space-y-2 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/55 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <ToggleGroup
                  type="single"
                  size="sm"
                  label="Chế độ trợ lý nổi"
                  value={mode}
                  onValueChange={(val) => {
                    if (val === 'ASSISTANT' || val === 'GUIDE') setMode(val as TommyMode)
                  }}
                >
                  <ToggleGroupItem value="ASSISTANT">Trợ lý</ToggleGroupItem>
                  <ToggleGroupItem value="GUIDE">Hướng dẫn</ToggleGroupItem>
                </ToggleGroup>
                {isRunning && (
                  <TextShimmer active className="text-[11px] text-[var(--text-secondary)]">
                    Đang phân tích…
                  </TextShimmer>
                )}
              </div>
              <TommyLiveAuthBar compact />
            </div>

            {/* Unified Chat Surface (supports inline clickable links & action cards) */}
            <div
              style={panelStyle}
              role="log"
              aria-live="polite"
              aria-label="Hội thoại Tommy AI"
              className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-3 space-y-3"
            >
              {messages.length === 0 ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Tommy đang theo dõi ngữ cảnh trang <strong className="text-[var(--foreground)]">{appContext?.pageTitle || 'RoadGuard'}</strong>. Sếp có thể hỏi số liệu hoặc yêu cầu mở nhanh trang chức năng.
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user'
                  return (
                    <div key={msg.id} className={`flex gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
                      {!isUser && <TommyAvatar size="message" className="mt-0.5" />}
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${
                          isUser
                            ? 'bg-[var(--surface-muted)] text-[var(--foreground)] border border-[var(--border)]'
                            : msg.status === 'failed'
                              ? 'border border-rose-500/35 bg-rose-500/10 text-[var(--foreground)]'
                              : 'border border-[var(--border)] bg-[var(--surface-subtle)]/80 text-[var(--foreground)]'
                        }`}
                      >
                        {renderMessageBody(msg)}
                        {msg.navigationActions && msg.navigationActions.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                            {msg.navigationActions
                              .filter((a) => a.authorized)
                              .map((act) => (
                                <button
                                  key={act.actionId || act.id}
                                  type="button"
                                  onClick={() => handleClickAction(act)}
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-ink)] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                                >
                                  <span>{act.label}</span>
                                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Pinned Composer (IME-safe Enter / Shift+Enter, shared draftText) */}
            <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-raised)] p-2.5">
              <div className="flex items-end gap-2">
                <textarea
                  rows={1}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onCompositionStart={() => setIsComposing(true)}
                  onCompositionEnd={() => setIsComposing(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !isComposing && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      handleSubmit()
                    }
                  }}
                  placeholder="Hỏi Tommy hoặc yêu cầu mở trang…"
                  aria-label="Nhập câu hỏi cho Tommy"
                  className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
                {isRunning ? (
                  <button
                    type="button"
                    onClick={cancelExecution}
                    aria-label="Dừng xử lý"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    <Square className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!draftText.trim()}
                    aria-label="Gửi tin nhắn"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl [background:var(--cta-bg)] hover:[background:var(--cta-hover-bg)] text-[var(--cta-fg)] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : (
          <button
            ref={launcherRef}
            type="button"
            onClick={() => transitionTo('floating')}
            aria-label="Mở trợ lý nổi Tommy AI"
            className="group relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-[var(--accent-border)] bg-[var(--surface-raised)] shadow-xl hover:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
          >
            <TommyAvatar size="launcher" />
            {isRunning && (
              <span
                className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface-raised)]"
                aria-label="Tommy đang xử lý"
              />
            )}
          </button>
        )}
      </div>
    </>
  )
}
