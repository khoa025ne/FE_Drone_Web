import React from 'react'
import { CountUpNumber } from '../../../components/ui/StateBlocks'
import { CompactStatusBar } from '../../../components/ui/CompactStatusBar'

export interface ApprovalStatsBarProps {
  stats: {
    total: number
    applicable: number
    approved: number
    evidence: number
    reconsider: number
    rejected: number
    pending: number
    percent: number
    approvedArea: number
    totalProposedArea: number
  }
}

export const ApprovalStatsBar: React.FC<ApprovalStatsBarProps> = ({ stats }) => {
  const approvedPct = stats.total > 0 ? (stats.approved / stats.total) * 100 : 0
  const evidencePct = stats.total > 0 ? (stats.evidence / stats.total) * 100 : 0
  const rejectedPct = stats.total > 0 ? (stats.rejected / stats.total) * 100 : 0

  return (
    <section className="rg-holo-card p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display font-bold text-xs sm:text-sm text-[var(--rg-text)]">
            Tiến độ thẩm định kỹ thuật
          </span>
          <span className="font-mono text-[11px] bg-[var(--rg-surface-subtle)] px-2 py-0.5 rounded-md text-[var(--accent-ink)] font-bold border border-[var(--rg-border)] tabular-nums">
            {stats.approved}/{stats.applicable} hạng mục
          </span>
        </div>

        <div className="flex items-center gap-3 flex-1 min-w-[160px] max-w-xs">
          <div className="w-full bg-[var(--rg-surface-subtle)] rounded-full h-2 flex overflow-hidden border border-[var(--rg-border)]">
            <div
              className="bg-[var(--success)] h-full rg-bar-fill"
              style={{ width: `${approvedPct}%` }}
              title={`${stats.approved} Đã duyệt`}
            />
            <div
              className="bg-[var(--info)] h-full rg-bar-fill"
              style={{ width: `${evidencePct}%` }}
              title={`${stats.evidence} Cần bổ sung bằng chứng`}
            />
            <div
              className="bg-[var(--danger)] h-full rg-bar-fill"
              style={{ width: `${rejectedPct}%` }}
              title={`${stats.rejected} Đã hủy`}
            />
          </div>
          <span className="text-xs text-[var(--rg-text-muted)] whitespace-nowrap shrink-0">
            <strong className="text-[var(--rg-text)] font-mono tabular-nums">
              {stats.applicable ? <CountUpNumber value={Math.round(stats.percent)} suffix="%" /> : '—'}
            </strong>
          </span>
        </div>
      </div>

      <CompactStatusBar
        bare
        readOnly
        ariaLabel="Tổng hợp trạng thái hạng mục kỹ thuật"
        items={[
          { key: 'total', label: 'Tổng', count: stats.total },
          { key: 'approved', label: 'Đã duyệt', count: stats.approved, tone: 'success' },
          { key: 'evidence', label: 'Cần bằng chứng', count: stats.evidence, tone: 'info' },
          { key: 'rejected', label: 'Đã hủy', count: stats.rejected, tone: 'danger' },
        ]}
      />
    </section>
  )
}
export default ApprovalStatsBar
