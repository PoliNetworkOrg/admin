import { everyMember } from "@/lib/api/every-member"
import type { ApiInput, ApiOutput } from "@/lib/api/types"

type Suggestions = ApiOutput["groups"]["suggestions"]
type Exams = ApiOutput["groups"]["exams"]

export type SuggestionPage = Suggestions["list"]
export type Suggestion = SuggestionPage["items"][number]
export type SuggestionKind = Suggestion["kind"]
export type SuggestionConfidence = Suggestion["confidence"]
export type SuggestionSource = Suggestion["source"]
export type SuggestionStatus = Suggestion["status"]
export type SuggestedCourse = NonNullable<Suggestion["course"]>
export type SuggestedExam = NonNullable<Suggestion["exam"]>
/** A course that lists a suggested exam: what tells it apart from the others of the same name. */
export type ExamCourse = SuggestedExam["courses"][number]
export type SuggestionFilters = Omit<ApiInput["groups"]["suggestions"]["list"], "cursor" | "limit">
/** How one row of an accept or a reject ended. */
export type DecisionRow = Suggestions["acceptMany"][number]
export type DecisionReason = NonNullable<DecisionRow["reason"]>
export type RunResult = Suggestions["run"]

export type CourseExams = NonNullable<Exams["byCourse"]>
export type CourseTrack = CourseExams["tracks"][number]
export type ExamPlacement = CourseTrack["years"][number]["exams"][number]
export type ElectiveGroup = CourseExams["electiveGroups"][number]
export type CourseExam = CourseExams["exams"][number]
export type LinkedGroup = CourseExam["groups"][number]
export type GroupExam = Exams["forGroup"][number]
export type CatalogueCourse = ApiOutput["associationPortal"]["courses"]["courses"][number]

export type Platform = LinkedGroup["platform"]
export type GroupRef = { platform: Platform; groupId: number }
/** A group as the link picker lists it. */
export type PickableGroup = { type: Platform; id: number; title: string }

export const SUGGESTION_KINDS = everyMember<SuggestionKind>()(["exam", "label_course", "label", "hide", "no_reco"])
export const SUGGESTION_STATUSES = everyMember<SuggestionStatus>()(["pending", "accepted", "rejected"])
export const CONFIDENCES = everyMember<SuggestionConfidence>()(["exact", "high", "medium", "low"])
export const SOURCES = everyMember<SuggestionSource>()(["matcher", "llm"])

export function groupKey(group: GroupRef) {
  return `${group.platform}:${group.groupId}`
}
