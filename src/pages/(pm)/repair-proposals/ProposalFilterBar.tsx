import React from 'react'
import { RotateCcw } from 'lucide-react'
import { Button as ArcButton } from '@/components/arc/button/button'
import { CompactStatusBar, type CompactStatusItem } from '@/components/ui/CompactStatusBar'

export interface ProposalFilterBarProps {
  searchTerm: string
  onSearchChange: (val: string) => void
  activeFilterTab: 'ALL' | 'SUBMITTED' | 'DECIDED' | 'DISPATCHED' | 'DRAFT'
  onTabChange: (tab: 'ALL' | 'SUBMITTED' | 'DECIDED' | 'DISPATCHED' | 'DRAFT') => void
  stats?: {
    total: number
    draft: number
    submitted: number
    decided: number
    dispatched: number
  }
  onSetPage: (page: number) => void
  advScale: string
  onScaleFilterChange: (scale: string) => void
  advContractor: string
  onContractorFilterChange: (contractor: string) => void
  onResetFilters: () => void
}

export const ProposalFilterBar: React.FC<ProposalFilterBarProps> = ({
  searchTerm,
  onSearchChange,
  activeFilterTab,
  onTabChange,
  stats,
  onSetPage,
  advScale,
  advContractor,
  onResetFilters,
}) => {
  const tabs: CompactStatusItem<ProposalFilterBarProps['activeFilterTab']>[] = [
    { key: 'ALL', label: 'Tất cả', count: stats?.total },
    { key: 'SUBMITTED', label: 'Chờ duyệt', count: stats?.submitted, tone: 'warning' },
    { key: 'DECIDED', label: 'Có kết quả xử lý', count: stats?.decided, tone: 'success' },
    { key: 'DISPATCHED', label: 'Đã giao việc', count: stats?.dispatched, tone: 'info' },
    { key: 'DRAFT', label: 'Chờ chuẩn bị / giao', count: stats?.draft, tone: 'neutral' },
  ]

  const hasReset = advScale !== 'ALL' || advContractor !== 'ALL'

  return (
    <CompactStatusBar
      bare
      items={tabs}
      activeKey={activeFilterTab}
      onSelect={onTabChange}
      ariaLabel="Lọc gói đề xuất theo trạng thái"
      search={{
        value: searchTerm,
        onChange: (val) => {
          onSearchChange(val)
          onSetPage(1)
        },
        placeholder: 'Tìm theo mã gói, tên công việc hoặc lý trình...',
        ariaLabel: 'Tìm kiếm gói đề xuất',
      }}
      rightSlot={
        hasReset ? (
          <ArcButton variant="ghost" size="sm" onClick={onResetFilters}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại</span>
          </ArcButton>
        ) : undefined
      }
    />
  )
}

export default ProposalFilterBar
