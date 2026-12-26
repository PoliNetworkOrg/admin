import { createFileRoute } from "@tanstack/react-router"

import { loadPersonPage, personSearch } from "@/features/person/person-loader"
import { PersonPage } from "@/features/person/person-page"
import { PersonPending } from "@/features/person/person-pending"
import { getPersonByRecord } from "@/features/person/person.functions"

export const Route = createFileRoute("/dashboard/people/$personId")({
  validateSearch: personSearch,
  loader: ({ params, context }) =>
    loadPersonPage(getPersonByRecord({ data: { id: params.personId } }), context.permissions),
  pendingComponent: () => <PersonPending origin={{ kind: "record" }} />,
  component: PersonRoute,
})

function PersonRoute() {
  const { personId } = Route.useParams()
  return (
    <PersonPage
      key={personId}
      data={Route.useLoaderData()}
      origin={{ kind: "record", personId }}
      tab={Route.useSearch().tab}
    />
  )
}
