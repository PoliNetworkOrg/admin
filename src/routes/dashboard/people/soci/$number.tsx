import { createFileRoute, notFound } from "@tanstack/react-router"

import { loadPersonPage, personSearch } from "@/features/person/person-loader"
import { PersonPage } from "@/features/person/person-page"
import { PersonPending } from "@/features/person/person-pending"
import { getPersonBySocio } from "@/features/person/person.functions"

export const Route = createFileRoute("/dashboard/people/soci/$number")({
  validateSearch: personSearch,
  loader: ({ params, context }) => {
    if (!/^[1-9]\d{0,5}$/.test(params.number)) throw notFound()
    return loadPersonPage(getPersonBySocio({ data: { number: Number(params.number) } }), context.permissions)
  },
  pendingComponent: () => <PersonPending origin={{ kind: "socio" }} />,
  component: SocioRoute,
})

function SocioRoute() {
  const { number } = Route.useParams()
  return (
    <PersonPage
      key={number}
      data={Route.useLoaderData()}
      origin={{ kind: "socio", number }}
      tab={Route.useSearch().tab}
    />
  )
}
