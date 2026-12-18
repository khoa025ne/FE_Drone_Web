export function operationsSourceLink(
  basePath: string,
  sourceKind: string | null | undefined,
  projectId: string | null | undefined,
  sourceId: string | null | undefined,
  taskId?: string | null,
) {
  if ((basePath !== '/pm' && basePath !== '/sup') || !projectId || !sourceId) return undefined
  const query = new URLSearchParams({ projectId })
  const kind = sourceKind?.replace(/_/g, '').toUpperCase()
  switch (kind) {
    case 'DRONEMISSION':
      return basePath === '/pm' ? `/pm/drone-mission/${encodeURIComponent(sourceId)}?${query}` : undefined
    case 'CREWTASK':
      query.set('tab', 'tasks')
      query.set('taskId', sourceId)
      return `${basePath}/field-tasks?${query}`
    case 'CREWRESULT':
      if (!taskId) return undefined
      query.set('tab', 'results')
      query.set('taskId', taskId)
      query.set('resultId', sourceId)
      return `${basePath}/field-tasks?${query}`
    case 'REPAIRPACKAGE':
      query.set('source', 'operations')
      return `${basePath}/proposals/${encodeURIComponent(sourceId)}?${query}`
    case 'CITIZENCASE':
    case 'CASE':
      query.set('caseId', sourceId)
      return `${basePath}/${basePath === '/pm' ? 'ai-inbox' : 'cases'}?${query}`
    default:
      return undefined
  }
}
