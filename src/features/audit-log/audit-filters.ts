import type { z } from "zod"

import type { AUDIT_AREAS, auditEventsInputSchema } from "@/features/audit-log/audit-log.functions"
import type { AuditEvent, AuditOutcome } from "@/lib/api/types"

/** The filters in the page's address, which the loader turns into the backend's query. */
export type AuditFilters = {
  q: string
  area: (typeof AUDIT_AREAS)[number] | undefined
  outcome: AuditOutcome | undefined
  /** Who made the changes: a PoliNetwork account's subject. */
  by: string | undefined
  /** Who made the changes: a Telegram user's ID. */
  byTelegram: number | undefined
  targetType: string | undefined
  targetId: string | undefined
  /** Calendar days, `YYYY-MM-DD`, both included. */
  from: string | undefined
  to: string | undefined
}

/** The query for the page of events after `cursor` (the newest page without one) that match `filters`. */
export function auditQuery(filters: AuditFilters, cursor?: number): z.input<typeof auditEventsInputSchema> {
  return {
    cursor,
    area: filters.area,
    outcome: filters.outcome,
    search: filters.q || undefined,
    actor:
      filters.by !== undefined
        ? { sub: filters.by }
        : filters.byTelegram !== undefined
          ? { telegramId: filters.byTelegram }
          : undefined,
    target:
      filters.targetType !== undefined && filters.targetId !== undefined
        ? { type: filters.targetType, id: filters.targetId }
        : undefined,
    from: filters.from,
    to: filters.to,
  }
}

export function isFiltered(filters: AuditFilters) {
  return Object.entries(filters).some(([key, value]) => (key === "q" ? value !== "" : value !== undefined))
}

/** The address filters that show only what `event`'s actor did, or undefined when it names nobody. */
export function actorFilter(event: AuditEvent): Pick<AuditFilters, "by" | "byTelegram"> | undefined {
  if (event.actorSub) return { by: event.actorSub, byTelegram: undefined }
  if (event.actorTgId !== null) return { by: undefined, byTelegram: event.actorTgId }
  return undefined
}

/** The address filters that show only the changes to `event`'s target, or undefined without a target ID. */
export function targetFilter(event: AuditEvent): Pick<AuditFilters, "targetType" | "targetId"> | undefined {
  if (event.targetType === null || event.targetId === null) return undefined
  return { targetType: event.targetType, targetId: event.targetId }
}
