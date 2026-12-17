import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { CardsSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { requestQueueKinds, reviewFilters } from "@/features/association-portal/portal-home"
import { PortalIndex } from "@/features/association-portal/portal-index"
import {
  getPortal,
  getPortalCourses,
  getPortalDirectory,
  getPortalHome,
  getPortalSupportContacts,
} from "@/features/association-portal/portal.functions"

const portalViews = z.enum(["registry", "requests", "directory", "deleted"])
/**
 * `filter` and `kind`: the Direttivo's request queue, filtered by state and by type, as the counters of "Da fare" link
 * to it (`?view=requests&filter=ready&kind=access`). `handover`: the registry's associations with a handover in
 * progress, as its counter links to them (`?view=registry&handover=true`).
 */
type PortalIndexSearch = {
  view?: z.infer<typeof portalViews>
  filter?: (typeof reviewFilters)[number]
  kind?: (typeof requestQueueKinds)[number]
  handover?: true
}

export const Route = createFileRoute("/dashboard/associations/")({
  validateSearch: (search): PortalIndexSearch => ({
    view: portalViews.safeParse(search.view).data,
    filter: z.enum(reviewFilters).safeParse(search.filter).data,
    kind: z.enum(requestQueueKinds).safeParse(search.kind).data,
    handover: z.literal(true).safeParse(search.handover).data,
  }),
  loader: async () => {
    const [portal, directory, home, contacts, courses] = await Promise.all([
      getPortal(),
      getPortalDirectory(),
      // "Da fare": without it the page still opens, and says so instead of "tutto in ordine".
      getPortalHome().catch((error) => {
        console.error(error)
        return "unavailable" as const
      }),
      // Without them the access dialog only lacks the option to write to PoliNetwork: the page still opens. Null, not
      // empty lists, so that the Direttivo's editor never takes a failed read for no contacts and saves over them.
      getPortalSupportContacts().catch((error) => {
        console.error(error)
        return null
      }),
      // Without them the filters offer no course and the page still opens.
      getPortalCourses().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    return { portal, directory, home, contacts, courses }
  },
  pendingComponent: () => (
    <>
      <PageBar width="wide" />
      <PageContent width="wide">
        <CardsSkeleton label="Caricamento associazioni…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  return <PortalIndex {...Route.useLoaderData()} />
}
