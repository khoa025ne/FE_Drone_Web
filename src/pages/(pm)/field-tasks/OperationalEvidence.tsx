import React, { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '../../../components/arc/button/button'
import { PageModalSlot } from '../../../components/ui/PageSubView'
import { useBlobUrl } from '../../../hooks/useBlobUrl'
import { useAuthStore } from '../../../store/authStore'
import { loadOperationalEvidence } from '../../../api/services/pm13OperationsService'
import type { EvidenceRef } from '../../../api/services/pm13FieldDomain'
import { normalizeAppError } from '../../../utils/errorNormalizer'

export function OperationalEvidence({ projectId, refValue, label, preview = true }: {
  projectId: string; refValue: EvidenceRef; label: string; preview?: boolean
}) {
  const epoch = useAuthStore(state => state.authEpoch)
  const actor = useAuthStore(state => state.user)
  const host = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!preview || !host.current || visible || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true)
        observer.disconnect()
      }
    })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [preview, visible])

  const scope = ['pm13-evidence', epoch, actor?.id, actor?.role, projectId, refValue.fileId, refValue.sourceId]
  const thumbnail = useQuery({
    queryKey: [...scope, 'thumbnail'], queryFn: ({ signal }) => loadOperationalEvidence(projectId, refValue, true, signal),
    enabled: preview && visible && !!actor, gcTime: 0, staleTime: 0, retry: false, meta: { image: true },
  })
  const original = useQuery({
    queryKey: [...scope, 'original'], queryFn: ({ signal }) => loadOperationalEvidence(projectId, refValue, false, signal),
    enabled: open && !!actor, gcTime: 0, staleTime: 0, retry: false, meta: { image: true },
  })
  const thumbError = normalizeAppError(thumbnail.error)
  const originalError = normalizeAppError(original.error)
  const denied = [thumbError.status, originalError.status].some(status => status === 401 || status === 403 || status === 404)
  const thumbUrl = useBlobUrl(!denied && !thumbnail.isError && actor ? thumbnail.data : undefined)
  const originalUrl = useBlobUrl(!denied && open && !original.isError && actor ? original.data : undefined)
  if (denied) return null

  return <div ref={host} className="min-w-0">
    {preview && <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[var(--surface-subtle)] text-center text-sm">
      {thumbUrl ? <button type="button" className="h-full w-full" aria-label={'Mở ảnh gốc ' + label} onClick={() => setOpen(true)}>
        <img src={thumbUrl} alt={label} className="h-full w-full object-cover" />
      </button> : thumbnail.isError ? <div className="space-y-1 p-2">
        <p role="status">{thumbError.code === 'thumbnail_unavailable' || thumbError.status === 503
          ? 'Ảnh xem trước chưa sẵn sàng' : 'Không tải được ảnh xem trước'}</p>
        <Button size="sm" variant="secondary" onClick={() => void thumbnail.refetch()}>Thử lại ảnh</Button>
      </div> : visible ? <span role="status">Đang tải ảnh…</span> : null}
    </div>}
    {!preview && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{label}</Button>}
    {open && <PageModalSlot isOpen onClose={() => setOpen(false)} title={label} breadcrumbs={[{ label }]} backLabel="Đóng ảnh">
      {originalUrl ? <img src={originalUrl} alt={label} className="mx-auto max-h-[75vh] max-w-full object-contain" /> :
        original.isError ? <div role="alert" className="space-y-2">
          <p>{originalError.message}</p>
          <Button size="sm" variant="secondary" onClick={() => void original.refetch()}>Thử lại ảnh gốc</Button>
        </div> : <p role="status">Đang tải ảnh…</p>}
    </PageModalSlot>}
  </div>
}
