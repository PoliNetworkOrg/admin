import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useEffect, useState } from "react"

import { InlineAlert } from "@/components/primitives"
import { formatDateTime, pluralize } from "@/lib/format"

import { isSyncStale, type ShortLinksStatus } from "./short-links"
import { getShortLinksStatus } from "./short-links.functions"

/** A new invite normally reaches the shortener within a second or two of its change. */
const FIRST_CHECK_MS = 5_000
const CHECK_MS = 60_000

type ShortLinksNoticeProps = {
  status: ShortLinksStatus | null
  /** A dialog is open or an action runs: the page doesn't reload under it. */
  hold: boolean
}

/**
 * Follows the pending short links of a groups page: reloads it once the shortener has taken some, and warns when it has
 * taken none for an hour. It checks again before warning, as a link is also pending right after any change.
 */
export function ShortLinksNotice({ status, hold }: ShortLinksNoticeProps) {
  const router = useRouter()
  const readStatus = useServerFn(getShortLinksStatus)
  const [stale, setStale] = useState<ShortLinksStatus | null>(null)
  const waiting = status !== null && status.enabled && status.pending > 0

  useEffect(() => {
    if (!waiting || hold) return
    let stopped = false
    let timer = window.setTimeout(check, FIRST_CHECK_MS)

    async function check() {
      try {
        const next = await readStatus()
        if (stopped) return
        if (next) {
          setStale(isSyncStale(next, Date.now()) ? next : null)
          const changed =
            next.pending !== status?.pending || next.lastSyncedAt?.getTime() !== status.lastSyncedAt?.getTime()
          if (changed) await router.invalidate({ sync: true })
        }
      } catch (error) {
        console.error(error)
      }
      if (!stopped) timer = window.setTimeout(check, CHECK_MS)
    }

    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [waiting, hold, status, readStatus, router])

  if (!waiting || !stale) return null
  return (
    <InlineAlert tone="warning" className="mb-4">
      {pluralize(stale.pending, "short link")} {stale.pending === 1 ? "is" : "are"} waiting for the link shortener,
      which{" "}
      {stale.lastSyncedAt ? `last took a change on ${formatDateTime(stale.lastSyncedAt)}` : "hasn't taken any link yet"}
      . Until it does, those groups show “Link pending”, and short links already shared may lead to an old invite. Tell
      the IT team if this lasts.
    </InlineAlert>
  )
}
