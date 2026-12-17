import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { useLinkReturn } from "@/features/account/link-return"
import { getIdpLinks } from "@/features/auth/auth.functions"
import { MyAreaPage } from "@/features/people/my-area-page"
import { getMyArea } from "@/features/people/people-self.functions"
import { getMySocio } from "@/features/soci/soci-self.functions"
import { linkReturnSearchSchema } from "@/lib/idp-links"

export const Route = createFileRoute("/dashboard/account/me")({
  // PoliNetwork Auth's `/link` comes back here with `linked` or `link_error` (the setup checklist).
  validateSearch: linkReturnSearchSchema,
  // The socio record comes from Soci, not People: when it can't be read, My area still opens and says so in its place.
  loader: async () => {
    const [area, socio, links] = await Promise.all([
      getMyArea(),
      getMySocio().catch((error) => {
        console.error(error)
        return "error" as const
      }),
      getIdpLinks(),
    ])
    return { area, socio, links }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <RecordSkeleton label="Loading your area…" />
      </PageContent>
    </>
  ),
  component: MyAreaRoute,
})

function MyAreaRoute() {
  const { area, socio, links } = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const navigate = Route.useNavigate()
  const clearSearch = useCallback(() => navigate({ search: {}, replace: true }), [navigate])
  useLinkReturn(Route.useSearch(), clearSearch)
  return <MyAreaPage area={area} socio={socio} telegramId={user.telegramId} links={links} />
}
