import React, { useCallback, useEffect, useState } from 'react'
import { defectTypeAdminService, type DefectTypeAdmin } from '../../../api/services/defectTypeAdminService'
import { exportError } from '../../../api/services/projectExportService'
import { Empty, Feedback, Loading, Pill, SectionTitle } from '../../../components/ui/PanelKit'

const DEFAULT_DEFECT_VI: Record<string, { name: string; description: string }> = {
  ALLIGATOR_CRACK: {
    name: 'Nứt da cá sấu',
    description: 'Hệ thống vết nứt liên kết dạng lưới trên bề mặt đường do mỏi kết cấu hoặc suy yếu nền.',
  },
  LONGITUDINAL_CRACK: {
    name: 'Nứt dọc mặt đường',
    description: 'Vết nứt chạy song song với tim tuyến mặt đường.',
  },
  OBLIQUE_CRACK: {
    name: 'Nứt xiên mặt đường',
    description: 'Vết nứt tạo góc chéo so với tim tuyến mặt đường.',
  },
  POTHOLE: {
    name: 'Ổ gà',
    description: 'Hố bong bật cục bộ trên mặt đường gây mất an toàn giao thông.',
  },
  REPAIR_PATCH: {
    name: 'Vết vá sửa chữa hiện hữu',
    description: 'Vị trí mặt đường đã được vá hoặc sửa chữa trước đó cần theo dõi tình trạng (không dùng để phân loại lỗi mới).',
  },
  TRANSVERSE_CRACK: {
    name: 'Nứt ngang mặt đường',
    description: 'Vết nứt chạy vuông góc với tim tuyến mặt đường.',
  },
}

const isEnglishDefault = (value?: string | null) =>
  !value?.trim() || /^[A-Za-z0-9\s.,:;'"()/_-]+$/.test(value.trim())

/**
 * Việt hóa 6 loại hư hỏng cố định để hiển thị nhất quán trên toàn hệ thống,
 * tuyệt đối không thay đổi machine code hoặc mapping AI.
 */
export function localizeDefectType(code: string, name?: string | null, description?: string | null) {
  const preset = DEFAULT_DEFECT_VI[code.toUpperCase()]
  if (!preset) {
    return { name: name?.trim() || code, description: description?.trim() || '' }
  }
  return {
    name: isEnglishDefault(name) ? preset.name : name!.trim(),
    description: isEnglishDefault(description) ? preset.description : description!.trim(),
  }
}

/** Supervisor xem danh mục loại hư hỏng cố định (chỉ đọc theo contract BE 12–19/12/2026). */
export const DefectTypeAdminPanel: React.FC = () => {
  const [rows, setRows] = useState<DefectTypeAdmin[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setRows(await defectTypeAdminService.list())
      setError('')
    } catch (e) {
      setRows([])
      setError(`Không đọc được danh mục: ${exportError(e)}`)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  return (
    <div className="space-y-3" data-testid="defect-type-admin">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionTitle>Danh mục loại hư hỏng mặt đường (Cố định — Chỉ đọc)</SectionTitle>
        <Pill tone="neutral">Danh mục cố định</Pill>
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        Danh mục 6 loại hư hỏng được hệ thống chuẩn hóa cố định để đồng bộ mô hình AI và dữ liệu lịch sử (chỉ đọc; không tạo mới hoặc chỉnh sửa loại tùy chỉnh).
      </p>
      <Feedback error={error} message="" />
      {rows === null && <Loading>Đang tải danh mục từ máy chủ…</Loading>}
      {rows && rows.length === 0 && !error && <Empty icon="category">Chưa có loại hư hỏng trong danh mục.</Empty>}
      {rows && rows.length > 0 && (
        <ul className="space-y-2.5">
          {rows.map((r) => {
            const loc = localizeDefectType(r.code, r.name, r.description)
            return (
              <li key={r.code} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[var(--foreground)]">{loc.name}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] bg-[var(--surface-raised)] px-2 py-0.5 rounded border border-[var(--border)]">{r.code}</span>
                  </div>
                  {loc.description && <p className="text-xs text-[var(--text-secondary)]">{loc.description}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Pill tone={r.isActive ? 'ok' : 'neutral'}>{r.isActive ? 'Đang áp dụng' : 'Ngừng áp dụng'}</Pill>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
