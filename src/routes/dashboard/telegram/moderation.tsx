import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import {
  MODERATION_VIEWS,
  type ModerationData,
  ModerationPage,
  type ModerationView,
} from "@/features/telegram/moderation/moderation-page"
import { ITEM_KINDS, LOG_TYPES, LOG_VIEWS } from "@/features/telegram/moderation/moderation.contract"
import {
  getModerationItems,
  getModerationLog,
  getOpenModerationItems,
} from "@/features/telegram/moderation/moderation.functions"
import { canModerateTelegram, hasPermission } from "@/server/permissions"

const viewSchema = z.enum(MODERATION_VIEWS)
const kindSchema = z.enum(ITEM_KINDS)
const typeSchema = z.enum(LOG_TYPES)
const bySchema = z.enum(LOG_VIEWS)

type ModerationSearch = {
  view?: ModerationView
  kind?: z.infer<typeof kindSchema>
  type?: z.infer<typeof typeSchema>
  by?: z.infer<typeof bySchema>
}

function viewsFor(permissions: readonly string[]) {
  return MODERATION_VIEWS.filter((view) =>
    view === "log" ? hasPermission(permissions, "tg:audit:read") : canModerateTelegram(permissions)
  )
}

export const Route = createFileRoute("/dashboard/telegram/moderation")({
  // A value the address mistypes is left out rather than failing the page.
  validateSearch: (search): ModerationSearch => ({
    view: viewSchema.safeParse(search.view).data,
    kind: kindSchema.safeParse(search.kind).data,
    type: typeSchema.safeParse(search.type).data,
    by: bySchema.safeParse(search.by).data,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }): Promise<ModerationData & { views: ModerationView[] }> => {
    const views = viewsFor(context.permissions)
    // The section opens with either permission (`nav.ts`), so there is always a first view.
    const view = views.find((candidate) => candidate === deps.view) ?? views[0]
    switch (view) {
      case "handled": {
        const page = await getModerationItems({ data: { state: "ended", kind: deps.kind } })
        return { view, views, kind: deps.kind, page }
      }
      case "log": {
        const filters = { type: deps.type, view: deps.by }
        return { view, views, filters, page: await getModerationLog({ data: filters }) }
      }
      default:
        return { view: "open", views, ...(await getOpenModerationItems()) }
    }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={5} label="Loading moderation…" />
      </PageContent>
    </>
  ),
  component: ModerationRoute,
})

function ModerationRoute() {
  const { views, ...data } = Route.useLoaderData()
  return <ModerationPage data={data} views={views} />
}
