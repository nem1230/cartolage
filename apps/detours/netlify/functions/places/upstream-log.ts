// Pure formatting for the one log line written per failed upstream call. The line carries the
// endpoint path (no query string, location ids masked), the HTTP status, and Terra's
// `field_errors` message. Never the key, headers, or a response body.

/** Longest `field_errors` message kept in a log line, in characters. */
export const MAX_FIELD_ERRORS_CHARS = 200

const REDACTED = '[redacted]'

/** Path of `url` without the query string, with the location id segment replaced by `{id}`. */
export function upstreamPath(url: string): string {
  let path: string
  try {
    path = new URL(url).pathname
  } catch {
    return '(invalid url)'
  }
  return path.replace(/\/locations\/(?!nearby(?:\/|$))[^/]+/, '/locations/{id}')
}

function redact(text: string, secrets: readonly (string | undefined)[]): string {
  let out = text
  for (const s of secrets) {
    if (s === undefined || s.trim() === '') continue
    out = out.split(s).join(REDACTED)
  }
  return out
}

export interface UpstreamFailure {
  url: string
  status: number
  fieldErrors?: string
}

/**
 * One line, for example
 * `places: upstream /api/locations/nearby -> 400 field_errors="..."`.
 * Every value in `secrets` is replaced by "[redacted]" wherever it appears.
 */
export function formatUpstreamFailure(
  failure: UpstreamFailure,
  secrets: readonly (string | undefined)[],
): string {
  let line = `places: upstream ${upstreamPath(failure.url)} -> ${failure.status}`
  if (failure.fieldErrors !== undefined) {
    const oneLine = redact(failure.fieldErrors, secrets).replace(/\s+/g, ' ').trim()
    line += ` field_errors="${oneLine.slice(0, MAX_FIELD_ERRORS_CHARS)}"`
  }
  return redact(line, secrets)
}
