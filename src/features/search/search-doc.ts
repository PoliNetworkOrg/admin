import type { StatusTone } from "@/components/primitives"

/** Something a result is found by that its row doesn't show: the row says which one matched. */
export type SearchFact = {
  label: string
  value: string
  /** An identifier, found by its beginning or as a whole like the `keys`: an email, a phone, an ID. */
  id?: boolean
  /** Not personal data: readable in privacy mode. Everything else is hidden there. */
  open?: boolean
}

/** One thing the search can find, as small as it can be: the whole list travels to the browser. */
export type SearchDoc = {
  /** Unique in its kind. */
  id: string
  title: string
  /** Second line, hidden in privacy mode: an address, a username, a name. */
  contact?: string
  /** Second line, always readable: roles, labels, dates. */
  detail?: string
  badge?: { label: string; tone: StatusTone }
  /** Identifiers the row shows already, or that need no name: a member number, a phone's digits, a slug. */
  keys?: readonly string[]
  /** Other text it is found by, with less weight than its title. */
  words?: string
  facts?: readonly SearchFact[]
  path: string
  /** A volunteer who is an Admin or a Capo Admin. */
  admin?: boolean
  /** For kinds listed newest first. */
  at?: string
  /** Kept for history: after the others when both match as well. */
  past?: boolean
  /** This one's title isn't public, in a kind whose titles are. */
  hidden?: boolean
}

/** Telegram has tens of thousands of users: each travels as `[id, name, username]` and is unpacked in the browser. */
export type PackedUser = readonly [id: number, name: string, username: string | null]

export function unpackUser([id, name, username]: PackedUser): SearchDoc {
  return {
    id: String(id),
    title: name,
    contact: username ? `@${username} · ${id}` : String(id),
    keys: username ? [username, String(id)] : [String(id)],
    path: `/dashboard/telegram/users/${id}`,
  }
}

/**
 * What the server sends for a kind: `docs` or `users` as JSON, which the browser parses far faster than the framework's
 * own format. `age` is how long the server had kept the users, in milliseconds.
 */
export type SearchSource =
  | { status: "ok"; docs: string }
  | { status: "ok"; users: string; age: number }
  | { status: "forbidden" | "error" }
