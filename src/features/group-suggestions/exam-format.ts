import type { CourseExam, CourseExams, CourseTrack, ElectiveGroup, ExamPlacement, LinkedGroup } from "./types"

type Placement = Omit<ExamPlacement, "optional">

/** An exam where a track places it: more than once when it is held in both semesters. */
export type ExamRow = { exam: CourseExam; placements: Placement[]; optional: boolean }

export type ExamSection = {
  key: string
  title: string
  description?: string
  /** A pool shared across programmes can hold hundreds of exams: it starts closed. */
  collapsed: boolean
  rows: ExamRow[]
}

/** 2026 → "2026/27". */
export function academicYearText(year: number) {
  return `${year}/${String((year + 1) % 100).padStart(2, "0")}`
}

/** Whether a linked group is for this course's students: every course's, or this course's edition. */
export function isForCourse(group: Pick<LinkedGroup, "courseCode">, courseCode: number) {
  return group.courseCode === null || group.courseCode === courseCode
}

export function hasGroup(exam: CourseExam, courseCode: number) {
  return exam.groups.some((group) => isForCourse(group, courseCode))
}

/** The track with this code, or the first one with exams of its own. */
export function chosenTrack({ tracks }: CourseExams, trackCode: string | undefined): CourseTrack | undefined {
  return (
    tracks.find((track) => track.trackCode === trackCode) ??
    tracks.find((track) => track.sameAs === null && track.years.length > 0) ??
    tracks[0]
  )
}

/** The track whose exams this one has: a track the same as another has no rows of its own. */
function trackWithExams(course: CourseExams, track: CourseTrack) {
  if (track.sameAs === null) return track
  return course.tracks.find((candidate) => candidate.trackCode === track.sameAs) ?? track
}

function electivesDescription({ crossProgramme, externalProvider }: ElectiveGroup, studyYears: readonly number[]) {
  const years = studyYears.toSorted((a, b) => a - b).join(", ")
  return [
    studyYears.length ? `Year ${years}` : null,
    crossProgramme ? "Shared with other programmes" : null,
    externalProvider ? "Taught by another institution" : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** A track's exams: one section per study year, then one per group of electives. */
export function examSections(course: CourseExams, track: CourseTrack): ExamSection[] {
  const byCode = new Map(course.exams.map((exam) => [exam.examCode, exam]))
  const groups = new Map(course.electiveGroups.map((group) => [group.groupId, group]))
  const source = trackWithExams(course, track)
  /** One row per exam, in the catalogue's order. */
  const rowsOf = (placed: readonly (Placement & { optional?: boolean })[]) => {
    const rows = new Map<string, ExamRow>()
    for (const { optional = false, ...placement } of placed) {
      const exam = byCode.get(placement.examCode)
      const row = rows.get(placement.examCode)
      if (row) row.placements.push(placement)
      else if (exam) rows.set(placement.examCode, { exam, placements: [placement], optional })
    }
    return [...rows.values()]
  }
  return [
    ...source.years
      .toSorted((a, b) => a.studyYear - b.studyYear)
      .map(({ studyYear, exams }) => ({
        key: `year-${studyYear}`,
        title: `Year ${studyYear}`,
        collapsed: false,
        rows: rowsOf(exams),
      })),
    ...source.electives.flatMap(({ groupId, studyYears }) => {
      const group = groups.get(groupId)
      if (!group) return []
      return [
        {
          key: `electives-${groupId}`,
          title: `Electives ${group.groupCode}`,
          description: electivesDescription(group, studyYears),
          collapsed: group.crossProgramme,
          rows: rowsOf(group.exams),
        },
      ]
    }),
  ].filter((section) => section.rows.length > 0)
}

/** The sections with only the exams the search and "Without a group" leave. */
export function filterSections(
  sections: readonly ExamSection[],
  { query, withoutGroup, courseCode }: { query: string; withoutGroup: boolean; courseCode: number }
): ExamSection[] {
  const needle = query.trim().toLocaleLowerCase()
  return sections.flatMap((section) => {
    const rows = section.rows.filter(({ exam }) => {
      if (withoutGroup && hasGroup(exam, courseCode)) return false
      if (!needle) return true
      const text = [exam.nameIt, exam.nameEn, exam.examCode, ...exam.groups.map((group) => group.title)].join(" ")
      return text.toLocaleLowerCase().includes(needle)
    })
    return rows.length ? [{ ...section, rows }] : []
  })
}

/** The track's exams once each, and how many have no group for this course. */
export function examTotals(sections: readonly ExamSection[], courseCode: number) {
  const exams = new Map(sections.flatMap(({ rows }) => rows.map(({ exam }) => [exam.examCode, exam] as const)))
  const without = [...exams.values()].filter((exam) => !hasGroup(exam, courseCode)).length
  return { total: exams.size, without }
}

const PERIOD = /^([ST])(\d)$/

/** ["S1", "S2"] → "Semester 1 or 2"; a period of another form reads as the catalogue writes it. */
function periodText(periods: readonly string[]) {
  const parsed = periods.map((period) => PERIOD.exec(period))
  const [kind] = parsed.map((match) => match?.[1])
  if (!kind || parsed.some((match) => match?.[1] !== kind)) return periods.join(" or ")
  return `${kind === "S" ? "Semester" : "Term"} ${parsed.map((match) => match?.[2]).join(" or ")}`
}

/** "10 CFU · Semester 1 · In English". */
export function placementText({ placements }: Pick<ExamRow, "placements">) {
  const credits = [...new Set(placements.map(({ cfu }) => cfu))]
  const periods = [...new Set(placements.flatMap(({ period }) => period ?? []))].toSorted((a, b) => a.localeCompare(b))
  const languages = placements.flatMap((placement) => placement.languages)
  return [
    `${credits.join(" or ")} CFU`,
    periodText(periods),
    languages.length > 0 && !languages.includes("it") ? "In English" : null,
  ]
    .filter(Boolean)
    .join(" · ")
}
