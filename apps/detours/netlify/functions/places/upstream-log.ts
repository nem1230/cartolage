// Pure formatting for the function's log lines. A failed upstream call gives one line with the
// endpoint path (no query string, location ids masked), the HTTP status, and Terra's
// `field_errors` message. Each Nearby search and each reviews call without dates gives one line of
// counts. Never the key, headers, place names, review text, or a response body.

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

/** Counts only, for example `places: nearby RESTAURANT returned 20, parsed 18, approximate 3`. */
export function formatNearbySummary(
  category: string,
  counts: { returned: number; parsed: number; approximate: number },
): string {
  return `places: nearby ${category} returned ${counts.returned}, parsed ${counts.parsed}, approximate ${counts.approximate}`
}

/** For a successful reviews call that gave no usable dates. Counts only: no id, name, or text. */
export function formatReviewsWithoutDates(reviewCount: number): string {
  return `places: reviews returned ${reviewCount} reviews, no dates`
}
