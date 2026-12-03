// The only module that defines these values. The Nearby category values are
// unverified until the human's live check (STOP b).
export const NEARBY_CATEGORY_RESTAURANTS = 'RESTAURANT'
export const NEARBY_CATEGORY_ATTRACTIONS = 'ATTRACTION'

// Candidate review date fields, in priority order.
export const REVIEW_DATE_FIELDS = [
  'published_date',
  'publishedDate',
  'published_at',
  'created_at',
  'travel_date',
] as const

// Largest radius Terra's Nearby search accepts, in miles. Above this it answers HTTP 400 with
// "`radius` cannot be greater than 5.0 MI" (live response, verified Dec 3, 2026).
export const TERRA_MAX_RADIUS_MI = 5

// Overall deadline for one places request, in milliseconds.
export const OVERALL_DEADLINE_MS = 7000
