import { createFileRoute, redirect, useRouteContext, useRouter } from "@tanstack/react-router"
import { useState } from "react"
import { z } from "zod"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getMyProjectRequest, getProjectSupportContacts } from "@/features/project-portal/project-portal.functions"
import { ProjectNewPage, ProjectProposalClosed } from "@/features/project-portal/project-proposal-pages"

type NewProjectSearch = { request?: string }

export const Route = createFileRoute("/dashboard/projects/new")({
  validateSearch: (search): NewProjectSearch => ({ request: z.uuid().safeParse(search.request).data?.toLowerCase() }),
  // The request id is made when the form opens and kept in the address: a retry or a reload finds the same draft.
  beforeLoad: ({ search }) => {
    if (!search.request)
      throw redirect({ to: "/dashboard/projects/new", search: { request: crypto.randomUUID() }, replace: true })
  },
  loaderDeps: ({ search }) => ({ request: search.request }),
  loader: async ({ deps }) => {
    const id = deps.request ?? crypto.randomUUID()
    const [draft, contacts] = await Promise.all([
      // Null until the first save.
      getMyProjectRequest({ data: { id } }),
      // Without them the form only lacks the option to write to PoliNetwork.
      getProjectSupportContacts().catch((error) => {
        console.error(error)
        return { emails: [], whatsapp: [] }
      }),
    ])
    return { id, draft, contacts }
  },
  pendingComponent: () => (
    <>
      <PageBar width="record" back={{ label: "Progetti", link: { to: "/dashboard/projects" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento proposta…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const { id, draft, contacts } = Route.useLoaderData()
  const { user } = useRouteContext({ from: "/dashboard" })
  const router = useRouter()
  const [generation, setGeneration] = useState(0)
  if (draft && (draft.kind !== "creation" || draft.status !== "draft")) return <ProjectProposalClosed request={draft} />
  return (
    <ProjectNewPage
      key={`${id}:${generation}`}
      requestId={id}
      draft={draft}
      contacts={contacts}
      accountEmail={user.email ?? ""}
      onReload={async () => {
        await router.invalidate({ sync: true })
        setGeneration((current) => current + 1)
      }}
    />
  )
}
