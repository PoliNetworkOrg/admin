/** The favorites one load of `/dashboard` read: null when they couldn't be loaded. */
export type LoadedFavorites = { sections: readonly string[] | null; startedAt: number }

export type FavoriteChange = { section: string; favorite: boolean }

type FavoritesStoreOptions = {
  /** Saves one change and returns every favorite of the account. */
  save: (change: FavoriteChange) => Promise<{ sections: readonly string[] }>
  /** A change that wasn't saved, already undone on screen. */
  onFailed: (change: FavoriteChange) => void
}

function withChanges(saved: readonly string[], changes: ReadonlyMap<string, boolean>) {
  const added = Array.from(changes).flatMap(([key, favorite]) => (favorite && !saved.includes(key) ? [key] : []))
  return [...saved.filter((key) => changes.get(key) !== false), ...added]
}

/**
 * The account's favorites in the browser. A change shows at once and is saved after the ones before it, one at a time,
 * so the backend's list always replaces an older one. A star pressed again while its save runs is saved once more, with
 * where it was left.
 */
export function favoritesStore(loaded: LoadedFavorites, { save, onFailed }: FavoritesStoreOptions) {
  let latest = loaded
  let saved = loaded.sections
  let savedAt = Number.NEGATIVE_INFINITY
  let saving = false
  let shown = saved
  const unsaved = new Map<string, boolean>()
  const listeners = new Set<() => void>()

  function publish() {
    shown = saved && withChanges(saved, unsaved)
    for (const listener of listeners) listener()
  }

  async function saveAll() {
    if (saving) return
    saving = true
    for (let next = unsaved.entries().next(); !next.done; next = unsaved.entries().next()) {
      const [section, favorite] = next.value
      const change = { section, favorite }
      let failed = false
      try {
        saved = (await save(change)).sections
        savedAt = Date.now()
      } catch (error) {
        console.error(error)
        failed = true
      }
      const settled = unsaved.get(section) === favorite
      if (settled) unsaved.delete(section)
      publish()
      if (failed && settled) onFailed(change)
    }
    saving = false
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** The favorites on screen, the first added first; null when they couldn't be loaded. */
    getSnapshot: () => shown,
    set: (section: string, favorite: boolean) => {
      if (saved === null) return
      // Last again: the order they were pressed in is the order they are saved in.
      unsaved.delete(section)
      unsaved.set(section, favorite)
      publish()
      void saveAll()
    },
    /** Takes a newer load, unless it failed or started before the last save, which it may not have seen. */
    load: (next: LoadedFavorites) => {
      if (next === latest) return
      latest = next
      if (next.sections === null || next.startedAt < savedAt) return
      saved = next.sections
      publish()
    },
  }
}
