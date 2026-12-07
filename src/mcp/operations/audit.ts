import {
  auditEventInputSchema,
  auditEventsInputSchema,
  getAuditEvent,
  getAuditEvents,
} from "@/features/audit-log/audit-log.functions"

import { read } from "../operation"

export const auditOperations = [
  read("audit.events.list", getAuditEvents, {
    guard: "auditReadMiddleware",
    input: auditEventsInputSchema,
    description:
      "One page (50) of the audit log, newest first. Filters: area, outcome, a search text (action path, target, reason, error), actor ({ sub } from an event's actorSub, or { telegramId }), target ({ type, id } from an event's targetType and targetId), and from/to calendar days (YYYY-MM-DD, Italian time, both included). Pass the previous page's nextCursor as cursor, with the same filters, for the next page.",
  }),
  read("audit.events.get", getAuditEvent, {
    guard: "auditReadMiddleware",
    input: auditEventInputSchema,
    description: "One audit log event by id (from audit.events.list); null when it does not exist.",
  }),
]
