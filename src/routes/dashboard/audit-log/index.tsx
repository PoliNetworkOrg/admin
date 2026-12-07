import { createFileRoute, redirect } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { type AuditFilters, auditQuery } from "@/features/audit-log/audit-filters"
import { AuditLogPage } from "@/features/audit-log/audit-log-page"
import { AUDIT_AREAS, AUDIT_OUTCOMES, getAuditEvents, SEARCH_MAX } from "@/features/audit-log/audit-log.functions"
import { parseDateOnly } from "@/lib/date-only"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/audit-log/")({
  validateSearch: z.object({
    q: z.string().optional(),
    // An area no longer offered (`me`) falls back to every area.
    area: z
      .string()
      .optional()
      .transform((value) => AUDIT_AREAS.find((area) => area === value)),
    outcome: z.enum(AUDIT_OUTCOMES).optional(),
    by: z.string().min(1).optional(),
    byTelegram: z.number().int().positive().optional(),
    targetType: z.string().min(1).optional(),
    targetId: z.string().min(1).optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    event: z.number().int().positive().optional(),
  }),
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.permissions, "audit:read")) throw redirect({ to: "/unauthorized" })
  },
  // Opening an event changes `event` only, which does not reload the list.
  loaderDeps: ({ search }): AuditFilters => ({
    // The backend takes searches of up to SEARCH_MAX characters.
    q: search.q?.trim().slice(0, SEARCH_MAX) ?? "",
    area: search.area,
    outcome: search.outcome,
    by: search.by,
    byTelegram: search.by === undefined ? search.byTelegram : undefined,
    // A target is a type and an ID together.
    targetType: search.targetId === undefined ? undefined : search.targetType,
    targetId: search.targetType === undefined ? undefined : search.targetId,
    // A day the address mistypes is left out rather than failing the page.
    from: search.from && parseDateOnly(search.from) ? search.from : undefined,
    to: search.to && parseDateOnly(search.to) ? search.to : undefined,
  }),
  loader: async ({ deps }) => ({ filters: deps, page: await getAuditEvents({ data: auditQuery(deps) }) }),
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={6} label="Loading events…" />
      </PageContent>
    </>
  ),
  component: AuditLogRoute,
})

function AuditLogRoute() {
  const { page, filters } = Route.useLoaderData()
  const { event } = Route.useSearch()
  return <AuditLogPage page={page} filters={filters} eventId={event} />
}
