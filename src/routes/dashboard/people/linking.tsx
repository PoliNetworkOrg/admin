import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { LINKING_TABS, LinkingPage } from "@/features/people/linking-page"
import { getRoleApprovals } from "@/features/people/people-approvals.functions"
import { getPendingInvites, getPeople, getRecentLinks } from "@/features/people/people.functions"

/** `?tab=`: the tab to open, e.g. `invites` from a bulk send's results. */
const search = z.object({ tab: z.enum(LINKING_TABS).optional() })

export const Route = createFileRoute("/dashboard/people/linking")({
  validateSearch: search,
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
  const { tab } = Route.useSearch()
  // A new `?tab=` (a link to another tab while Linking is open) starts the page on that tab.
  return (
    <LinkingPage
      key={tab ?? "unlinked"}
      people={people}
      invites={invites}
      recent={recent}
      approvals={approvals}
      initialTab={tab}
    />
  )
}
