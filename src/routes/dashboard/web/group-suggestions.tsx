import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getExamCourses } from "@/features/group-suggestions/exam-links.functions"
import { GroupSuggestionsPage, type SuggestionSearch } from "@/features/group-suggestions/group-suggestions-page"
import { getSuggestions } from "@/features/group-suggestions/group-suggestions.functions"
import { SECTIONS } from "@/features/group-suggestions/suggestion-format"
import { CONFIDENCES, SOURCES } from "@/features/group-suggestions/types"

const kindSchema = z.enum(SECTIONS)
const confidenceSchema = z.enum(CONFIDENCES)
const sourceSchema = z.enum(SOURCES)
const courseSchema = z.number().int().positive()

export const Route = createFileRoute("/dashboard/web/group-suggestions")({
  // A value the address mistypes is left out rather than failing the page.
  validateSearch: (search): SuggestionSearch => ({
    kind: kindSchema.safeParse(search.kind).data,
    confidence: confidenceSchema.safeParse(search.confidence).data,
    source: sourceSchema.safeParse(search.source).data,
    course: courseSchema.safeParse(search.course).data,
  }),
  // The backend knows which exams a course has; the other filters work on the loaded list.
  loaderDeps: ({ search }) => ({ course: search.course }),
  loader: async ({ deps }) => {
    const [suggestions, courses] = await Promise.all([
      getSuggestions({ data: { courseCode: deps.course } }),
      getExamCourses(),
    ])
    return { suggestions, courses }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={4} rows={10} label="Loading suggestions…" />
      </PageContent>
    </>
  ),
  component: GroupSuggestionsRoute,
})

function GroupSuggestionsRoute() {
  return <GroupSuggestionsPage {...Route.useLoaderData()} search={Route.useSearch()} />
}
