import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '../../../components/arc/button/button'
import { pm13Field, type PolicyContent, type PolicyRule } from '../../../api/services/pm13FieldService'
import { isOperationalId, sameId } from '../../../api/services/pm13FieldDomain'
import { pm13Policy, policyModes, policyValidation } from '../../../api/services/pm13PolicyService'
import { fieldTimeInput } from '../../../utils/fieldDueAt'
import { operationalTime, OperationalError, useOperationalCommand } from '../field-tasks/OperationalControls'
import { parseVietnamDateTime } from '../../../utils/surveyDateTimeValidation'

const modeLabel = (mode: string) => policyModes[mode as keyof typeof policyModes] || 'Chưa có nhóm xử lý'
const numberFields = [
  ['maxLengthMm', 'Dài tối đa (mm)'], ['maxWidthMm', 'Rộng tối đa (mm)'], ['maxDepthMm', 'Sâu tối đa (mm)'],
] as const

export function PolicyRules({ content, labels }: { content: PolicyContent; labels?: ReadonlyMap<string, string> }) {
  return <div className="space-y-2">
    {Array.isArray(content.rules) && content.rules.map(rule => <div key={rule.code} className="rounded-lg border border-[var(--border)] p-2">
      <p>{labels?.get(rule.code) || rule.code} · {modeLabel(rule.mode)}</p>
      {rule.mode === 'CONDITIONAL' && <>
        {rule.code === 'POTHOLE' ? <p>{numberFields.map(([key, label]) => label + ' ' + (rule[key] ?? '—')).join(' · ')} · Thể tích tối đa {rule.maxVolumeM3 ?? '—'} m³</p>
          : <p>Độ mở dưới {rule.maxOpeningMmExclusive ?? '—'} mm</p>}
        {!!rule.checkIds?.length && <p>Kiểm tra {rule.checkIds.join(', ')}</p>}
        {rule.methodRef && <p>Phương pháp {content.methods?.find(method => method.ref === rule.methodRef)?.text || rule.methodRef}</p>}
      </>}
    </div>)}
  </div>
}

function PolicyEditor({ content, update, labels, disabled }: {
  content: PolicyContent; update: (value: PolicyContent) => void; labels: ReadonlyMap<string, string>; disabled: boolean
}) {
  const errors = policyValidation(content)
  const changeRule = (code: string, next: PolicyRule) => update({ ...content, rules: content.rules.map(rule => rule.code === code ? next : rule) })
  return <fieldset disabled={disabled} className="space-y-3">
    <legend className="font-medium">Quy tắc cho sáu loại lỗi</legend>
    {errors.rules && <p role="alert">{errors.rules}</p>}
    {content.rules.map(rule => <div key={rule.code} className="grid gap-2 rounded-lg border border-[var(--border)] p-3 md:grid-cols-2">
      <label className="grid gap-1">{labels.get(rule.code) || rule.code}
        <select className="rg-input" required value={rule.mode} onChange={event => changeRule(rule.code,
          event.target.value === 'CONDITIONAL' ? { ...rule, mode: event.target.value } : { code: rule.code, mode: event.target.value })}>
          <option value="">Chọn nhóm xử lý</option>{Object.entries(policyModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
        </select>
      </label>
      {rule.mode && errors[rule.code] && <p className="text-[var(--danger)]">{errors[rule.code]}</p>}
      {rule.mode === 'CONDITIONAL' && <>
        {rule.code === 'POTHOLE' ? <>
          {numberFields.map(([key, label]) => <label className="grid gap-1" key={key}>{label}<input className="rg-input" type="number" min={1}
            value={rule[key] ?? ''} onChange={event => changeRule(rule.code, { ...rule, [key]: event.target.value === '' ? undefined : event.target.valueAsNumber })} /></label>)}
          <label className="grid gap-1">Thể tích tối đa (m³)<input className="rg-input" inputMode="decimal" value={rule.maxVolumeM3 || ''}
            onChange={event => changeRule(rule.code, { ...rule, maxVolumeM3: event.target.value })} /></label>
        </> : <label className="grid gap-1">Độ mở dưới (mm)<input className="rg-input" inputMode="decimal" value={rule.maxOpeningMmExclusive || ''}
          onChange={event => changeRule(rule.code, { ...rule, maxOpeningMmExclusive: event.target.value })} /></label>}
        <label className="grid gap-1">Mã kiểm tra, mỗi mã một dòng<textarea className="rg-input" defaultValue={(rule.checkIds ?? []).join('\n')}
          onChange={event => changeRule(rule.code, { ...rule, checkIds: event.target.value.split('\n').map(id => id.trim()).filter(Boolean) })} /></label>
        <label className="grid gap-1">Phương pháp
          <select className="rg-input" value={rule.methodRef || ''} onChange={event => changeRule(rule.code, { ...rule, methodRef: event.target.value })}>
            <option value="">Chọn phương pháp</option>
            {content.methods.filter(method => method.ref.trim()).map((method, index) => <option key={index} value={method.ref}>{method.ref}</option>)}
          </select>
        </label>
      </>}
    </div>)}
    <div className="space-y-2">
      <p className="font-medium">Phương pháp thi công</p>
      {content.methods.map((method, index) => <div key={index} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Mã<input className="rg-input" value={method.ref} onChange={event =>
          update({ ...content, methods: content.methods.map((row, i) => i === index ? { ...row, ref: event.target.value } : row) })} /></label>
        <label className="grid flex-1 gap-1">Mô tả<input className="rg-input" value={method.text} onChange={event =>
          update({ ...content, methods: content.methods.map((row, i) => i === index ? { ...row, text: event.target.value } : row) })} /></label>
        <Button size="sm" variant="secondary" onClick={() => update({ ...content, methods: content.methods.filter((_, i) => i !== index) })}>Bỏ phương pháp</Button>
      </div>)}
      {errors.methods && <p className="text-[var(--danger)]">{errors.methods}</p>}
      <Button size="sm" variant="secondary" onClick={() => update({ ...content, methods: [...content.methods, { ref: '', text: '' }] })}>Thêm phương pháp</Button>
    </div>
  </fieldset>
}

export function OperationalPolicyPanel({ projectId, scope, isPM }: { projectId: string; scope: readonly unknown[]; isPM: boolean }) {
  const [content, setContent] = useState<PolicyContent>()
  const [expiry, setExpiry] = useState('')
  const [reason, setReason] = useState('')
  const [revisionInput, setRevisionInput] = useState('')
  const [revisionId, setRevisionId] = useState('')
  const [showDraft, setShowDraft] = useState(false)
  const command = useOperationalCommand(scope)
  const catalog = useQuery({ queryKey: ['pm13-policy-catalog', ...scope], queryFn: ({ signal }) => pm13Policy.catalog(signal), retry: false })
  const current = useQuery({ queryKey: ['pm13-policy', ...scope, projectId], queryFn: ({ signal }) => pm13Field.policy(projectId, signal), enabled: isPM, retry: false })
  const latest = current.data?.latestDraftId
  const draft = useQuery({ queryKey: ['pm13-policy-draft', ...scope, projectId, latest], enabled: isPM && showDraft && isOperationalId(latest),
    queryFn: ({ signal }) => pm13Policy.draft(projectId, latest!, signal), retry: false })
  const historical = useQuery({ queryKey: ['pm13-policy-revision', ...scope, projectId, revisionId], enabled: isOperationalId(revisionId),
    queryFn: ({ signal }) => pm13Field.policyRevision(projectId, revisionId, signal), retry: false })
  const labels = new Map(catalog.data?.map(row => [row.code, row.name]))
  const mutable = isPM && current.isSuccess && current.data.editLocked === false && catalog.isSuccess
  const version = current.isError ? undefined : current.data
  const draftBase = draft.data?.data.baseRevisionId
  const validBase = draftBase === null ? version?.headRevisionId === null : sameId(draftBase, version?.headRevisionId)
  const parsed = expiry ? parseVietnamDateTime(expiry) : undefined
  const hasIssues = Boolean(content && Object.keys(policyValidation(content)).length) || parsed?.ok === false
  const editor = (input: PolicyContent) => {
    setContent({ rules: input.rules, methods: input.methods, validUntil: input.validUntil })
    setExpiry(input.validUntil ? fieldTimeInput(input.validUntil) : '')
  }
  return <section className="rg-holo-card space-y-3 rounded-2xl p-4 text-sm">
    <h2 className="text-base font-semibold">Chính sách xử lý nhanh theo dự án</h2>
    <OperationalError error={catalog.error} retry={() => void catalog.refetch()} />
    {isPM && current.isPending && <p role="status">Đang kiểm tra chính sách…</p>}
    <OperationalError error={current.error} retry={() => void current.refetch()} />
    {version && <p role="status">{version.ready ? 'Sẵn sàng tạo và giao nhiệm vụ' : 'Chưa đủ điều kiện tạo và giao nhiệm vụ'}
      {version.missingCodes?.length ? ' · Thiếu ' + version.missingCodes.map(code => labels.get(code) || code).join(', ') : ''}
      {version.editLocked ? ' · ' + (version.lockReason || 'Đang khóa sửa') : ''}</p>}
    {version?.current && <details><summary>Phiên bản đang áp dụng {version.current.revisionNo}</summary>
      <PolicyRules content={version.current} labels={labels} />
    </details>}
    {mutable && <div className="flex flex-wrap gap-2">
      {!content && <Button size="sm" variant="secondary" onClick={() => editor(version?.current ?? {
        rules: (catalog.data ?? []).map(({ code }) => ({ code, mode: '' })), methods: [], validUntil: null,
      })}>Soạn nháp</Button>}
      {isOperationalId(latest) && <Button size="sm" variant="secondary" onClick={() => setShowDraft(previous => !previous)}>
        {showDraft ? 'Ẩn nháp đã lưu' : 'Đọc nháp đã lưu'}
      </Button>}
    </div>}
    {showDraft && <OperationalError error={draft.error} retry={() => void draft.refetch()} />}
    {showDraft && draft.isSuccess && <div className="space-y-2">
      <details><summary>Quy tắc trong nháp đã lưu</summary><PolicyRules content={draft.data.data} labels={labels} /></details>
      {!validBase && <p role="alert">Nháp dựa trên phiên bản cũ. Lưu lại trước khi phát hành.</p>}
      {!content && <Button size="sm" variant="secondary" disabled={!mutable} onClick={() => editor(draft.data.data)}>Tiếp tục soạn từ nháp</Button>}
      {!content && version && <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault()
        if (!mutable || !validBase) return
        void command.run(JSON.stringify(['publish', latest, draft.data.etag, reason.trim()]),
          async key => {
            const receipt = await pm13Policy.publish(projectId, version, draft.data, reason, key)
            const fresh = await current.refetch({ throwOnError: true })
            if (!sameId(fresh.data?.headRevisionId, receipt.revisionId)) throw new Error('Phiên bản đọc lại chưa khớp biên nhận phát hành.')
            setShowDraft(false)
            setReason('')
          }, async () => {
            await Promise.all([current.refetch({ throwOnError: true }), draft.refetch({ throwOnError: true })])
          }, 'Đã phát hành chính sách.')
      }}>
        <label className="grid gap-1">Lý do phát hành<input className="rg-input" required value={reason} disabled={command.pending}
          onChange={event => setReason(event.target.value)} /></label>
        <Button type="submit" disabled={!mutable || !validBase || !draft.data.etag || !reason.trim() || command.pending || Object.keys(policyValidation(draft.data.data)).length > 0}>
          Phát hành nháp
        </Button>
      </form>}
    </div>}
    {content && <form className="grid gap-3" onSubmit={event => {
      event.preventDefault()
      if (!mutable || !version || hasIssues) return
      const form = { ...content, validUntil: parsed?.ok ? parsed.isoUtc : null }
      void command.run(JSON.stringify(['save', version.headRevisionId, form]), async key => {
        const receipt = await pm13Policy.save(projectId, version, form, key)
        const [fresh, saved] = await Promise.all([current.refetch({ throwOnError: true }), pm13Policy.draft(projectId, receipt.draftId)])
        if (!sameId(fresh.data?.latestDraftId, receipt.draftId) || saved.data.version !== receipt.version) {
          throw new Error('Nháp đọc lại chưa khớp biên nhận lưu.')
        }
        setContent(undefined)
        setShowDraft(true)
      }, () => current.refetch({ throwOnError: true }), 'Đã lưu nháp chính sách.')
    }}>
      <PolicyEditor content={content} update={setContent} labels={labels} disabled={command.pending || !mutable} />
      <label className="grid max-w-sm gap-1">Hiệu lực đến (giờ Việt Nam)<input type="datetime-local" className="rg-input" value={expiry}
        onChange={event => setExpiry(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={command.pending || !mutable || hasIssues}>Lưu nháp</Button>
        <Button type="button" variant="secondary" disabled={command.pending} onClick={() => setContent(undefined)}>Hủy soạn</Button>
      </div>
    </form>}
    <OperationalError error={command.error} />
    {command.message && <p role="status">{command.message}</p>}
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); setRevisionId(revisionInput.trim()) }}>
      <label className="grid gap-1">Mã phiên bản đã phát hành<input className="rg-input" value={revisionInput} onChange={event => setRevisionInput(event.target.value)} /></label>
      <Button type="submit" variant="secondary" disabled={!isOperationalId(revisionInput.trim())}>Đọc phiên bản</Button>
    </form>
    <OperationalError error={historical.error} retry={() => void historical.refetch()} />
    {historical.isSuccess && <div className="space-y-2">
      <p>Phiên bản {historical.data.revisionNo} · Hiệu lực từ {operationalTime(historical.data.effectiveAt)}</p>
      <PolicyRules content={historical.data} labels={labels} />
    </div>}
  </section>
}
