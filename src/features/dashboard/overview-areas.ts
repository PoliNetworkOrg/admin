import type { ApiOutput } from "../../lib/api/types.ts"
import { addDays, dayOf, monthOf } from "../../lib/calendar.ts"

type PeopleCounts = ApiOutput["people"]["persons"]["counts"]
type ProjectCounts = ApiOutput["web"]["projectPortal"]["counts"]
type DraftCounts = ApiOutput["regulations"]["drafts"]["counts"]
type FeeTotals = ApiOutput["soci"]["fees"]["totals"]
type ActivityCounts = ApiOutput["audit"]["activity"]
type ReportsHistory = ApiOutput["web"]["reports"]["history"]
/** A total by Europe/Rome month, oldest first: what every `*.history` by month returns. */
export type MonthCounts = ApiOutput["tg"]["groups"]["history"]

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

/** One Europe/Rome month: "2026-12". `ahead`: it hasn't started yet. `detail`: what else its tooltip says. */
export type MonthCount = { month: string; count: number; ahead?: boolean; detail?: string }

/** One Europe/Rome day: "2026-12-22". */
export type DayCount = { date: string; count: number }

export type AreaChart =
  | { kind: "months"; months: MonthCount[] }
  | { kind: "days"; days: DayCount[] }
  /** Parts of a whole, as one split bar. */
  | { kind: "share"; parts: Amount[] }
  /** Separate amounts on one scale, as bars. */
  | { kind: "bars"; rows: Amount[] }
  /** Amounts of different things, as numbers. */
  | { kind: "totals"; rows: Amount[] }

export type AreaSummary = {
  /** The card's number; null when the user may read none of its totals. */
  figure: { value: number; unit?: "%" | "+" } | null
  caption: string
  chart: AreaChart
  /** The area's number among the key figures at the top of Overview, which the card then doesn't repeat. */
  key?: number
  /** A key figure at the end of each month, the current one last; the first is what the others grew from. */
  trend?: MonthCounts
}

/** `forbidden` without the area's read permission: its card then only links to it. */
export type OverviewAreaResult = { status: "ok"; summary: AreaSummary } | { status: "forbidden" | "error" }

/** What each visible card streams. */
export type AreaResults = Partial<Record<OverviewArea, Promise<OverviewAreaResult>>>

const sum = (counts: readonly { count: number }[]) => counts.reduce((total, { count }) => total + count, 0)
const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100))

/** The teams people are in now, the largest first; `key`: everyone with a current role, in a team or not. */
export function peopleSummary(
  { volunteers, inTeams, teams }: PeopleCounts,
  teamName: (team: PeopleCounts["teams"][number]["team"]) => string,
  trend?: MonthCounts
): AreaSummary {
  const rows = teams
    .flatMap(({ team, people }) => (people > 0 ? [{ label: teamName(team), value: people }] : []))
    .toSorted((a, b) => b.value - a.value)
  return {
    figure: { value: inTeams },
    caption: "people in teams",
    chart: { kind: "bars", rows },
    key: volunteers,
    trend,
  }
}

/** How much of this fee year is settled; `key`: the active soci. */
export function sociSummary(active: number, { label, totals }: Pick<FeeTotals, "label" | "totals">) {
  const { paid, uploaded, due, exempt } = totals
  return {
    figure: { value: percent(paid + exempt, paid + uploaded + due + exempt), unit: "%" },
    caption: `of ${label} fees paid or exempt`,
    chart: {
      kind: "share",
      parts: [
        { label: "Paid", value: paid },
        { label: "To review", value: uploaded },
        { label: "Exempt", value: exempt },
        { label: "Due", value: due },
      ],
    },
    key: active,
  } satisfies AreaSummary
}

/** The approved events by the month they start in, the coming ones included; without `events` only the total. */
export function associationsSummary(associations: number, events: MonthCounts | null, now: Date): AreaSummary {
  if (events === null) {
    return { figure: { value: associations }, caption: "student associations", chart: { kind: "totals", rows: [] } }
  }
  const current = monthOf(now)
  return {
    figure: { value: sum(events) },
    caption: "events, coming months included",
    chart: {
      kind: "months",
      months: events.map(({ month, count }) => (month > current ? { month, count, ahead: true } : { month, count })),
    },
    key: associations,
  }
}

export function projectsSummary({ total, withOwners }: ProjectCounts): AreaSummary {
  return {
    figure: { value: percent(withOwners, total), unit: "%" },
    caption: "of projects have an owner",
    chart: {
      kind: "share",
      parts: [
        { label: "With an owner", value: withOwners },
        { label: "Without", value: total - withOwners },
      ],
    },
  }
}

/** Every day from `from` to `to`, zero for those `counts` leaves out. */
function everyDay(counts: readonly DayCount[], from: string, to: string): DayCount[] {
  const byDate = new Map(counts.map(({ date, count }) => [date, count]))
  const days: DayCount[] = []
  for (let date = from; date <= to; date = addDays(date, 1)) days.push({ date, count: byDate.get(date) ?? 0 })
  return days
}

/** The days a card's daily chart shows. */
export const CHART_DAYS = 30

/**
 * The messages of the last 30 days counted. The backend counts a day during the following night and keeps the counts
 * since its December 2026 release: the days before the first and after the last are unknown, not zero, and are left out.
 * Null before the first count.
 */
export function messagesSummary(counts: readonly DayCount[]): AreaSummary | null {
  const dates = counts.map(({ date }) => date).toSorted()
  const [first, last] = [dates[0], dates.at(-1)]
  if (first === undefined || last === undefined) return null
  const window = addDays(last, 1 - CHART_DAYS)
  const days = everyDay(counts, first > window ? first : window, last)
  return {
    figure: { value: sum(days) },
    caption: days.length === 1 ? "messages in a day" : `messages in ${days.length} days`,
    chart: { kind: "days", days },
  }
}

/** The changes of the last 30 days, today included, and the area with the most. */
export function auditSummary(counts: ActivityCounts, areaName: (area: string) => string, now: Date): AreaSummary {
  const today = dayOf(now)
  const byDay = new Map<string, number>()
  const byArea = new Map<string, number>()
  for (const { date, area, count } of counts) {
    byDay.set(date, (byDay.get(date) ?? 0) + count)
    byArea.set(area, (byArea.get(area) ?? 0) + count)
  }
  const days = everyDay(
    Array.from(byDay, ([date, count]) => ({ date, count })),
    addDays(today, 1 - CHART_DAYS),
    today
  )
  const [most] = Array.from(byArea).toSorted((a, b) => b[1] - a[1])
  return {
    figure: { value: sum(days) },
    caption: `changes in ${CHART_DAYS} days${most ? `, most in ${areaName(most[0])}` : ""}`,
    chart: { kind: "days", days },
  }
}

/** New users by month, from the days `tg.users.getCreationHistory` returns. */
export function telegramUsersSummary(days: readonly DayCount[], months: readonly string[]): AreaSummary {
  const byMonth = new Map<string, number>()
  for (const { date, count } of days) byMonth.set(date.slice(0, 7), (byMonth.get(date.slice(0, 7)) ?? 0) + count)
  const counts = months.map((month) => ({ month, count: byMonth.get(month) ?? 0 }))
  return {
    figure: { value: counts.at(-1)?.count ?? 0, unit: "+" },
    caption: "new users this month",
    chart: { kind: "months", months: counts },
  }
}

/** The groups students can find and those hidden from them; `key`: all of them. */
export function groupsSummary({ visible, hidden }: { visible: number; hidden: number }): AreaSummary {
  return {
    figure: { value: percent(visible, visible + hidden), unit: "%" },
    caption: "of groups are visible",
    chart: {
      kind: "share",
      parts: [
        { label: "Visible", value: visible },
        { label: "Hidden", value: hidden },
      ],
    },
    key: visible + hidden,
  }
}

/** The signed documents by the month they were sent in. */
export function esignSummary(months: MonthCounts): AreaSummary {
  return {
    figure: { value: sum(months) },
    caption: `signed, sent in the last ${months.length} months`,
    chart: { kind: "months", months },
  }
}

const OPEN_STATES = ["bozza", "in_approvazione", "approvata"] as const satisfies readonly (keyof DraftCounts)[]

export function regulationsSummary(counts: DraftCounts, stateLabel: (state: keyof DraftCounts) => string): AreaSummary {
  const rows = OPEN_STATES.map((state) => ({ label: stateLabel(state), value: counts[state] }))
  return {
    figure: { value: rows.reduce((total, { value }) => total + value, 0) },
    caption: "open drafts",
    chart: { kind: "bars", rows },
  }
}

/** "under 1 h", "9 h", "3 days": how long, in the unit that reads best. */
export function formatHours(hours: number) {
  if (hours < 1) return "under 1 h"
  if (hours < 48) return `${Math.round(hours)} h`
  return `${Math.round(hours / 24)} days`
}

/** The reports opened by month, and how long the latest ones resolved had waited. */
export function reportsSummary(history: ReportsHistory, monthName: (month: string) => string): AreaSummary {
  const latest = history.findLast(({ medianHours }) => medianHours !== null)
  const wait = latest?.medianHours == null ? "" : `, resolved in ${formatHours(latest.medianHours)}`
  return {
    figure: { value: history.reduce((total, { opened }) => total + opened, 0) },
    caption: `in ${history.length} months${wait && latest ? `${wait} (${monthName(latest.month)} median)` : ""}`,
    chart: {
      kind: "months",
      months: history.map(({ month, opened, resolved, medianHours }) =>
        medianHours === null
          ? { month, count: opened }
          : { month, count: opened, detail: `${resolved} resolved, median ${formatHours(medianHours)}` }
      ),
    },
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
