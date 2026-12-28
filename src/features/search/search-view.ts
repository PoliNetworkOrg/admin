import { getRouteApi } from "@tanstack/react-router"
import { useDeferredValue, useMemo, useState, useSyncExternalStore } from "react"

import { usePeopleRoles } from "@/components/shell/use-can"

import {
  certainty,
  type Entry,
  type KindIndex,
  parseQuery,
  type Query,
  searchIndex,
  searchSimilar,
} from "./search-engine"
import { kindVisible, SEARCH_KINDS, searchKind, type SearchKindId, type SourceKindId } from "./search-kinds"
import type { SearchStore, SourceState } from "./search-store"

const dashboardRoute = getRouteApi("/dashboard")

/** What a button narrows the search to: one kind, or the volunteers who are admins. "all" is none of them. */
export type Category = "all" | "admins" | SearchKindId

/** One stop of the arrow keys. */
export type Item = Entry | { more: SearchKindId; count: number }

export type Group = { kind: SearchKindId; entries: readonly Entry[]; total: number }

/** The kinds the user may search, in their fixed order. */
export function useVisibleKinds() {
  const permissions = dashboardRoute.useRouteContext({ select: (context) => context.permissions })
  const roles = usePeopleRoles()
  return useMemo(() => SEARCH_KINDS.filter((kind) => kindVisible(kind, permissions, roles)), [permissions, roles])
}

export function isSource(kind: SearchKindId): kind is SourceKindId {
  return kind !== "pages"
}

export function categoryKind(category: Exclude<Category, "all">): SearchKindId {
  return category === "admins" ? "people" : category
}

/** The words for a category: its button, the field's placeholder, the empty state. */
export function categoryNames(category: Exclude<Category, "all">) {
  return category === "admins" ? { label: "Admins", noun: "admin" } : searchKind(category)
}

const NO_ENTRIES: readonly Entry[] = []

/** What a category holds of the matches; `undefined` while its kind isn't loaded. */
export function matchesIn(hits: ReadonlyMap<SearchKindId, readonly Entry[]>, category: Exclude<Category, "all">) {
  const entries = hits.get(categoryKind(category))
  return category === "admins" ? entries?.filter((entry) => entry.doc.admin) : entries
}

/** How many of each kind show when every kind is searched: the fewer kinds match, the more of each. */
function perGroup(groups: number) {
  if (groups <= 1) return 25
  return groups <= 3 ? 8 : 5
}

/**
 * What the overlay shows for what was typed and chosen. Typing never waits for it: results follow the last keystroke
 * (`useDeferredValue`), and are computed once per query and loaded list.
 */
export function useSearchView(
  store: SearchStore,
  kinds: readonly SearchKindId[],
  pages: KindIndex,
  recent: readonly string[]
) {
  const states: ReadonlyMap<SearchKindId, SourceState> = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [text, setText] = useState("")
  const [category, setCategory] = useState<Category>("all")

  const deferredText = useDeferredValue(text)
  const query = useMemo((): Query => parseQuery(deferredText), [deferredText])
  const searching = query.tokens.length > 0

  const indexes = useMemo(() => {
    const ready = new Map<SearchKindId, KindIndex>()
    for (const kind of kinds) {
      const index = kind === "pages" ? pages : states.get(kind)?.index
      if (index) ready.set(kind, index)
    }
    return ready
  }, [kinds, states, pages])

  const inScope = (kind: SearchKindId) => category === "all" || categoryKind(category) === kind
  const loading = kinds.filter((kind) => isSource(kind) && !indexes.has(kind) && states.get(kind)?.status === "loading")
  const failed = kinds.filter(isSource).filter((kind) => states.get(kind)?.status === "error" && inScope(kind))
  const settled = loading.length === 0

  const { hits, similar } = useMemo(() => {
    const exact = new Map<SearchKindId, readonly Entry[]>()
    for (const [kind, index] of indexes) exact.set(kind, searchIndex(index, query))
    const found = Array.from(exact.values()).some((entries) => entries.length > 0)
    if (found || !settled || query.tokens.length === 0) return { hits: exact, similar: false }
    const near = new Map<SearchKindId, readonly Entry[]>()
    for (const [kind, index] of indexes) near.set(kind, searchSimilar(index, query))
    return { hits: near, similar: Array.from(near.values()).some((entries) => entries.length > 0) }
  }, [indexes, query, settled])

  const groups = useMemo((): Group[] => {
    if (category !== "all" || !searching) return []
    const matching = Array.from(hits).flatMap(([kind, entries]) =>
      entries.length > 0 ? [{ kind, entries, sure: certainty(entries[0], query) }] : []
    )
    const limit = perGroup(matching.length)
    return matching
      .toSorted((a, b) => b.sure - a.sure)
      .map(({ kind, entries }) => ({ kind, entries: entries.slice(0, limit), total: entries.length }))
  }, [category, searching, hits, query])

  const items = useMemo((): readonly Item[] => {
    if (category !== "all") return matchesIn(hits, category) ?? NO_ENTRIES
    if (searching)
      return groups.flatMap(({ kind, entries, total }): Item[] =>
        total > entries.length ? [...entries, { more: kind, count: total }] : [...entries]
      )
    return recent.flatMap((ref) => {
      const colon = ref.indexOf(":")
      const kind = kinds.find((candidate) => candidate === ref.slice(0, colon))
      return (kind && indexes.get(kind)?.byId.get(ref.slice(colon + 1))) ?? []
    })
  }, [category, searching, hits, groups, recent, kinds, indexes])

  return {
    text,
    setText,
    category,
    setCategory,
    /** What the results on screen answer. */
    query,
    searching,
    /** Whether what is on screen may still grow. */
    waiting: loading.some(inScope),
    /** Whether every kind has answered. */
    settled,
    failed,
    hits,
    similar,
    groups,
    items,
    reset: () => {
      setText("")
      setCategory("all")
    },
  }
}

export type SearchView = ReturnType<typeof useSearchView>

export function isEntry(item: Item): item is Entry {
  return "doc" in item
}

/** The same item after the results changed under it. */
export function itemKey(item: Item) {
  return isEntry(item) ? `${item.kind}:${item.doc.id}` : `more:${item.more}`
}
