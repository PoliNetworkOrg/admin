import {
  COURSE_LEVELS,
  COURSE_SCHOOLS,
  type CatalogueCourse,
  type CourseCatalogue,
  type Profile,
} from "./portal.contract.ts"

export const levelLabel = {
  bachelor: "Triennale",
  master: "Magistrale",
  "single-cycle": "Ciclo unico",
} satisfies Record<CatalogueCourse["level"], string>
export const schoolLabel = {
  auic: "AUIC",
  icat: "ICAT",
  "3i": "3I",
  design: "Design",
} satisfies Record<CatalogueCourse["school"], string>

/** At most this many courses on a profile, as the backend accepts. */
export const MAX_COURSES = 20

/** "Triennale · Milano Leonardo, Cremona · 358": two versions of a degree can share a name, the code tells them apart. */
export function courseDetail(course: CatalogueCourse) {
  return [levelLabel[course.level], course.campuses.join(", "), String(course.code)].filter(Boolean).join(" · ")
}

/** Matches a course by name or code, ignoring case and accents. */
export function courseMatches(course: CatalogueCourse, query: string) {
  const fold = (value: string) =>
    value
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase("it")
  const needle = fold(query.trim())
  return !needle || fold(`${course.name} ${course.code}`).includes(needle)
}

/** The courses grouped by school, then level, in the catalogue's order: "3I · Triennale". */
export function courseGroups(courses: readonly CatalogueCourse[]) {
  return COURSE_SCHOOLS.flatMap((school) =>
    COURSE_LEVELS.flatMap((level) => {
      const items = courses
        .filter((c) => c.school === school && c.level === level)
        .sort((a, b) => a.name.localeCompare(b.name, "it") || a.code - b.code)
      return items.length ? [{ value: `${schoolLabel[school]} · ${levelLabel[level]}`, items }] : []
    })
  )
}

/**
 * A course's name from the catalogue with its code, "Ingegneria Informatica (358)": two versions of a degree can share a
 * name. Only the code when the catalogue does not list it (or could not be read).
 */
export function courseName(catalogue: CourseCatalogue | null, code: number) {
  const name = catalogue?.courses.find((c) => c.code === code)?.name
  return name ? `${name} (${code})` : `Corso ${code}`
}

/**
 * The courses the "Corso" filter offers: every course still offered, whether or not a published profile names it (a
 * cross-programme association matches them all), and those no longer offered that a published profile still names.
 */
export function courseFilterChoices(catalogue: CourseCatalogue, named: ReadonlySet<number>) {
  return catalogue.courses.filter((c) => c.active || named.has(c.code))
}

/** What `after` adds to `before` and what it drops, as sets. */
export function setChanges<T>(before: readonly T[], after: readonly T[]) {
  return {
    added: after.filter((value) => !before.includes(value)),
    removed: before.filter((value) => !after.includes(value)),
  }
}

/** Whether a profile states any course, cross-programme or campus. */
export const statesCourses = (p: Pick<Profile, "courses" | "crossProgramme" | "campuses">) =>
  p.crossProgramme || p.courses.length > 0 || p.campuses.length > 0

/**
 * Whether an association matches the course and campus filters. A cross-programme association refers to every course,
 * so it matches any course.
 */
export function matchesCourseFilters(
  p: Pick<Profile, "courses" | "crossProgramme" | "campuses">,
  course: number | null,
  campus: string | null
) {
  return (
    (course === null || p.crossProgramme || p.courses.includes(course)) &&
    (campus === null || p.campuses.includes(campus))
  )
}
