import { createFileRoute, redirect } from "@tanstack/react-router"

import { loadPersonPage, personSearch } from "@/features/person/person-loader"
import { PersonPage } from "@/features/person/person-page"
import { PersonPending } from "@/features/person/person-pending"
import { getPersonByMember } from "@/features/person/person.functions"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/azure/members/$memberId")({
  validateSearch: personSearch,
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.permissions, "azure:members:read")) throw redirect({ to: "/unauthorized" })
  },
  loader: ({ params, context }) =>
    loadPersonPage(getPersonByMember({ data: { memberId: params.memberId } }), context.permissions),
  pendingComponent: () => <PersonPending origin={{ kind: "member" }} />,
  component: MemberRoute,
})

function MemberRoute() {
  const { memberId } = Route.useParams()
  return (
    <PersonPage
      key={memberId}
      data={Route.useLoaderData()}
      origin={{ kind: "member", memberId }}
      tab={Route.useSearch().tab}
    />
  )
}
