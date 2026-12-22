import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CircleCheck, CircleMinus, CircleX, Clock, type LucideIcon } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"

import { inlineLink, Sensitive, SensitiveDetails, StatusBadge, type StatusTone } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { cn } from "@/lib/utils"

import { sendingTimeText } from "./people-bulk"
import { getRoleBatch } from "./people-teams.functions"
import type { BatchRow, BulkStatus } from "./people.contract"

/** One row of a bulk preview or result, as the dialogs show it. */
export type ResultRow = {
  key: string
  name: string
  /** Links the name to the record. */
  personId: string | null
  status: BulkStatus | "waiting"
  message: string
  /** More lines under the message (what happened next to a created record). */
  detail?: ReactNode
  /** A control at the end of the row (Add anyway). */
  end?: ReactNode
  /** Draws the eye: a likely duplicate. */
  highlight?: boolean
}

const ICON = {
  done: CircleCheck,
  waiting: Clock,
  skipped: CircleMinus,
  failed: CircleX,
} satisfies Record<ResultRow["status"], LucideIcon>

const ICON_TONE = {
  done: "text-(--pn-success-fg)",
  waiting: "text-(--pn-fg-muted)",
  skipped: "text-(--pn-fg-muted)",
  failed: "text-(--pn-danger-fg)",
} satisfies Record<ResultRow["status"], string>

const BADGE: Record<"preview" | "result", Record<ResultRow["status"], { label: string; tone: StatusTone }>> = {
  preview: {
    done: { label: "Ready", tone: "success" },
    waiting: { label: "Waiting for Auth", tone: "brand" },
    skipped: { label: "Skipped", tone: "neutral" },
    failed: { label: "Refused", tone: "danger" },
  },
  result: {
    done: { label: "Done", tone: "success" },
    waiting: { label: "Waiting for Auth", tone: "brand" },
    skipped: { label: "Skipped", tone: "neutral" },
    failed: { label: "Failed", tone: "danger" },
  },
}

const ORDER = { failed: 0, skipped: 1, waiting: 2, done: 3 } satisfies Record<ResultRow["status"], number>

/**
 * The rows of a dry run or of a bulk call, problems first: refused and failed rows, then skipped ones with why, then
 * those done. Each name opens the record.
 */
export function ResultRows({ rows, mode }: { rows: readonly ResultRow[]; mode: "preview" | "result" }) {
  const sorted = rows.toSorted((a, b) => ORDER[a.status] - ORDER[b.status])
  return (
    <ul className="divide-y divide-(--pn-line) rounded-(--pn-r-3) border border-(--pn-line)">
      {sorted.map((row) => {
        const Icon = ICON[row.status]
        const badge = BADGE[mode][row.status]
        return (
          <li
            key={row.key}
            className={cn("flex items-start gap-3 px-3.5 py-2.5", row.highlight && "bg-(--pn-warning-bg)")}
          >
            <Icon aria-hidden strokeWidth={1.75} className={cn("mt-0.5 size-4 shrink-0", ICON_TONE[row.status])} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-medium">
                {row.personId ? (
                  <Link
                    to="/dashboard/people/$personId"
                    params={{ personId: row.personId }}
                    target="_blank"
                    className={inlineLink}
                  >
                    <Sensitive>{row.name}</Sensitive>
                  </Link>
                ) : (
                  <Sensitive>{row.name}</Sensitive>
                )}
                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
              </span>
              <span className="text-[13px] text-(--pn-fg-muted) [overflow-wrap:anywhere]">
                <SensitiveDetails>{row.message}</SensitiveDetails>
              </span>
              {row.detail}
            </span>
            {row.end ? <span className="shrink-0">{row.end}</span> : null}
          </li>
        )
      })}
    </ul>
  )
}

/** Where invite emails stand after a bulk send: how long the outbox takes, and where to follow each email. */
export function InviteSendingNote({ queued, estimatedSeconds }: { queued: number; estimatedSeconds: number }) {
  if (!queued) return null
  return (
    <p className="text-[14px]">
      <SensitiveDetails>{queued === 1 ? "Sending 1 invite" : `Sending ${queued} invites`}</SensitiveDetails>:{" "}
      {sendingTimeText(estimatedSeconds)}.{" "}
      <Link to="/dashboard/people/linking" search={{ tab: "invites" }} className={inlineLink}>
        Follow each email in People › Linking
      </Link>
      , where a failed one shows its error.
    </p>
  )
}

/** How often, and for how long, a results dialog asks how PoliNetwork Auth answered its role changes. */
const POLL_MS = 3000
const POLL_FOR_MS = 120_000

/**
 * PoliNetwork Auth's answers to the role changes of bulk calls (`batches.get`), asked every few seconds while the
 * results are open, until Auth has answered them all or two minutes have passed; then the page reloads to show them.
 * A failed check is tried again at the next round.
 */
export function useBatchAnswers(batchIds: readonly string[]) {
  const load = useServerFn(getRoleBatch)
  const router = useRouter()
  const [answers, setAnswers] = useState<ReadonlyMap<string, BatchRow>>(new Map())
  const key = batchIds.join(",")

  useEffect(() => {
    const ids = key ? key.split(",") : []
    if (!ids.length) return
    let stopped = false
    let warned = false
    const started = Date.now()
    const reload = () => router.invalidate().catch((error) => console.error(error))
    async function poll() {
      try {
        const batches = await Promise.all(ids.map((batchId) => load({ data: { batchId } })))
        if (stopped) return
        const rows = batches.flatMap((batch) => batch.rows)
        setAnswers(new Map(rows.map((row) => [row.personId, row])))
        if (rows.every((row) => row.status !== "waiting")) return void reload()
      } catch (error) {
        console.error(error)
        if (stopped) return
        if (!warned) appToast.warning("Couldn't check PoliNetwork Auth's answers yet. Trying again.")
        warned = true
      }
      if (Date.now() - started < POLL_FOR_MS) timer = setTimeout(poll, POLL_MS)
      else void reload()
    }
    let timer = setTimeout(poll, POLL_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [key, load, router])

  return answers
}

/** A result row with PoliNetwork Auth's answer to its role change, once there is one. */
export function withAnswer(row: ResultRow, answer: BatchRow | undefined): ResultRow {
  if (!answer || row.status !== "done") return row
  if (answer.status === "waiting") return { ...row, status: "waiting", message: answer.message }
  return { ...row, status: answer.status, message: answer.message }
}
