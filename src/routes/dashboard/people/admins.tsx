import { createFileRoute } from "@tanstack/react-router"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { AdminsPage } from "@/features/people/admins-page"
import { getAdminsAndCapos, getPendingInvites, getPeople } from "@/features/people/people.functions"

export const Route = createFileRoute("/dashboard/people/admins")({
  // Every record too: Make admin picks from them. Invites tell Send from Resend for the selection.
  loader: async () => {
    const [{ admins, capos }, people, invites] = await Promise.all([
      getAdminsAndCapos(),
      getPeople(),
      getPendingInvites(),
    ])
    return { admins, capos, people, invites }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={4} label="Loading admins…" />
      </PageContent>
    </>
  ),
  component: AdminsRoute,
})

function AdminsRoute() {
  const { admins, capos, people, invites } = Route.useLoaderData()
  return <AdminsPage admins={admins} capos={capos} people={people} invites={invites} />
}
