import type { ApiOutput } from "@/lib/api/types"

/** The backend's sync of the groups' short links with the link shortener. Null when it couldn't be read. */
export type ShortLinksStatus = ApiOutput["groups"]["shortLinks"]["status"]

/** What `AGENT_SHORT_LINKS` previews: the sync working, not configured, or failing for hours. */
export type AgentShortLinks = "on" | "off" | "stuck"

type GroupLinks = { link: string | null; joinUrl: string | null }

/** The backend pushes what is pending every few minutes: with nothing taken for this long, something is wrong. */
const STALE_MS = 60 * 60_000

/** Join codes: six characters, without the look-alikes 0, O, 1, I and L (backend README, "Join codes"). */
const JOIN_CODE = /^[2-9A-HJKMNP-Z]{6}$/

/** "K7MX3P" of `https://…/g/K7MX3P`. */
export function joinCodeOf(joinUrl: string) {
  return joinUrl.slice(joinUrl.lastIndexOf("/") + 1)
}

/** The join code somebody searches for, typed in either case or pasted as the whole short link. */
export function joinCodeFrom(query: string): string | null {
  const path = query
    .trim()
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
  const code = joinCodeOf(path).toUpperCase()
  return JOIN_CODE.test(code) ? code : null
}

export function hasJoinCode(group: Pick<GroupLinks, "joinUrl">, code: string | null) {
  return code !== null && group.joinUrl !== null && joinCodeOf(group.joinUrl).toUpperCase() === code
}

/** A group whose current invite link the shortener doesn't have yet. Never while short links are off. */
export function isLinkPending({ link, joinUrl }: GroupLinks, status: ShortLinksStatus | null) {
  return status?.enabled === true && link !== null && joinUrl === null
}

/** Links are waiting, and the shortener hasn't taken any for an hour. */
export function isSyncStale({ enabled, pending, lastSyncedAt }: ShortLinksStatus, now: number) {
  return enabled && pending > 0 && (lastSyncedAt === null || now - lastSyncedAt.getTime() > STALE_MS)
}
