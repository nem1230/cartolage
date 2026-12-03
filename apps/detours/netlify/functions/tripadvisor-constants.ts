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

// Overall deadline for one places request, in milliseconds.
export const OVERALL_DEADLINE_MS = 7000
