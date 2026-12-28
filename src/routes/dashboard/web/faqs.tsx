import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { SettingsListSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { FAQsPage } from "@/features/faqs/faqs-page"
import { listFAQs } from "@/features/faqs/faqs.functions"

const linkedId = z.number().int().positive()
type FaqsSearch = { faq?: number }

export const Route = createFileRoute("/dashboard/web/faqs")({
  // The search links to one question: its category opens on it. An unreadable value is no link.
  validateSearch: (search): FaqsSearch => ({ faq: linkedId.safeParse(search.faq).data }),
  loader: () => listFAQs(),
  pendingComponent: FAQsPending,
  component: FAQsRoute,
})

function FAQsPending() {
  return (
    <>
      <PageBar />
      <PageContent>
        {/* The accordion surface: 56px rows with the IT and EN questions and the row actions. */}
        <div className="overflow-hidden rounded-(--pn-r-4) border border-(--pn-line) bg-(--pn-surface) px-5">
          <SettingsListSkeleton rows={6} label="Loading FAQs…" />
        </div>
      </PageContent>
    </>
  )
}

function FAQsRoute() {
  return <FAQsPage categories={Route.useLoaderData()} linkedId={Route.useSearch().faq ?? null} />
}
