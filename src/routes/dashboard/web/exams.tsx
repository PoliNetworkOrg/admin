import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { CourseExamsPage, type CourseExamsSearch } from "@/features/group-suggestions/course-exams-page"
import { getCourseExams, getExamCourses } from "@/features/group-suggestions/exam-links.functions"

const courseSchema = z.number().int().positive()
// Track codes can look like numbers ("1"), which the address then parses as one.
const trackSchema = z.coerce.string().min(1).max(20)

export const Route = createFileRoute("/dashboard/web/exams")({
  // A value the address mistypes is left out rather than failing the page.
  validateSearch: (search): CourseExamsSearch => ({
    course: courseSchema.safeParse(search.course).data,
    track: search.track === undefined ? undefined : trackSchema.safeParse(search.track).data,
  }),
  // Every track comes with the course: choosing one loads nothing.
  loaderDeps: ({ search }) => ({ course: search.course }),
  loader: async ({ deps }) => {
    const [courses, exams] = await Promise.all([
      getExamCourses(),
      deps.course === undefined ? null : getCourseExams({ data: { courseCode: deps.course } }),
    ])
    return { courses, exams }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={3} rows={10} label="Loading exams…" />
      </PageContent>
    </>
  ),
  component: CourseExamsRoute,
})

function CourseExamsRoute() {
  return <CourseExamsPage {...Route.useLoaderData()} search={Route.useSearch()} />
}
