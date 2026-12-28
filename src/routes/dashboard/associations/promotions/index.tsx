import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { romeMoment } from "@/features/association-portal/portal-dates"
import { PromotionQueue, type PromotionQueueSearch } from "@/features/association-portal/portal-promotion-page"
import { promotionStatus } from "@/features/association-portal/portal.contract"
import { getPromotionQueue } from "@/features/association-portal/promotion-review.functions"

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
/** The first instant of the Rome day after `value`, less a millisecond: the range includes the whole last day. */
function endOf(value: string) {
  const [year, month, date] = value.split("-").map(Number)
  const next = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10)
  const start = romeMoment(next, "")
  return start ? new Date(Date.parse(start) - 1).toISOString() : undefined
}

// By default the queue lists every status, what waits for a decision first. `from` and `to` are Rome days of the
// desired date.
export const Route = createFileRoute("/dashboard/associations/promotions/")({
  validateSearch: (search): PromotionQueueSearch => ({
    status: promotionStatus.safeParse(search.status).data,
    from: day.safeParse(search.from).data,
    to: day.safeParse(search.to).data,
  }),
  loaderDeps: ({ search }) => ({ status: search.status, from: search.from, to: search.to }),
  loader: ({ deps }) =>
    getPromotionQueue({
      data: {
        status: deps.status,
        from: deps.from ? (romeMoment(deps.from, "") ?? undefined) : undefined,
        to: deps.to ? endOf(deps.to) : undefined,
      },
    }),
  pendingComponent: () => (
    <>
      <PageBar width="wide" />
      <PageContent width="wide">
        <TableSkeleton columns={5} label="Caricamento promozioni…" />
      </PageContent>
    </>
  ),
  component: Page,
})
function Page() {
  const promotions = Route.useLoaderData()
  const search = Route.useSearch()
  return <PromotionQueue promotions={promotions} search={search} />
}
