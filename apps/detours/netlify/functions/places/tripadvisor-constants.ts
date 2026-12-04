// The only module that defines these values. The Nearby category values are
// unverified until the human's live check (STOP b).
export const NEARBY_CATEGORY_RESTAURANTS = 'RESTAURANT'
export const NEARBY_CATEGORY_ATTRACTIONS = 'ATTRACTION'

// Candidate review publish-date fields, in priority order. Terra sends `publish_ts` (ISO 8601
// timestamp) on each element of `data` (live Terra reviews response, Dec 3, 2026); the others are
// fallbacks. `travel_date` (month of the trip, e.g. "2026-11") is deliberately not used: it is not
// when the review was published.
export const REVIEW_DATE_FIELDS = [
  'publish_ts',
  'published_date',
  'publishedDate',
  'published_at',
  'created_at',
] as const

// Largest radius Terra's Nearby radius search accepts, in miles. Above this it answers HTTP 400
// with "`radius` cannot be greater than 5.0 MI" (live response, verified Dec 3, 2026). The radius
// search is no longer used (see below); this documents why live coverage can never pass 5 mi.
export const TERRA_MAX_RADIUS_MI = 5

// Nearby search plan. Terra's radius search ignores `sort=rating` and returns the nearest places
// first (all 20 within 0.06 mi of the center in a live test, Dec 3, 2026), while a bounding-box
// search does sort by rating. Boxes are capped at 50 km² ("Bounding box area must not exceed 50
// square kilometers", live 400, Dec 3, 2026). Search and nearby calls also share an account-wide
// limit of 1 request per second with a burst of 5 (Terra "API Access & Rate Limits"; a 12-call
// plan got 429 on the deployed site, Dec 3, 2026). So a plan sends at most 4 Nearby calls: the
// square around a circle of LIVE_MAX_RADIUS_MI split into 2 × 1 boxes (about 47.5 km² each at
// 3 mi), one search per box per category. Terra bills per place returned; 9 per box gives 18 per
// category.
export const TERRA_MAX_BOX_KM2 = 50
export const SEARCH_GRID_COLS = 2
export const SEARCH_GRID_ROWS = 1
export const PLACES_PER_BOX = 9

// Largest radius the 2 × 1 grid covers with every box under TERRA_MAX_BOX_KM2, in miles.
export const LIVE_MAX_RADIUS_MI = 3

// Phoenix city centroid that Terra uses for places it could only geocode approximately, as
// [lng, lat]. Places at this point (to 4 decimals) are dropped. Source: live Terra Nearby
// response, Dec 3, 2026 (latitude 33.44838, longitude -112.07404 on places located elsewhere).
export const APPROXIMATE_CENTROID_LNGLAT: readonly [number, number] = [-112.07404, 33.44838]

// A coordinate pair shared by this many places in one Nearby response is treated as approximate.
export const SHARED_COORDINATE_MIN_PLACES = 3

// Overall deadline for one places request, in milliseconds.
export const OVERALL_DEADLINE_MS = 7000
