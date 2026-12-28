import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { everyMember } from "@/lib/api/every-member"
import type { AuditArea, AuditOutcome } from "@/lib/api/types"
import { parseDateOnly } from "@/lib/date-only"
import { auditReadMiddleware } from "@/server/auth.middleware"

/**
 * The areas to filter by. The backend also takes `me`, whose router changes nothing: self-service changes are recorded
 * under `people.me.*` and `soci.me.*`.
 */
export const AUDIT_AREAS = everyMember<Exclude<AuditArea, "me">>()([
  "tg",
  "wa",
  "web",
  "associationPortal",
  "associationEvents",
  "associationPromotions",
  "associationCredits",
  "groups",
  "azure",
  "esign",
  "people",
  "soci",
  "regulations",
  "switches",
])
/** The longest search the backend takes. */
export const SEARCH_MAX = 100
export const AUDIT_OUTCOMES = everyMember<AuditOutcome>()(["success", "failure", "denied"])

/** A calendar day, `YYYY-MM-DD`. */
const daySchema = z.string().refine((value) => parseDateOnly(value) !== undefined, "Not a calendar day")

export const auditEventsInputSchema = z.object({
  /** The previous page's `nextCursor`. */
  cursor: z.number().int().positive().optional(),
  area: z.enum(AUDIT_AREAS).optional(),
  outcome: z.enum(AUDIT_OUTCOMES).optional(),
  /** Matched against the action path, the target's ID and name, the reason and the error. */
  search: z.string().trim().max(SEARCH_MAX).optional(),
  /** Who made the changes: a PoliNetwork account by its subject (an event's `actorSub`), or a Telegram user. */
  actor: z
    .union([
      z.object({ sub: z.string().min(1) }),
      z.object({ telegramId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
    ])
    .optional(),
  /** What was changed: an event's `targetType` and `targetId`. */
  target: z.object({ type: z.string().min(1), id: z.string().min(1) }).optional(),
  /** The first and the last day of the changes, both included, in Italian time. */
  from: daySchema.optional(),
  to: daySchema.optional(),
})

export const auditEventInputSchema = z.object({ id: z.number().int().positive() })

/** The instant a calendar day starts in Italy, `days` days after `day`. */
function italianDayStart(day: string, days = 0) {
  const [year, month, date] = day.split("-").map(Number)
  const utc = Date.UTC(year, month - 1, date + days)
  // Italy's offset from UTC at that instant (one or two hours); days never change it at midnight.
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Rome",
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    })
      .formatToParts(new Date(utc))
      .map((part) => [part.type, Number(part.value)])
  )
  const offset = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - utc
  return new Date(utc - offset)
}

/** One page of the audit log, newest first; `cursor` is the previous page's `nextCursor`. */
export const getAuditEvents = createServerFn({ method: "GET" })
  .middleware([auditReadMiddleware])
  .validator(auditEventsInputSchema)
  .handler(({ data: { from, to, ...data }, context }) =>
    context.backend.audit.list.query({
      ...data,
      limit: 50,
      from: from === undefined ? undefined : italianDayStart(from),
      // The backend's `to` is exclusive: the next day's start.
      to: to === undefined ? undefined : italianDayStart(to, 1),
    })
  )

/** One event by ID, for a link to an event older than the pages loaded; null when it does not exist. */
export const getAuditEvent = createServerFn({ method: "GET" })
  .middleware([auditReadMiddleware])
  .validator(auditEventInputSchema)
  .handler(async ({ data, context }) => {
    // The page before `id + 1` starts at `id`, if it exists.
    const { events } = await context.backend.audit.list.query({ cursor: data.id + 1, limit: 1 })
    const [event] = events
    return event?.id === data.id ? event : null
  })
