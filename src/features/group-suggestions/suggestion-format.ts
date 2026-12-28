import { labelDisplayName, labelKind } from "@/components/primitives/label-name"
import { pluralize } from "@/lib/format"

import { DECISION_MAX } from "./group-suggestions.validation"
import {
  type DecisionReason,
  type DecisionRow,
  type ExamCourse,
  groupKey,
  type SuggestedExam,
  type Suggestion,
  type SuggestionConfidence,
  type SuggestionKind,
  type SuggestionSource,
} from "./types"

/** How the page groups suggestions: the backend's kinds, with labels split by what they say about a group. */
export const SECTIONS = ["exam", "label_course", "course", "cohort", "tag", "hide", "no_reco"] as const
export type SectionId = (typeof SECTIONS)[number]

export const SECTION: Record<SectionId, { title: string; description: string }> = {
  exam: { title: "Exam links", description: "The group is about this exam." },
  label_course: { title: "Labels and courses", description: "The label stands for this Politecnico course." },
  course: { title: "Course labels", description: "The group belongs under this category." },
  cohort: { title: "Cohort labels", description: "The group is for one year's students." },
  tag: { title: "Campus, language and other labels", description: "The label says where or in which language." },
  hide: { title: "Groups to hide", description: "Accepting takes the group off the website." },
  no_reco: { title: "Not recommended", description: "The group stays listed, but is never recommended." },
}

export const CONFIDENCE = {
  exact: "Exact",
  high: "High",
  medium: "Medium",
  low: "Low",
} satisfies Record<SuggestionConfidence, string>

export const SOURCE = { matcher: "Matcher", llm: "AI" } satisfies Record<SuggestionSource, string>

/** A category whose last part is an academic year: "26-27", "2026-27". */
const COHORT = /\.(\d{2}|\d{4})-\d{2}$/

/** A label suggestion's section, which depends on its label. */
function labelSection(label: string): SectionId {
  if (labelKind(label) !== "category") return "tag"
  return COHORT.test(label) ? "cohort" : "course"
}

const KIND_SECTION: Record<Exclude<SuggestionKind, "label">, SectionId> = {
  exam: "exam",
  label_course: "label_course",
  hide: "hide",
  no_reco: "no_reco",
}

export function sectionOf(suggestion: Pick<Suggestion, "kind" | "label">): SectionId {
  return suggestion.kind === "label" ? labelSection(suggestion.label ?? "") : KIND_SECTION[suggestion.kind]
}

/** The course as text; the catalogue may no longer have a name for its code. */
export function courseName(course: Pick<ExamCourse, "courseCode" | "name">) {
  return course.name ?? `Course ${course.courseCode}`
}

const LEVEL = {
  bachelor: "Bachelor’s",
  master: "Master’s",
  "single-cycle": "Single-cycle",
} satisfies Record<NonNullable<ExamCourse["level"]>, string>
const LANGUAGES = new Map(
  Object.entries({ it: "Italian", en: "English", es: "Spanish", de: "German", no: "Norwegian" })
)
/** "10", "5 or 10", "BV, MI or PC". */
const anyOf = (values: readonly (string | number)[]) =>
  new Intl.ListFormat("en", { type: "disjunction", style: "long" }).format(values.map(String)).replace(/, or /, " or ")
const distinct = <T>(values: readonly T[]) => [...new Set(values)]

/** "Master’s, year 1", "Bachelor’s, elective": how a course lists an exam. */
export function examPlaceText({ level, studyYears }: Pick<ExamCourse, "level" | "studyYears">) {
  const place = studyYears.length ? `year ${anyOf(studyYears)}` : "elective"
  return level ? `${LEVEL[level]}, ${place}` : place
}

/** "10 CFU · BV or MI · In Italian": what every course of the exam says about it. */
export function examFactsText({ courses }: Pick<SuggestedExam, "courses">) {
  const values = <T extends string | number>(of: (course: ExamCourse) => readonly T[]) =>
    distinct(courses.flatMap(of)).toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  const cfu = values((course) => course.cfu)
  const campuses = values((course) => course.campuses)
  const languages = values((course) => course.languages).map((code) => LANGUAGES.get(code) ?? code)
  return [
    cfu.length ? `${anyOf(cfu)} CFU` : null,
    campuses.length ? anyOf(campuses) : null,
    languages.length ? `In ${anyOf(languages)}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** What the suggestion is about: the group, or for a crosswalk the label. */
export function subjectOf({ group, label }: Suggestion) {
  return group?.title ?? labelDisplayName(label ?? "")
}

/** What accepting it would give the subject, as one phrase. */
export function proposalOf({ kind, label, exam, course }: Suggestion) {
  switch (kind) {
    case "exam":
      return exam?.nameIt ?? "Unknown exam"
    case "label_course":
      return course ? courseName(course) : "Unknown course"
    case "label":
      return labelDisplayName(label ?? "")
    case "hide":
      return "Hide from the website"
    case "no_reco":
      return "Never recommend"
  }
}

/** Names one row in results, toasts and for screen readers: "Reti Logiche → Reti Logiche". */
export function suggestionName(suggestion: Suggestion) {
  return `${subjectOf(suggestion)} → ${proposalOf(suggestion)}`
}

export type SuggestionView = {
  query: string
  section: SectionId | null
  confidence: SuggestionConfidence | null
  source: SuggestionSource | null
}

function searchText(suggestion: Suggestion) {
  const { exam, course, label, reason } = suggestion
  return [
    subjectOf(suggestion),
    proposalOf(suggestion),
    label,
    exam?.examCode,
    exam?.nameEn,
    course?.courseCode,
    ...(exam?.courses.map(({ name }) => name) ?? []),
    ...(exam?.sharedTables ?? []),
    reason,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase()
}

/** The suggestions the filters leave. */
export function filterSuggestions(
  suggestions: readonly Suggestion[],
  { query, section, confidence, source }: SuggestionView
) {
  const needle = query.trim().toLocaleLowerCase()
  return suggestions.filter(
    (suggestion) =>
      (!section || sectionOf(suggestion) === section) &&
      (!confidence || suggestion.confidence === confidence) &&
      (!source || suggestion.source === source) &&
      (!needle || searchText(suggestion).includes(needle))
  )
}

const CONFIDENCE_ORDER = { exact: 0, high: 1, medium: 2, low: 3 } satisfies Record<SuggestionConfidence, number>

export type SuggestionSection = { id: SectionId; suggestions: Suggestion[] }

/** Sections in a fixed order without the empty ones, the surest suggestions first, a group's own rows together. */
export function groupSuggestions(suggestions: readonly Suggestion[]): SuggestionSection[] {
  return SECTIONS.flatMap((id) => {
    const rows = suggestions.filter((suggestion) => sectionOf(suggestion) === id)
    if (!rows.length) return []
    const sorted = rows.toSorted(
      (a, b) =>
        CONFIDENCE_ORDER[a.confidence] - CONFIDENCE_ORDER[b.confidence] ||
        subjectOf(a).localeCompare(subjectOf(b), "it") ||
        a.id - b.id
    )
    return [{ id, suggestions: sorted }]
  })
}

/** How many suggestions each value of a filter would show, over the ones given. */
export function countBy<T extends string>(suggestions: readonly Suggestion[], valueOf: (suggestion: Suggestion) => T) {
  const counts = new Map<T, number>()
  for (const suggestion of suggestions) {
    const value = valueOf(suggestion)
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return counts
}

const REASON = {
  not_found: "This suggestion no longer exists.",
  already_decided: "Someone already decided it.",
  missing_permission: "You don't have the permission it needs.",
  group_not_found: "The group no longer exists.",
  label_not_found: "The label no longer exists.",
  exam_not_found: "The exam is no longer in the catalogue.",
  course_not_found: "The course is no longer in the catalogue.",
  failed: "The server couldn't save it. Try again.",
} satisfies Record<DecisionReason, string>

export function reasonText(reason: DecisionRow["reason"]) {
  return REASON[reason ?? "failed"]
}

export type DecisionOutcome = {
  /** The answered rows, in the order sent. */
  rows: DecisionRow[]
  /** Sent in a call whose answer was lost: they may or may not have been decided. */
  unknown: number[]
  /** Never sent, as an earlier call failed. */
  unsent: number[]
}

/**
 * Decides a selection of any size in calls of `DECISION_MAX`, one after the other. A call that throws ends the run: its
 * rows are unknown and the later ones are left alone, and nothing is sent twice.
 */
export async function decideInChunks(
  ids: readonly number[],
  call: (ids: number[]) => Promise<DecisionRow[]>,
  onProgress: (decided: number) => void = () => {},
  size = DECISION_MAX
): Promise<DecisionOutcome> {
  const rows: DecisionRow[] = []
  for (let start = 0; start < ids.length; start += size) {
    const chunk = ids.slice(start, start + size)
    try {
      rows.push(...(await call(chunk)))
    } catch (error) {
      console.error(error)
      return { rows, unknown: chunk, unsent: ids.slice(start + size) }
    }
    onProgress(start + chunk.length)
  }
  return { rows, unknown: [], unsent: [] }
}

/** The suggestions about each group, by `groupKey`: a group can have several, such as two reasons for the same label. */
export function suggestionsByGroup(suggestions: readonly Suggestion[]) {
  const byGroup = new Map<string, Suggestion[]>()
  for (const suggestion of suggestions) {
    if (!suggestion.group) continue
    const key = groupKey(suggestion.group)
    const rows = byGroup.get(key)
    if (rows) rows.push(suggestion)
    else byGroup.set(key, [suggestion])
  }
  return byGroup
}

/**
 * How accepting any of `ids`, which all propose the same thing, ended: `done` once one of them went through, else the
 * reason of a refused one, `null` when no answer says.
 */
export function acceptedAny(ids: readonly number[], { rows }: DecisionOutcome) {
  const answers = rows.filter(({ id }) => ids.includes(id))
  if (answers.some(({ status }) => status !== "failed")) return { done: true, reason: null }
  return { done: false, reason: answers.length === ids.length ? (answers[0]?.reason ?? null) : null }
}

export type Decision = "accept" | "reject"

/** "3 failed. No answer for 100. 40 not sent." after what went through. */
export function outcomeSummary(decision: Decision, { rows, unknown, unsent }: DecisionOutcome) {
  const failed = rows.filter((row) => row.status === "failed").length
  const done = rows.length - failed
  return [
    done ? `${pluralize(done, "suggestion")} ${decision === "accept" ? "accepted" : "rejected"}.` : null,
    failed ? `${failed} failed.` : null,
    unknown.length ? `No answer for ${unknown.length}.` : null,
    unsent.length ? `${unsent.length} not sent.` : null,
  ]
    .filter(Boolean)
    .join(" ")
}
