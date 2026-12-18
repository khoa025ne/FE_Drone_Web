import { PageHeader } from '../../../components/ui/PageHeader'

interface ResearchHeaderProps {
  selectedProject: string
  onSelectProject: (projectId: string) => void
  projectOptions: { id: string; name: string }[]
}
export function ResearchHeader({ selectedProject, onSelectProject, projectOptions }: ResearchHeaderProps) {
  return <PageHeader title="Đối soát mô hình AI và thực địa" actions={
    <label className="flex max-w-full items-center gap-2 text-sm">
      <span className="shrink-0">Dự án</span>
      <select value={selectedProject} onChange={event => onSelectProject(event.target.value)}
        disabled={!projectOptions.length} className="rg-field min-w-0">
        {!selectedProject && <option value="" disabled>Chọn dự án</option>}
        {projectOptions.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
    </label>
  } />
}
