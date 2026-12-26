import { createFileRoute, redirect } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getAzureMembers } from "@/features/azure/azure.functions"
import { AzureMembersPage } from "@/features/azure/members-page"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/azure/members/")({
  validateSearch: z.object({ q: z.string().optional() }),
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.permissions, "azure:members:read")) throw redirect({ to: "/unauthorized" })
  },
  loader: () => getAzureMembers(),
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={4} label="Loading members…" />
      </PageContent>
    </>
  ),
  component: AzureMembersRoute,
})

function AzureMembersRoute() {
  return <AzureMembersPage members={Route.useLoaderData()} initialQuery={Route.useSearch().q ?? ""} />
}
