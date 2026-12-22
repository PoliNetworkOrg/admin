import type { CatalogueCourse, CourseCatalogue, Profile } from "./portal.contract"

/** Italian names of the course levels, as Politecnico words them. */
export const LEVEL_LABEL = {
  bachelor: "Triennale",
  master: "Magistrale",
  "single-cycle": "Ciclo unico",
} satisfies Record<CatalogueCourse["level"], string>

/** Politecnico's schools by their usual short names. */
export const SCHOOL_LABEL = {
  auic: "AUIC",
  icat: "ICAT",
  "3i": "3I",
  design: "Design",
} satisfies Record<CatalogueCourse["school"], string>

/**
 * The help under "Corsi e sedi". The second sentence, about the course discount on promotion credits (RRI reg. 4 art. 7
 * c. 6), shows only while credits are on.
 */
export const COURSES_HINT = "Facoltativo."
/** What a listed course costs in promotions, as the credit rules set it (`ownCourseMultiplierPercent`); "" at full price. */
export function coursesDiscountHint(percent: number) {
  if (percent >= 100) return ""
  if (percent === 50) return "Il corso indicato dà diritto alla metà prezzo sulle promozioni nei suoi gruppi."
  if (percent === 0) return "Le promozioni nei gruppi del corso indicato non costano crediti."
  return `Le promozioni nei gruppi del corso indicato costano il ${percent}% del prezzo.`
}

/** A course, or a degree the filter shows once with every code it has (`courseFilterChoices`). */
type CourseOption = CatalogueCourse & { codes?: readonly number[] }

/** Kept only until its students finish: no first year is offered any more. */
const phasedOut = (course: CatalogueCourse) => course.regulation === "270"

/** "DM 96/23" or "DM 270, in esaurimento", named as People does; empty from a backend that does not send it. */
export function regulationLabel(course: CatalogueCourse) {
  return course.regulation && `DM ${course.regulation}${phasedOut(course) ? ", in esaurimento" : ""}`
}

/** Polimi lists a degree once per regulation, with different codes: same name, level and school are one degree. */
const degreeKey = (course: CatalogueCourse) => JSON.stringify([course.school, course.level, course.name])

/** These course codes with the other codes of the same degrees; without the catalogue, only these. */
export function degreeCodes(codes: readonly number[], courses: readonly CatalogueCourse[] = []) {
  const listed = new Set(codes)
  const degrees = new Set(courses.filter((course) => listed.has(course.code)).map(degreeKey))
  return new Set([...codes, ...courses.filter((course) => degrees.has(degreeKey(course))).map((course) => course.code)])
}

/** The courses in their order, with the codes of one degree together: the current regulation's first. */
function currentFirst<T extends CatalogueCourse>(courses: readonly T[]) {
  const degrees = new Map<string, T[]>()
  for (const course of courses) degrees.set(degreeKey(course), [...(degrees.get(degreeKey(course)) ?? []), course])
  return [...degrees.values()].map((codes) =>
    codes.toSorted((a, b) => Number(b.active) - Number(a.active) || Number(phasedOut(a)) - Number(phasedOut(b)))
  )
}

/** "Triennale · DM 270, in esaurimento · Milano Leonardo, Cremona": what tells apart two courses with the same name. */
export function courseDetail(course: CourseOption) {
  // A degree shown once is under both regulations.
  const regulation = (course.codes?.length ?? 1) > 1 ? "" : regulationLabel(course)
  return [LEVEL_LABEL[course.level], regulation, course.campuses.join(", ")].filter(Boolean).join(" · ")
}

/** "Ingegneria Informatica (358)": two versions of a degree share a name, so a label keeps the code (or both). */
export function courseLabel(course: CourseOption) {
  return `${course.name} (${(course.codes ?? [course.code]).join(", ")})`
}

/** "Ingegneria Informatica (358) · Triennale · Milano Leonardo, Cremona", as an option reads. */
export function courseOptionLabel(course: CatalogueCourse) {
  return [courseLabel(course), courseDetail(course)].filter(Boolean).join(" · ")
}

/** A course's name with its code, or only the code when the catalogue does not list it (or could not be read). */
export function courseName(catalogue: CourseCatalogue | null, code: number) {
  const course = catalogue?.courses.find((candidate) => candidate.code === code)
  return course ? courseLabel(course) : `Corso ${code}`
}

/** Matches a course by name or code, ignoring case and accents. */
export function courseMatches(course: CourseOption, query: string) {
  const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it")
  const needle = fold(query.trim())
  if (!needle) return true
  return (
    fold(course.name).includes(needle) || (course.codes ?? [course.code]).some((code) => String(code).includes(needle))
  )
}

export type CourseGroup<T extends CatalogueCourse = CatalogueCourse> = { value: string; items: T[] }

/**
 * The courses that can be chosen, grouped by school, then level ("Scuola 3I · Triennale"), in the catalogue's order
 * but with a degree's current code before the one being phased out. A course no longer offered is never offered: it stays only where a profile already lists it. The index's filter keeps
 * those (`inactive`), to find the profiles that list them.
 */
export function courseGroups<T extends CatalogueCourse>(
  courses: readonly T[],
  { inactive = false } = {}
): CourseGroup<T>[] {
  const groups = new Map<string, T[]>()
  for (const course of currentFirst(courses).flat()) {
    if (!course.active && !inactive) continue
    const label = `Scuola ${SCHOOL_LABEL[course.school]} · ${LEVEL_LABEL[course.level]}`
    groups.set(label, [...(groups.get(label) ?? []), course])
  }
  return [...groups].map(([value, items]) => ({ value, items }))
}

/**
 * The codes chosen in the picker, plus the courses no longer offered the profile already lists: those are not among the
 * options, so the picker never returns them.
 */
export function withKeptCourses(current: readonly number[], chosen: readonly number[], catalogue: CourseCatalogue) {
  const offered = new Set(catalogue.courses.filter((course) => course.active).map((course) => course.code))
  const picked = new Set(chosen)
  // In the order the profile lists them, the newly chosen ones last.
  const kept = current.filter((code) => !offered.has(code) || picked.has(code))
  return [...kept, ...chosen.filter((code) => !kept.includes(code))]
}

/** The campuses offered as checkboxes: the catalogue's, then any the profile already names that it no longer lists. */
export function campusOptions(catalogue: CourseCatalogue | null, current: readonly string[]) {
  const offered = catalogue?.campuses ?? []
  return [
    ...offered.map((name) => ({ name, offered: true })),
    ...current.filter((name) => !offered.includes(name)).map((name) => ({ name, offered: false })),
  ]
}

/** Courses and campuses as a set change: what the proposal adds and removes, in its own order; null when equal. */
export function setChange<T>(before: readonly T[], after: readonly T[]) {
  const added = after.filter((value) => !before.includes(value))
  const removed = before.filter((value) => !after.includes(value))
  return added.length || removed.length ? { added, removed } : null
}

/** A degree as the "Corso" filter offers it: its current course, with every code it goes by. */
export type FilterCourse = CatalogueCourse & { codes: number[] }

/** What the index filters by: a course code (any of its degree's), `cross` for the cross-programme associations, and a campus. */
export type CourseFilter = { course: number | "cross" | null; campus: string | null }

type Placed = Pick<Profile, "courses" | "crossProgramme" | "campuses">

/**
 * Whether an association matches the filters. A course matches by its degree: any of the codes `choices` gives it. A
 * cross-programme association refers to every course, so it matches any course; `cross` keeps only those.
 */
export function matchesCourseFilter(
  entry: Placed | undefined,
  filter: CourseFilter,
  choices: readonly FilterCourse[] | null = null
) {
  if (filter.course === null && filter.campus === null) return true
  if (!entry) return false
  const { course: chosen } = filter
  const names = (code: number) =>
    code === chosen || choices?.some((choice) => choice.code === chosen && choice.codes.includes(code))
  const course = chosen === null || entry.crossProgramme || (chosen !== "cross" && entry.courses.some(names))
  return course && (filter.campus === null || entry.campuses.includes(filter.campus))
}

/**
 * A name search with the course and campus filters on top: `byName` is what the name alone matches, `results` what the
 * filters then keep. When `results` is empty but `byName` is not, the filters hide the association searched for: it
 * is in the registry, so the index must not say it is missing.
 */
export function searchByNameAndPlace<T>(
  entries: readonly T[],
  named: (entry: T) => boolean,
  placed: (entry: T) => Placed | undefined,
  filter: CourseFilter,
  choices: readonly FilterCourse[] | null = null
) {
  const byName = entries.filter(named)
  return { byName, results: byName.filter((entry) => matchesCourseFilter(placed(entry), filter, choices)) }
}

/**
 * The courses the "Corso" filter offers: every course still offered, whether or not a published profile names it (a
 * cross-programme association matches them all), and those no longer offered that a published profile still names. A
 * degree listed under two codes is one choice, and finds the associations that name either.
 */
export function courseFilterChoices(catalogue: CourseCatalogue, named: ReadonlySet<number>): FilterCourse[] {
  const listed = catalogue.courses.filter((course) => course.active || named.has(course.code))
  return currentFirst(listed).map((codes) => ({ ...codes[0], codes: codes.map((course) => course.code) }))
}

/**
 * The filter options for the associations listed. Without the catalogue `courses` is null, and `codes` are the courses
 * the associations name. The campuses are the catalogue's, with any other one they name.
 */
export function courseFilterOptions(entries: readonly Placed[], catalogue: CourseCatalogue | null) {
  const named = new Set(entries.flatMap((entry) => entry.courses))
  const campuses = [...(catalogue?.campuses ?? [])]
  for (const campus of entries.flatMap((entry) => entry.campuses)) if (!campuses.includes(campus)) campuses.push(campus)
  return {
    courses: catalogue && courseFilterChoices(catalogue, named),
    codes: [...named].sort((a, b) => a - b),
    cross: entries.some((entry) => entry.crossProgramme),
    campuses,
  }
}

/**
 * The filter without a choice no longer offered (another operator changed a profile): it would hide everything unseen.
 * A code chosen while the catalogue was missing may be a degree's other one: it becomes the choice that lists it.
 */
export function offeredCourseFilter(filter: CourseFilter, options: ReturnType<typeof courseFilterOptions>) {
  const { course, campus } = filter
  const offered = () => {
    if (course === null) return null
    if (course === "cross") return options.cross ? course : null
    if (options.courses) return options.courses.find((choice) => choice.codes.includes(course))?.code ?? null
    return options.codes.includes(course) ? course : null
  }
  return {
    course: offered(),
    campus: campus !== null && options.campuses.includes(campus) ? campus : null,
  } satisfies CourseFilter
}
