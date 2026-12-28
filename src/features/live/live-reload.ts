import type { AnyRouter } from "@tanstack/react-router"

/** Between a reload and the next: a burst of changes, such as a ban from every group, is read once or twice. */
export const RELOAD_GAP_MS = 2000

/**
 * Whether something changed, or updates only started again: then something may have, and data loaded a moment ago is
 * fresh enough.
 */
export type LiveReason = "changed" | "ready"

/**
 * Runs `reload` when asked: at once, then at most every `RELOAD_GAP_MS`, one at a time. What is asked while one runs, in
 * the gap or on hold is not lost: it runs once, as soon as it can.
 */
export function liveReload(reload: (reason: LiveReason) => Promise<void>) {
  let asked: LiveReason | null = null
  let running = false
  let held = false
  let stopped = false
  let notBefore = 0
  let gap: ReturnType<typeof setTimeout> | undefined

  function next() {
    if (!asked || running || held || stopped) return
    clearTimeout(gap)
    const wait = notBefore - Date.now()
    if (wait > 0) {
      gap = setTimeout(next, wait)
      return
    }
    void run(asked)
  }

  async function run(reason: LiveReason) {
    asked = null
    running = true
    try {
      await reload(reason)
    } catch (error) {
      console.error(error)
    } finally {
      running = false
      notBefore = Date.now() + RELOAD_GAP_MS
      next()
    }
  }

  return {
    ask(reason: LiveReason) {
      if (asked !== "changed") asked = reason
      next()
    },
    /** While on hold nothing runs, so the page doesn't change under a dialog or an action. */
    hold(on: boolean) {
      held = on
      next()
    },
    stop() {
      stopped = true
      clearTimeout(gap)
    },
  }
}

/** Loads the open page's data again, and only its: the shell's own data keeps its `staleTime`. */
export async function reloadPage(router: AnyRouter, routeId: string | undefined, reason: LiveReason) {
  const { location, resolvedLocation } = router.state
  // Leaving the page: reloading it would start the navigation again.
  if (location.pathname !== resolvedLocation?.pathname) return
  // `load` leaves out a page its `staleTime` still calls fresh.
  if (reason === "ready") await router.load({ sync: true })
  else await router.invalidate({ filter: (match) => match.routeId === routeId, sync: true })
}
