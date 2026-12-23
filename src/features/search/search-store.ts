import { type PackedUser, type SearchDoc, type SearchSource, unpackUser } from "./search-doc"
import { buildIndex, type KindIndex } from "./search-engine"
import { searchKind, type SourceKindId } from "./search-kinds"

/** One kind as the overlay sees it. While it reloads, the results it had stay. */
export type SourceState = {
  status: "loading" | "ready" | "error"
  index: KindIndex | null
}

export type SearchStore = ReturnType<typeof createSearchStore>

/** How long a kind is trusted before the next opening loads it again. */
const FRESH_MS = 5 * 60_000

function docsOf(source: Extract<SearchSource, { status: "ok" }>): SearchDoc[] {
  if ("users" in source) {
    // SAFETY: `search-sources.server.ts` serialized it from `packUsers`, in the same build.
    const users = JSON.parse(source.users) as PackedUser[]
    return users.map(unpackUser)
  }
  // SAFETY: `search-sources.server.ts` serialized it from the builders of `search-docs.ts`, in the same build.
  return JSON.parse(source.docs) as SearchDoc[]
}

/**
 * Everything the search has loaded, for as long as the dashboard is open and only in memory: it is personal data. Each
 * kind loads on its own, so the first ones can be searched while the others arrive and one that fails doesn't hide the
 * rest.
 */
export function createSearchStore(load: (kind: SourceKindId) => Promise<SearchSource>, now: () => number = Date.now) {
  let states: ReadonlyMap<SourceKindId, SourceState> = new Map()
  const loadedAt = new Map<SourceKindId, number>()
  const running = new Map<SourceKindId, symbol>()
  const listeners = new Set<() => void>()

  function set(kind: SourceKindId, state: SourceState | null) {
    const next = new Map(states)
    if (state) next.set(kind, state)
    else next.delete(kind)
    states = next
    for (const listener of listeners) listener()
  }

  async function reload(kind: SourceKindId) {
    const turn = Symbol(kind)
    running.set(kind, turn)
    const index = states.get(kind)?.index ?? null
    set(kind, { status: "loading", index })
    let state: SourceState | null
    let age = 0
    try {
      const source = await load(kind)
      if ("users" in source) age = source.age
      if (source.status === "ok") state = { status: "ready", index: buildIndex(searchKind(kind), docsOf(source)) }
      else state = source.status === "forbidden" ? null : { status: "error", index }
    } catch (error) {
      console.error(error)
      state = { status: "error", index }
    }
    // A newer load of the same kind has the last word.
    if (running.get(kind) !== turn) return
    running.delete(kind)
    if (state?.status === "ready") loadedAt.set(kind, now() - age)
    set(kind, state)
  }

  return {
    getSnapshot: () => states,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** Loads what is missing or no longer fresh among `kinds`. */
    refresh(kinds: readonly SourceKindId[]) {
      for (const kind of kinds) {
        const at = loadedAt.get(kind)
        if (running.has(kind) || (at !== undefined && now() - at < FRESH_MS)) continue
        void reload(kind)
      }
    },
    reload: (kind: SourceKindId) => void reload(kind),
    /**
     * Something in the dashboard changed: the next opening loads again every kind but Telegram's users, the one long
     * list, which nothing here changes.
     */
    expire() {
      for (const kind of loadedAt.keys()) if (kind !== "telegram-users") loadedAt.delete(kind)
    },
  }
}
