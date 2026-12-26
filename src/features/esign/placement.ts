import type { Place } from "./places"
import type { BoxPlacement } from "./signature-box"

/**
 * The backend's rules for a signer's places (backend `src/esign/placement.ts`), checked here first so a request is
 * never sent with a box the backend would refuse or move: each box on a page of the document, at least 3% of the page
 * on each side, and wholly inside its page (the backend would clamp it in); 1 to 20 places, one a full signature.
 * Boxes may overlap, as the backend allows.
 */
export const MIN_BOX = 0.03
export const MAX_PLACES = 20

/** Tolerance for fractions rounded on their way to and from the backend (5 decimals). */
const EPSILON = 1e-4

/** Why a box can't be used where it is, or null when it can. */
export function boxProblem(p: BoxPlacement, pageCount: number): string | null {
  const finite = [p.page, p.x, p.y, p.width, p.height].every(Number.isFinite)
  if (!finite || !Number.isInteger(p.page) || p.page < 0 || p.page >= pageCount) return "It isn't on a page."
  if (p.width < MIN_BOX - EPSILON || p.height < MIN_BOX - EPSILON) return "It's too small."
  if (p.width > 1 + EPSILON || p.height > 1 + EPSILON) return "It's larger than its page."
  if (p.x < -EPSILON || p.y < -EPSILON || p.x + p.width > 1 + EPSILON || p.y + p.height > 1 + EPSILON)
    return "It sticks out of its page."
  return null
}

/** Why a signer's places can't be sent, or null when they can. */
export function placesProblem(places: Pick<Place, keyof BoxPlacement | "kind">[], pageCount: number): string | null {
  if (places.length === 0) return "Needs a box to sign in."
  if (places.length > MAX_PLACES) return `At most ${MAX_PLACES} boxes.`
  if (!places.some((p) => p.kind === "signature")) return "Needs one full signature."
  const at = places.findIndex((p) => boxProblem(p, pageCount) !== null)
  if (at < 0) return null
  return `The box on page ${places[at].page + 1}: ${boxProblem(places[at], pageCount)?.toLowerCase()}`
}

/** The box dropped at `left`/`top` (fractions of the page it lands on) with its size in fractions, kept on the page. */
export function dropOnPage(page: number, left: number, top: number, width: number, height: number): BoxPlacement {
  const w = Math.min(Math.max(width, MIN_BOX), 1)
  const h = Math.min(Math.max(height, MIN_BOX), 1)
  return {
    page,
    width: w,
    height: h,
    x: Math.min(Math.max(left, 0), 1 - w),
    y: Math.min(Math.max(top, 0), 1 - h),
  }
}

/** Boxes in reading order: page, then top to bottom, then left to right. */
export function readingOrder<T extends BoxPlacement>(places: T[]): T[] {
  return [...places].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)
}
