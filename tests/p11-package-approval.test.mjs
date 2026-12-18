import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('P11: pm13Operations.packages supports BE SUP queue enum and sort server-side', async () => {
  const src = await readFile(new URL('../src/api/services/pm13OperationsService.ts', import.meta.url), 'utf8')
  assert.match(src, /'pendingApproval'/)
  assert.match(src, /'newPlans'/)
  assert.match(src, /'resubmittedPlans'/)
  assert.match(src, /'pendingAcceptance'/)
  assert.match(src, /queue\?:\s*OperationsPackageQueue/)
  assert.match(src, /sort\?:\s*string/)
})

test('P11: pm13PackageService distinguishes NORMAL vs FAST_TRACK_ONLY without fake MIXED wire kind', async () => {
  const src = await readFile(new URL('../src/api/services/pm13PackageService.ts', import.meta.url), 'utf8')
  assert.match(src, /kind:\s*'NORMAL' \| 'FAST_TRACK_ONLY'/)
  assert.doesNotMatch(src, /kind:\s*'MIXED'/)
})
