import { SAMPLE_CATALOGUE, SAMPLE_EXAMS, SAMPLE_GROUPS } from "@/features/association-portal/portal.fake.server"
import { hasPermission } from "@/server/permissions"

import type { GroupSuggestionsApi } from "./group-suggestions.api.server"
import {
  type CourseExams,
  type CourseTrack,
  type DecisionReason,
  type DecisionRow,
  type ElectiveGroup,
  type ExamPlacement,
  type GroupExam,
  type GroupRef,
  groupKey,
  type PickableGroup,
  type SuggestedCourse,
  type SuggestedExam,
  type Suggestion,
} from "./types"

/**
 * Agent mode's queue and exam catalogue, kept in memory until the server restarts, with the backend's rules: who sees
 * what, why it refuses a row, and what linking an exam by hand settles. Synthetic data only.
 */

type Exam = { examCode: string; nameIt: string; nameEn: string }
type Group = PickableGroup & { link: string | null; hide: boolean; labels: string[] }
type Link = GroupRef & Pick<GroupExam, "examCode" | "courseCode" | "source" | "createdBySub" | "createdAt">
type Decision = "accepted" | "rejected"

const EXAMS: readonly Exam[] = [
  ...SAMPLE_EXAMS.map(({ examCode, nameIt, nameEn }) => ({ examCode, nameIt, nameEn })),
  { examCode: "082740", nameIt: "Analisi Matematica 2", nameEn: "Mathematical Analysis 2" },
  { examCode: "082746", nameIt: "Geometria e Algebra Lineare", nameEn: "Geometry and Linear Algebra" },
  { examCode: "085746", nameIt: "Automatica", nameEn: "Automatic Control" },
  { examCode: "085887", nameIt: "Reti Logiche", nameEn: "Digital Logic Design" },
  { examCode: "090950", nameIt: "Basi di Dati 1", nameEn: "Databases 1" },
  { examCode: "097683", nameIt: "Machine Learning", nameEn: "Machine Learning" },
  { examCode: "099901", nameIt: "Lingua Inglese B2", nameEn: "English B2" },
]

const SAMPLES: readonly Group[] = [
  ...SAMPLE_GROUPS.map(({ telegramId, title, tag, labels }) => ({
    type: "tg" as const,
    id: telegramId,
    title,
    link: `https://t.me/${tag}`,
    hide: false,
    labels,
  })),
  sampleGroup("tg", -1001234600001, "Analisi 2 ~ Ing. Informatica"),
  sampleGroup("tg", -1001234600002, "Geometria e Algebra Lineare (GAL)"),
  sampleGroup("tg", -1001234600003, "API / Algoritmi e Principi 25-26"),
  sampleGroup("tg", -1001234600004, "Reti Logiche"),
  sampleGroup("tg", -1001234600005, "Informatica matricole 2026/27"),
  sampleGroup("tg", -1001234600006, "Informatica Cremona"),
  sampleGroup("tg", -1001234600007, "CSE incoming students 26/27"),
  sampleGroup("tg", -1001234600008, "[CHIUSO] Fisica sperimentale 2023"),
  sampleGroup("tg", -1001234600009, "Analisi Matematica 1 (nuovo gruppo)"),
  sampleGroup("tg", -1001234600010, "test bot poli"),
  sampleGroup("tg", -1001234600011, "Machine Learning – Prof. Verdi"),
  sampleGroup("wa", 41, "Aerospaziale Bovisa primo anno"),
  sampleGroup("wa", 42, "Software Engineering 2 project"),
  sampleGroup("wa", 43, "Vecchio gruppo Design 2021"),
]

function sampleGroup(type: Group["type"], id: number, title: string): Group {
  return {
    type,
    id,
    title,
    link: type === "tg" ? `https://t.me/+sample${Math.abs(id) % 1000}` : null,
    hide: false,
    labels: [],
  }
}

const LABEL = {
  cs: "didattica.3i.triennale.ingegneria-informatica",
  csCohort: "didattica.3i.triennale.ingegneria-informatica.26-27",
  cse: "didattica.3i.magistrale.computer-science-and-engineering",
  cseCohort: "didattica.3i.magistrale.computer-science-and-engineering.26-27",
  aero: "didattica.3i.triennale.ingegneria-aerospaziale",
  aeroCohort: "didattica.3i.triennale.ingegneria-aerospaziale.26-27",
  design: "didattica.design.triennale.design-della-comunicazione",
}
/** Deleted after the matcher proposed it: accepting its suggestion fails. */
const DELETED_LABEL = "affitti"

type Sample = Pick<Suggestion, "kind" | "confidence" | "source" | "reason"> & {
  /** The group's title. */
  group?: string
  label?: string
  exam?: string
  course?: number
  campus?: string
}

const QUEUE: readonly Sample[] = [
  exam(
    "Analisi 2 ~ Ing. Informatica",
    "082740",
    "high",
    "matcher",
    "Same name as Analisi Matematica 2, abbreviated",
    531
  ),
  exam("Geometria e Algebra Lineare (GAL)", "082746", "exact", "matcher", "Same name as Geometria e Algebra Lineare"),
  exam(
    "API / Algoritmi e Principi 25-26",
    "089999",
    "medium",
    "llm",
    "“API” is how students call Algoritmi e Principi dell’Informatica"
  ),
  exam("Reti Logiche", "085887", "exact", "matcher", "Same name as Reti Logiche"),
  exam(
    "[CHIUSO] Fisica sperimentale 2023",
    "052500",
    "high",
    "matcher",
    "Same name as Fisica Sperimentale, without the year"
  ),
  exam("Analisi Matematica 1 (nuovo gruppo)", "054321", "high", "matcher", "Same name as Analisi Matematica 1"),
  exam("Software Engineering 2 project", "095911", "high", "matcher", "Same name as Software Engineering 2"),
  exam("Machine Learning – Prof. Verdi", "097683", "medium", "llm", "The title names a professor of this exam"),
  exam("Machine Learning – Prof. Verdi", "095911", "low", "llm", "Both exams are in the same master’s degree"),
  crosswalk(LABEL.cs, 531, "exact", "Same name as Ingegneria Informatica"),
  crosswalk(LABEL.cs, 358, "exact", "Same name as Ingegneria Informatica"),
  crosswalk(LABEL.cse, 542, "exact", "Same name as Computer Science and Engineering"),
  crosswalk(LABEL.aero, 514, "high", "Same name as Ingegneria Aerospaziale", "Milano Bovisa"),
  label("Informatica Cremona", LABEL.cs, "high", "matcher", "The title names the course"),
  label("Vecchio gruppo Design 2021", LABEL.design, "low", "llm", "The only Design course with groups from 2021"),
  label(
    "Informatica matricole 2026/27",
    LABEL.csCohort,
    "high",
    "matcher",
    "The title names the course and the year 2026/27"
  ),
  label(
    "CSE incoming students 26/27",
    LABEL.cseCohort,
    "high",
    "matcher",
    "The title names the course and the year 26/27"
  ),
  label(
    "Aerospaziale Bovisa primo anno",
    LABEL.aeroCohort,
    "medium",
    "llm",
    "First-year group created in September 2026"
  ),
  label("Informatica Cremona", "cremona", "exact", "matcher", "The title names the campus"),
  label("Aerospaziale Bovisa primo anno", "bovisa", "exact", "matcher", "The title names the campus"),
  label("CSE incoming students 26/27", "eng", "high", "matcher", "The title is in English"),
  label("test bot poli", DELETED_LABEL, "low", "llm", "Members mostly ask about rooms"),
  { kind: "hide", group: "test bot poli", confidence: "high", source: "matcher", reason: "The title contains “test”" },
  {
    kind: "hide",
    group: "[CHIUSO] Fisica sperimentale 2023",
    confidence: "exact",
    source: "matcher",
    reason: "The title says the group is closed",
  },
  {
    kind: "hide",
    group: "Vecchio gruppo Design 2021",
    confidence: "medium",
    source: "llm",
    reason: "The title says it’s an old group",
  },
  {
    kind: "no_reco",
    group: "Analisi Matematica 1 (nuovo gruppo)",
    label: "no-reco",
    confidence: "medium",
    source: "matcher",
    reason: "Another group has the same name",
  },
]

function exam(
  group: string,
  code: string,
  confidence: Sample["confidence"],
  source: Sample["source"],
  reason: string,
  course?: number
): Sample {
  return { kind: "exam", group, exam: code, confidence, source, reason, course }
}
function label(
  group: string,
  value: string,
  confidence: Sample["confidence"],
  source: Sample["source"],
  reason: string
): Sample {
  return { kind: "label", group, label: value, confidence, source, reason }
}
function crosswalk(
  value: string,
  course: number,
  confidence: Sample["confidence"],
  reason: string,
  campus?: string
): Sample {
  return { kind: "label_course", label: value, course, confidence, source: "matcher", reason, campus }
}

const CREATED_AT = new Date("2026-10-20T04:00:00Z")

function findGroup(groups: readonly Group[], ref: GroupRef) {
  return groups.find((group) => group.type === ref.platform && group.id === ref.groupId)
}

function suggestedCourse(code: number | undefined): SuggestedCourse | null {
  const course = SAMPLE_CATALOGUE.find((entry) => entry.code === code)
  return course ? { courseCode: course.code, name: course.name, level: course.level, campuses: course.campuses } : null
}

/** Where a course's exams sit: study years in order, its own electives, and those shared with other programmes. */
type Places = { years: string[][]; electives: string[]; shared: string[] }

const PLACES = new Map<number, Places>([
  [
    531,
    {
      years: [
        ["054321", "054322", "082746"],
        ["082740", "052500", "089999"],
        ["085746", "090950", "085887"],
      ],
      electives: ["095911", "097683"],
      shared: ["099901"],
    },
  ],
  // The older regulation, with only its last year left.
  [358, { years: [[], [], ["085746", "090950"]], electives: [], shared: [] }],
  [514, { years: [["054321", "052500"], ["082740"]], electives: [], shared: [] }],
  [507, { years: [["054321", "052500"]], electives: [], shared: ["099901"] }],
  [542, { years: [["095911", "097683"]], electives: [], shared: [] }],
])

const FIVE_CFU = new Set(["085887", "095911", "097683", "099901"])
/** What a course's table says about an exam, the same in the queue and in Course exams. */
const taughtAs = (courseCode: number, examCode: string) => ({
  cfu: FIVE_CFU.has(examCode) ? 5 : 10,
  campus: courseCode === 514 ? "BV" : "MI",
  languages: [courseCode === 542 ? "en" : "it"],
})

/** Where a suggested exam is taught, from the same places; the older regulation counts as the newer one's course. */
function suggestedExam(code: string | undefined): SuggestedExam | null {
  const entry = EXAMS.find(({ examCode }) => examCode === code)
  if (!entry) return null
  const listing = [...PLACES].filter(
    ([courseCode, { years, electives }]) =>
      courseCode !== 358 && [...years.flat(), ...electives].includes(entry.examCode)
  )
  return {
    ...entry,
    courses: listing.map(([courseCode, { years }]) => {
      const course = suggestedCourse(courseCode)
      const { cfu, campus, languages } = taughtAs(courseCode, entry.examCode)
      return {
        courseCode,
        name: course?.name ?? null,
        level: course?.level ?? null,
        studyYears: years.flatMap((codes, index) => (codes.includes(entry.examCode) ? [index + 1] : [])),
        cfu: [cfu],
        campuses: [campus],
        languages,
      }
    }),
    sharedTables: [...PLACES.values()].some(({ shared }) => shared.includes(entry.examCode)) ? ["ALTRI"] : [],
  }
}

function initialState() {
  const groups = SAMPLES.map((group) => ({ ...group, labels: [...group.labels] }))
  const suggestions = QUEUE.map((sample, index): Suggestion => {
    const group = groups.find(({ title }) => title === sample.group)
    return {
      id: index + 1,
      kind: sample.kind,
      group: group ? { platform: group.type, groupId: group.id, title: group.title, link: group.link } : null,
      label: sample.label ?? null,
      exam: suggestedExam(sample.exam),
      course: suggestedCourse(sample.course),
      campus: sample.campus ?? null,
      confidence: sample.confidence,
      source: sample.source,
      reason: sample.reason,
      status: "pending",
      decidedBy: null,
      decidedAt: null,
      createdAt: CREATED_AT,
    }
  })
  const links: Link[] = SAMPLE_GROUPS.flatMap(({ telegramId, labels }) => {
    const examCode = labels.find((value) => /^\d{6}$/.test(value))
    return examCode
      ? [
          {
            platform: "tg" as const,
            groupId: telegramId,
            examCode,
            courseCode: null,
            source: "manual" as const,
            createdBySub: "sample-andrea-valli",
            createdAt: CREATED_AT,
          },
        ]
      : []
  })
  return { groups, suggestions, links }
}

let state = initialState()

/** The samples as they started, for the tests. */
export function resetFakeSuggestions() {
  state = initialState()
}

const refuseWith = (code: string, message: string) => Object.assign(new Error(message), { data: { code } })

const placement = (courseCode: number, examCode: string, index: number): ExamPlacement => ({
  examCode,
  ...taughtAs(courseCode, examCode),
  period: index % 2 ? "S2" : "S1",
  type: "M",
  optional: false,
})

function courseExams(courseCode: number): CourseExams | null {
  const places = PLACES.get(courseCode)
  if (!places) return null
  const electiveGroups: ElectiveGroup[] = [
    ...(places.electives.length ? [electiveGroup(courseCode, 1, "TABINF", false, places.electives)] : []),
    ...(places.shared.length ? [electiveGroup(courseCode, 2, "ALTRI", true, places.shared)] : []),
  ]
  const main: CourseTrack = {
    trackCode: courseCode === 531 ? "IT1" : "***",
    name: courseCode === 531 ? "Ingegneria Informatica e Comunicazioni" : "Non diversificato",
    sameAs: null,
    years: places.years.flatMap((codes, index) =>
      codes.length
        ? [{ studyYear: index + 1, exams: codes.map((code, order) => placement(courseCode, code, order)) }]
        : []
    ),
    electives: electiveGroups.map(({ groupId }) => ({ groupId, studyYears: [3] })),
  }
  const tracks =
    courseCode === 531
      ? [
          main,
          {
            ...main,
            trackCode: "I1C",
            name: "Ingegneria Informatica - Cremona",
            years: main.years.slice(0, 2),
            electives: [],
          },
          {
            trackCode: "IT2",
            name: "Ingegneria Informatica e Comunicazioni 2",
            sameAs: "IT1",
            years: [],
            electives: [],
          },
        ]
      : [main]
  const codes = new Set([...places.years.flat(), ...places.electives, ...places.shared])
  return {
    academicYear: 2026,
    courseCode,
    tracks,
    electiveGroups,
    exams: EXAMS.filter(({ examCode }) => codes.has(examCode)).map((entry) => ({
      ...entry,
      groups: state.links.flatMap((link) => {
        const group = findGroup(state.groups, link)
        if (link.examCode !== entry.examCode || !group) return []
        const { platform, groupId, source } = link
        return [
          {
            platform,
            groupId,
            source,
            courseCode: link.courseCode,
            title: group.title,
            link: group.link,
            hide: group.hide,
          },
        ]
      }),
    })),
  }
}

function electiveGroup(
  courseCode: number,
  groupId: number,
  groupCode: string,
  crossProgramme: boolean,
  codes: string[]
): ElectiveGroup {
  const exams = codes.map((code, index) => placement(courseCode, code, index))
  return { groupId, groupCode, crossProgramme, externalProvider: false, exams }
}

/** Whether a suggestion is about this course: its crosswalk, its edition of an exam, or an exam its tracks list. */
function concerns({ course, exam: suggested }: Suggestion, courseCode: number) {
  if (course) return course.courseCode === courseCode
  const places = PLACES.get(courseCode)
  if (!suggested || !places) return false
  return [...places.years.flat(), ...places.electives, ...places.shared].includes(suggested.examCode)
}

function allowed(suggestion: Suggestion, permissions: readonly string[]) {
  if (suggestion.kind !== "hide") return hasPermission(permissions, "groups:labels:write")
  return hasPermission(permissions, suggestion.group?.platform === "wa" ? "wa:groups:manage" : "tg:groups:manage")
}

/** Applies an accepted suggestion, or says why it can't be. */
function apply(suggestion: Suggestion): DecisionReason | null {
  const { kind, group: ref, label: value } = suggestion
  if (kind === "label_course") return null
  const group = ref && findGroup(state.groups, ref)
  if (!ref || !group) return "group_not_found"
  if (kind === "hide") group.hide = true
  else if (kind === "exam") {
    if (!suggestion.exam) return "exam_not_found"
    addLink(ref, suggestion.exam.examCode, suggestion.course?.courseCode ?? null, suggestion.source)
  } else if (!value || value === DELETED_LABEL) return "label_not_found"
  else if (!group.labels.includes(value)) group.labels.push(value)
  return null
}

function addLink({ platform, groupId }: GroupRef, examCode: string, courseCode: number | null, source: Link["source"]) {
  state.links = state.links.filter(
    (link) => groupKey(link) !== groupKey({ platform, groupId }) || link.examCode !== examCode
  )
  state.links.push({
    platform,
    groupId,
    examCode,
    courseCode,
    source,
    createdBySub: "agent-preview-user",
    createdAt: new Date(),
  })
}

function settle(suggestion: Suggestion, status: Decision) {
  Object.assign(suggestion, { status, decidedBy: "agent-preview-user", decidedAt: new Date() })
}

/** What accepting or rejecting a hand-made link says about its pending suggestion. */
function settleExam(ref: GroupRef, examCode: string, status: Decision) {
  for (const suggestion of state.suggestions)
    if (
      suggestion.status === "pending" &&
      suggestion.exam?.examCode === examCode &&
      suggestion.group &&
      groupKey(suggestion.group) === groupKey(ref)
    )
      settle(suggestion, status)
}

export function fakeGroupSuggestionsApi(permissions: readonly string[]): GroupSuggestionsApi {
  function decide(id: number, status: Decision): DecisionRow {
    const failed = (reason: DecisionReason): DecisionRow => ({ id, status: "failed", reason })
    const suggestion = state.suggestions.find((entry) => entry.id === id)
    if (!suggestion) return failed("not_found")
    if (!allowed(suggestion, permissions)) return failed("missing_permission")
    if (suggestion.status === status) return { id, status: "unchanged", reason: null }
    if (suggestion.status !== "pending") return failed("already_decided")
    const refusal = status === "accepted" ? apply(suggestion) : null
    if (refusal) return failed(refusal)
    settle(suggestion, status)
    return { id, status: "done", reason: null }
  }

  return {
    list: async ({
      status = "pending",
      kinds,
      confidence,
      source,
      group,
      label: value,
      courseCode,
      cursor = 0,
      limit = 100,
    }) => {
      const matching = state.suggestions.filter(
        (entry) =>
          entry.status === status &&
          allowed(entry, permissions) &&
          (!kinds || kinds.includes(entry.kind)) &&
          (!confidence || confidence.includes(entry.confidence)) &&
          (!source || entry.source === source) &&
          (!group || (entry.group && groupKey(entry.group) === groupKey(group))) &&
          (!value || ((entry.kind === "label" || entry.kind === "label_course") && entry.label === value)) &&
          (!courseCode || concerns(entry, courseCode))
      )
      const items = matching.filter((entry) => entry.id > cursor).slice(0, limit)
      const last = items.at(-1)
      const more = last !== undefined && matching.some((entry) => entry.id > last.id)
      return { items: structuredClone(items), total: matching.length, nextCursor: more ? last.id : null }
    },
    accept: async ({ ids }) => ids.map((id) => decide(id, "accepted")),
    reject: async ({ ids }) => ids.map((id) => decide(id, "rejected")),
    run: async () => {
      const pending = (kind: Suggestion["kind"]) =>
        state.suggestions.filter((entry) => entry.kind === kind && entry.status === "pending").length
      return {
        status: "done",
        pending: {
          exam: pending("exam"),
          labelCourse: pending("label_course"),
          label: pending("label"),
          hide: pending("hide"),
          noReco: pending("no_reco"),
        },
        accepted: 0,
        acceptedLabels: 0,
        withdrawn: 0,
      }
    },
    courses: async () => structuredClone(SAMPLE_CATALOGUE),
    courseExams: async ({ courseCode }) => courseExams(courseCode),
    groupExams: async (ref) =>
      state.links
        .filter((link) => groupKey(link) === groupKey(ref))
        .map(({ platform: _platform, groupId: _groupId, ...link }) => {
          const entry = EXAMS.find(({ examCode }) => examCode === link.examCode)
          return entry
            ? { ...link, nameIt: entry.nameIt, nameEn: entry.nameEn }
            : { ...link, nameIt: null, nameEn: null }
        }),
    link: async ({ examCode, courseCode, ...ref }) => {
      if (!findGroup(state.groups, ref)) throw refuseWith("NOT_FOUND", "This group does not exist")
      if (!EXAMS.some((entry) => entry.examCode === examCode)) throw refuseWith("NOT_FOUND", "This exam does not exist")
      addLink(ref, examCode, courseCode, "manual")
      settleExam(ref, examCode, "accepted")
    },
    unlink: async ({ examCode, ...ref }) => {
      const before = state.links.length
      state.links = state.links.filter((link) => groupKey(link) !== groupKey(ref) || link.examCode !== examCode)
      settleExam(ref, examCode, "rejected")
      return { removed: state.links.length < before }
    },
    groups: async () => state.groups.map(({ type, id, title }) => ({ type, id, title })),
  }
}
