import { createFileRoute } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import {
  listGroupLabels,
  listGroupsForLabels,
  listGroupsWithLabels,
} from "@/features/group-labels/group-labels.functions"
import { urlSegmentsToLabelPath } from "@/features/group-labels/label-tree"
import { CategoryPage } from "@/features/groups-by-label/category-page"
import { getShortLinksStatus } from "@/features/groups/short-links.functions"
export const Route = createFileRoute("/dashboard/web/groups-by-label/$")({
  loader: async () => {
    const [groups, groupLabels, groupsWithLabels, shortLinks] = await Promise.all([
      listGroupsForLabels(),
      listGroupLabels(),
      listGroupsWithLabels(),
      getShortLinksStatus(),
    ])
    return { ...groups, groupLabels, groupsWithLabels, shortLinks }
  },
  pendingComponent: CategoryPending,
  component: CategoryRoute,
})

function CategoryPending() {
  return (
    <>
      <PageBar back={{ label: "categories", link: { to: "/dashboard/web/groups-by-label" } }} />
      <PageContent width="wide">
        <RecordSkeleton label="Loading category…" />
      </PageContent>
    </>
  )
}

function CategoryRoute() {
  const { _splat } = Route.useParams()
  const { tgGroups, groupLabels, groupsWithLabels, shortLinks } = Route.useLoaderData()
  const path = urlSegmentsToLabelPath((_splat ?? "").split("/"))

  return (
    <CategoryPage
      key={path}
      path={path}
      labels={groupLabels}
      groups={groupsWithLabels}
      tgGroups={tgGroups}
      shortLinks={shortLinks}
    />
  )
}
