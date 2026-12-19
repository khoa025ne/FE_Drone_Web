import React from 'react'
import { Icon } from '../../../components/ui/Icon'
import { severityLabel } from '../../../utils/severity'
import { TriageCase } from './types'

export interface CitizenTriageChildRowProps {
  child: TriageCase
  masterCode: string
  masterProjectName: string
  isSelected: boolean
  isSupervisor?: boolean
  onSelectCase: (c: TriageCase) => void
  onUnlinkReport: (childId: string, e: React.MouseEvent) => void
}

export const CitizenTriageChildRow: React.FC<CitizenTriageChildRowProps> = ({
  child,
  masterCode,
  masterProjectName,
  isSelected,
  isSupervisor = false,
  onSelectCase,
  onUnlinkReport
}) => {
  return (
    <tr
      onClick={() => onSelectCase(child)}
      className={`bg-[var(--surface-subtle)]/70 border-l-2 border-l-[var(--accent-border)] hover:bg-[var(--row-hover)] transition-colors cursor-pointer ${
        isSelected ? 'bg-[var(--selected-bg)] ring-1 ring-[var(--selected-border)]' : ''
      }`}
    >
      {!isSupervisor && (
        <td className="py-2 px-2.5 text-center">
          <Icon name="subdirectory_arrow_right" size={14} className="text-[var(--text-muted)] inline" />
        </td>
      )}
      <td className="py-2 px-2.5">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            {isSupervisor && (
              <Icon name="subdirectory_arrow_right" size={14} className="text-[var(--text-muted)] shrink-0" />
            )}
            <span className="font-mono font-bold text-xs text-[var(--foreground)]">{child.code}</span>
            <span className="text-[9px] font-semibold bg-[var(--surface-muted)] text-[var(--text-secondary)] px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
              Đã gộp trùng
            </span>
          </div>
          <span className="text-[10px] text-[var(--text-muted)] mt-0.5 truncate max-w-[150px]">
            {child.reporter_name ? `${child.reporter_name}` : child.reporter_channel || child.source_label}
          </span>
        </div>
      </td>
      <td className="py-2 px-2 text-center">
        <div className="relative w-12 h-9 rounded overflow-hidden bg-[var(--surface-muted)] border border-[var(--border)] shrink-0 mx-auto">
          <img
            src={child.image_url}
            alt={child.defect_title}
            className="w-full h-full object-cover"
          />
          <div className="absolute bottom-0 inset-x-0 bg-black/75 text-[7px] text-white text-center">
            ĐÃ GỘP
          </div>
        </div>
      </td>
      <td className="py-2 px-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] text-[var(--foreground)] font-medium truncate max-w-[200px]">
            Theo {masterProjectName}
          </span>
          <div className="flex items-center gap-1 text-[10px]">
            <span className="font-mono font-semibold text-[var(--foreground)]">{child.stationing}</span>
            <span className="text-[var(--text-muted)]">• {child.lane}</span>
          </div>
        </div>
      </td>
      <td className="py-2 px-2.5 max-w-[220px]">
        <span className="font-medium text-xs text-[var(--foreground)] truncate block">
          {child.defect_title}
        </span>
        <p className="text-[10px] text-[var(--text-secondary)] italic truncate mt-0.5">
          "{child.description}"
        </p>
      </td>
      <td className="py-2 px-2 text-center whitespace-nowrap">
        <span className="text-[10px] font-semibold text-[var(--text-secondary)] bg-[var(--surface-raised)] px-1.5 py-0.5 rounded border border-[var(--border)] whitespace-nowrap shrink-0">
          {child.severity === 'UNKNOWN' ? 'Chưa xác định' : severityLabel(child.severity)}
        </span>
      </td>
      <td className="py-2 px-2.5 whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)] shrink-0" />
          <span>Gộp vào {masterCode}</span>
        </span>
      </td>
      <td className="py-2 px-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
        {!isSupervisor ? (
          <button
            type="button"
            onClick={(e) => onUnlinkReport(child.id, e)}
            className="px-2 py-1 rounded bg-[var(--surface-raised)] hover:bg-[var(--danger-subtle)] text-[var(--danger)] hover:border-[var(--danger-border)] border border-[var(--border)] text-[10px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
            title="Tách khỏi hồ sơ gốc thành ca độc lập"
          >
            <Icon name="link_off" size={12} />
            <span>Tách</span>
          </button>
        ) : (
          <span className="text-[10px] font-semibold rg-badge-neutral px-2 py-0.5 rounded border whitespace-nowrap shrink-0">
            Đã gộp
          </span>
        )}
      </td>
    </tr>
  )
}
