import { createFileRoute, notFound } from "@tanstack/react-router"
import { z } from "zod"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getCreditAccount, getCreditRules } from "@/features/association-portal/credit.functions"
import { getPortalEvents } from "@/features/association-portal/event.functions"
import { CourseCatalogueProvider } from "@/features/association-portal/portal-course-fields"
import { CreditRulesProvider } from "@/features/association-portal/portal-credits-context"
import { PortalDetail } from "@/features/association-portal/portal-detail"
import { refSchema } from "@/features/association-portal/portal.contract"
import {
  getPortalAssociation,
  getPortalCourses,
  getPortalHome,
  getPortalSupportContacts,
} from "@/features/association-portal/portal.functions"
import { getPortalPromotions } from "@/features/association-portal/promotion.functions"
import { hasPermission } from "@/server/permissions"

const portalTabs = z.enum([
  "home",
  "profile",
  "contacts",
  "events",
  "promozioni",
  "crediti",
  "requests",
  "members",
  "activity",
])
/**
 * `created`: just registered from the list, so the page confirms it before suggesting the next step. `contact`: a
 * contact to highlight in the Contatti tab.
 */
type PortalDetailSearch = { tab?: z.infer<typeof portalTabs>; request?: string; created?: boolean; contact?: string }

export const Route = createFileRoute("/dashboard/associations/$id")({
  validateSearch: (search): PortalDetailSearch => ({
    tab: portalTabs.safeParse(search.tab).data,
    request: z.uuid().safeParse(search.request).data,
    created: z.literal(true).safeParse(search.created).data,
    contact: z.uuid().safeParse(search.contact).data,
  }),
  loader: async ({ params, context }) => {
    const parsed = refSchema.safeParse(params)
    if (!parsed.success) throw notFound()
    // The contacts only add the support line to an access request: without them the page still opens.
    // Without the courses the profile shows their codes, and the editor leaves them as they are.
    const [association, contacts, courses, home, rules] = await Promise.all([
      getPortalAssociation({ data: parsed.data }),
      getPortalSupportContacts().catch((error) => {
        console.error(error)
        return { emails: [], whatsapp: [] }
      }),
      getPortalCourses().catch((error) => {
        console.error(error)
        return null
      }),
      // "Da fare" filtered to this association, for Home and the Eventi tab's "Da seguire". Without it the page still
      // opens, and Home says so instead of "tutto in ordine".
      getPortalHome().catch((error) => {
        console.error(error)
        return "unavailable" as const
      }),
      // Without the credit rules the page reads as with credits off: no Crediti tab, no course discount.
      getCreditRules().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    // Events belong to registered associations, and only their representatives and approvers read them. If they can't
    // be loaded, only the Eventi tab says so: the rest of the association stays usable. A deleted association's events
    // are hidden with it.
    // Promotion requests follow the same rule, and fail the same way: only the Promozioni tab says so.
    const own = association.registered && !association.deletedAt && (association.role || association.operator)
    // The Crediti tab, only while credits are on; if the account can't be loaded, only the tab says so.
    const [events, promotions, account] = own
      ? await Promise.all([
          getPortalEvents({ data: { associationId: association.id } }).catch((error) => {
            console.error(error)
            return "unavailable" as const
          }),
          getPortalPromotions({ data: { associationId: association.id } }).catch((error) => {
            console.error(error)
            return "unavailable" as const
          }),
          rules?.enabled
            ? getCreditAccount({ data: { associationId: association.id } }).catch((error) => {
                console.error(error)
                return "unavailable" as const
              })
            : null,
        ])
      : [
          null,
          null,
          // Promotion reviewers and credit managers read the balance too; refused, no tab.
          rules?.enabled &&
          association.registered &&
          !association.deletedAt &&
          (["associations:promotions:review", "associations:credits:manage"] as const).some((p) =>
            hasPermission(context.permissions, p)
          )
            ? await getCreditAccount({ data: { associationId: association.id } }).catch((error) => {
                console.error(error)
                return null
              })
            : null,
        ]
    const credits = rules?.enabled && account ? { rules, account } : null
    return { association, events, promotions, contacts, courses, home, rules, credits }
  },
  pendingComponent: () => (
    <>
      <PageBar back={{ label: "Associazioni", link: { to: "/dashboard/associations" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento associazione…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const { association, events, promotions, contacts, courses, home, rules, credits } = Route.useLoaderData()
  return (
    <CourseCatalogueProvider value={courses}>
      <CreditRulesProvider value={rules}>
        <PortalDetail
          key={association.id}
          association={association}
          events={events}
          promotions={promotions}
          credits={credits}
          home={home}
          contacts={contacts}
        />
      </CreditRulesProvider>
    </CourseCatalogueProvider>
  )
}
