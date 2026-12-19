const UPSTREAM_ORIGIN = 'https://roadguardsystem.tail79aea8.ts.net'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ALLOWED_REQUEST_HEADERS = [
  'cookie',
  'authorization',
  'x-csrf-token',
  'origin',
  'referer',
  'accept',
  'accept-language',
  'if-none-match',
  'if-match',
  'x-request-id',
]

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-encoding',
  'content-length',
  'cache-control',
  'cdn-cache-control',
  'vercel-cdn-cache-control',
  'set-cookie',
])

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value)
}

export function buildSafeUpstreamUrl(pathname, rawReqUrl) {
  const incoming = new URL(rawReqUrl || pathname, 'https://placeholder.local')
  const target = new URL(pathname, UPSTREAM_ORIGIN)
  target.search = incoming.search
  if (target.origin !== UPSTREAM_ORIGIN) {
    throw new Error('Blocked upstream origin outside allowlist')
  }
  return target.toString()
}

export function buildUpstreamHeaders(reqHeaders = {}) {
  const out = {
    'accept-encoding': 'identity',
    'x-forwarded-proto': 'https',
  }
  for (const key of ALLOWED_REQUEST_HEADERS) {
    const val = reqHeaders[key]
    if (typeof val === 'string' && val.length > 0) {
      out[key] = val
    } else if (Array.isArray(val) && val.length > 0) {
      out[key] = val.join('; ')
    }
  }
  return out
}

export async function proxyStrongEtagGet(req, res, upstreamPathname, fetchImpl = fetch) {
  if (req.method !== 'GET') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET')
    res.setHeader('Cache-Control', 'private, no-store, no-transform')
    res.end('Method Not Allowed')
    return
  }

  let targetUrl
  try {
    targetUrl = buildSafeUpstreamUrl(upstreamPathname, req.url)
  } catch {
    res.statusCode = 400
    res.setHeader('Cache-Control', 'private, no-store, no-transform')
    res.end('Bad Request')
    return
  }

  const upstreamHeaders = buildUpstreamHeaders(req.headers)
  const upstreamRes = await fetchImpl(targetUrl, {
    method: 'GET',
    headers: upstreamHeaders,
    redirect: 'manual',
  })

  const rawBody = Buffer.from(await upstreamRes.arrayBuffer())

  res.statusCode = upstreamRes.status
  upstreamRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (!HOP_BY_HOP_HEADERS.has(lower)) {
      res.setHeader(key, value)
    }
  })

  if (typeof upstreamRes.headers.getSetCookie === 'function') {
    const setCookies = upstreamRes.headers.getSetCookie()
    if (setCookies.length > 0) {
      res.setHeader('Set-Cookie', setCookies)
    }
  }

  res.setHeader('Cache-Control', 'private, no-store, no-transform')
  res.setHeader('CDN-Cache-Control', 'no-store')
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
  res.setHeader('Content-Length', String(rawBody.length))
  res.setHeader('X-RoadGuard-Proxy', 'strong-etag-fn')
  res.end(rawBody)
}
