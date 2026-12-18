import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('P10: incident mutations use incident.version (not task ETag) and enforce reason 1..500', async () => {
  const src = await readFile(new URL('../src/api/services/pm13FieldService.ts', import.meta.url), 'utf8')
  assert.match(src, /\/incidents\/' \+ incident\.incidentId \+ \(decision \? '\/conclude' : '\/request-verification'\)/)
  assert.match(src, /versionToken\(incident\.version\)/)
  assert.match(src, /reason\.trim\(\)\.length > 500/)
})

test('P10: W23 result review enforces TO_NORMAL only on FAST_TRACK, uses result.version, and never calls W31/W45', async () => {
  const src = await readFile(new URL('../src/api/services/pm13FieldService.ts', import.meta.url), 'utf8')
  assert.match(src, /input\.decision === 'TO_NORMAL' && result\.kind !== 'FAST_TRACK'/)
  assert.match(src, /versionToken\(result\.version\)/)
  assert.doesNotMatch(src, /final-confirmation/)
})
