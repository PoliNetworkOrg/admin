import type { z } from "zod"

import type { calendarEventSchema } from "../association-portal/portal.contract.ts"
import type { PersonRow } from "../people/people.contract.ts"
import type { StateKey } from "../regulations/regulations.contract.ts"
import type { FeesList, SociList } from "../soci/soci.contract.ts"

/** The cards on Overview, in order. Each loads on its own (`getOverviewArea`), so a slow one holds no other back. */
export const OVERVIEW_AREAS = [
  "people",
  "soci",
  "associations",
  "projects",
  "telegram",
  "esign",
  "regulations",
  "reports",
  "whatsapp",
  "web",
  "m365",
  "audit",
] as const
export type OverviewArea = (typeof OVERVIEW_AREAS)[number]

export type Amount = { label: string; value: number }

/** One Europe/Rome month: "2026-12". `ahead`: it hasn't started yet. */
export type MonthCount = { month: string; count: number; ahead?: boolean }

export type AreaChart =
  | { kind: "months"; months: MonthCount[] }
  /** Parts of a whole, as one split bar. */
  | { kind: "share"; parts: Amount[] }
  /** Separate amounts on one scale, as bars. */
  | { kind: "bars"; rows: Amount[] }
  /** Amounts of different things, as numbers. */
  | { kind: "totals"; rows: Amount[] }
  | { kind: "changes"; changes: { id: number; action: string; at: string }[] }

export type AreaSummary = {
  /** The card's number; audit has none, its latest change leads. */
  figure: { value: number; unit?: "%" | "+" } | null
  caption: string
  chart: AreaChart
  /** The area's number among the key figures at the top of Overview, which the card then doesn't repeat. */
  key?: number
}

/** `forbidden` without the area's read permission: its card then only links to it. */
export type OverviewAreaResult = { status: "ok"; summary: AreaSummary } | { status: "forbidden" | "error" }

/** What each visible card streams. */
export type AreaResults = Partial<Record<OverviewArea, Promise<OverviewAreaResult>>>

const romeMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit" })

export function monthOf(date: Date) {
  return romeMonth.format(date).slice(0, 7)
}

export function addMonths(month: string, offset: number) {
  const [year = 0, number = 1] = month.split("-").map(Number)
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7)
}

/** `dates` counted by month, for the 12 months that end `ahead` months after the current one. */
export function countByMonth(dates: readonly Date[], now: Date, ahead = 0): MonthCount[] {
  const current = monthOf(now)
  const counts = new Map<string, number>()
  for (const date of dates) counts.set(monthOf(date), (counts.get(monthOf(date)) ?? 0) + 1)
  return Array.from({ length: 12 }, (_, index) => {
    const month = addMonths(current, index - 11 + ahead)
    const entry: MonthCount = { month, count: counts.get(month) ?? 0 }
    if (month > current) entry.ahead = true
    return entry
  })
}

const sum = (months: readonly MonthCount[]) => months.reduce((total, { count }) => total + count, 0)
const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100))

/** The teams people are in now, the largest first; `key`: everyone with a current role, in a team or not. */
export function peopleSummary(
  people: readonly Pick<PersonRow, "assignments">[],
  teamName: (team: NonNullable<PersonRow["assignments"][number]["team"]>) => string
): AreaSummary {
  const teams = new Map<string, number>()
  let inTeams = 0
  let volunteers = 0
  for (const { assignments } of people) {
    const current = assignments.filter((assignment) => assignment.endedOn === null)
    const own = new Set(current.flatMap(({ team }) => (team === null ? [] : [teamName(team)])))
    if (current.length > 0) volunteers += 1
    if (own.size > 0) inTeams += 1
    for (const team of own) teams.set(team, (teams.get(team) ?? 0) + 1)
  }
  const rows = Array.from(teams, ([label, value]) => ({ label, value })).toSorted((a, b) => b.value - a.value)
  return {
    figure: { value: inTeams },
    caption: "people in teams",
    chart: { kind: "bars", rows },
    key: volunteers,
  }
}

/** How much of this fee year is settled; `key`: the active soci. */
export function sociSummary({ members }: Pick<SociList, "members">, fees: Pick<FeesList, "label" | "totals">) {
  const { paid, uploaded, due, exempt } = fees.totals
  return {
    figure: { value: percent(paid + exempt, paid + uploaded + due + exempt), unit: "%" },
    caption: `of ${fees.label} fees paid or exempt`,
    chart: {
      kind: "share",
      parts: [
        { label: "Paid", value: paid },
        { label: "To review", value: uploaded },
        { label: "Exempt", value: exempt },
        { label: "Due", value: due },
      ],
    },
    key: members.filter((member) => member.endedOn === null).length,
  } satisfies AreaSummary
}

/** The approved events by the month they start in, two months ahead included; without `events` only the total. */
export function associationsSummary(
  associations: number,
  events: readonly Pick<z.infer<typeof calendarEventSchema>, "status" | "content">[] | null,
  now: Date
): AreaSummary {
  if (events === null) {
    return { figure: { value: associations }, caption: "student associations", chart: { kind: "totals", rows: [] } }
  }
  const starts = events.flatMap(({ status, content }) =>
    status === "approved" && content.startsAt !== null ? [new Date(content.startsAt)] : []
  )
  const months = countByMonth(starts, now, 2)
  return {
    figure: { value: sum(months) },
    caption: "events, coming months included",
    chart: { kind: "months", months },
    key: associations,
  }
}

export function projectsSummary(projects: readonly { hasOwners: boolean }[]): AreaSummary {
  const owned = projects.filter((project) => project.hasOwners).length
  return {
    figure: { value: percent(owned, projects.length), unit: "%" },
    caption: "of projects have an owner",
    chart: {
      kind: "share",
      parts: [
        { label: "With an owner", value: owned },
        { label: "Without", value: projects.length - owned },
      ],
    },
  }
}

/** New users by month, from the days `tg.users.getCreationHistory` returns. */
export function telegramUsersSummary(days: readonly { date: string; count: number }[], now: Date): AreaSummary {
  const byMonth = new Map<string, number>()
  for (const { date, count } of days) byMonth.set(date.slice(0, 7), (byMonth.get(date.slice(0, 7)) ?? 0) + count)
  const months = countByMonth([], now).map(({ month }) => ({ month, count: byMonth.get(month) ?? 0 }))
  return {
    figure: { value: months.at(-1)?.count ?? 0, unit: "+" },
    caption: "new users this month",
    chart: { kind: "months", months },
  }
}

/** The groups students can find and those hidden from them; `key`: all of them. */
export function groupsSummary(groups: readonly { hide: boolean }[]): AreaSummary {
  const hidden = groups.filter((group) => group.hide).length
  const visible = groups.length - hidden
  return {
    figure: { value: percent(visible, groups.length), unit: "%" },
    caption: "of groups are visible",
    chart: {
      kind: "share",
      parts: [
        { label: "Visible", value: visible },
        { label: "Hidden", value: hidden },
      ],
    },
    key: groups.length,
  }
}

/** The most requests `esign.requests.list` returns, newest first. */
export const ESIGN_LIST_LIMIT = 200

/**
 * The signed documents by the month they were sent in. A full list may leave older requests out, so it only counts from
 * the first month it surely covers.
 */
export function esignSummary(requests: readonly { createdAt: Date }[], now: Date): AreaSummary {
  const all = countByMonth(
    requests.map((request) => request.createdAt),
    now
  )
  const oldest = requests.reduce((min, { createdAt }) => (createdAt < min ? createdAt : min), now)
  const months = requests.length < ESIGN_LIST_LIMIT ? all : all.filter(({ month }) => month > monthOf(oldest))
  return {
    figure: { value: sum(months) },
    caption: months.length === 1 ? "signed this month" : `signed, sent in the last ${months.length} months`,
    chart: { kind: "months", months },
  }
}

const OPEN_STATES = ["bozza", "in_approvazione", "approvata"] as const satisfies readonly StateKey[]

export function regulationsSummary(
  drafts: readonly { state: StateKey }[],
  stateLabel: (state: StateKey) => string
): AreaSummary {
  const rows = OPEN_STATES.map((state) => ({
    label: stateLabel(state),
    value: drafts.filter((draft) => draft.state === state).length,
  }))
  return {
    figure: { value: rows.reduce((total, { value }) => total + value, 0) },
    caption: "open drafts",
    chart: { kind: "bars", rows },
  }
}

export function reportsSummary(reports: readonly { createdAt: Date }[], now: Date): AreaSummary {
  const months = countByMonth(
    reports.map((report) => report.createdAt),
    now
  )
  return {
    figure: { value: sum(months) },
    caption: "reports in 12 months",
    chart: { kind: "months", months },
  }
}

/** A headline total with the others beside it; the first one given leads. */
export function totalsSummary(rows: readonly (Amount | null)[], caption: string): AreaSummary {
  const [first, ...rest] = rows.flatMap((row) => (row === null ? [] : [row]))
  return {
    figure: first ? { value: first.value } : null,
    caption: first && first === rows[0] ? caption : (first?.label.toLowerCase() ?? ""),
    chart: { kind: "totals", rows: rest },
  }
}
