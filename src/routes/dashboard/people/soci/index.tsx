import { createFileRoute } from "@tanstack/react-router"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { RegisterPage } from "@/features/soci/register-page"
import { getSeasonGreetings, getSociRegister } from "@/features/soci/soci.functions"

export const Route = createFileRoute("/dashboard/people/soci/")({
  loader: async () => {
    const [register, greetings] = await Promise.all([
      getSociRegister(),
      // The register still opens without them.
      getSeasonGreetings().catch((error) => {
        console.error(error)
        return null
      }),
    ])
    return { ...register, greetings }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={7} label="Loading the register…" />
      </PageContent>
    </>
  ),
  component: RegisterRoute,
})

function RegisterRoute() {
  const { register, unregistered, greetings } = Route.useLoaderData()
  return <RegisterPage register={register} unregistered={unregistered} greetings={greetings} />
}
