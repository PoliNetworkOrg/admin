import { z } from "zod"

import { createBackendClient } from "@/server/backend.server"

import type {
  courseExamsInput,
  decisionInput,
  groupExamsInput,
  linkExamInput,
  unlinkExamInput,
} from "./group-suggestions.validation"
import type {
  CatalogueCourse,
  CourseExams,
  DecisionReason,
  DecisionRow,
  GroupExam,
  PickableGroup,
  RunResult,
  SuggestionFilters,
  SuggestionPage,
} from "./types"

type Page = SuggestionFilters & { cursor?: number; limit?: number }
type Decision = z.output<typeof decisionInput>

/** The backend's `groups.suggestions.*` and `groups.exams.*` procedures, with the lists their pages pick from. */
export type GroupSuggestionsApi = {
  list: (input: Page) => Promise<SuggestionPage>
  accept: (input: Decision) => Promise<DecisionRow[]>
  reject: (input: Decision) => Promise<DecisionRow[]>
  run: () => Promise<RunResult>
  courses: () => Promise<CatalogueCourse[]>
  courseExams: (input: z.output<typeof courseExamsInput>) => Promise<CourseExams | null>
  groupExams: (input: z.output<typeof groupExamsInput>) => Promise<GroupExam[]>
  link: (input: z.output<typeof linkExamInput>) => Promise<void>
  unlink: (input: z.output<typeof unlinkExamInput>) => Promise<{ removed: boolean }>
  groups: () => Promise<PickableGroup[]>
}

/** Why the backend refused one suggestion (`decisionRefused` puts it in the error's data). */
const REASONS = [
  "not_found",
  "already_decided",
  "missing_permission",
  "group_not_found",
  "label_not_found",
  "exam_not_found",
  "course_not_found",
  "failed",
] as const satisfies readonly DecisionReason[]
const refusalSchema = z.object({ data: z.object({ reason: z.enum(REASONS) }) })

/**
 * One suggestion decided through the single procedure, answered like a row of the bulk one: a refusal is the row's
 * reason. Any other error is thrown, as nothing says how the call ended.
 */
async function decideOne(id: number, call: () => Promise<Pick<DecisionRow, "status">>): Promise<DecisionRow[]> {
  try {
    const { status } = await call()
    return [{ id, status, reason: null }]
  } catch (error) {
    console.error(error)
    const refusal = refusalSchema.safeParse(error)
    if (!refusal.success) throw error
    return [{ id, status: "failed", reason: refusal.data.data.reason }]
  }
}

function backendApi(accessToken: string | null): GroupSuggestionsApi {
  const backend = createBackendClient(accessToken)
  const { suggestions, exams, search } = backend.groups
  return {
    list: (input) => suggestions.list.query(input),
    accept: ({ ids }) => {
      const [id] = ids
      return ids.length === 1 && id !== undefined
        ? decideOne(id, () => suggestions.accept.mutate({ id }))
        : suggestions.acceptMany.mutate({ ids })
    },
    reject: ({ ids }) => {
      const [id] = ids
      return ids.length === 1 && id !== undefined
        ? decideOne(id, () => suggestions.reject.mutate({ id }))
        : suggestions.rejectMany.mutate({ ids })
    },
    run: () => suggestions.run.mutate(),
    courses: async () => (await backend.associationPortal.courses.query()).courses,
    courseExams: (input) => exams.byCourse.query(input),
    groupExams: (input) => exams.forGroup.query(input),
    link: async (input) => {
      await exams.link.mutate(input)
    },
    unlink: (input) => exams.unlink.mutate(input),
    groups: async () => (await search.getAll.query()).map(({ type, id, title }) => ({ type, id, title })),
  }
}

type SuggestionsContext = {
  agentMode: boolean
  session: { accessToken: string | null }
  permissions: readonly string[]
}

/**
 * The API for this request: an in-memory queue and catalogue in agent mode without a token, the backend otherwise
 * (agent mode with `AGENT_BACKEND_TOKEN` included).
 */
export async function groupSuggestionsApi(context: SuggestionsContext): Promise<GroupSuggestionsApi> {
  if (import.meta.env.DEV && context.agentMode && context.session.accessToken === null) {
    const { fakeGroupSuggestionsApi } = await import("./group-suggestions.fake.server")
    return fakeGroupSuggestionsApi(context.permissions)
  }
  return backendApi(context.session.accessToken)
}

const PAGE = 500

/** Every suggestion the caller may decide, or may have decided with another `status`, following the backend's pages. */
export async function everySuggestion(api: Pick<GroupSuggestionsApi, "list">, filters: SuggestionFilters) {
  const items: SuggestionPage["items"] = []
  let cursor: number | undefined
  do {
    const page = await api.list({ ...filters, status: filters.status ?? "pending", cursor, limit: PAGE })
    items.push(...page.items)
    cursor = page.nextCursor ?? undefined
  } while (cursor !== undefined)
  return items
}
