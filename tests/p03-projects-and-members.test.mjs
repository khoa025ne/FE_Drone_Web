import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function loadBuildParams() {
  const src = await readFile(new URL('../src/api/services/operationsMembersService.ts', import.meta.url), 'utf8')
  const stripped = src.replace(/import\s+\{\s*apiClient\s*\}\s+from\s+['"]\.\.\/client['"]\r?\n/, 'const apiClient = null as any\n')
  const { code } = await transform(stripped, { loader: 'ts', format: 'esm' })
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`)
}

test('P03 R03: buildOperationsMembersParams enforces exact allowlist (search, role, limit, cursor) and forbids sort', async () => {
  const { buildOperationsMembersParams } = await loadBuildParams()
  const params = buildOperationsMembersParams({
    search: '  Nguyễn Văn A  ',
    role: 'CREW',
    limit: 25,
    cursor: 'cur-1',
    ...({ sort: 'name', status: 'ACTIVE' }),
  })
  assert.deepEqual(params, {
    search: 'Nguyễn Văn A',
    role: 'CREW',
    limit: 25,
    cursor: 'cur-1',
  })
  assert.equal('sort' in params, false, 'GET P/operations/members must never send sort')
  assert.equal('status' in params, false, 'GET P/operations/members must never send status')
})

test('P03 R02: ProjectList restricts project creation to SUPERVISOR only', async () => {
  const src = await readFile(new URL('../src/pages/(pm)/ProjectList.tsx', import.meta.url), 'utf8')
  assert.match(src, /const isSupervisor = user\?\.role === RoleCode\.SUPERVISOR/)
  assert.match(src, /if\s*\(!isSupervisor\)\s*return/)
})

test('P03: projectCatalog supports server sort=name head read and Vietnam effective day', async () => {
  const src = await readFile(new URL('../src/api/services/projectCatalog.ts', import.meta.url), 'utf8')
  assert.match(src, /readProjectCatalogHead/)
  assert.match(src, /projectEffectiveDay/)
  assert.match(src, /7 \* 3600_000/)
})
