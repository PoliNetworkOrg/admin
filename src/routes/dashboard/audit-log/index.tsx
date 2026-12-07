import { createFileRoute, redirect } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { AuditLogPage } from "@/features/audit-log/audit-log-page"
import { AUDIT_AREAS, AUDIT_OUTCOMES, getAuditEvents, SEARCH_MAX } from "@/features/audit-log/audit-log.functions"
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
    event: z.number().int().positive().optional(),
  }),
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.permissions, "audit:read")) throw redirect({ to: "/unauthorized" })
  },
  // Opening an event changes `event` only, which does not reload the list.
  // The backend takes searches of up to SEARCH_MAX characters.
  loaderDeps: ({ search }) => ({
    q: search.q?.trim().slice(0, SEARCH_MAX) ?? "",
    area: search.area,
    outcome: search.outcome,
  }),
  loader: async ({ deps }) => ({
    filters: deps,
    page: await getAuditEvents({ data: { area: deps.area, outcome: deps.outcome, search: deps.q || undefined } }),
  }),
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
