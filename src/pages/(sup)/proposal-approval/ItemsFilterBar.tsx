import React from 'react'
import { CompactStatusBar, type CompactStatusItem } from '../../../components/ui/CompactStatusBar'

export interface ItemsFilterBarProps {
  isSupervisor: boolean
  filterTab: 'ALL' | 'PENDING' | 'APPROVED' | 'REQUEST_EVIDENCE' | 'REJECTED'
  setFilterTab: (tab: 'ALL' | 'PENDING' | 'APPROVED' | 'REQUEST_EVIDENCE' | 'REJECTED') => void
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>
  searchTerm: string
  setSearchTerm: (term: string) => void
  stats: {
    total: number
    approved: number
    evidence: number
    reconsider: number
    rejected: number
    pending: number
  }
  displayedCount: number
  filteredCount: number
}

export const ItemsFilterBar: React.FC<ItemsFilterBarProps> = ({
  isSupervisor,
  filterTab,
  setFilterTab,
  setCurrentPage,
  searchTerm,
  setSearchTerm,
  stats,
}) => {
  const tabs: CompactStatusItem<ItemsFilterBarProps['filterTab']>[] = [
    { key: 'ALL', label: 'Tất cả', count: stats.total },
    { key: 'PENDING', label: 'Chờ thẩm định', count: stats.pending, tone: 'warning' },
    { key: 'APPROVED', label: 'Đã duyệt', count: stats.approved, tone: 'success' },
    {
      key: 'REQUEST_EVIDENCE',
      label: 'Cần khắc phục',
      count: stats.evidence + stats.reconsider,
      tone: 'info',
    },
    { key: 'REJECTED', label: 'Đã hủy', count: stats.rejected, tone: 'danger' },
  ]

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display font-bold text-base text-[var(--rg-text)]">
          Danh sách hạng mục kỹ thuật
        </h2>
        <p className="text-xs text-[var(--rg-text-muted)]">
          {isSupervisor
            ? 'Thẩm định hồ sơ hư hỏng, khối lượng kỹ thuật và giải pháp đề xuất'
            : 'Kiểm tra giải pháp kỹ thuật và phân công tổ thi công'}
        </p>
      </div>

      <CompactStatusBar
        bare
        items={tabs}
        activeKey={filterTab}
        onSelect={(key) => {
          setFilterTab(key)
          setCurrentPage(1)
        }}
        ariaLabel="Lọc hạng mục kỹ thuật theo trạng thái"
        search={{
          value: searchTerm,
          onChange: (val) => {
            setSearchTerm(val)
            setCurrentPage(1)
          },
          placeholder: 'Tìm theo mã hạng mục, hư hỏng, lý trình, giải pháp...',
          ariaLabel: 'Tìm kiếm hạng mục kỹ thuật',
        }}
      />
    </div>
  )
}
