import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronDown,
  Compass,
  FolderKanban,
  MessageSquarePlus,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Square,
  Trash2,
} from 'lucide-react'
import { ActionSwap, type ActionSwapState } from '@/components/arc/action-swap/action-swap'
import { ConfirmMorph } from '@/components/arc/confirm-morph/confirm-morph'
import { EmptyState } from '@/components/arc/empty-state/empty-state'
import { Input } from '@/components/arc/input/input'
import {
  MentionInput,
  type MentionChannel,
  type MentionInputHandle,
  type MentionPerson,
  type MentionValue,
} from '@/components/arc/mention-input/mention-input'
import { Stepper } from '@/components/arc/stepper/stepper'
import { TextShimmer } from '@/components/arc/text-shimmer/text-shimmer'
import { ToggleGroup, ToggleGroupItem } from '@/components/arc/toggle-group/toggle-group'
import { WaveText } from '@/components/arc/wave-text/wave-text'
import { useAuthStore } from '@/store/authStore'
import { useTommyStore } from './tommyStore'
import { TommyAvatar } from './TommyAvatar'
import { TommyLiveAuthBar } from './TommyLiveAuthBar'
import { TommyMarkdown } from './TommyMarkdown'
import { getAuthorizedQuickActions } from './navigationEngine'
import type { TommyMessage, TommyMode, TommyNavigationAction } from './types'

const SHOW_DEV_INSPECTOR =
  import.meta.env.DEV && import.meta.env.VITE_TOMMY_DEV_INSPECTOR === 'true'

const PHASE_COPY: Record<string, string> = {
  understanding: 'Tommy đang phân tích ngữ cảnh và ý định…',
  planning: 'Đang lập kế hoạch truy xuất công cụ nghiệp vụ…',
  executing: 'Đang lấy dữ liệu thật từ hệ thống RoadGuard…',
  synthesizing: 'Đang kiểm chứng số liệu và tổng hợp phản hồi…',
}

export function TommyFullPage() {
  const navigate = useNavigate()
  const mentionRef = useRef<MentionInputHandle>(null)
  const endRef = useRef<HTMLDivElement | null>(null)

  const authStatus = useAuthStore((s) => s.status)
  const mode = useTommyStore((s) => s.mode)
  const setMode = useTommyStore((s) => s.setMode)
  const setViewMode = useTommyStore((s) => s.setViewMode)
  const messages = useTommyStore((s) => s.messages)
  const draftText = useTommyStore((s) => s.draftText)
  const setDraftText = useTommyStore((s) => s.setDraftText)
  const conversations = useTommyStore((s) => s.conversations)
  const activeConversationId = useTommyStore((s) => s.activeConversationId)
  const historyQuery = useTommyStore((s) => s.historyQuery)
  const setHistoryQuery = useTommyStore((s) => s.setHistoryQuery)
  const refreshConversations = useTommyStore((s) => s.refreshConversations)
  const newConversation = useTommyStore((s) => s.newConversation)
  const loadConversation = useTommyStore((s) => s.loadConversation)
  const deleteConversation = useTommyStore((s) => s.deleteConversation)
  const projects = useTommyStore((s) => s.projects)
  const selectedProjectId = useTommyStore((s) => s.selectedProjectId)
  const selectProject = useTommyStore((s) => s.selectProject)
  const executionPhase = useTommyStore((s) => s.executionPhase)
  const executionStepIndex = useTommyStore((s) => s.executionStepIndex)
  const executionSteps = useTommyStore((s) => s.executionSteps)
  const sendMessage = useTommyStore((s) => s.sendMessage)
  const cancelExecution = useTommyStore((s) => s.cancelExecution)
  const executeNavigationAction = useTommyStore((s) => s.executeNavigationAction)
  const appContext = useTommyStore((s) => s.appContext)

  const [railOpen, setRailOpen] = useState(true)
  const [composer, setComposer] = useState<MentionValue>({ text: draftText, mentions: [] })
  const [openCitations, setOpenCitations] = useState<Record<string, boolean>>({})

  // Sync shared draftText when switching back from Floating mode
  useEffect(() => {
    if (draftText !== composer.text) {
      setComposer((prev) => ({ ...prev, text: draftText }))
    }
  }, [draftText])

  const isRunning =
    executionPhase === 'understanding' ||
    executionPhase === 'planning' ||
    executionPhase === 'executing' ||
    executionPhase === 'synthesizing'

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, isRunning])

  const mentionPeople = useMemo<MentionPerson[]>(() => {
    const projectMentions: MentionPerson[] = projects.map((p) => ({
      id: `project:${p.projectId}`,
      name: p.name,
      role: 'Dự án RoadGuard',
    }))
    const routeMentions: MentionPerson[] = (appContext?.availableRoutes ?? []).slice(0, 10).map((r) => ({
      id: `route:${r.path}`,
      name: r.label,
      role: 'Màn hình chức năng',
    }))
    return [...projectMentions, ...routeMentions]
  }, [projects, appContext?.availableRoutes])

  const mentionChannels = useMemo<MentionChannel[]>(
    () => [
      { id: 'summary', name: 'bao-cao-tong-hop', description: 'Tóm tắt chỉ số bảo hành dự án' },
      { id: 'defects', name: 'loi-mat-duong', description: 'Thống kê & danh sách lỗi mặt đường' },
      { id: 'timeline', name: 'nhat-ky-du-an', description: 'Dòng thời gian sự kiện dự án' },
      { id: 'guide', name: 'huong-dan-nghiep-vu', description: 'Quy trình chuẩn RoadGuard' },
    ],
    [],
  )

  const quickActions = useMemo(
    () => getAuthorizedQuickActions(appContext?.userRole ?? null),
    [appContext?.userRole],
  )

  const handleClickAction = (act: TommyNavigationAction) => {
    executeNavigationAction(act, (path) => navigate(path))
  }

  const handleCollapseToFloating = () => {
    const fallback = appContext?.basePath === '/sup' ? '/sup/dashboard' : '/pm/dashboard'
    const lastNonTommy = [...(appContext?.navigationHistory ?? [])]
      .reverse()
      .find((p) => p && !p.endsWith('/tommy'))
    setViewMode('floating')
    navigate(lastNonTommy || fallback)
  }

  const handleComposerChange = (val: MentionValue) => {
    setComposer(val)
    setDraftText(val.text)
  }

  const handleSubmitDraft = async (draft: MentionValue) => {
    const text = draft.text.trim()
    if (!text || isRunning) return
    setComposer({ text: '', mentions: [] })
    setDraftText('')
    mentionRef.current?.clear()
    await sendMessage(text, {
      mentions: draft.mentions.map((m) => ({ kind: m.kind, id: m.id, label: m.label })),
    })
  }

  const actionSwapStates = useMemo<ActionSwapState[]>(
    () => [
      { id: 'send', label: 'Gửi', icon: <Send className="h-3.5 w-3.5" />, tone: 'accent' },
      { id: 'stop', label: 'Dừng', icon: <Square className="h-3.5 w-3.5" />, tone: 'warning' },
    ],
    [],
  )

  const starterPrompts = [
    'Dự án hiện tại có bao nhiêu lỗi mặt đường?',
    'Tóm tắt tiến độ bảo hành và các hạng mục cần ưu tiên hôm nay',
    'Mở trang thiết kế chuyến bay',
    'Xem danh sách đợt bay',
  ]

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

  // Section 2: During auth checking, show quiet loading state without flashing any login form
  if (authStatus === 'checking') {
    return (
      <section className="flex h-[calc(100dvh-6.25rem)] w-full items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)]">
        <div className="flex items-center gap-3 text-sm text-[var(--text-secondary)]">
          <TommyAvatar size="header" />
          <TextShimmer active>Đang đồng bộ phiên làm việc RoadGuard…</TextShimmer>
        </div>
      </section>
    )
  }

  return (
    <section
      className="flex h-[calc(100dvh-6.25rem)] w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] shadow-[var(--shadow-resting)]"
      aria-label="Không gian làm việc Tommy AI"
    >
      {/* Left Conversation History Rail (~264px collapsible) */}
      {railOpen && (
        <aside className="hidden w-[264px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface-subtle)]/75 lg:flex">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-3">
            <div className="flex items-center gap-2">
              <TommyAvatar size="message" />
              <span className="text-sm font-bold text-[var(--foreground)]">Hội thoại</span>
            </div>
            <button
              type="button"
              onClick={newConversation}
              title="Hội thoại mới"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1 text-xs font-semibold text-[var(--foreground)] hover:border-[var(--accent-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Mới</span>
            </button>
          </div>

          <div className="space-y-2.5 border-b border-[var(--border-subtle)] p-3">
            <Input
              label="Tìm hội thoại"
              placeholder="Lọc theo chủ đề…"
              value={historyQuery}
              onChange={(e) => {
                setHistoryQuery(e.target.value)
                void refreshConversations()
              }}
            />

            {projects.length > 0 && (
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Dự án đang làm việc
                </span>
                <select
                  value={selectedProjectId || ''}
                  onChange={(e) => void selectProject(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="" disabled>
                    — Chọn dự án —
                  </option>
                  {projects.map((p) => (
                    <option key={p.projectId} value={p.projectId}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {conversations.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">
                Chưa có lịch sử hội thoại đã lưu.
              </p>
            ) : (
              conversations.map((conv) => {
                const active = conv.conversation_id === activeConversationId
                return (
                  <div
                    key={conv.conversation_id}
                    className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                      active
                        ? 'bg-[var(--accent-subtle)] text-[var(--foreground)] border border-[var(--accent-border)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] border border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void loadConversation(conv.conversation_id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-medium text-[var(--foreground)]">{conv.title}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                        {conv.updated_at?.slice(0, 16).replace('T', ' ')}
                      </div>
                    </button>
                    <div className="shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <ConfirmMorph
                        label=""
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        prompt="Xóa?"
                        confirmLabel="Xóa"
                        cancelLabel="Hủy"
                        doneLabel="Đã xóa"
                        tone="danger"
                        onConfirm={() => deleteConversation(conv.conversation_id)}
                      />
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </aside>
      )}

      {/* Main AI Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setRailOpen((v) => !v)}
              aria-label={railOpen ? 'Thu gọn thanh lịch sử' : 'Mở thanh lịch sử'}
              className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
            >
              {railOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
            <TommyAvatar size="header" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-[var(--foreground)]">Tommy</h1>
                {selectedProjectId && (
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    <FolderKanban className="h-3 w-3 text-[var(--accent)]" />
                    <span className="max-w-[200px] truncate">
                      {projects.find((p) => p.projectId === selectedProjectId)?.name || 'Dự án đang chọn'}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              size="sm"
              label="Chế độ Tommy"
              value={mode}
              onValueChange={(val) => {
                if (val === 'ASSISTANT' || val === 'GUIDE') setMode(val as TommyMode)
              }}
            >
              <ToggleGroupItem value="ASSISTANT">Trợ lý công việc</ToggleGroupItem>
              <ToggleGroupItem value="GUIDE">Hướng dẫn</ToggleGroupItem>
            </ToggleGroup>

            <button
              type="button"
              onClick={handleCollapseToFloating}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:border-[var(--accent-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
              title="Thu gọn sang cửa sổ trợ lý nổi"
            >
              <Minimize2 className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="hidden sm:inline">Cửa sổ nổi</span>
            </button>
          </div>
        </header>

        {/* Standalone-only AuthBar (renders null in integrated RoadGuard web) */}
        <TommyLiveAuthBar />

        {/* Message Thread (max-w-[760px] per Section 4) */}
        <div
          role="log"
          aria-live="polite"
          aria-label="Nội dung hội thoại Tommy"
          className="flex-1 overflow-y-auto overscroll-y-contain px-4 py-5 sm:px-6"
        >
          <div className="mx-auto max-w-[760px] space-y-5">
            {messages.length === 0 ? (
              <div className="space-y-6 py-4">
                <EmptyState
                  icon={<TommyAvatar size="launcher" />}
                  title="Trợ lý điều hành Hoàng Hải"
                  description="Hỏi tiến độ dự án, rà soát lỗi mặt đường, lập báo cáo ngắn hoặc yêu cầu mở đúng trang chức năng theo quyền của bạn."
                />

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSubmitDraft({ text: prompt, mentions: [] })}
                      className="group flex min-h-[44px] items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-3.5 text-left text-xs font-medium text-[var(--foreground)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                    >
                      <span className="leading-relaxed">{prompt}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors" />
                    </button>
                  ))}
                </div>

                {quickActions.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                      <Compass className="h-3.5 w-3.5" />
                      <span>Mở nhanh theo quyền của bạn</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {quickActions.slice(0, 6).map((act) => (
                        <button
                          key={act.actionId || act.id}
                          type="button"
                          onClick={() => handleClickAction(act)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors"
                        >
                          <span>{act.label}</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user'
                const citesOpen = Boolean(openCitations[msg.id])
                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && <TommyAvatar size="message" className="mt-0.5" />}
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                        isUser
                          ? 'border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--foreground)]'
                          : msg.status === 'failed'
                            ? 'border border-rose-500/35 bg-rose-500/10 text-[var(--foreground)]'
                            : 'border border-[var(--border)] bg-[var(--surface-subtle)]/80 text-[var(--foreground)]'
                      }`}
                    >
                      {renderMessageBody(msg)}

                      {/* Compact expandable sources (no raw API / latency / origin in staff UI) */}
                      {msg.citations && msg.citations.length > 0 && (
                        <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenCitations((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--foreground)]"
                          >
                            <span>Nguồn dữ liệu ({msg.citations.length})</span>
                            <ChevronDown
                              className={`h-3 w-3 transition-transform ${citesOpen ? 'rotate-180' : ''}`}
                            />
                          </button>
                          {citesOpen && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {msg.citations.map((c, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                                >
                                  {c.title || c.source || `Nguồn ${idx + 1}`}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {msg.navigationActions && msg.navigationActions.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] pt-2">
                          {msg.navigationActions.map((act) => (
                            <button
                              key={act.actionId || act.id}
                              type="button"
                              disabled={!act.authorized}
                              onClick={() => handleClickAction(act)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-ink)] hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                            >
                              <span>{act.label}</span>
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Developer-only inspector (strictly hidden from staff UI per Section 4) */}
                      {SHOW_DEV_INSPECTOR && msg.inspector && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[var(--text-muted)]">
                          {msg.inspector.response_origin && <span>Origin: {msg.inspector.response_origin}</span>}
                          {typeof msg.inspector.total_latency_ms === 'number' && (
                            <span>{Math.round(msg.inspector.total_latency_ms)} ms</span>
                          )}
                          {typeof msg.inspector.be_requests === 'number' && msg.inspector.be_requests > 0 && (
                            <span>BE GET: {msg.inspector.be_requests}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })
            )}

            {/* Live AI Processing Indicator + Real Stepper */}
            {isRunning && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <WaveText text="Tommy đang xử lý" className="text-xs font-semibold text-[var(--accent)]" />
                    <TextShimmer active className="text-xs text-[var(--text-secondary)]">
                      {PHASE_COPY[executionPhase] || 'Đang xử lý yêu cầu…'}
                    </TextShimmer>
                  </div>
                </div>
                <Stepper
                  steps={executionSteps}
                  current={executionStepIndex}
                  orientation="horizontal"
                  details="current"
                  label="Tiến trình thực thi Tommy"
                />
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {/* Pinned Composer */}
        <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-raised)] p-3 sm:px-6 sm:py-3.5">
          <div className="mx-auto flex max-w-[760px] items-end gap-2.5">
            <div className="min-w-0 flex-1">
              <MentionInput
                ref={mentionRef}
                value={composer}
                onChange={handleComposerChange}
                people={mentionPeople}
                channels={mentionChannels}
                submitOnEnter
                onSubmit={(val) => void handleSubmitDraft(val)}
                placeholder="Hỏi Tommy về dự án, nhập @ để nhắc đối tượng/trang, # để chọn nghiệp vụ…"
                minRows={1}
                maxRows={6}
                placement="top"
                aria-label="Nhập câu hỏi cho Tommy"
              />
            </div>
            <ActionSwap
              states={actionSwapStates}
              value={isRunning ? 'stop' : 'send'}
              disabled={!isRunning && !composer.text.trim()}
              onAction={() => {
                if (isRunning) {
                  cancelExecution()
                } else {
                  void handleSubmitDraft(composer)
                }
              }}
              size="md"
            />
          </div>
        </div>
      </div>
    </section>
  )
}
