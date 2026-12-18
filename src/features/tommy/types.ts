export type TommyMode = 'ASSISTANT' | 'GUIDE'
export type TommyViewMode = 'full' | 'floating' | 'minimized'
export type TommyExecutionPhase =
  | 'idle'
  | 'understanding'
  | 'planning'
  | 'executing'
  | 'synthesizing'
  | 'done'
  | 'error'
  | 'cancelled'

export interface TommyProjectItem {
  projectId: string
  name: string
}

export interface TommyQuota {
  used_today: number
  daily_limit: number
  remaining: number
}

export interface TommyCitation {
  source?: string
  title?: string
  url?: string
  section?: string
  snippet?: string
}

export interface TommyNavigationAction {
  id: string
  actionId: string
  routeId?: string
  label: string
  path: string
  purpose?: string
  description?: string
  params?: Record<string, string>
  projectId?: string | null
  scopeRevision?: number
  operationType?: 'read' | 'form_open'
  authorized: boolean
  reason?: string
}

export type TommyMessagePart =
  | { type: 'text'; text: string }
  | { type: 'action_link'; actionId: string; label: string; ariaLabel?: string }

export interface TommyNavigationTrace {
  actionId: string
  scopeHash: string
  result: 'navigated' | 'blocked_auth' | 'blocked_role' | 'blocked_scope' | 'blocked_unsaved' | 'invalid_target'
  timestamp: string
}

export interface TommyInspectorSummary {
  execution_mode?: string
  response_origin?: 'LOCAL' | 'AI' | 'LOCAL_FALLBACK' | string
  model_id?: string | null
  model_calls_attempted?: number
  model_calls_completed?: number
  be_requests?: number
  rag_queries?: number
  total_latency_ms?: number
  estimated_cost_vnd?: number | null
  reason?: string | null
}

export interface TommyMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  text: string
  parts?: TommyMessagePart[]
  createdAt: string
  status?: 'sending' | 'sent' | 'failed'
  citations?: TommyCitation[]
  navigationActions?: TommyNavigationAction[]
  inspector?: TommyInspectorSummary | null
  stateTrace?: string[]
  mentions?: Array<{ kind: 'person' | 'channel'; id: string; label: string }>
}

export interface TommyConversationSummary {
  conversation_id: string
  title: string
  project_id?: string | null
  updated_at: string
  message_count?: number
}

export interface TommyAppContext {
  pathname: string
  search: string
  routeId: string
  pageTitle: string
  groupTitle: string
  basePath: '/pm' | '/sup'
  userRole: 'PROJECT_MANAGER' | 'SUPERVISOR' | null
  userDisplayName: string
  selectedEntityLabel?: string | null
  selectedProjectId?: string | null
  selectedProjectName?: string | null
  availableRoutes: Array<{ id: string; label: string; path: string }>
  navigationHistory: string[]
}

export interface TommyLiveUser {
  displayName: string
  role: 'PM' | 'SUP' | string
}

export interface TommyExecutionStep {
  id: string
  label: string
  description: string
  error?: string
}
