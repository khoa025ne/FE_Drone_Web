import React, { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '../../store/authStore'
import { defectSourceGps, defectSourcesService } from '../../api/services/defectSourcesService'
import { readTaskMapGeometry, proposedOffsetPoint } from '../../api/services/fieldTaskMapService'
import { fieldMapPhotos, proposedMapOffsets, validMapPoint } from '../../utils/fieldTaskMapData'
import { RouteMap, type RouteGpsMarker } from './TaskRouteMap'
import type { FieldTaskMapProps } from './FieldTaskMapButton'
import { EvidencePhoto } from '../../pages/(sup)/evidence-closeout/EvidencePhoto'
import { fieldPhotoGps, fieldTime } from '../../pages/(pm)/field-tasks/FieldSubmissionBlock'
const emptyCoords: [number,number][]=[]
const emptySegments: Awaited<ReturnType<typeof readTaskMapGeometry>>['segments']=[]
const kinds={BEFORE:{label:'Ảnh trước sửa chữa',color:'#9333ea'},AFTER:{label:'Ảnh sau sửa chữa',color:'#16a34a'},MEASUREMENT:{label:'Ảnh đo đạc',color:'#ea580c'}}
export default function FieldTaskLocationMap({task,submission,repair}:FieldTaskMapProps) {
  const epoch=useAuthStore(s=>s.authEpoch)
  const geometry=useQuery({queryKey:['field-task-map-geometry',epoch,task.projectId,task.id,task.routeVersionId,task.segmentSetId],queryFn:({signal})=>readTaskMapGeometry(task,signal),retry:false,refetchOnWindowFocus:false})
  const official=useQuery({queryKey:['field-task-map-defect',epoch,task.projectId,task.defectId],queryFn:({signal})=>defectSourcesService.page(task.projectId,task.defectId,undefined,signal),enabled:!!task.defectId,retry:false,refetchOnWindowFocus:false})
  const photos=useMemo(()=>fieldMapPhotos(task,submission,repair),[task,submission,repair])
  const [selected,setSelected]=useState<string>()
  const photo=photos.find(p=>p.fileId===selected)
  const markers=useMemo(()=>{
    const result:RouteGpsMarker[]=[]
    const gps=official.data?.location && defectSourceGps(official.data.location)
    if (gps) {const [lat,lng]=gps.split(',').map(Number);if(validMapPoint([lng,lat]))result.push({point:[lng,lat],label:'Khiếm khuyết',color:'#dc2626'})}
    for (const [i,p] of photos.entries()) {
      const kind=kinds[p.purpose as keyof typeof kinds]
      result.push({point:[p.coordinates!.longitude,p.coordinates!.latitude],label:kind.label+' '+(i+1),color:kind.color,onClick:()=>setSelected(p.fileId)})
    }
    if (geometry.data) for (const [i,offset] of proposedMapOffsets(task,repair?.itemId).entries()) {
      const point=proposedOffsetPoint(geometry.data.geometry,offset)
      if(point)result.push({point,label:'PM đề xuất'+(i?' · Cuối':''),color:'#2563eb'})
    }
    return result
  },[official.data,photos,geometry.data,task,repair?.itemId])
  const coords=geometry.data?.coords ?? emptyCoords
  const segments=geometry.data?.segments ?? emptySegments
  return <div className="space-y-3 text-sm text-[var(--foreground)]">
    {geometry.data?.name && <p className="font-semibold">{geometry.data.name}</p>}
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">{[{label:'Khiếm khuyết',color:'#dc2626'},...Object.values(kinds),{label:'PM đề xuất',color:'#2563eb'}].map(k=><span key={k.label} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full" style={{backgroundColor:k.color}}/>{k.label}</span>)}</div>
    {geometry.isPending && <p role="status">Đang đọc tuyến đã ghim…</p>}
    {geometry.isError && <p role="alert">Không đọc được hình học tuyến của nhiệm vụ. <button type="button" className="underline" onClick={()=>void geometry.refetch()}>Thử lại</button></p>}
    {!!geometry.data?.warnings.length && <p role="alert">{geometry.data.warnings.join(' ')} <button type="button" className="underline" onClick={()=>void geometry.refetch()}>Thử lại</button></p>}
    {official.isError && <p role="alert">Không đọc được vị trí khiếm khuyết. <button type="button" className="underline" onClick={()=>void official.refetch()}>Thử lại</button></p>}
    {(coords.length>0 || markers.length>0) && <RouteMap readOnly singlePoint={false} coords={coords} segments={segments} markers={markers} sourcesReady={!geometry.isPending&&!official.isLoading} reference={null} start={null} end={null} onPick={()=>{}}/>}
    {!geometry.isPending&&!official.isLoading&&!coords.length&&!markers.length && <p>Chưa có tọa độ vị trí hoặc GPS ảnh hợp lệ.</p>}
    {photo && <div className="rounded-xl border border-[var(--border)] p-3 space-y-2">
      <p className="font-semibold">{kinds[photo.purpose as keyof typeof kinds].label}</p>
      <div className="h-64 sm:h-80"><EvidencePhoto key={photo.fileId} projectId={task.projectId} photo={photo} alt="Minh chứng tại vị trí đã chọn" fit="contain" zoomable={false}/></div>
      <p>{fieldPhotoGps(photo.coordinates)}</p>{photo.capturedAt&&<p>Chụp lúc {fieldTime(photo.capturedAt)}</p>}
    </div>}
  </div>
}
