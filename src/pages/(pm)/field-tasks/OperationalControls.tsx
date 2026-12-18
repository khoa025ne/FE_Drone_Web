import React, { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Button } from '../../../components/arc/button/button'
import { projectCatalogQuery } from '../../../api/services/projectQueries'
import { useAuthStore } from '../../../store/authStore'
import { useSubmitGuard } from '../../../hooks/useSubmitGuard'
import { normalizeAppError } from '../../../utils/errorNormalizer'
import { extractServerFieldErrors } from '../../../utils/serverValidation'
import { parseVietnamDateTime } from '../../../utils/surveyDateTimeValidation'

export const operationalTime = (value?: string | null) => {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Chưa có dữ liệu'
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value))
}

const stateLabels: Record<string, string> = {
  DRAFT: 'Bản nháp', OFFERED: 'Chờ đội nhận', AWAITING_REPLACEMENT: 'Chờ đổi đội', ACCEPTED: 'Đã chấp nhận',
  SUBMITTED: 'Đã nộp', COMPLETED: 'Hoàn thành', PENDING_PM: 'Chờ chỉ huy hậu kiểm', RETURNED: 'Đã trả',
  APPROVED: 'Đã duyệt', DISPATCHED: 'Đã giao', CLOSED: 'Đã nghiệm thu', WITHDRAWN: 'Đã thu hồi',
  REWORK: 'Cần làm lại', VERIFY_AGAIN: 'Cần xác minh lại', VERIFICATION_REQUIRED: 'Cần xác minh lại', TO_NORMAL: 'Chuyển sửa thông thường',
  OPEN: 'Mới báo', VERIFY_REQUIRED: 'Chờ xác minh', REVIEW_REQUIRED: 'Chờ kết luận', CONCLUDED: 'Đã kết luận', RECOVERED: 'Đã đồng bộ',
}

export function operationalState(state?: string | null, kind?: string) {
  if (kind === 'task' && state === 'ACCEPTED') return 'Đội đã nhận'
  if (kind === 'proposal' && state === 'SUBMITTED') return 'Đã trình'
  return stateLabels[state ?? ''] ?? 'Chưa rõ trạng thái'
}

const kindLabels: Record<string, string> = {
  SURVEY: 'Khảo sát', MEASURE: 'Đo đạc', FIELD: 'Xác minh hiện trường', NORMAL: 'Sửa thông thường',
  OBSERVATION: 'Quan sát', VERIFICATION: 'Xác minh', FAST_TRACK: 'Sửa nhanh', FAST_TRACK_ONLY: 'Chỉ sửa nhanh',
}

export function operationalKind(kind?: string | null) {
  return kindLabels[kind ?? ''] || 'Hồ sơ hiện trường'
}

export function useOperationalScope() {
  const [params, setParams] = useSearchParams()
  const actor = useAuthStore(state => state.user)
  const epoch = useAuthStore(state => state.authEpoch)
  const scope = [epoch, actor?.id, actor?.role] as const
  const catalog = useQuery({ ...projectCatalogQuery(...scope), enabled: !!actor?.id })
  const requested = params.get('projectId')
  const projects = catalog.isSuccess ? catalog.data : []
  const projectId = requested ? projects.find(project => project.id.toLowerCase() === requested.toLowerCase())?.id || ''
    : projects.length === 1 ? projects[0].id : ''
  return { scope, actor, epoch, catalog, projects, projectId, params, setParams,
    missingProject: Boolean(requested && requested !== 'ALL' && catalog.isSuccess && !projectId) }
}

export function OperationalProject({ value }: { value: ReturnType<typeof useOperationalScope> }) {
  const { projectId, projects, missingProject, params, setParams, catalog } = value
  return <div className="space-y-2">
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
      Dự án
      <select value={projectId} className="rg-input min-w-0 max-w-full" onChange={event => {
        const next = new URLSearchParams(params)
        if (event.target.value) next.set('projectId', event.target.value)
        else next.delete('projectId')
        for (const key of ['taskId', 'taskProjectId', 'resultId', 'routeId', 'caseId', 'reportId', 'pointId', 'defectId']) next.delete(key)
        setParams(next)
      }}>
        <option value="">Chọn dự án</option>
        {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
    </label>
    {missingProject && <p role="alert" className="text-[var(--danger)]">Bạn không có quyền mở dự án trong liên kết.</p>}
    {catalog.isPending && <p role="status">Đang tải dự án…</p>}
    {catalog.isError && <OperationalError error={catalog.error} retry={() => void catalog.refetch()} />}
  </div>
}

export function useOperationalPages<T>(key: readonly unknown[], enabled: boolean,
  read: (cursor: string | undefined, signal: AbortSignal) => Promise<{ items: T[]; nextCursor?: string | null }>, id: (row: T) => string) {
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => read(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last, _pages, _cursor, seen) => last.nextCursor && !seen.includes(last.nextCursor) ? last.nextCursor : undefined,
    enabled,
    retry: false,
  })
  const rows = new Map<string, T>()
  if (query.isSuccess) {
    for (const page of query.data.pages) for (const row of page.items) rows.set(id(row).toLowerCase(), row)
  }
  return { ...query, rows: [...rows.values()] }
}

export function OperationalError({ error, retry, fieldAliases }: { error: unknown; retry?: () => void; fieldAliases?: Record<string, string[]> }) {
  if (!error) return null
  const normalized = normalizeAppError(error, { fallbackMessage: 'Không đọc được dữ liệu.' })
  const payload = (error as { response?: { data?: { issues?: { section?: string; field?: string; code?: string; reason?: string; reasonCode?: string; defectId?: string }[] } } })?.response?.data
  const fields = fieldAliases ? extractServerFieldErrors(error, fieldAliases) : {}
  const issues = Array.isArray(payload?.issues) ? payload.issues : []
  const label = (field?: string) => Object.entries(fieldAliases ?? {}).find(([, aliases]) => aliases.includes(field ?? ''))?.[0] || 'Dữ liệu'
  return <div className="space-y-2 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-3 text-sm text-[var(--danger)]" role="alert">
    <p>{normalized.status ? normalized.message : error instanceof Error ? error.message : normalized.message}
      {normalized.code ? ' (' + normalized.code + ')' : ''}</p>
    {!!Object.keys(fields).length && <ul>{Object.entries(fields).map(([name, message]) => <li key={name}>{name} · {message}</li>)}</ul>}
    {!!issues.length && <ul>{issues.map((issue, index) => <li key={index}>{[issue.section, label(issue.field), issue.reason || issue.reasonCode || issue.code || 'Cần kiểm tra lại', issue.defectId ? `ID: ${issue.defectId}` : null].filter(Boolean).join(' · ')}</li>)}</ul>}
    {normalized.correlationId && <p>Mã tham chiếu {normalized.correlationId}</p>}
    {retry && normalized.category !== 'permission' && normalized.category !== 'auth' &&
      <Button size="sm" variant="secondary" onClick={retry}>Thử lại</Button>}
  </div>
}

export function useOperationalCommand(scope: readonly unknown[]) {
  const client = useQueryClient()
  const guard = useSubmitGuard()
  const [state, setState] = useState<{ pending: boolean; error?: unknown; message?: string }>({ pending: false })
  const keyRef = useRef<{ fingerprint: string; key: string } | undefined>(undefined)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  async function run(fingerprint: string, send: (key: string, replay: boolean) => Promise<unknown>,
    readback: () => void | Promise<unknown>, success: string) {
    if (!guard.acquire()) return
    setState({ pending: true })
    const previous = keyRef.current
    const replay = previous?.fingerprint === fingerprint
    const key = replay ? previous.key : crypto.randomUUID()
    keyRef.current = { fingerprint, key }
    let received = false
    try {
      await send(key, replay)
      received = true
      if (!mounted.current) return
      await readback()
      keyRef.current = undefined
      if (mounted.current) setState({ pending: false, message: success })
    } catch (error) {
      const normalized = normalizeAppError(error)
      const status = normalized.status
      if (!received && normalized.category !== 'network' && !(status === 429 || (status != null && status >= 500))) keyRef.current = undefined
      if (mounted.current) {
        if (status === 409 || status === 412) {
          try { await readback() } catch { /* The command error and refreshed query remain available. */ }
        }
        if (mounted.current) setState({ pending: false, error, message: received ? 'Đã nhận biên nhận. Cần tải lại để xác minh trạng thái.' : undefined })
      }
    } finally {
      if (received) void client.invalidateQueries({ queryKey: ['operations-summary', ...scope] })
      guard.release()
    }
  }
  return { ...state, run }
}

export function operationalDeadline(value: string, replay: boolean) {
  const parsed = parseVietnamDateTime(value)
  if (!parsed.ok) throw new Error(parsed.error)
  if (!replay && parsed.instantMs <= Date.now()) throw new Error('Hạn hoàn thành phải sau thời điểm hiện tại (UTC+07:00).')
  return parsed.isoUtc
}

export function OperationalPaging({ loading, next, more }: { loading: boolean; next: boolean; more: () => void }) {
  if (!next) return null
  return <Button size="sm" variant="secondary" disabled={loading} onClick={more}>{loading ? 'Đang tải…' : 'Tải thêm'}</Button>
}
