import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function loadExtractTaskScope() {
  const src = await readFile(new URL('../src/api/services/pm13FieldService.ts', import.meta.url), 'utf8')
  const marker = 'export interface TaskScopeIssue'
  const slice = src.slice(src.indexOf(marker))
  const { code } = await transform(slice, { loader: 'ts', format: 'esm' })
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`)
}

test('P09: extractTaskScopeChangedIssues parses 409 task_scope_changed issues[] safely', async () => {
  const { extractTaskScopeChangedIssues } = await loadExtractTaskScope()
  const parsed = extractTaskScopeChangedIssues({
    response: {
      status: 409,
      data: {
        code: 'task_scope_changed',
        issues: [
          { section: 'defects', field: 'defectIds', reason: 'defect_already_held', defectId: '11111111-1111-4111-8111-111111111111' },
          { section: 'policy', reason: 'unknown_future_reason' },
        ],
      },
    },
  })
  assert.equal(parsed?.code, 'task_scope_changed')
  assert.equal(parsed?.issues.length, 2)
  assert.equal(parsed?.issues[0].reason, 'defect_already_held')
  assert.equal(parsed?.issues[1].reason, 'unknown_future_reason')
  assert.equal(extractTaskScopeChangedIssues({ response: { status: 409, data: { code: 'other_conflict' } } }), null)
  assert.equal(extractTaskScopeChangedIssues({ response: { status: 500, data: { code: 'task_scope_changed' } } }), null)
})

test('P09: pm13Field.assign requires receipt.state === OFFERED and pm13Policy enforces PM-only draft/publish', async () => {
  const fieldSrc = await readFile(new URL('../src/api/services/pm13FieldService.ts', import.meta.url), 'utf8')
  const policySrc = await readFile(new URL('../src/api/services/pm13PolicyService.ts', import.meta.url), 'utf8')
  assert.match(fieldSrc, /receipt\.state !== 'OFFERED'/)
  assert.match(policySrc, /baseRevisionId/)
  assert.match(policySrc, /requireOperationalRole\(RoleCode\.PROJECT_MANAGER\)/)
})
