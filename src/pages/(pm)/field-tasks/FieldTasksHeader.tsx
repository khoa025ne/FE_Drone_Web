import React, { useMemo } from 'react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { CompactStatusBar } from '../../../components/ui/CompactStatusBar'
import type { FieldTask } from '../../../types/domain'

export interface FieldTasksHeaderProps {
  isSupervisor: boolean
  fieldTasks: FieldTask[]
  taskPageReady: boolean
}

export const FieldTasksHeader: React.FC<FieldTasksHeaderProps> = ({
  isSupervisor,
  fieldTasks,
  taskPageReady,
}) => {
  const taskStats = useMemo(() => {
    const assigned = fieldTasks.filter((t) => t.status === 'NewAssigned').length
    const inProgress = fieldTasks.filter((t) => t.status === 'InProgress').length
    const submitted = fieldTasks.filter((t) => t.status === 'Submitted').length
    const verified = fieldTasks.filter((t) => t.status === 'Completed').length
    return { assigned, inProgress, submitted, verified }
  }, [fieldTasks])

  const pageTitle = isSupervisor ? 'Nghiệm thu hiện trường' : 'Nhiệm vụ & Đo đạc hiện trường'

  return (
    <div className="space-y-3">
      <PageHeader title={pageTitle} />

      <CompactStatusBar
        readOnly
        label="Trên trang đang xem"
        ariaLabel="Thống kê trên trang đang xem"
        items={[
          {
            key: 'assigned',
            label: 'Cần thực hiện',
            count: taskPageReady ? taskStats.assigned : '—',
            tone: 'neutral',
            title: 'Số phiếu cần thực hiện trên trang hiện tại',
          },
          {
            key: 'inProgress',
            label: 'Đang đo đạc',
            count: taskPageReady ? taskStats.inProgress : '—',
            tone: 'info',
            title: 'Phiếu đang đo đạc hiện trường',
          },
          {
            key: 'submitted',
            label: 'Đã nộp bản đo',
            count: taskPageReady ? taskStats.submitted : '—',
            tone: 'accent',
            title: 'Đã nộp bản đo, chờ PM thẩm định',
          },
          {
            key: 'verified',
            label: 'Đã hoàn tất',
            count: taskPageReady ? taskStats.verified : '—',
            tone: 'success',
            title: 'Nhiệm vụ hiện trường đã được thẩm định',
          },
        ]}
      />
    </div>
  )
}
export default FieldTasksHeader
