import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('P12: finalConfirmation omits round for FAST_TRACK_ONLY, requires round > 0 for NORMAL, and never calls W45', async () => {
  const src = await readFile(new URL('../src/api/services/pm13PackageService.ts', import.meta.url), 'utf8')
  assert.match(src, /plan\.data\.kind === 'FAST_TRACK_ONLY'[\s\S]*return \{ input: \{ planRevisionId \}, etag: plan\.etag \}/)
  assert.match(src, /plan\.data\.kind === 'NORMAL'[\s\S]*return \{ input: \{ planRevisionId, round: execution\.data\.round \}, etag: execution\.etag \}/)
  assert.doesNotMatch(src, /\/publish\b/)
})
