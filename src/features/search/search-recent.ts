import type { Entry } from "./search-engine"

const KEY = "pn:search:recent"
const MAX = 8

/** What was opened from the search in this tab: references only, never a name. */
export function readRecent(): string[] {
  return window.sessionStorage.getItem(KEY)?.split("\n").filter(Boolean) ?? []
}

export function rememberRecent({ kind, doc }: Entry) {
  const ref = `${kind}:${doc.id}`
  window.sessionStorage.setItem(KEY, [ref, ...readRecent().filter((other) => other !== ref)].slice(0, MAX).join("\n"))
}
