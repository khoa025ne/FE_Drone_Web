import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '../../../store/authStore'
import { readRepairLocation, type RepairLocationPins } from '../../../api/services/repairLocationInstructions'
import { serializeTaskLocation } from '../../../utils/taskLocationInstructions'

export function RepairLocationPanel({projectId,itemId,obligationId,pins,human='',observed,label='Phạm vi chính thức được giao'}:{projectId:string;itemId:string;obligationId:string;pins:RepairLocationPins;human?:string;observed?:number|null;label?:string}) {
  const epoch = useAuthStore(s=>s.authEpoch)
  const result = useQuery({queryKey:['repair-task-location',epoch,projectId,itemId,obligationId,pins],queryFn:()=>readRepairLocation(projectId,itemId,obligationId,pins),retry:false,staleTime:0})
  const location = result.data?.location
  let length: number | null = null, error = ''
  try { if(result.data) length=serializeTaskLocation(location ?? null,human).length } catch(e) {error=(e as Error).message}
  return <section className="space-y-1 rounded-lg border border-[var(--border)] p-3 text-xs">
    <h6 className="font-semibold">{label}</h6>
    {result.isPending && <p role="status">Đang đọc phạm vi…</p>}
    {result.isError && <p role="alert">Không đối chiếu được phạm vi chính thức. Hãy đọc lại nguồn giao việc.</p>}
    {location && <><p>Phạm vi dọc {location.fromMeters} – {location.toMeters} m · Độ lệch ngang {location.offsetFromMeters} – {location.offsetToMeters} m</p></>}
    {result.data?.issue && <p>{result.data.issue}</p>}
    {typeof observed==='number' && Number.isFinite(observed) && <p>Khoảng dọc từ đầu tuyến Crew khai báo: {observed} m. Chưa đủ căn cứ chuyển hệ để tính số mét vượt phạm vi.</p>}
    {length!==null && <p>Chỉ dẫn gồm phạm vi: {length}/1000 ký tự</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
