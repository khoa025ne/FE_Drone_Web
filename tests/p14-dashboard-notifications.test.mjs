import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function loadDashboardExt() {
  const src = await readFile(new URL('../src/api/services/operationsDashboardService.ts', import.meta.url), 'utf8')
  const marker = 'export interface OperationsPriorityItem'
  const slice = 'const operationsSourceLink = (b: string, k: string, p: string, id: string) => `${b}/${k.toLowerCase()}/${id}?projectId=${p}`\nconst apiClient: any = null\nfunction readOperationsPage(d: any) { return d }\n' + src.slice(src.indexOf(marker))
  const { code } = await transform(slice, { loader: 'ts', format: 'esm' })
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`)
}

test('P14 C04: operationsPriorityTarget maps 4 BE sourceKinds and returns null for unknown kind', async () => {
  const mod = await loadDashboardExt()
  const base = { id: 'res-1', projectId: 'prj-1', targetId: 'tgt-1', overdue: true }
  assert.ok(mod.operationsPriorityTarget({ ...base, sourceKind: 'CREW_TASK' }, 'pm')?.includes('tgt-1'))
  assert.equal(mod.operationsPriorityTarget({ ...base, sourceKind: 'CREW_RESULT' }, 'pm'), '/pm/field-tasks?projectId=prj-1&taskId=tgt-1&resultId=res-1')
  assert.ok(mod.operationsPriorityTarget({ ...base, sourceKind: 'REPAIR_PACKAGE' }, 'sup')?.includes('/sup/'))
  assert.equal(mod.operationsPriorityTarget({ ...base, sourceKind: 'DEADLINE_CLOCK' }, 'sup'), '/sup/notifications?dutyProject=prj-1&clockId=res-1#duty-clocks')
  assert.equal(mod.operationsPriorityTarget({ ...base, sourceKind: 'UNKNOWN_FUTURE_KIND' }, 'pm'), null)
})

test('P14 4.2: serializeMapBbox validates WGS84 and enforces <= 10 degrees per axis', async () => {
  const { serializeMapBbox } = await loadDashboardExt()
  assert.equal(serializeMapBbox({ west: 105.5, south: 10.2, east: 106.5, north: 11.2 }), '105.5,10.2,106.5,11.2')
  assert.throws(() => serializeMapBbox({ west: 100, south: 10, east: 111, north: 12 }), /10 độ/)
  assert.throws(() => serializeMapBbox({ west: 106, south: 10, east: 105, north: 12 }), /bbox/)
})

test('P14: notificationService.markAllRead supports optional projectId scope', async () => {
  const src = await readFile(new URL('../src/api/services/notificationService.ts', import.meta.url), 'utf8')
  assert.match(src, /async markAllRead\(through\?:string,\s*projectId\?:string\)/)
  assert.match(src, /projectId\?:string/)
})
