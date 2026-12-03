// Thin Netlify handler for GET /api/places. All logic lives in places-core.ts.
// Server code only: no React, no browser APIs, no logging of place content. The only log line is
// the one per failed upstream call built by upstream-log.ts (path, status, field_errors message).
import { runPlacesRequest, validateParams, type PlacesStatus } from './places-core'
import { OVERALL_DEADLINE_MS } from './tripadvisor-constants'

const JSON_HEADERS = { 'Content-Type': 'application/json' }

function jsonResponse(
  status: number,
  body: unknown,
  upstreamCalls: number,
  partial: boolean,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...JSON_HEADERS,
      'X-Upstream-Calls': String(upstreamCalls),
      'X-Partial': String(partial),
      ...extraHeaders,
    },
  })
}

const FAILURE_STATUS: Record<Exclude<PlacesStatus, 'ok'>, { code: number; error: string }> = {
  'rate-limited': { code: 429, error: 'Upstream rate limit reached' },
  'upstream-auth': { code: 502, error: 'Upstream rejected the credentials' },
  'upstream-bad-request': { code: 502, error: 'Upstream rejected the search parameters' },
  'all-nearby-failed': { code: 502, error: 'Upstream search failed' },
  'deadline-exceeded': { code: 502, error: 'Upstream search timed out' },
}

export default async function handler(req: Request): Promise<Response> {
  const startMs = Date.now()
  const deadline = { atMs: startMs + OVERALL_DEADLINE_MS, now: Date.now }

  const env = {
    TRIPADVISOR_API_KEY: process.env.TRIPADVISOR_API_KEY,
    TRIPADVISOR_REFERER: process.env.TRIPADVISOR_REFERER,
  }

  const searchParams = new URL(req.url).searchParams
  const query: Record<string, unknown> = {}
  for (const name of ['lat', 'lng', 'radiusMi']) {
    const value = searchParams.get(name)
    if (value !== null) query[name] = value
  }
  const params = validateParams(query)
  if ('error' in params) return jsonResponse(400, { error: params.error }, 0, false)

  if (env.TRIPADVISOR_API_KEY === undefined || env.TRIPADVISOR_API_KEY.trim() === '') {
    return jsonResponse(503, { error: 'Live data is not configured' }, 0, false)
  }

  const result = await runPlacesRequest(params, {
    fetchImpl: fetch,
    env,
    deadline,
    log: (line) => console.warn(line),
  })

  if (result.status === 'ok' && result.collection !== undefined) {
    // Tells the client the live search covered a smaller circle than it asked for.
    return jsonResponse(200, result.collection, result.upstreamCalls, result.partial, {
      'X-Live-Radius-Mi': String(result.liveRadiusMi),
      'X-Radius-Clamped': String(result.radiusClamped),
    })
  }
  const failure = FAILURE_STATUS[result.status === 'ok' ? 'all-nearby-failed' : result.status]
  return jsonResponse(failure.code, { error: failure.error }, result.upstreamCalls, false)
}
