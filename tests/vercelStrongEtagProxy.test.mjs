import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSafeUpstreamUrl,
  buildUpstreamHeaders,
  isValidUuid,
  proxyStrongEtagGet,
} from '../api/_lib/strongEtagProxy.js'

function createMockRes() {
  const headers = new Map()
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) {
      headers.set(k.toLowerCase(), v)
    },
    end(chunk) {
      this.body = chunk
    },
  }
}

test('isValidUuid accepts valid UUIDs and blocks path traversal', () => {
  assert.equal(isValidUuid('a4485a1b-de9d-4e7c-bacb-aa9663ace045'), true)
  assert.equal(isValidUuid('../admin'), false)
  assert.equal(isValidUuid('not-a-uuid'), false)
})

test('buildSafeUpstreamUrl locks fixed upstream origin and preserves reportId query string', () => {
  const url = buildSafeUpstreamUrl(
    '/api/v1/cases/a4485a1b-de9d-4e7c-bacb-aa9663ace045/routing',
    '/api/v1/cases/a4485a1b-de9d-4e7c-bacb-aa9663ace045/routing?reportId=dc870b6e-13e2-4ccc-8dc7-14bb4c3a432b',
  )
  assert.equal(
    url,
    'https://roadguardsystem.tail79aea8.ts.net/api/v1/cases/a4485a1b-de9d-4e7c-bacb-aa9663ace045/routing?reportId=dc870b6e-13e2-4ccc-8dc7-14bb4c3a432b',
  )
})

test('buildUpstreamHeaders forces identity encoding, forwards auth headers, and strips hop-by-hop headers', () => {
  const out = buildUpstreamHeaders({
    cookie: 'rg_session=redacted',
    'x-csrf-token': 'csrf123',
    'accept-encoding': 'gzip, deflate, br',
    connection: 'keep-alive',
    host: 'evil.example',
  })
  assert.equal(out['accept-encoding'], 'identity')
  assert.equal(out['cookie'], 'rg_session=redacted')
  assert.equal(out['x-csrf-token'], 'csrf123')
  assert.equal('connection' in out, false)
  assert.equal('host' in out, false)
})

test('proxyStrongEtagGet preserves strong ETag, raw JSON bytes, Set-Cookie, and no-transform headers', async () => {
  const rawJson = '{"version":"AAAAAAAAsus=","caseId":"a4485a1b-de9d-4e7c-bacb-aa9663ace045"}'
  const rawBuf = Buffer.from(rawJson, 'utf8')
  let capturedInit = null
  const mockFetch = async (_url, init) => {
    capturedInit = init
    const hdrs = new Headers({
      etag: '"AAAAAAAAsus="',
      'content-type': 'application/json; charset=utf-8',
      'transfer-encoding': 'chunked',
      'cache-control': 'public, max-age=60',
    })
    hdrs.getSetCookie = () => ['rg_csrf=abc; Path=/; Secure; HttpOnly']
    return {
      status: 200,
      headers: hdrs,
      async arrayBuffer() {
        return rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength)
      },
    }
  }

  const req = {
    method: 'GET',
    url: '/api/v1/cases/a4485a1b-de9d-4e7c-bacb-aa9663ace045',
    headers: { cookie: 'rg_session=redacted', 'accept-encoding': 'br' },
  }
  const res = createMockRes()
  await proxyStrongEtagGet(req, res, '/api/v1/cases/a4485a1b-de9d-4e7c-bacb-aa9663ace045', mockFetch)

  assert.equal(capturedInit.redirect, 'manual')
  assert.equal(capturedInit.headers['accept-encoding'], 'identity')
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers.get('etag'), '"AAAAAAAAsus="')
  assert.equal(res.headers.get('cache-control'), 'private, no-store, no-transform')
  assert.equal(res.headers.get('content-length'), String(rawBuf.length))
  assert.equal(res.headers.has('transfer-encoding'), false)
  assert.deepEqual(res.headers.get('set-cookie'), ['rg_csrf=abc; Path=/; Secure; HttpOnly'])
  assert.equal(Buffer.compare(res.body, rawBuf), 0)
})

test('proxyStrongEtagGet rejects non-GET methods with 405', async () => {
  const res = createMockRes()
  await proxyStrongEtagGet({ method: 'POST', url: '/api/v1/cases/a4485a1b-de9d-4e7c-bacb-aa9663ace045', headers: {} }, res)
  assert.equal(res.statusCode, 405)
  assert.equal(res.headers.get('allow'), 'GET')
})
