// Promotion credits (backend#280, RRI reg. 4 art. 7 c. 4–7 and 10): the cost function the request form estimates with
// and the agent-mode fake charges with, the semesters, and how amounts read, in one place and without React, so the
// estimate is tested against the same fixtures as the backend's.

import { courseName, degreeCodes } from "./portal-courses.ts"
import { chosenGroups } from "./portal-promotions.ts"
import type {
  CatalogueCourse,
  CourseCatalogue,
  CreditAccount,
  CreditBreakdown,
  CreditBucket,
  CreditEntryKind,
  CreditOpenPeriodResult,
  CreditRules,
  PromotionTarget,
} from "./portal.contract.ts"

/** What the form and the approval need to price a request: the rules and the association's account. */
export type CreditContext =
  | { state: "off" }
  | { state: "loading" }
  | { state: "unavailable" }
  | { state: "ready"; rules: CreditRules; account: CreditAccount }

/**
 * The form's credit context from the backend. Rules that can't be read count as credits off, as the pages' loaders do
 * (a backend without credits yet), so the form says nothing about them; "unavailable" is an account that couldn't be
 * read while the rules say credits are on.
 */
export async function loadCreditContext(
  loadRules: () => Promise<CreditRules>,
  loadAccount: () => Promise<CreditAccount>
): Promise<Exclude<CreditContext, { state: "loading" }>> {
  let rules: CreditRules
  try {
    rules = await loadRules()
  } catch (error) {
    console.error(error)
    return { state: "off" }
  }
  if (!rules.enabled) return { state: "off" }
  try {
    return { state: "ready", rules, account: await loadAccount() }
  } catch (error) {
    console.error(error)
    return { state: "unavailable" }
  }
}

/** The rules the backend seeds: RRI reg. 4 art. 7 as approved, off until the Direttivo turns them on. */
export const DEFAULT_CREDIT_RULES: CreditRules = {
  enabled: false,
  semesterGrant: 300,
  semesterStarts: [
    { month: 9, day: 1 },
    { month: 2, day: 1 },
  ],
  costs: { levelGeneral: 200, courseAll: 300, examGroup: 50, courseBroadcast: 100, poliassociazioni: 0 },
  ownCourseMultiplierPercent: 50,
  bonus: { amount: 100, courseCodes: [] },
  sanctionSemesters: 2,
}

export const CREDIT_ENTRY_LABEL = {
  grant: "Assegnazione semestrale",
  bonus: "Bonus",
  expiry: "Scadenza",
  debit: "Addebito",
  reversal: "Storno",
  adjustment: "Rettifica",
  sanction: "Sanzione",
} satisfies Record<CreditEntryKind, string>
export const CREDIT_BUCKET_LABEL = {
  general: "Crediti disponibili",
  bonus: "Crediti bonus",
} satisfies Record<CreditBucket, string>

/** RRI reg. 4 art. 7, the rules the credits follow. */
export const CREDIT_RULES_CITATION = "RRI, reg. 4 art. 7"

const MINUS = "−"
const numberFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2, useGrouping: false })

/** Hundredths as a credit amount: 150 → "1,5", 300 → "3", 25 → "0,25", −50 → "−0,5". */
export function formatCredits(hundredths: number) {
  const text = numberFormat.format(Math.abs(hundredths) / 100)
  return hundredths < 0 ? `${MINUS}${text}` : text
}
/** A movement's amount, always signed: "+3", "−0,5". */
export const formatSignedCredits = (hundredths: number) =>
  hundredths > 0 ? `+${formatCredits(hundredths)}` : formatCredits(hundredths)
/** "1 credito", "1,5 crediti", "0 crediti". */
export const creditsText = (hundredths: number) =>
  `${formatCredits(hundredths)} ${hundredths === 100 || hundredths === -100 ? "credito" : "crediti"}`

/**
 * What someone typed as an amount, in hundredths: "1,5", "1.5", "+2", "−0,25". Null for anything else, or more than
 * two decimals.
 */
export function parseCredits(text: string) {
  const match = /^([+\-−]?)(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(text.trim())
  if (!match) return null
  const value = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"))
  return match[1] === "-" || match[1] === MINUS ? -value : value
}

// Semesters: each is named by its first day in Europe/Rome (`2027-02-01`), one of the rules' `semesterStarts`.

const romeDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})
/** Today's date in Rome, `YYYY-MM-DD`. */
export const romeToday = (now = Date.now()) => romeDay.format(now)

const pad = (n: number) => String(n).padStart(2, "0")
function startsOf(rules: Pick<CreditRules, "semesterStarts">, year: number) {
  return rules.semesterStarts.map((s) => `${year}-${pad(s.month)}-${pad(s.day)}`).sort()
}
/** The semester a day falls in: the latest start on or before it. */
export function periodOf(rules: Pick<CreditRules, "semesterStarts">, day: string) {
  const year = Number(day.slice(0, 4))
  const candidates = [...startsOf(rules, year - 1), ...startsOf(rules, year)].filter((start) => start <= day)
  return candidates[candidates.length - 1] ?? `${year - 1}-01-01`
}
/** The semester today falls in, in Rome. */
export const currentPeriod = (rules: Pick<CreditRules, "semesterStarts">, now = Date.now()) =>
  periodOf(rules, romeToday(now))
/** The semester after `period`. */
export function nextPeriod(rules: Pick<CreditRules, "semesterStarts">, period: string) {
  const year = Number(period.slice(0, 4))
  return [...startsOf(rules, year), ...startsOf(rules, year + 1)].find((start) => start > period) ?? period
}
/** The semester before `period`. */
export function previousPeriod(rules: Pick<CreditRules, "semesterStarts">, period: string) {
  const year = Number(period.slice(0, 4))
  return [...startsOf(rules, year - 1), ...startsOf(rules, year)].filter((start) => start < period).at(-1) ?? period
}
/** How far a semester's start can move and still be the same one's. */
const MOVED_START_DAYS = 60
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000
/**
 * Whether `start`, a start in the rules after the last semester opened, begins another one. The rules may have moved
 * the opened one's start meanwhile (1 to 15 September): the semester is already open, and its credits assigned.
 */
export function startsAnother(rules: Pick<CreditRules, "semesterStarts">, last: string, start: string) {
  if (start <= last) return false
  const distance = daysBetween(last, start)
  // Nearer to the one opened than to the start before it, unless the rules' semesters are themselves that short.
  return distance > MOVED_START_DAYS || distance * 2 >= daysBetween(previousPeriod(rules, start), start)
}
/** The semester after the last one opened. */
export function followingPeriod(rules: Pick<CreditRules, "semesterStarts">, last: string) {
  let period = nextPeriod(rules, last)
  while (!startsAnother(rules, last, period)) period = nextPeriod(rules, period)
  return period
}
/** The semester running now: the last one opened, until another one starts. */
export function runningPeriod(rules: Pick<CreditRules, "semesterStarts">, last: string | null, now = Date.now()) {
  const current = currentPeriod(rules, now)
  return last && !startsAnother(rules, last, current) ? last : current
}
/** Whether a date is one of the rules' semester starts. */
export const isPeriodStart = (rules: Pick<CreditRules, "semesterStarts">, period: string) =>
  startsOf(rules, Number(period.slice(0, 4))).includes(period)
/** The first `count` semesters from `from` on, `from` included while the rules still start one then. */
export function periodsFrom(rules: Pick<CreditRules, "semesterStarts">, from: string, count: number) {
  const periods: string[] = []
  let period = isPeriodStart(rules, from) ? from : nextPeriod(rules, from)
  for (let i = 0; i < count; i++) {
    periods.push(period)
    period = nextPeriod(rules, period)
  }
  return periods
}

const MONTHS = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre",
]
/** "1 febbraio 2027". */
export function formatDay(day: string) {
  const [year, month, date] = day.split("-").map(Number)
  return `${date} ${MONTHS[month - 1]} ${year}`
}
/** "Semestre dal 1 febbraio 2027". */
export const periodLabel = (period: string) => `Semestre dal ${formatDay(period)}`
/** "1 settembre": a semester start as the rules give it. */
export const semesterStartLabel = (start: { month: number; day: number }) => `${start.day} ${MONTHS[start.month - 1]}`
export const MONTH_NAMES = MONTHS

// The cost of a promotion (backend#280): one pure function, for the form's estimate and the reviewer's final cost.

export type CostInput = {
  rules: Pick<CreditRules, "costs" | "ownCourseMultiplierPercent" | "bonus">
  /** The association's published courses: the course discount (c. 6) and the bonus (c. 7) read only these. */
  courses: readonly number[]
  /** Politecnico's courses: a degree's two codes count as one, for the discount and the bonus. */
  catalogue?: readonly CatalogueCourse[]
  /** The courses whose tracks list an exam this year (`polimi_track_exams`), for an exam target without a course. */
  examCourses?: (examCode: string) => readonly number[]
  /** What the bonus bucket holds: targets use it in order, each whole or not at all. */
  bonusBalance: number
  /** At approval, the confirmed groups of each target; the estimate counts the chosen ones, or one. */
  groupCount?: (targetIndex: number) => number
  /** At approval, the reviewer's price of each "other" target; unpriced in the estimate. */
  otherPrices?: ReadonlyMap<number, number>
}
export type CostResult = { estimate: number; unpriced: boolean; breakdown: CreditBreakdown[] }

/** The course or courses a target's discount and bonus look at. */
function targetCourses(target: PromotionTarget, examCourses: CostInput["examCourses"]): readonly number[] {
  switch (target.kind) {
    case "courseBroadcast":
    case "courseAll":
      return [target.courseCode]
    case "examGroup":
      return target.courseCode !== null ? [target.courseCode] : (examCourses?.(target.examCode) ?? [])
    default:
      return []
  }
}

/**
 * Each target's cost (c. 5): PoliAssociazioni, a course's broadcast channel and all of a course's groups are flat; a
 * level's general groups and exam groups are per group (in the estimate the ones the association chose, or one; at
 * approval the confirmed ones), on Telegram and WhatsApp alike; "other" is the reviewer's price.
 * ×`ownCourseMultiplierPercent` in a course the association lists (c. 6), by either of its degree's codes. A target goes
 * to the bonus bucket when its course is both listed and eligible (c. 7) and the bonus still covers it whole; otherwise
 * to the general credits.
 */
export function promotionCost(targets: readonly PromotionTarget[], input: CostInput): CostResult {
  const { costs, ownCourseMultiplierPercent, bonus } = input.rules
  const published = degreeCodes(input.courses, input.catalogue)
  const eligible = degreeCodes(bonus.courseCodes, input.catalogue)
  let bonusLeft = Math.max(0, input.bonusBalance)
  const breakdown = targets.map((target, targetIndex): CreditBreakdown => {
    const groups = Math.max(1, input.groupCount?.(targetIndex) ?? chosenGroups(target).length)
    const base =
      target.kind === "other"
        ? (input.otherPrices?.get(targetIndex) ?? null)
        : isPerGroup(target)
          ? costs[target.kind] * groups
          : costs[target.kind]
    const own = targetCourses(target, input.examCourses).filter((code) => published.has(code))
    const multiplied = base !== null && own.length > 0
    const amount = base === null ? null : multiplied ? Math.round((base * ownCourseMultiplierPercent) / 100) : base
    const bonusCourse = own.some((code) => eligible.has(code))
    const bucket = amount !== null && amount > 0 && bonusCourse && amount <= bonusLeft ? "bonus" : "general"
    if (bucket === "bonus" && amount !== null) bonusLeft -= amount
    return { targetIndex, amount, multiplied, bucket }
  })
  return {
    estimate: breakdown.reduce((sum, b) => sum + (b.amount ?? 0), 0),
    unpriced: breakdown.some((b) => b.amount === null),
    breakdown,
  }
}

/**
 * Whether the cost may still go down, and is only provisional. An exam without a course whose courses aren't known
 * (still loading, or the lookup failed) is priced in full, and may belong to a course the association lists. Without the
 * catalogue, so may a target whose course is the other code of a listed degree, or of one with the bonus.
 */
export function costProvisional(
  targets: readonly PromotionTarget[],
  input: CostInput,
  examKnown: (examCode: string) => boolean
) {
  if (!input.courses.length) return false
  const { courseCodes } = input.rules.bonus
  return targets.some((target) => {
    if (target.kind === "examGroup" && target.courseCode === null && !examKnown(target.examCode)) return true
    if (input.catalogue) return false
    const courses = targetCourses(target, input.examCourses)
    const own = courses.filter((code) => input.courses.includes(code))
    if (!own.length) return courses.length > 0
    return input.bonusBalance > 0 && courseCodes.length > 0 && !own.some((code) => courseCodes.includes(code))
  })
}

/** Whether a target costs per group; the others that name groups (all of a course's) are flat. */
export const isPerGroup = (target: PromotionTarget) => target.kind === "levelGeneral" || target.kind === "examGroup"
/** Whether the estimate may be exceeded: these targets cost per group, and without a choice it counts one. */
export const pricedPerGroup = (targets: readonly (PromotionTarget | null)[]) =>
  targets.some((target) => !!target && isPerGroup(target) && !chosenGroups(target).length)

/**
 * A target's cost group by group, for the `count` groups chosen or confirmed: whole hundredths that add up to it. Null
 * for a target that costs the same whatever its groups.
 */
export const costPerGroup = (target: PromotionTarget, amount: number | null, count: number) =>
  isPerGroup(target) && amount !== null
    ? Array.from(
        { length: count },
        (_, index) => Math.round((amount * (index + 1)) / count) - Math.round((amount * index) / count)
      )
    : null

/** What a cost takes from each bucket. */
export function bucketTotals(breakdown: readonly CreditBreakdown[]) {
  let general = 0
  let bonus = 0
  for (const b of breakdown) {
    if (b.bucket === "bonus") bonus += b.amount ?? 0
    else general += b.amount ?? 0
  }
  return { general, bonus }
}

/** Whether two costs of the same confirmed groups take the same credits from each bucket; null with credits off. */
export function isSamePrice(a: { needs: CreditTotals } | null, b: { needs: CreditTotals } | null) {
  if (!a || !b) return !a === !b
  return a.needs.general === b.needs.general && a.needs.bonus === b.needs.bonus
}
type CreditTotals = ReturnType<typeof bucketTotals>

/** The bonus the submitted requests leave to another one, as they were sent first. */
export const bonusLeft = (account: Pick<CreditAccount, "balance" | "expected">) =>
  account.balance.bonus - account.expected.bonus

/**
 * Whether the association can send a request costing this (backend#280's submit check): the priced estimate against the
 * general credits less what its submitted requests are expected to take. The bonus they leave (`bonusLeft`) is what the
 * breakdown was priced with, so it already covers what it pays. A request the general credits don't pay for is never
 * over, however much the others are expected to use. `after`: the balance left if they are all approved.
 */
export function affordability(
  breakdown: readonly CreditBreakdown[],
  account: Pick<CreditAccount, "balance" | "expected">
) {
  const needs = bucketTotals(breakdown)
  const available = account.balance.general - account.expected.general
  return {
    over: needs.general > 0 && needs.general > available,
    available,
    after: { general: available - needs.general, bonus: bonusLeft(account) - needs.bonus },
  }
}

/**
 * What an adjustment or a sanction says when its outcome is unknown: the command may have gone through. Its dialog
 * sends it again with the same `id`, which the backend records once; a new dialog is another command.
 */
export const CREDIT_UNCERTAIN = {
  adjust:
    "Non sappiamo se la rettifica è stata registrata. Riprova da qui: non viene contata due volte. Se invece chiudi, controlla i movimenti dell’associazione prima di rifarla.",
  sanction:
    "Non sappiamo se la sanzione è stata registrata. Riprova da qui: non viene contata due volte. Se invece chiudi, controlla i movimenti dell’associazione prima di rifarla.",
}

/** "N associazioni riceveranno 3 crediti, M anche il bonus, K escluse (sanzione)", before opening a semester. */
export function openSummary(result: CreditOpenPeriodResult, rules: Pick<CreditRules, "semesterGrant">) {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
  return [
    ...(result.granted === 0 && result.bonus > 0
      ? [`${n(result.bonus, "associazione riceverà", "associazioni riceveranno")} il bonus`]
      : [
          `${n(result.granted, "associazione riceverà", "associazioni riceveranno")} ${creditsText(rules.semesterGrant)}`,
          `${result.bonus} anche il bonus`,
        ]),
    `${n(result.sanctioned, "esclusa", "escluse")} (sanzione)`,
  ].join(", ")
}

/** The same after it: what was assigned, also in a semester already open. */
export function openedText(result: CreditOpenPeriodResult) {
  const to = (count: number) => `a ${count} ${count === 1 ? "associazione" : "associazioni"}`
  const given = [
    ...(result.granted ? [`crediti assegnati ${to(result.granted)}`] : []),
    ...(result.bonus ? [`bonus assegnato ${to(result.bonus)}`] : []),
  ].join(", ")
  if (result.alreadyOpen)
    return given ? `Il semestre era già aperto: ${given}.` : "Il semestre era già aperto: niente da assegnare."
  return given ? `Semestre aperto: ${given}.` : "Semestre aperto: nessuna associazione riceve crediti."
}

/** Why a target costs what it costs, in the form's words: "metà prezzo: corso dell’associazione · dai crediti bonus". */
export function breakdownNotes(item: CreditBreakdown, percent: number) {
  const notes: string[] = []
  if (item.multiplied)
    notes.push(percent === 50 ? "metà prezzo: corso dell’associazione" : `${percent}%: corso dell’associazione`)
  if (item.bucket === "bonus") notes.push("dai crediti bonus")
  return notes
}

/** "Ingegneria Informatica, Ingegneria Aerospaziale": the bonus courses an association lists, for its Crediti tab. */
export function bonusCourses(
  rules: Pick<CreditRules, "bonus">,
  courses: readonly number[],
  catalogue: CourseCatalogue | null
) {
  const eligible = degreeCodes(rules.bonus.courseCodes, catalogue?.courses)
  return courses.filter((code) => eligible.has(code)).map((code) => courseName(catalogue, code))
}

/** The rules' fields in the order the Regole form shows them, with their labels, for the diff before saving. The switch isn't one. */
export function rulesChanges(before: CreditRules, after: CreditRules, catalogue: CourseCatalogue | null) {
  const starts = (rules: CreditRules) => rules.semesterStarts.map(semesterStartLabel).join(" e ")
  const courses = (rules: CreditRules) =>
    rules.bonus.courseCodes.length
      ? rules.bonus.courseCodes.map((code) => courseName(catalogue, code)).join(", ")
      : "nessuno"
  const rows: [string, (rules: CreditRules) => string][] = [
    ["Crediti a semestre", (r) => formatCredits(r.semesterGrant)],
    ["Inizio dei semestri", starts],
    ["Gruppo generale di livello", (r) => formatCredits(r.costs.levelGeneral)],
    ["Tutti i gruppi di un corso", (r) => formatCredits(r.costs.courseAll)],
    ["Gruppo di un esame o scaglione", (r) => formatCredits(r.costs.examGroup)],
    ["Canale broadcast di un corso", (r) => formatCredits(r.costs.courseBroadcast)],
    ["Canale PoliAssociazioni", (r) => formatCredits(r.costs.poliassociazioni)],
    ["Costo nel corso dell’associazione", (r) => `${r.ownCourseMultiplierPercent}%`],
    ["Bonus a semestre", (r) => formatCredits(r.bonus.amount)],
    ["Corsi con il bonus", courses],
    ["Semestri di sanzione", (r) => String(r.sanctionSemesters)],
  ]
  return rows.flatMap(([label, read]) => {
    const was = read(before)
    const now = read(after)
    return was === now ? [] : [{ label, before: was, after: now }]
  })
}

/**
 * Whether rejecting or withdrawing an approved promotion returns its credits: not once a later semester was opened, nor
 * if the association was sanctioned since, nor to one merged with the association that was charged.
 */
export function refundable(promotionId: string, account: Pick<CreditAccount, "period" | "sanction" | "entries">) {
  const { period, sanction, entries } = account
  const debits = entries.filter((e) => e.kind === "debit" && e.promotionId === promotionId)
  const sanctioned = [...entries.filter((e) => e.kind === "sanction"), ...(sanction ? [sanction] : [])]
  return (
    debits.length > 0 &&
    debits.every(
      (d) => (!period || d.period >= period) && !sanctioned.some((s) => Date.parse(s.at) >= Date.parse(d.at))
    )
  )
}
