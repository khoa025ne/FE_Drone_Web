import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { transform } from 'esbuild'

const stripImports = (src) => src.replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?\r?\n?/gm, '')

test('sourceVideoService probes preview Range in diagnose mode and recovers 401, 409 and 416', async () => {
  const src = await readFile(new URL('../src/api/services/sourceVideoService.ts', import.meta.url), 'utf8')
  const { code } = await transform(stripImports(src), { loader: 'ts', format: 'esm' })

  const fileId = '11111111-2222-3333-4444-555555555555'
  const contentPath = `/api/v1/files/${fileId}/preview/content`
  let authState = { isAuthenticated: true, authEpoch: 5, user: { id: 'pm-1', role: 'PROJECT_MANAGER' }, recoverSession: async () => { recoverCalls++ } }
  let recoverCalls = 0
  let fetchCalls = 0
  let firstRange401 = true
  let transientRangeStatus = null
  let metadataReads = 0

  const prevFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    fetchCalls++
    assert.equal(url, contentPath)
    assert.equal(init.headers.Range, 'bytes=0-0')
    if (firstRange401) {
      firstRange401 = false
      return new Response('', { status: 401 })
    }
    if (transientRangeStatus) {
      const status = transientRangeStatus
      transientRangeStatus = null
      return new Response(status === 409 ? '{"code":"preview_not_ready"}' : '', { status })
    }
    return new Response('x', {
      status: 206,
      headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-0/1024' },
    })
  }

  try {
    globalThis.__g04VideoDeps = {
      apiClient: {
        get: async () => {
          metadataReads++
          return { data: {
            sourceVideoFileId: fileId,
            status: 'READY',
            contentPath,
            mediaType: 'video/mp4',
            sizeBytes: 1024,
          } }
        },
      },
      useAuthStore: { getState: () => authState },
      devFileBearerHeader: () => ({}),
    }
    const header = 'const { apiClient, useAuthStore, devFileBearerHeader } = globalThis.__g04VideoDeps\n'
    const { sourceVideoService } = await import('data:text/javascript;base64,' + Buffer.from(header + code).toString('base64'))

    const ref = { fileId, purpose: 'SURVEY_VIDEO' }
    const ctl = new AbortController()

    // 1. Default preview (diagnosePlayback=false) skips eager Range probe
    const fast = await sourceVideoService.openPreview(ref, ctl.signal, false, false)
    assert.equal(fast.status, 'READY')
    assert.equal(fetchCalls, 0)
    assert.equal(recoverCalls, 0)

    // 2. Diagnose mode (diagnosePlayback=true) probes Range 0-0 and recovers once on 401
    const diag = await sourceVideoService.openPreview(ref, ctl.signal, false, true)
    assert.equal(diag.status, 'READY')
    assert.equal(diag.stream.rangeSupported, true)
    assert.equal(fetchCalls, 2)
    assert.equal(recoverCalls, 1)

    for (const status of [409, 416]) {
      const readsBefore = metadataReads
      transientRangeStatus = status
      const preview = await sourceVideoService.openPreview(ref, ctl.signal, false, true)
      assert.equal(preview.stream.rangeSupported, true)
      assert.equal(metadataReads - readsBefore, 2)
    }
  } finally {
    globalThis.fetch = prevFetch
  }
})

test('MissionViewport preserves 5ddc8c0 (+0.5ms detection seek) and ea95e39 (seek presentation guard) without reverting Khoa #F97316 tokens', async () => {
  const viewportSrc = await readFile(new URL('../src/pages/(pm)/drone-review/MissionViewport.tsx', import.meta.url), 'utf8')
  const hookSrc = await readFile(new URL('../src/pages/(pm)/drone-review/useDroneMissionReview.ts', import.meta.url), 'utf8')
  const scrubberSrc = await readFile(new URL('../src/pages/(pm)/drone-review/MissionScrubber.tsx', import.meta.url), 'utf8')

  // 5ddc8c0: +0.5ms detection seek target
  assert.ok(viewportSrc.includes('detection ? ms + 0.5 : ms'))
  // ea95e39: expectedDetectionMs & pendingSelection presentation guards
  assert.ok(viewportSrc.includes('pendingSelection'))
  assert.ok(viewportSrc.includes('expectedDetectionMs'))
  // 59fcca6: memoized timeline markers
  assert.ok(scrubberSrc.includes('useMemo'))
  // Khoa UI tokens preserved (no #C9A227 regression)
  assert.equal(viewportSrc.includes('#C9A227'), false)
  assert.equal(hookSrc.includes('#C9A227'), false)
})
