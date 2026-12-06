import { createFileRoute } from "@tanstack/react-router"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { LinkingPage } from "@/features/people/linking-page"
import { getRoleApprovals } from "@/features/people/people-approvals.functions"
import { getPendingInvites, getPeople, getRecentLinks } from "@/features/people/people.functions"

export const Route = createFileRoute("/dashboard/people/linking")({
  loader: async () => {
    const [people, invites, recent, approvals] = await Promise.all([
      getPeople(),
      getPendingInvites(),
      getRecentLinks(),
      // Optional: a failing approvals list (or a backend without it) must not take the rest of Linking down
      getRoleApprovals().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    return { people, invites, recent, approvals }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={4} label="Loading…" />
      </PageContent>
    </>
  ),
  component: LinkingRoute,
})

function LinkingRoute() {
  const { people, invites, recent, approvals } = Route.useLoaderData()
  return <LinkingPage people={people} invites={invites} recent={recent} approvals={approvals} />
}
