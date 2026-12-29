import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useEffect, useRef, useState } from "react"

import { InlineAlert } from "@/components/primitives"
import { formatDateTime, pluralize } from "@/lib/format"

import { isSyncStale, type ShortLinksStatus } from "./short-links"
import { getShortLinksStatus } from "./short-links.functions"

/** A new invite normally reaches the shortener within a second or two of its change. */
const FIRST_CHECK_MS = 5_000
const CHECK_MS = 30_000
/** The backend tries a push for about 15 seconds: links still waiting after this are stuck, not slow. */
const CONFIRM_MS = 20_000

type ShortLinksNoticeProps = {
  status: ShortLinksStatus | null
  /** A dialog is open or an action runs: the page doesn't reload under it. */
  hold: boolean
}

/**
 * Follows the pending short links of a groups page: reloads it once the shortener has taken some, and warns when it has
 * taken none for an hour. After a quiet hour any new invite looks like that until its push lands, so the warning waits for
 * a second check that finds the same.
 */
export function ShortLinksNotice({ status, hold }: ShortLinksNoticeProps) {
  const router = useRouter()
  const readStatus = useServerFn(getShortLinksStatus)
  /** When the first of the checks in a row that found the sync stale ran. */
  const staleSince = useRef<number | null>(null)
  const [confirmedAt, setConfirmedAt] = useState<number | null>(null)
  const waiting = status !== null && status.enabled && status.pending > 0
  if (!waiting && confirmedAt !== null) setConfirmedAt(null)

  useEffect(() => {
    if (!waiting) staleSince.current = null
    if (!waiting || hold) return
    let stopped = false
    let timer = window.setTimeout(check, FIRST_CHECK_MS)

    async function check() {
      try {
        const next = await readStatus()
        if (stopped) return
        if (next) {
          const now = Date.now()
          if (!isSyncStale(next, now)) {
            staleSince.current = null
            setConfirmedAt(null)
          } else {
            staleSince.current ??= now
            if (now - staleSince.current >= CONFIRM_MS) setConfirmedAt(now)
          }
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

  // The page may have loaded a newer status since that check.
  if (!waiting || confirmedAt === null || !isSyncStale(status, confirmedAt)) return null
  return (
    <InlineAlert tone="warning" className="mb-4">
      {pluralize(status.pending, "short link")} {status.pending === 1 ? "is" : "are"} waiting for the link shortener,
      which{" "}
      {status.lastSyncedAt
        ? `last took a change on ${formatDateTime(status.lastSyncedAt)}`
        : "hasn't taken any link yet"}
      . Until it does, those groups show “Link pending”, and short links already shared may lead to an old invite. Tell
      the IT team if this lasts.
    </InlineAlert>
  )
}
