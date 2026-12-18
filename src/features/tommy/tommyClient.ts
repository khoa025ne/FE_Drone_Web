/**
 * Real Tommy Backend Client (proxies to http://127.0.0.1:18010 via /tommy-api).
 * Never mocks authentication or business answers; surfaces real errors cleanly.
 */

import type {
  TommyAppContext,
  TommyCitation,
  TommyConversationSummary,
  TommyInspectorSummary,
  TommyMode,
  TommyNavigationAction,
  TommyProjectItem,
  TommyQuota,
} from './types'

const TOMMY_BASE = (import.meta.env.VITE_TOMMY_API_URL as string | undefined)?.replace(/\/$/, '') || '/tommy-api'

export class TommyApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers: extraHeaders, ...rest } = options
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders as Record<string, string> | undefined),
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  let res: Response
  try {
    res = await fetch(`${TOMMY_BASE}${path}`, {
      ...rest,
      headers,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new TommyApiError(499, 'cancelled', 'Đã hủy yêu cầu gửi đến Tommy.')
    }
    throw new TommyApiError(
      0,
      'network_unavailable',
      'Không thể kết nối đến máy chủ Tommy AI (127.0.0.1:18010). Vui lòng kiểm tra dịch vụ Tommy đang chạy.',
    )
  }

  const rawText = await res.text()
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null
  } catch {
    parsed = null
  }

  if (!res.ok) {
    const errObj =
      (parsed?.error as Record<string, unknown> | undefined) ??
      ((parsed?.detail as Record<string, unknown> | undefined)?.error as Record<string, unknown> | undefined)
    const code = String(errObj?.code || `http_${res.status}`)
    const safeMsg =
      (typeof errObj?.safe_message === 'string' && errObj.safe_message) ||
      (typeof parsed?.detail === 'string' && parsed.detail) ||
      `Yêu cầu Tommy không thành công (HTTP ${res.status}).`
    throw new TommyApiError(res.status, code, safeMsg)
  }

  return (parsed ?? {}) as T
}

export const IS_TOMMY_STANDALONE = import.meta.env.VITE_TOMMY_STANDALONE === 'true'

export interface TommySsoBootstrapResponse {
  status: 'authenticated' | 'blocked_be' | 'unauthorized' | 'error'
  session_token?: string | null
  role?: string
  display_name?: string
  projects?: TommyProjectItem[]
  selected_project_id?: string | null
  expires_at?: string | null
  quota?: TommyQuota | null
  message?: string
}

/**
 * Tommy V2 Section 2: Same-origin RoadGuard SSO bootstrap via WebSession cookie + X-CSRF-TOKEN.
 * Never sends client-asserted userId/role/projectId or passwords.
 * Returns `blocked_be` cleanly if RoadGuard BE does not expose POST /api/v1/tommy/session yet.
 */
export async function bootstrapTommySsoSession(csrfToken: string): Promise<TommySsoBootstrapResponse> {
  let res: Response
  try {
    res = await fetch('/api/v1/tommy/session', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-TOKEN': csrfToken,
      },
      body: JSON.stringify({}),
    })
  } catch {
    return {
      status: 'error',
      message: 'Không thể kết nối tới cổng xác thực RoadGuard.',
    }
  }

  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return {
      status: 'blocked_be',
      message: 'Backend RoadGuard chưa kích hoạt cổng phiên tích hợp Tommy (/api/v1/tommy/session).',
    }
  }
  if (res.status === 401 || res.status === 403) {
    return {
      status: 'unauthorized',
      message: 'Phiên RoadGuard không đủ quyền hoặc đã hết hạn.',
    }
  }
  if (!res.ok) {
    return {
      status: 'error',
      message: `Cổng phiên Tommy phản hồi lỗi (HTTP ${res.status}).`,
    }
  }

  try {
    const data = (await res.json()) as Record<string, unknown>
    return {
      status: 'authenticated',
      session_token: typeof data.session_token === 'string' ? data.session_token : null,
      role: typeof data.role === 'string' ? data.role : undefined,
      display_name: typeof data.display_name === 'string' ? data.display_name : undefined,
      projects: Array.isArray(data.projects) ? (data.projects as TommyProjectItem[]) : [],
      selected_project_id: typeof data.selected_project_id === 'string' ? data.selected_project_id : null,
      expires_at: typeof data.expires_at === 'string' ? data.expires_at : null,
      quota: (data.quota as TommyQuota | null) ?? null,
    }
  } catch {
    return { status: 'error', message: 'Phản hồi phiên Tommy không đúng định dạng.' }
  }
}

export interface TommyHealthResult {
  online: boolean
  stage?: string
  profile?: string
  executionMode?: string
  modelReady?: boolean
}

export async function checkTommyHealth(): Promise<TommyHealthResult> {
  try {
    const health = await requestJson<{ status?: string; stage?: string }>('/healthz', { method: 'GET' })
    if (health.status !== 'ok') return { online: false }
    try {
      const status = await requestJson<Record<string, unknown>>('/v1/live/status', { method: 'GET' })
      return {
        online: true,
        stage: health.stage,
        profile: String(status.profile || 'FINAL_LIVE'),
        executionMode: String(status.execution_mode || 'AI_FIRST'),
        modelReady: Boolean(status.model_live_approved || status.dpapi_ready),
      }
    } catch {
      return { online: true, stage: health.stage }
    }
  } catch {
    return { online: false }
  }
}

export interface TommyLoginResponse {
  session_token: string
  role: string
  display_name: string
  projects: TommyProjectItem[]
  selected_project_id: string | null
  revision: number
  quota: TommyQuota | null
}

export async function loginTommyLive(email: string, password: string): Promise<TommyLoginResponse> {
  return requestJson<TommyLoginResponse>('/v1/live/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim(), password }),
  })
}

export async function logoutTommyLive(token: string): Promise<void> {
  await requestJson('/v1/live/auth/logout', { method: 'POST', token })
}

export async function selectTommyProject(token: string, projectId: string): Promise<void> {
  await requestJson('/v1/live/project', {
    method: 'POST',
    token,
    body: JSON.stringify({ project_id: projectId }),
  })
}

export async function listTommyConversations(
  token: string,
  projectId?: string | null,
  query?: string,
): Promise<TommyConversationSummary[]> {
  const params = new URLSearchParams()
  if (projectId) params.set('project_id', projectId)
  if (query?.trim()) params.set('q', query.trim())
  const suffix = params.toString() ? `?${params.toString()}` : ''
  const data = await requestJson<{ items?: TommyConversationSummary[] }>(`/v1/live/conversations${suffix}`, {
    method: 'GET',
    token,
  })
  return Array.isArray(data.items) ? data.items : []
}

export interface TommyConversationDetail {
  conversation_id: string
  title?: string
  messages: Array<{
    id?: string
    role: 'user' | 'assistant'
    content?: string
    text?: string
    created_at?: string
    citations?: TommyCitation[]
  }>
}

export async function getTommyConversation(
  token: string,
  conversationId: string,
): Promise<TommyConversationDetail> {
  return requestJson<TommyConversationDetail>(`/v1/live/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'GET',
    token,
  })
}

export async function deleteTommyConversation(token: string, conversationId: string): Promise<void> {
  await requestJson(`/v1/live/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
    token,
  })
}

export interface TommyAskRequest {
  message: string
  conversation_id: string
  mode: TommyMode
  project_id?: string | null
  screen_context?: {
    route_id: string
    pathname: string
    page_title: string
    group_title: string
    selected_entity?: string | null
  }
}

export interface TommyAskResponse {
  answer: string
  conversation_id: string
  citations: TommyCitation[]
  navigation_actions: TommyNavigationAction[]
  inspector: TommyInspectorSummary | null
  state_trace: string[]
  quota: TommyQuota | null
}

export async function askTommyLive(
  token: string,
  payload: {
    message: string
    conversationId: string
    clientTurnId?: string
    mode: TommyMode
    appContext?: TommyAppContext | null
  },
  signal?: AbortSignal,
): Promise<TommyAskResponse> {
  const body: Record<string, unknown> = {
    message: payload.message,
    conversation_id: payload.conversationId,
    client_turn_id: payload.clientTurnId || `${payload.conversationId}-${Date.now().toString(36)}`,
    mode: payload.mode,
    execution_mode: 'AI_FIRST',
    model_enabled: true,
  }
  if (payload.appContext) {
    body.screen_context = {
      route_id: payload.appContext.routeId,
      pathname: payload.appContext.pathname,
      page_title: payload.appContext.pageTitle,
      group_title: payload.appContext.groupTitle,
      selected_entity: payload.appContext.selectedEntityLabel ?? null,
    }
  }

  const raw = await requestJson<Record<string, unknown>>('/v1/live/ask', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
    signal,
  })

  const answer =
    (typeof raw.answer_text === 'string' && raw.answer_text.trim()) ||
    (typeof raw.answer === 'string' && raw.answer.trim()) ||
    (typeof raw.reply === 'string' && raw.reply.trim()) ||
    (typeof raw.message === 'string' && raw.message.trim()) ||
    'Tommy chưa nhận được nội dung phản hồi hợp lệ.'

  const rawCitations = Array.isArray(raw.citations) ? raw.citations : []
  const citations: TommyCitation[] = rawCitations
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      source: typeof item.source === 'string' ? item.source : typeof item.source_id === 'string' ? item.source_id : undefined,
      title: typeof item.title === 'string' ? item.title : typeof item.label === 'string' ? item.label : undefined,
      section: typeof item.section === 'string' ? item.section : undefined,
      snippet: typeof item.snippet === 'string' ? item.snippet : typeof item.excerpt === 'string' ? item.excerpt : undefined,
    }))

  const rawNav = Array.isArray(raw.navigation_actions)
    ? raw.navigation_actions
    : Array.isArray(raw.actions)
      ? raw.actions
      : []
  const navigation_actions: TommyNavigationAction[] = rawNav
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const actionId = String(item.action_id || item.id || `nav-${idx}`)
      return {
        id: actionId,
        actionId,
        label: String(item.label || item.title || 'Mở trang'),
        path: String(item.route || item.path || ''),
        purpose: typeof item.description === 'string' ? item.description : undefined,
        description: typeof item.description === 'string' ? item.description : undefined,
        projectId: typeof item.project_id === 'string' ? item.project_id : null,
        authorized: item.authorized !== false,
      }
    })
    .filter((item) => item.path.startsWith('/'))

  const rawInspector = (raw.inspector as Record<string, unknown> | null) ?? null
  const inspector: TommyInspectorSummary | null = rawInspector
    ? {
        ...(rawInspector as TommyInspectorSummary),
        response_origin:
          (typeof raw.response_origin === 'string' ? raw.response_origin : undefined) ??
          (typeof rawInspector.response_origin === 'string' ? rawInspector.response_origin : undefined),
      }
    : typeof raw.response_origin === 'string'
      ? { response_origin: raw.response_origin }
      : null
  const state_trace = Array.isArray(raw.state_trace)
    ? raw.state_trace.filter((s): s is string => typeof s === 'string')
    : []
  const quota =
    (raw.quota as TommyQuota | null) ??
    ((rawInspector?.quota as TommyQuota | null) ?? null)

  return {
    answer,
    conversation_id: String(raw.conversation_id || payload.conversationId),
    citations,
    navigation_actions,
    inspector,
    state_trace,
    quota,
  }
}
