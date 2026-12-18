/**
 * Persistent Global Tommy Store (Zustand) — Tommy V2.
 *
 * - Single shared store across Full Page, Floating Panel, and Minimized Launcher.
 * - Scoped by (userId, projectId, conversationId, authEpoch); purged cleanly on logout / account switch.
 * - Manifest-driven click-to-navigate ONLY (never auto-navigates on message send).
 * - Single-flight 401 session recovery; never loops on 403.
 */

import { create } from 'zustand'
import { useAuthStore } from '@/store/authStore'
import {
  askTommyLive,
  bootstrapTommySsoSession,
  checkTommyHealth,
  deleteTommyConversation,
  getTommyConversation,
  IS_TOMMY_STANDALONE,
  listTommyConversations,
  loginTommyLive,
  logoutTommyLive,
  selectTommyProject,
  TommyApiError,
} from './tommyClient'
import { planNavigationFromMessage, validateNavigationClick } from './navigationEngine'
import type {
  TommyAppContext,
  TommyConversationSummary,
  TommyExecutionPhase,
  TommyExecutionStep,
  TommyLiveUser,
  TommyMessage,
  TommyMode,
  TommyNavigationAction,
  TommyNavigationTrace,
  TommyProjectItem,
  TommyQuota,
  TommyViewMode,
} from './types'

const DEFAULT_STEPS: TommyExecutionStep[] = [
  { id: 'understand', label: 'Hiểu ngữ cảnh', description: 'Phân tích câu hỏi, vai trò & màn hình hiện tại' },
  { id: 'plan', label: 'Lập kế hoạch', description: 'Xác định công cụ nghiệp vụ & quyền truy cập' },
  { id: 'execute', label: 'Truy xuất dữ liệu', description: 'Lấy bằng chứng từ RoadGuard & nguồn được phép' },
  { id: 'synthesize', label: 'Tổng hợp phản hồi', description: 'Kiểm chứng số liệu & sinh câu trả lời có nguồn' },
]

export type TommySsoStatus = 'idle' | 'checking' | 'authenticated' | 'blocked_be' | 'unauthorized' | 'error'

function makeConversationId(): string {
  return `conv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function makeMessageId(prefix = 'msg'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

let inFlightSso: { epoch: number; promise: Promise<void> } | null = null

export interface TommyStoreState {
  // Backend & session
  backendOnline: boolean | null
  backendProfile: string
  backendExecMode: string
  ssoStatus: TommySsoStatus
  ssoMessage: string | null
  boundAuthEpoch: number
  sessionToken: string | null
  tommyUser: TommyLiveUser | null
  projects: TommyProjectItem[]
  selectedProjectId: string | null
  quota: TommyQuota | null
  authLoading: boolean
  authError: string | null

  // UI & shared mode
  mode: TommyMode
  viewMode: TommyViewMode
  activeConversationId: string
  conversations: TommyConversationSummary[]
  historyQuery: string
  messages: TommyMessage[]
  draftText: string

  // Execution state
  executionPhase: TommyExecutionPhase
  executionStepIndex: number
  executionSteps: TommyExecutionStep[]
  activeAbort: AbortController | null
  requestEpoch: number
  lastError: string | null
  navigationTraces: TommyNavigationTrace[]

  // Live app context
  appContext: TommyAppContext | null

  // Actions
  checkHealth: () => Promise<void>
  bootstrapSso: () => Promise<void>
  purgeForAuthChange: (nextAuthEpoch: number) => void
  loginLive: (email: string, password: string) => Promise<boolean>
  logoutLive: () => Promise<void>
  selectProject: (projectId: string) => Promise<void>
  setMode: (mode: TommyMode) => void
  setViewMode: (viewMode: TommyViewMode) => void
  setHistoryQuery: (query: string) => void
  setDraftText: (draft: string) => void
  syncAppContext: (ctx: TommyAppContext) => void
  newConversation: () => void
  refreshConversations: () => Promise<void>
  loadConversation: (conversationId: string) => Promise<void>
  deleteConversation: (conversationId: string) => Promise<void>
  cancelExecution: () => void
  executeNavigationAction: (
    action: TommyNavigationAction,
    navigate: (path: string) => void,
    options?: { hasUnsavedFormChanges?: boolean; actionAuthEpoch?: number },
  ) => { allowed: boolean; reason?: string }
  sendMessage: (
    text: string,
    options?: {
      mentions?: Array<{ kind: 'person' | 'channel'; id: string; label: string }>
    },
  ) => Promise<void>
}

export const useTommyStore = create<TommyStoreState>((set, get) => ({
  backendOnline: null,
  backendProfile: 'FINAL_LIVE',
  backendExecMode: 'AI_FIRST',
  ssoStatus: 'idle',
  ssoMessage: null,
  boundAuthEpoch: -1,
  sessionToken: null,
  tommyUser: null,
  projects: [],
  selectedProjectId: null,
  quota: null,
  authLoading: false,
  authError: null,

  mode: 'ASSISTANT',
  viewMode: 'minimized',
  activeConversationId: makeConversationId(),
  conversations: [],
  historyQuery: '',
  messages: [],
  draftText: '',

  executionPhase: 'idle',
  executionStepIndex: 0,
  executionSteps: DEFAULT_STEPS,
  activeAbort: null,
  requestEpoch: 0,
  lastError: null,
  navigationTraces: [],

  appContext: null,

  checkHealth: async () => {
    const res = await checkTommyHealth()
    set({
      backendOnline: res.online,
      backendProfile: res.profile || 'FINAL_LIVE',
      backendExecMode: res.executionMode || 'AI_FIRST',
    })
  },

  bootstrapSso: async () => {
    if (IS_TOMMY_STANDALONE) return
    const auth = useAuthStore.getState()
    if (auth.status !== 'authenticated' || !auth.isAuthenticated || !auth.user || auth.mustChangePassword) {
      return
    }
    const epoch = auth.authEpoch
    const cur = get()
    if (cur.boundAuthEpoch === epoch && (cur.ssoStatus === 'authenticated' || cur.ssoStatus === 'blocked_be')) {
      return
    }
    if (inFlightSso?.epoch === epoch) {
      return inFlightSso.promise
    }

    set({ ssoStatus: 'checking', ssoMessage: null, boundAuthEpoch: epoch })
    const promise = (async () => {
      try {
        const csrf = await auth.ensureCsrfToken()
        if (useAuthStore.getState().authEpoch !== epoch) return
        const res = await bootstrapTommySsoSession(csrf)
        if (useAuthStore.getState().authEpoch !== epoch) return

        if (res.status === 'authenticated' && res.session_token) {
          set({
            ssoStatus: 'authenticated',
            ssoMessage: null,
            sessionToken: res.session_token,
            tommyUser: {
              displayName: res.display_name || auth.user?.full_name || 'RoadGuard User',
              role: res.role || (auth.user?.role === 'SUPERVISOR' ? 'SUP' : 'PM'),
            },
            projects: res.projects ?? [],
            selectedProjectId: res.selected_project_id ?? null,
            quota: res.quota ?? null,
            boundAuthEpoch: epoch,
          })
          await get().refreshConversations()
          return
        }

        set({
          ssoStatus: res.status,
          ssoMessage: res.message ?? null,
          sessionToken: null,
          tommyUser: {
            displayName: auth.user?.full_name || 'RoadGuard User',
            role: auth.user?.role === 'SUPERVISOR' ? 'SUP' : 'PM',
          },
          boundAuthEpoch: epoch,
        })
      } catch {
        if (useAuthStore.getState().authEpoch === epoch) {
          set({
            ssoStatus: 'error',
            ssoMessage: 'Không thể đồng bộ phiên RoadGuard cho Tommy lúc này.',
            boundAuthEpoch: epoch,
          })
        }
      }
    })().finally(() => {
      if (inFlightSso?.epoch === epoch) inFlightSso = null
    })

    inFlightSso = { epoch, promise }
    return promise
  },

  purgeForAuthChange: (nextAuthEpoch) => {
    const { activeAbort, sessionToken } = get()
    activeAbort?.abort()
    if (sessionToken) {
      void logoutTommyLive(sessionToken).catch(() => {})
    }
    inFlightSso = null
    set((s) => ({
      ssoStatus: 'idle',
      ssoMessage: null,
      boundAuthEpoch: nextAuthEpoch,
      sessionToken: null,
      tommyUser: null,
      projects: [],
      selectedProjectId: null,
      quota: null,
      conversations: [],
      messages: [],
      draftText: '',
      activeConversationId: makeConversationId(),
      executionPhase: 'idle',
      executionStepIndex: 0,
      activeAbort: null,
      requestEpoch: s.requestEpoch + 1,
      lastError: null,
    }))
  },

  loginLive: async (email, password) => {
    if (!IS_TOMMY_STANDALONE) {
      set({ authError: 'Chế độ đăng nhập phụ bị tắt trong bản tích hợp RoadGuard.' })
      return false
    }
    set({ authLoading: true, authError: null })
    try {
      const res = await loginTommyLive(email, password)
      set({
        backendOnline: true,
        ssoStatus: 'authenticated',
        sessionToken: res.session_token,
        tommyUser: { displayName: res.display_name, role: res.role },
        projects: res.projects,
        selectedProjectId: res.selected_project_id,
        quota: res.quota,
        authLoading: false,
        authError: null,
      })
      await get().refreshConversations()
      return true
    } catch (err) {
      const msg = err instanceof TommyApiError ? err.message : 'Đăng nhập phiên Tommy không thành công.'
      set({ authLoading: false, authError: msg })
      return false
    }
  },

  logoutLive: async () => {
    const { sessionToken, activeAbort } = get()
    activeAbort?.abort()
    if (sessionToken) {
      await logoutTommyLive(sessionToken).catch(() => {})
    }
    set((s) => ({
      ssoStatus: 'idle',
      sessionToken: null,
      tommyUser: null,
      projects: [],
      selectedProjectId: null,
      quota: null,
      conversations: [],
      messages: [],
      draftText: '',
      activeConversationId: makeConversationId(),
      executionPhase: 'idle',
      activeAbort: null,
      requestEpoch: s.requestEpoch + 1,
      lastError: null,
    }))
  },

  selectProject: async (projectId) => {
    const { sessionToken, selectedProjectId, activeAbort } = get()
    if (!sessionToken) return
    const switching = Boolean(selectedProjectId && selectedProjectId !== projectId)
    if (switching) {
      activeAbort?.abort()
    }
    try {
      await selectTommyProject(sessionToken, projectId)
      set((s) => ({
        selectedProjectId: projectId,
        lastError: null,
        ...(switching
          ? {
              activeAbort: null,
              executionPhase: 'idle' as const,
              requestEpoch: s.requestEpoch + 1,
              messages: [],
              draftText: '',
              activeConversationId: makeConversationId(),
            }
          : {}),
      }))
      await get().refreshConversations()
    } catch (err) {
      const msg = err instanceof TommyApiError ? err.message : 'Không thể chọn dự án trên Tommy.'
      set({ lastError: msg })
    }
  },

  setMode: (mode) => set({ mode }),
  setViewMode: (viewMode) => set({ viewMode }),
  setHistoryQuery: (historyQuery) => set({ historyQuery }),
  setDraftText: (draftText) => set({ draftText }),

  syncAppContext: (ctx) => {
    set((state) => {
      const prev = state.appContext
      const history = prev?.navigationHistory ?? []
      const nextHistory =
        history[history.length - 1] === ctx.pathname
          ? history
          : [...history.slice(-9), ctx.pathname]
      return {
        appContext: {
          ...ctx,
          navigationHistory: nextHistory,
        },
      }
    })
  },

  newConversation: () => {
    get().activeAbort?.abort()
    set({
      activeConversationId: makeConversationId(),
      messages: [],
      draftText: '',
      executionPhase: 'idle',
      executionStepIndex: 0,
      executionSteps: DEFAULT_STEPS,
      activeAbort: null,
      lastError: null,
    })
  },

  refreshConversations: async () => {
    const { sessionToken, selectedProjectId, historyQuery } = get()
    if (!sessionToken) return
    try {
      const items = await listTommyConversations(sessionToken, selectedProjectId, historyQuery)
      set({ conversations: items })
    } catch {
      // Keep existing conversation list on transient error
    }
  },

  loadConversation: async (conversationId) => {
    const { sessionToken } = get()
    if (!sessionToken) return
    try {
      const detail = await getTommyConversation(sessionToken, conversationId)
      const mapped: TommyMessage[] = (detail.messages ?? []).map((m, idx) => ({
        id: m.id || `hist-${idx}`,
        role: m.role,
        text: m.content || m.text || '',
        createdAt: m.created_at || new Date().toISOString(),
        status: 'sent',
        citations: m.citations,
      }))
      set({
        activeConversationId: conversationId,
        messages: mapped,
        executionPhase: 'idle',
        lastError: null,
      })
    } catch (err) {
      const msg = err instanceof TommyApiError ? err.message : 'Không thể tải lịch sử hội thoại.'
      set({ lastError: msg })
    }
  },

  deleteConversation: async (conversationId) => {
    const { sessionToken, activeConversationId } = get()
    if (!sessionToken) return
    await deleteTommyConversation(sessionToken, conversationId)
    set((state) => ({
      conversations: state.conversations.filter((c) => c.conversation_id !== conversationId),
      ...(activeConversationId === conversationId
        ? { activeConversationId: makeConversationId(), messages: [] }
        : {}),
    }))
  },

  cancelExecution: () => {
    const { activeAbort } = get()
    if (activeAbort) {
      activeAbort.abort()
      set((s) => ({
        activeAbort: null,
        executionPhase: 'cancelled',
        requestEpoch: s.requestEpoch + 1,
      }))
    }
  },

  executeNavigationAction: (action, navigate, options) => {
    const auth = useAuthStore.getState()
    const state = get()
    const role =
      auth.user?.role === 'SUPERVISOR'
        ? 'SUPERVISOR'
        : auth.user?.role === 'PROJECT_MANAGER'
          ? 'PROJECT_MANAGER'
          : state.appContext?.userRole ?? null

    const verdict = validateNavigationClick(action, {
      isAuthenticated: auth.isAuthenticated,
      role,
      authEpoch: auth.authEpoch,
      actionAuthEpoch: options?.actionAuthEpoch,
      permittedProjectIds: state.projects.map((p) => p.projectId),
      hasUnsavedFormChanges: options?.hasUnsavedFormChanges,
    })

    set((s) => ({
      navigationTraces: [...s.navigationTraces.slice(-29), verdict.trace],
    }))

    if (!verdict.allowed || !verdict.targetPath) {
      set({ lastError: verdict.reason || 'Không thể mở trang được yêu cầu.' })
      return { allowed: false, reason: verdict.reason }
    }

    if (state.viewMode === 'full') {
      set({ viewMode: 'floating' })
    }
    navigate(verdict.targetPath)
    return { allowed: true }
  },

  sendMessage: async (rawText, options) => {
    const trimmed = rawText.trim()
    if (!trimmed) return

    const state = get()
    state.activeAbort?.abort()

    const userMsg: TommyMessage = {
      id: makeMessageId('user'),
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
      status: 'sent',
      mentions: options?.mentions,
    }

    set((s) => ({
      messages: [...s.messages, userMsg],
      draftText: '',
      executionPhase: 'understanding',
      executionStepIndex: 0,
      executionSteps: DEFAULT_STEPS,
      lastError: null,
    }))

    // 1. V2 Click-in-Answer Navigation Engine (NEVER auto-navigates!)
    const navPlan = planNavigationFromMessage(trimmed, {
      role: state.appContext?.userRole ?? null,
      selectedProjectId: state.selectedProjectId,
      permittedProjectIds: state.projects.map((p) => p.projectId),
      scopeRevision: state.requestEpoch,
    })

    if (navPlan.matched && !navPlan.hasDataQuestion) {
      const actions: TommyNavigationAction[] = []
      if (navPlan.action) actions.push(navPlan.action)
      if (navPlan.alternativeAction) actions.push(navPlan.alternativeAction)

      const navMsg: TommyMessage = {
        id: makeMessageId('assistant'),
        role: 'assistant',
        text: navPlan.replyText || navPlan.reason || 'Sếp chọn liên kết bên dưới để mở đúng trang chức năng.',
        parts: navPlan.replyParts,
        createdAt: new Date().toISOString(),
        status: 'sent',
        navigationActions: actions.length > 0 ? actions : undefined,
      }
      set((s) => ({
        messages: [...s.messages, navMsg],
        executionPhase: 'done',
        executionStepIndex: 4,
      }))
      return
    }

    // 2. Call real Tommy Backend (/v1/live/ask)
    const token = get().sessionToken
    if (!token) {
      const ssoStatus = get().ssoStatus
      const msgText =
        !IS_TOMMY_STANDALONE && ssoStatus === 'blocked_be'
          ? 'Cổng phiên tích hợp từ RoadGuard Backend (`/api/v1/tommy/session`) chưa được bật nên em chưa thể truy xuất số liệu dự án trực tiếp trong phiên này. Sếp vẫn có thể dùng điều hướng màn hình bằng câu lệnh tự nhiên.'
          : !IS_TOMMY_STANDALONE
            ? 'Phiên làm việc của Tommy đang chờ đồng bộ xác thực từ tài khoản RoadGuard hiện tại. Sếp thử tải lại trang hoặc kiểm tra kết nối dịch vụ.'
            : 'Vui lòng kết nối phiên Tommy AI ở thanh phía trên để truy xuất dữ liệu dự án RoadGuard.'
      const needAuthMsg: TommyMessage = {
        id: makeMessageId('assistant'),
        role: 'assistant',
        text: msgText,
        createdAt: new Date().toISOString(),
        status: 'sent',
        navigationActions: navPlan.action ? [navPlan.action] : undefined,
      }
      set((s) => ({
        messages: [...s.messages, needAuthMsg],
        executionPhase: 'idle',
      }))
      return
    }

    const abort = new AbortController()
    const myEpoch = get().requestEpoch + 1
    const clientTurnId = `${get().activeConversationId}-${Date.now().toString(36)}`
    set({ activeAbort: abort, requestEpoch: myEpoch, executionPhase: 'planning', executionStepIndex: 1 })

    const runAsk = (tok: string) =>
      askTommyLive(
        tok,
        {
          message: trimmed,
          conversationId: get().activeConversationId,
          clientTurnId,
          mode: get().mode,
          appContext: get().appContext,
        },
        abort.signal,
      )

    try {
      let response
      try {
        response = await runAsk(token)
      } catch (firstErr) {
        // Section 2: Single-flight 401 session recovery + idempotent read retry; never loop on 403
        if (firstErr instanceof TommyApiError && firstErr.status === 401 && !IS_TOMMY_STANDALONE) {
          await useAuthStore.getState().recoverSession()
          await get().bootstrapSso()
          const renewedToken = get().sessionToken
          if (!renewedToken || get().requestEpoch !== myEpoch) throw firstErr
          response = await runAsk(renewedToken)
        } else {
          throw firstErr
        }
      }

      if (get().requestEpoch !== myEpoch) return

      const mergedNavActions = [
        ...(navPlan.action ? [navPlan.action] : []),
        ...(response.navigation_actions ?? []),
      ]

      const assistantMsg: TommyMessage = {
        id: makeMessageId('assistant'),
        role: 'assistant',
        text: response.answer,
        createdAt: new Date().toISOString(),
        status: 'sent',
        citations: response.citations,
        navigationActions: mergedNavActions.length > 0 ? mergedNavActions : undefined,
        inspector: response.inspector,
        stateTrace: response.state_trace,
      }

      set((s) => ({
        activeConversationId: response.conversation_id || s.activeConversationId,
        messages: [...s.messages, assistantMsg],
        quota: response.quota ?? s.quota,
        executionPhase: 'done',
        executionStepIndex: 4,
        activeAbort: null,
        lastError: null,
      }))
      void get().refreshConversations()
    } catch (err) {
      if (get().requestEpoch !== myEpoch) return
      if (err instanceof TommyApiError && err.code === 'cancelled') {
        set({ executionPhase: 'cancelled', activeAbort: null })
        return
      }
      const errMsg = err instanceof TommyApiError ? err.message : 'Không thể nhận phản hồi từ Tommy.'
      const failedSteps = DEFAULT_STEPS.map((st, idx) =>
        idx === get().executionStepIndex ? { ...st, error: errMsg } : st,
      )
      set((s) => ({
        messages: [
          ...s.messages,
          {
            id: makeMessageId('err'),
            role: 'assistant',
            text: `Không thể hoàn tất yêu cầu: ${errMsg}`,
            createdAt: new Date().toISOString(),
            status: 'failed',
          },
        ],
        executionPhase: 'error',
        executionSteps: failedSteps,
        activeAbort: null,
        lastError: errMsg,
      }))
    }
  },
}))
