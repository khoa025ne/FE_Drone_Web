import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('P07: droneMissionService enforces PM-only role and W32 dueAt/MISSION_POSITIONS contract', async () => {
  const src = await readFile(new URL('../src/api/services/droneMissionService.ts', import.meta.url), 'utf8')
  assert.match(src, /user\?\.role !== RoleCode\.PROJECT_MANAGER/)
  assert.match(src, /dueAt:\s*string/)
  assert.match(src, /planMode\?:\s*'MISSION_POSITIONS'/)
  assert.match(src, /\/operations\/drone-missions/)
})

test('P07: droneRegistryService supports SUP search, status, and sort enum (serialNoAsc/Desc, modelAsc/Desc)', async () => {
  const src = await readFile(new URL('../src/api/services/droneRegistryService.ts', import.meta.url), 'utf8')
  assert.match(src, /'serialNoAsc' \| 'serialNoDesc' \| 'modelAsc' \| 'modelDesc'/)
  assert.match(src, /options\?:\s*\{\s*search\?:\s*string;\s*sort\?:\s*DroneSort\s*\}/)
})
