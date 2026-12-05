import { getAuditEvent, getAuditEvents } from "@/features/audit-log/audit-log.functions"

import { read } from "../operation"

export const auditOperations = [
  read("audit.events.list", getAuditEvents, {
    guard: "auditReadMiddleware",
    description:
      "One page (50) of the audit log, newest first, optionally filtered by area, outcome and a search text. Pass the previous page's nextCursor as cursor for the next page.",
  }),
  read("audit.events.get", getAuditEvent, {
    guard: "auditReadMiddleware",
    description: "One audit log event by id (from audit.events.list); null when it does not exist.",
  }),
]
