import { useCallback, useEffect, useRef, useState } from 'react'
import { isAxiosError } from 'axios'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { projectCatalogQuery } from '../../api/services/projectQueries'
import { validationService } from '../../api/services/validationService'
import { aiApiErrorText } from '../../api/services/aiRunDetailService'
import { useRecordProject } from '../../components/layout/OfficeProject'
import { EmptyState, ErrorState, SkeletonLayout } from '../../components/ui/StateBlocks'
import { useAuthStore } from '../../store/authStore'
import { RoleCode } from '../../types/enums'
import { ResearchHeader } from './research/ResearchHeader'
import { TrainingLabelsPanel } from './research/TrainingLabelsPanel'
import { AiRunDetailPanel } from './research/AiRunDetailPanel'
import {
  mergeValidationPage, nextValidationPage, validationPairKey, validationPairStatus,
  type ValidationOffsets, type ValidationPages, type ValidationPane,
} from './research/validationPagination'

const runStatus: Record<string, string> = {
  COMPLETED: 'Hoàn tất', SUCCEEDED: 'Hoàn tất', RUNNING: 'Đang xử lý',
  FAILED: 'Thất bại', PENDING: 'Đang chờ', CANCELLED: 'Đã hủy',
}

const formatMetric = (value?: number | null, unit?: string | null) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) + (unit ? ' ' + unit : '') : '—'

function ProjectValidation({ projectId, epoch, isPM }: { projectId: string; epoch: number; isPM: boolean }) {
  const [pages, setPages] = useState<ValidationPages | null>(null)
  const [selectedRunId, setSelectedRunId] = useState('')
  const [loading, setLoading] = useState<ValidationPane | 'initial' | null>('initial')
  const [error, setError] = useState<{ message: string; pane: ValidationPane | null; offsets: ValidationOffsets } | null>(null)
  const pending = useRef<AbortController | null>(null)

  const load = useCallback(async (offsets: ValidationOffsets, pane: ValidationPane | null) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setLoading(pane ?? 'initial')
    setError(null)
    const active = () => !controller.signal.aborted && useAuthStore.getState().authEpoch === epoch
    try {
      const page = await validationService.listValidationRuns(projectId, offsets, controller.signal)
      if (active()) setPages(before => mergeValidationPage(before, page, offsets, pane))
    } catch (cause) {
      if (active()) {
        const status = isAxiosError(cause) ? cause.response?.status : undefined
        if (status === 401 || status === 403 || status === 404) {
          setPages(null)
          setSelectedRunId('')
          setError({ message: aiApiErrorText(cause), pane: null, offsets: { runOffset: 0, pairOffset: 0 } })
        } else {
          setError({ message: aiApiErrorText(cause), pane, offsets })
        }
      }
    } finally {
      if (active()) setLoading(null)
      if (pending.current === controller) pending.current = null
    }
  }, [epoch, projectId])

  useEffect(() => {
    void load({ runOffset: 0, pairOffset: 0 }, null)
    return () => { pending.current?.abort(); pending.current = null }
  }, [load])

  const selectedRun = pages?.runs.find(run => run.runId === selectedRunId)
  const detail = useQuery({
    queryKey: ['validation-run', epoch, isPM, projectId, selectedRun?.runId],
    queryFn: ({ signal }) => validationService.getValidationResult(selectedRun!.runId, signal),
    enabled: Boolean(selectedRun),
    retry: false,
  })

  function more(pane: ValidationPane) {
    const offsets = nextValidationPage(pages, pane)
    if (offsets) void load(offsets, pane)
  }

  const result = detail.isError ? undefined : detail.data
  return <>
    {loading === 'initial' && <SkeletonLayout variant="dashboard" />}
    {error && <ErrorState message={error.message} onRetry={() => { void load(error.offsets, error.pane) }} />}
    {pages && <>
      {selectedRun && <section aria-label="Kết quả đợt kiểm định" className="space-y-3">
        {detail.isPending && <p role="status">Đang tải kết quả đợt kiểm định…</p>}
        {detail.isError && <ErrorState message={aiApiErrorText(detail.error)} onRetry={() => { void detail.refetch() }} />}
        {result && <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([
              ['Mẫu so sánh được', formatMetric(result.usedCount)],
              ['Độ lệch trung bình', formatMetric(result.bias, result.unit)],
              ['Sai số tuyệt đối trung bình', formatMetric(result.mae, result.unit)],
              ['Căn sai số toàn phương', formatMetric(result.rmse, result.unit)],
            ] as const).map(([label, value]) => <div key={label} className="rg-holo-card rounded-xl p-4">
              <dt className="text-xs text-[var(--text-secondary)]">{label}</dt>
              <dd className="mt-2 font-mono text-xl font-semibold tabular-nums">{value}</dd>
            </div>)}
          </dl>
          <p className="text-sm text-[var(--text-secondary)]">Mẫu bị loại <span className="font-mono tabular-nums">{formatMetric(result.excludedCount)}</span></p>
          {Boolean(result.exclusionReasons?.length) && <ul className="list-disc space-y-1 pl-5 text-sm">
            {result.exclusionReasons!.map((reason, index) => <li key={index}>{reason}</li>)}
          </ul>}
        </>}
      </section>}
      <section className="rg-holo-card min-w-0 space-y-3 rounded-xl p-4" aria-labelledby="rpt-validation-runs">
        <h2 id="rpt-validation-runs" className="font-semibold">Lịch sử đợt kiểm định</h2>
        {pages.runs.length ? <div className="overflow-x-auto">
          <table className="rg-table w-full text-left text-xs">
            <thead><tr><th>Đợt kiểm định</th><th>Phiên bản mô hình</th><th>Tập dữ liệu</th><th>Loại đo</th><th>Trạng thái</th></tr></thead>
            <tbody>{pages.runs.map(run => <tr key={run.runId}>
              <td><button type="button" aria-pressed={run.runId === selectedRunId}
                className="rg-btn whitespace-nowrap font-mono text-[var(--accent-ink)]"
                onClick={() => setSelectedRunId(run.runId)}>{run.runId}</button></td>
              <td className="font-mono">{run.modelVersionId || '—'}</td>
              <td className="font-mono">{run.datasetSplitId || '—'}</td>
              <td>{run.measurementType || '—'}{run.unit ? ' (' + run.unit + ')' : ''}</td>
              <td className="whitespace-nowrap">{run.status && (runStatus[run.status] || run.status) || '—'}</td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState embedded title="Chưa có đợt kiểm định" />}
        {pages.nextRunOffset !== null && <button type="button" className="rg-btn" disabled={loading !== null}
          onClick={() => more('runs')}>{loading === 'runs' ? 'Đang tải đợt…' : 'Tải thêm đợt kiểm định'}</button>}
      </section>
      <section className="rg-holo-card min-w-0 space-y-3 rounded-xl p-4" aria-labelledby="rpt-validation-pairs">
        <h2 id="rpt-validation-pairs" className="font-semibold">Cặp mẫu thực địa và AI</h2>
        {pages.pairs.length ? <div className="overflow-x-auto">
          <table className="rg-table w-full text-left text-xs">
            <thead><tr><th>Mẫu</th><th>Phiên bản đoạn</th><th>Loại đo</th><th>Thực địa</th><th>AI</th><th>Kiểm tra cặp</th></tr></thead>
            <tbody>{pages.pairs.map(pair => <tr key={validationPairKey(pair)}>
              <td className="font-mono">{pair.sampleId || '—'}</td>
              <td className="font-mono">{pair.roadSectionVersionId || '—'}</td>
              <td>{pair.measurementType || '—'}</td>
              <td className="font-mono">{pair.groundTruthId || '—'}{pair.unit ? ' (' + pair.unit + ')' : ''}</td>
              <td className="font-mono">{pair.derivedMeasurementId || '—'}{pair.derivedUnit ? ' (' + pair.derivedUnit + ')' : ''}</td>
              <td className="whitespace-nowrap">{validationPairStatus(pair)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState embedded title="Chưa có cặp mẫu đối soát" />}
        {pages.nextPairOffset !== null && <button type="button" className="rg-btn" disabled={loading !== null}
          onClick={() => more('pairs')}>{loading === 'pairs' ? 'Đang tải mẫu…' : 'Tải thêm cặp mẫu'}</button>}
      </section>
    </>}
    <AiRunDetailPanel projectId={projectId} />
    {isPM && <TrainingLabelsPanel projectId={projectId} />}
  </>
}

export function ResearchValidation() {
  const [search, setSearch] = useSearchParams()
  const userId = useAuthStore(s => s.user?.id)
  const role = useAuthStore(s => s.user?.role)
  const epoch = useAuthStore(s => s.authEpoch)
  const isPM = role === RoleCode.PROJECT_MANAGER
  const catalog = useQuery({
    ...projectCatalogQuery(epoch, userId, role),
    enabled: Boolean(userId && (isPM || role === RoleCode.SUPERVISOR)),
    retry: false,
  })
  const projectOptions = catalog.data ?? []
  const requestedProject = search.get('project') || search.get('projectId')
  const selectedProject = catalog.isSuccess
    ? requestedProject ? projectOptions.find(project => project.id === requestedProject)?.id : projectOptions[0]?.id
    : undefined
  useRecordProject(selectedProject)

  return <div className="max-w-7xl min-w-0 mx-auto space-y-5 pb-16 text-[var(--foreground)]">
    <ResearchHeader selectedProject={selectedProject ?? ''} projectOptions={projectOptions}
      onSelectProject={projectId => setSearch(prev => {
        const params = new URLSearchParams(prev)
        params.set('project', projectId)
        params.delete('projectId')
        return params
      }, { replace: true })} />
    {catalog.isLoading && <SkeletonLayout variant="dashboard" />}
    {catalog.isError && <ErrorState message={aiApiErrorText(catalog.error)} onRetry={() => { void catalog.refetch() }} />}
    {catalog.isSuccess && !selectedProject && <EmptyState title={requestedProject
      ? 'Dự án nằm ngoài phạm vi của tài khoản' : 'Chưa có dự án kiểm định'} />}
    {selectedProject && <ProjectValidation key={JSON.stringify([epoch, role, selectedProject])}
      projectId={selectedProject} epoch={epoch} isPM={isPM} />}
  </div>
}
export default ResearchValidation

