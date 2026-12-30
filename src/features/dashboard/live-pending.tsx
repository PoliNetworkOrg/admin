import { createContext, startTransition, use, useState } from "react"

import type { PendingCounts } from "@/components/shell"
import { type LivePendingKey, reloadPendingCount } from "@/features/dashboard/pending-counts"
import { useLiveTopics } from "@/features/live/live-provider"
import type { LiveTopic } from "@/features/live/live.types"

const MODERATION: readonly LiveTopic[] = ["tg.moderation"]
const REPORTS: readonly LiveTopic[] = ["web.reports"]

const PendingCountsContext = createContext<PendingCounts>({})
const ReloadPendingContext = createContext<(key: LivePendingKey) => Promise<void>>(async () => {})

/**
 * The counts the dashboard's loader returned, with those the bot and the website change read again as they do. Only the
 * count: reloading the route would reload the open page too, whatever the user is doing there.
 */
export function useLivePending(loaded: PendingCounts) {
  const [fresh, setFresh] = useState({ loaded, counts: loaded })
  // A newer load has every count already.
  const pending = fresh.loaded === loaded ? fresh.counts : loaded

  async function reload(key: LivePendingKey) {
    const count = reloadPendingCount(pending, key)
    if (!count) return
    // In a transition, the old count stays on screen until the new one arrives.
    startTransition(() =>
      setFresh((current) => ({
        loaded,
        counts: { ...(current.loaded === loaded ? current.counts : loaded), [key]: count },
      }))
    )
    await count
  }

  useLiveTopics(MODERATION, () => reload("moderation"))
  useLiveTopics(REPORTS, () => reload("reports"))
  return { pending, reload }
}

export const PendingCountsProvider = PendingCountsContext.Provider
export const ReloadPendingProvider = ReloadPendingContext.Provider

/** What waits for the user, as the shell shows it. */
export function usePendingCounts() {
  return use(PendingCountsContext)
}

/** Reads one count again after an action that changes it, without touching the open page. */
export function useReloadPendingCount() {
  return use(ReloadPendingContext)
}
