import React from 'react'
import { LayoutGrid, Table2 } from 'lucide-react'
import { ButtonGroup } from '@/components/arc/button-group/button-group'
import { CompactStatusBar, type CompactStatusItem } from '@/components/ui/CompactStatusBar'
import { ProjectFilterTab, ProjectViewMode } from './types'

interface ProjectListFiltersProps {
  filterTab: ProjectFilterTab
  onSelectFilterTab: (tab: ProjectFilterTab) => void
  scopedCount?: number
  activeCount?: number
  nearExpiryCount?: number
  pendingAlignmentCount?: number
  closedCount?: number
  searchQuery: string
  onChangeSearchQuery: (query: string) => void
  viewMode: ProjectViewMode
  onChangeViewMode: (mode: ProjectViewMode) => void
}

export const ProjectListFilters: React.FC<ProjectListFiltersProps> = ({
  filterTab,
  onSelectFilterTab,
  scopedCount,
  activeCount,
  nearExpiryCount,
  pendingAlignmentCount,
  closedCount,
  searchQuery,
  onChangeSearchQuery,
  viewMode,
  onChangeViewMode,
}) => {
  const tabs: CompactStatusItem<ProjectFilterTab>[] = [
    { key: 'ALL', label: 'Tất cả', count: scopedCount },
    { key: 'ACTIVE', label: 'Đang hoạt động', count: activeCount, tone: 'success' },
    { key: 'NEAR_EXPIRY', label: 'Sắp hết hạn', count: nearExpiryCount, tone: 'danger' },
    { key: 'PENDING_ALIGNMENT', label: 'Chờ duyệt tuyến', count: pendingAlignmentCount, tone: 'warning' },
    { key: 'CLOSED', label: 'Đã đóng vận hành', count: closedCount, tone: 'neutral' },
  ]

  return (
    <CompactStatusBar
      items={tabs}
      activeKey={filterTab}
      onSelect={onSelectFilterTab}
      ariaLabel="Lọc dự án theo trạng thái"
      search={{
        value: searchQuery,
        onChange: onChangeSearchQuery,
        placeholder: 'Tìm theo tên dự án, mã PRJ, hoặc PM phụ trách...',
        ariaLabel: 'Tìm kiếm dự án',
      }}
      rightSlot={
        <ButtonGroup
          label="Chế độ hiển thị dự án"
          size="sm"
          collapseLabels={false}
          items={[
            {
              id: 'grid',
              label: 'Lưới',
              icon: <LayoutGrid className={viewMode === 'grid' ? 'text-[var(--accent-ink)]' : ''} />,
              iconOnly: true,
              onSelect: () => onChangeViewMode('grid'),
            },
            {
              id: 'table',
              label: 'Bảng',
              icon: <Table2 className={viewMode === 'table' ? 'text-[var(--accent-ink)]' : ''} />,
              iconOnly: true,
              onSelect: () => onChangeViewMode('table'),
            },
          ]}
        />
      }
    />
  )
}
