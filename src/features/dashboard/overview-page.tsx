import { Link, useRouter } from "@tanstack/react-router"
import { ArrowUp, ChevronRight, CircleCheck } from "lucide-react"
import { type ReactNode, Suspense, use, useDeferredValue, useEffect, useState } from "react"

import { InlineAlert, LoadingButton, SegmentedControl } from "@/components/primitives"
import {
  type DashboardPath,
  PageBar,
  PageContent,
  type PendingCounts,
  pendingItems,
  PendingLink,
  pendingList,
  ServiceGlyph,
  useShellFrame,
} from "@/components/shell"
import { useCan, useVisibleServices } from "@/components/shell/use-can"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

import { AreaChart, ShareChart, TrendBars } from "./area-chart"
import type { AreaResults, AreaSummary, OverviewArea, OverviewAreaResult } from "./overview-areas"
import { type OverviewCard, overviewCards } from "./overview-cards"
import type { OverviewCount, OverviewTotals, UsersDefinition } from "./overview-counts"
import type { TelegramUserHistory } from "./overview.functions"
import { GROWTH_RANGES, type GrowthRange, growthSeries } from "./user-growth"
import { GROWTH_CHART_HEIGHT, UserGrowthChart } from "./user-growth-chart"

export type OverviewCounts = OverviewTotals & {
  /** "stored" when the backend answered `tg.users.storedCount`; "readable" on a backend older than 14.12.0 */
  usersDefinition: UsersDefinition
}

export type OverviewPageProps = {
  counts: OverviewCounts
  /** Streams in after the counts; the chart area holds its height meanwhile. */
  userHistory: Promise<TelegramUserHistory>
  /** One result per visible card, each streaming on its own. */
  areas: AreaResults
  /** The shell's streamed counts. */
  pending: PendingCounts
}

let introPlayed = false

/** The charts draw themselves once, the first time Overview opens after a page load (`data-intro` in styles.css). */
function useIntro() {
  const [intro] = useState(() => !introPlayed)
  useEffect(
    () => () => {
      introPlayed = true
    },
    []
  )
  return intro || undefined
}

/** Overview: the key figures, what needs the user's attention, then a card per area with its number and chart. */
export function DashboardOverviewPage({ counts, userHistory, areas, pending }: OverviewPageProps) {
  const router = useRouter()
  const intro = useIntro()
  const [retrying, setRetrying] = useState(false)
  const someFailed = [counts.telegramGroups, counts.telegramUsers, counts.activeGrants].includes(null)

  async function retry() {
    setRetrying(true)
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    } finally {
      setRetrying(false)
    }
  }

  return (
    <>
      <PageBar title="Overview" width="overview" />
      <PageContent width="overview">
        <div data-intro={intro} className="flex flex-col gap-8 max-shell:gap-7">
          {someFailed ? (
            <InlineAlert
              tone="warning"
              action={
                <LoadingButton variant="outline" size="sm" pending={retrying} onClick={() => void retry()}>
                  Retry
                </LoadingButton>
              }
            >
              Some services couldn't be reached, so their counts show —.
            </InlineAlert>
          ) : null}

          <Hero counts={counts} userHistory={userHistory} areas={areas} />
          <Attention pending={pending} />
          <Areas areas={areas} />
        </div>
      </PageContent>
    </>
  )
}

function SectionTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-[18px]/6 font-semibold text-(--pn-fg)">
      {children}
    </h2>
  )
}

const panel = "overflow-hidden rounded-[14px] border border-(--pn-line) bg-(--pn-surface)"
const pulse = "animate-pulse rounded-(--pn-r-3) bg-(--pn-muted) motion-reduce:animate-none"

/** A total, or a dash when it couldn't be loaded. */
function Figure({ value, className }: { value: number | null; className: string }) {
  return value === null ? (
    <span role="img" aria-label="Couldn't load" className={cn(className, "text-(--pn-fg-muted)")}>
      —
    </span>
  ) : (
    <span className={cn(className, "tabular-nums")}>{formatNumber(value)}</span>
  )
}

/** An area's own total (`AreaSummary.key`): null when the area couldn't be loaded. */
function keyOf(result: OverviewAreaResult) {
  return result.status === "ok" ? (result.summary.key ?? null) : null
}

type Stat = {
  label: string
  to: DashboardPath
  /** A count already loaded, or the area it streams in with. */
  value: number | null | Promise<OverviewAreaResult>
  /** The area whose summary has the figure's months. */
  trend?: Promise<OverviewAreaResult>
}

/** The most figures beside the chart. */
const MAX_STATS = 4

/** The key figures the user may read, the Telegram users and their growth leading, or the groups without them. */
function Hero({ counts, userHistory, areas }: Pick<OverviewPageProps, "counts" | "userHistory" | "areas">) {
  const canReadSoci = useCan("soci:read")
  const canReadPeople = useCan("people:read")
  const canReviewAssociations = useCan("associations:review")
  const { telegramGroups, telegramUsers, activeGrants } = counts
  const hasUsers = telegramUsers !== undefined

  const stats: Stat[] = []
  if (canReadSoci && areas.soci) {
    stats.push({ label: "Active soci", to: "/dashboard/people/soci", value: areas.soci })
  }
  // Without the users, the groups lead.
  if (hasUsers && telegramGroups !== undefined) {
    stats.push({
      label: "Telegram groups",
      to: "/dashboard/telegram/groups",
      value: telegramGroups,
      trend: areas.telegram,
    })
  }
  if (canReadPeople && areas.people) {
    stats.push({ label: "Volunteers", to: "/dashboard/people", value: areas.people, trend: areas.people })
  }
  // Anyone else reads this total on the card, which has no events to count.
  if (canReviewAssociations && areas.associations) {
    stats.push({ label: "Associations", to: "/dashboard/associations", value: areas.associations })
  }
  if (activeGrants !== undefined) {
    stats.push({ label: "Active grants", to: "/dashboard/telegram/grants", value: activeGrants })
  }
  const shown = stats.slice(0, MAX_STATS)
  if (!hasUsers && telegramGroups === undefined && shown.length === 0) return null

  return (
    <section aria-label="Key figures" className={cn(panel, "flex max-shell:flex-col")}>
      {hasUsers ? (
        <Suspense fallback={<UsersPanel counts={counts} history={null} />}>
          <StreamedUsersPanel counts={counts} userHistory={userHistory} />
        </Suspense>
      ) : (
        <Suspense fallback={<div className="min-w-0 flex-1 p-5.5 max-shell:p-4" />}>
          <GroupsPanel telegram={telegramGroups ?? null} whatsapp={areas.whatsapp} />
        </Suspense>
      )}
      {shown.length > 0 ? (
        <ul className="grid border-(--pn-line) p-2 max-shell:grid-cols-2 max-shell:border-t max-shell:p-1.5 shell:w-56 shell:shrink-0 shell:border-l desk:w-68">
          {shown.map((stat) => (
            <li key={stat.label} className="flex min-w-0 max-shell:last:odd:col-span-2">
              <Link
                to={stat.to}
                className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-(--pn-r-4) px-4 py-2 transition-[background-color] duration-120 hover:bg-(--pn-hover) max-shell:px-3 shell:px-5"
              >
                <span className="truncate text-[13px] leading-5 text-(--pn-fg-muted)">{stat.label}</span>
                <span className="flex h-8.5 items-center text-[28px] leading-8.5 font-semibold max-shell:h-7 max-shell:text-[22px]">
                  {stat.value instanceof Promise ? (
                    <Suspense fallback={<span aria-hidden className={cn(pulse, "h-5 w-16")} />}>
                      <StreamedFigure result={stat.value} />
                    </Suspense>
                  ) : (
                    <Figure value={stat.value} className="" />
                  )}
                  {stat.trend ? (
                    <Suspense>
                      <StreamedTrend result={stat.trend} />
                    </Suspense>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function StreamedFigure({ result }: { result: Promise<OverviewAreaResult> }) {
  return <Figure value={keyOf(use(useDeferredValue(result)))} className="" />
}

/** How a figure changed in a year, and its months. Nothing when they couldn't be loaded: the figure still shows. */
function StreamedTrend({ result: promise }: { result: Promise<OverviewAreaResult> }) {
  const result = use(useDeferredValue(promise))
  const months = result.status === "ok" ? result.summary.trend : undefined
  const [first, last] = [months?.[0], months?.at(-1)]
  if (!months || !first || !last) return null
  const change = last.count - first.count
  return (
    <span className="ml-auto flex items-center gap-2.5 pl-3">
      {change === 0 ? null : (
        <span className="text-[13px] leading-5 font-normal whitespace-nowrap text-(--pn-fg-muted) tabular-nums">
          {change > 0 ? "+" : "−"}
          {formatNumber(Math.abs(change))} <span aria-hidden>in 1Y</span>
          <span className="sr-only">in 12 months</span>
        </span>
      )}
      <span className="max-desk:hidden">
        <TrendBars months={months} />
      </span>
    </span>
  )
}

const heroFigure = "text-[44px] leading-12 font-semibold tracking-[-0.02em] max-shell:text-[38px] max-shell:leading-11"

function GroupsPanel({ telegram, whatsapp }: { telegram: OverviewCount; whatsapp?: Promise<OverviewAreaResult> }) {
  // oxlint-disable-next-line react/rules-of-hooks -- `use` may be called conditionally.
  const result = whatsapp ? use(whatsapp) : null
  const other = result && keyOf(result)
  const parts = [
    { label: "Telegram", value: telegram ?? 0 },
    { label: "WhatsApp", value: other ?? 0 },
  ]
  const known = telegram !== null && other !== null
  return (
    <div className="flex min-w-0 flex-1 flex-col justify-center gap-4.5 p-5.5 max-shell:p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-[14px] font-medium text-(--pn-fg-muted)">Telegram and WhatsApp groups</h2>
        <Figure value={known ? (telegram ?? 0) + other : null} className={heroFigure} />
      </div>
      {known ? <ShareChart parts={parts} rest={false} /> : null}
    </div>
  )
}

type UsersPanelProps = { counts: OverviewCounts; history: TelegramUserHistory | null }

function StreamedUsersPanel({
  counts,
  userHistory,
}: {
  counts: OverviewCounts
  userHistory: Promise<TelegramUserHistory>
}) {
  return <UsersPanel counts={counts} history={use(useDeferredValue(userHistory))} />
}

/** The Telegram users total, its growth over the chosen range and the chart. `history` is null while loading. */
function UsersPanel({ counts, history }: UsersPanelProps) {
  const [range, setRange] = useState<GrowthRange>("1y")
  const ok = history?.status === "ok" ? history : null
  const series = ok ? growthSeries(ok.days, ok.today, range) : null
  const span = GROWTH_RANGES.find((option) => option.value === range)?.span
  const loading = history === null
  const showChart = loading || ok !== null

  return (
    <div
      className={cn("flex min-w-0 flex-1 flex-col gap-4.5 p-5.5 pb-4.5 max-shell:p-4", !showChart && "justify-center")}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-[14px] font-medium text-(--pn-fg-muted)">
            <Link to="/dashboard/telegram/users" className="transition-[color] duration-120 hover:text-(--pn-fg)">
              {counts.usersDefinition === "stored" ? "Stored Telegram users" : "Telegram users"}
            </Link>
          </h2>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Figure value={counts.telegramUsers ?? null} className={heroFigure} />
            {series && span && series.added > 0 ? (
              <span className="inline-flex items-center gap-1 text-[13px] text-(--pn-accent) tabular-nums">
                <ArrowUp aria-hidden strokeWidth={2} className="size-3.5" />
                <span>
                  +{formatNumber(series.added)} {span}
                </span>
              </span>
            ) : null}
          </div>
        </div>
        {showChart ? (
          <SegmentedControl
            label="Time range"
            items={GROWTH_RANGES.map(({ value, label, ariaLabel }) => ({ value, label, ariaLabel }))}
            value={range}
            onValueChange={setRange}
            disabled={loading}
          />
        ) : null}
      </div>

      {series ? (
        <UserGrowthChart series={series} description={chartDescription(series.points, range)} />
      ) : loading ? (
        <div aria-hidden style={{ height: GROWTH_CHART_HEIGHT }} className={pulse} />
      ) : history?.status === "error" ? (
        <p className="text-[13px] text-(--pn-fg-muted)">The user history couldn't be loaded.</p>
      ) : null}
    </div>
  )
}

function chartDescription(points: ReturnType<typeof growthSeries>["points"], range: GrowthRange) {
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return "No users yet."
  const scope = GROWTH_RANGES.find((option) => option.value === range)?.ariaLabel ?? ""
  return `${scope}: from ${formatNumber(first.total)} users (${first.label}) to ${formatNumber(last.total)} (${last.label}).`
}

/** What waits for the user. Someone whose permissions have no such counts doesn't see the section. */
function Attention({ pending }: { pending: PendingCounts }) {
  if (!pendingItems.some(({ key }) => pending[key])) return null
  return (
    <section aria-labelledby="overview-attention" className="flex flex-col gap-3.5">
      <SectionTitle id="overview-attention">Needs your attention</SectionTitle>
      <Suspense fallback={<div aria-hidden className={cn(panel, "h-14.5", pulse)} />}>
        <AttentionList pending={pending} />
      </Suspense>
    </section>
  )
}

function AttentionList({ pending }: { pending: PendingCounts }) {
  const { items, incomplete } = use(useDeferredValue(pendingList(pending)))
  const message = incomplete ? "Some counts couldn't be loaded." : "Nothing needs your attention."
  return (
    <div className={panel}>
      {items.length > 0 ? (
        // Every cell draws its right and bottom lines; the negative margin leaves the outer ones to the panel.
        <ul
          className={cn(
            "-mr-px -mb-px grid",
            items.length > 1 && "min-[760px]:grid-cols-2",
            (items.length === 3 || items.length > 4) && "desk:grid-cols-3",
            (items.length === 4 || items.length > 6) && "min-[120rem]:grid-cols-4"
          )}
        >
          {items.map(({ item, count }) => (
            <li key={item.key} className="flex min-w-0 border-r border-b border-(--pn-line)">
              <PendingLink
                service={item.service}
                section={item.section}
                className="group/item flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4.5 py-2.5 transition-[background-color] duration-120 hover:bg-(--pn-hover) focus-visible:-outline-offset-2 max-shell:px-4"
              >
                <item.icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-(--pn-fg-muted)" />
                <span className="min-w-7 text-[20px] leading-7 font-semibold tabular-nums">{formatNumber(count)}</span>
                <span className="min-w-0 flex-1 truncate text-[15px]">{item.label}</span>
                <ChevronRight
                  aria-hidden
                  className="size-4.5 shrink-0 text-(--pn-fg-subtle) transition-[transform,color] duration-120 group-hover/item:translate-x-0.5 group-hover/item:text-(--pn-fg)"
                />
              </PendingLink>
            </li>
          ))}
        </ul>
      ) : null}
      {items.length === 0 || incomplete ? (
        <p
          className={cn(
            "flex min-h-14 items-center gap-3 px-4.5 py-2.5 text-[15px] text-(--pn-fg-muted) max-shell:px-4",
            items.length > 0 && "border-t border-(--pn-line)"
          )}
        >
          {incomplete ? null : <CircleCheck aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />}
          {message}
        </p>
      ) : null}
    </div>
  )
}

/** A card per area the user can open. On phones the lesser ones are half as wide, the last one full when it is alone. */
function Areas({ areas }: { areas: AreaResults }) {
  const cards = overviewCards(useVisibleServices())
  if (cards.length === 0) return null
  const compact = cards.filter((card) => card.compact)
  const alone = compact.length % 2 === 1 ? compact.at(-1) : undefined
  return (
    <section aria-labelledby="overview-areas" className="flex flex-col gap-3.5">
      <SectionTitle id="overview-areas">Areas</SectionTitle>
      <ul className="grid grid-cols-2 gap-4 max-shell:gap-3 desk:grid-cols-3 min-[120rem]:grid-cols-4">
        {cards.map((card) => (
          <AreaCard key={card.area} card={card} result={areas[card.area]} wide={!card.compact || card === alone} />
        ))}
      </ul>
    </section>
  )
}

/** One area: its number and its chart, all of it one link to its first section. */
function AreaCard({
  card,
  result,
  wide,
}: {
  card: OverviewCard
  result: Promise<OverviewAreaResult> | undefined
  /** On phones, the whole row. */
  wide: boolean
}) {
  const { serviceHref } = useShellFrame()
  const { service, title, sections, compact } = card
  const Icon = sections[0].icon
  // People's two cards lead to their own sections; any other service opens where the user left it.
  const to = title === service.title && service.id !== "people" ? serviceHref(service) : sections[0].path
  return (
    <li
      data-area-card=""
      className={cn(
        "group/area relative flex min-w-0 flex-col gap-3 rounded-[14px] border border-(--pn-line) bg-(--pn-surface) p-4.5 transition-[background-color,border-color] duration-120 hover:border-(--pn-hover-line) hover:bg-(--pn-hover) max-shell:p-4 shell:min-h-55",
        wide && "max-shell:col-span-2"
      )}
    >
      <div className="flex items-center gap-2.5">
        {title === service.title ? (
          <ServiceGlyph service={service} className="size-5.5 shrink-0" />
        ) : (
          <Icon aria-hidden strokeWidth={1.75} className="size-5.5 shrink-0" />
        )}
        <h3 className="min-w-0 flex-1 truncate text-[16px] font-semibold text-(--pn-fg)">
          <Link
            to={to}
            className="after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-(--pn-focus)"
          >
            <span className={cn(service.short && !wide && "max-shell:hidden")}>{title}</span>
            {service.short && !wide ? <span className="shell:hidden">{service.short}</span> : null}
          </Link>
        </h3>
        <ChevronRight
          aria-hidden
          className={cn(
            "size-4.5 shrink-0 text-(--pn-fg-subtle) transition-[transform,color] duration-120 group-hover/area:translate-x-0.5 group-hover/area:text-(--pn-fg)",
            !wide && "max-shell:hidden"
          )}
        />
      </div>
      {result ? (
        <Suspense
          fallback={
            <div aria-hidden className="flex flex-1 flex-col justify-between gap-3">
              <div className={cn(pulse, "h-8 w-2/5")} />
              <div className={cn(pulse, "h-26", compact && "max-shell:hidden")} />
            </div>
          }
        >
          <AreaBody card={card} result={result} />
        </Suspense>
      ) : null}
    </li>
  )
}

function AreaBody({ card, result: promise }: { card: OverviewCard; result: Promise<OverviewAreaResult> }) {
  const result = use(useDeferredValue(promise))
  if (result.status === "ok") return <AreaNumbers card={card} summary={result.summary} />
  return (
    <p className="text-[14px] text-(--pn-fg-muted)">
      {result.status === "error" ? "Couldn't be loaded." : card.sections.map((section) => section.title).join(" · ")}
    </p>
  )
}

const areaFigure = "text-[28px] leading-8.5 font-semibold tracking-[-0.01em] tabular-nums"

function AreaNumbers({ card, summary }: { card: OverviewCard; summary: AreaSummary }) {
  const { figure, caption, chart } = summary
  const empty = chart.kind === "totals" && chart.rows.length === 0
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className={areaFigure}>
          {figure ? (
            <>
              {figure.unit === "+" ? "+" : ""}
              {formatNumber(figure.value)}
              {figure.unit === "%" ? "%" : ""}
            </>
          ) : (
            "—"
          )}
        </span>
        <span className="min-w-0 text-[14px] text-(--pn-fg-muted)">{caption}</span>
      </p>
      {empty ? null : (
        <div
          className={cn(
            // The card's link lies under the chart: the pointer goes through to it.
            "pointer-events-none mt-auto flex flex-col justify-end",
            (chart.kind === "months" || chart.kind === "days") && "h-26",
            card.compact && "max-shell:hidden"
          )}
        >
          <AreaChart chart={chart} label={chartLabel(card, chart)} />
        </div>
      )}
    </>
  )
}

/** What a chart over time counts, for screen readers. */
function chartLabel({ area, title }: OverviewCard, { kind }: AreaSummary["chart"]) {
  // Telegram's chart is by day for the messages, by month for the new users.
  if (area === "telegram" && kind === "days") return "Messages"
  return CHART_LABELS[area] ?? title
}

const CHART_LABELS: Partial<Record<OverviewArea, string>> = {
  associations: "Events",
  telegram: "New users",
  esign: "Signed documents",
  reports: "Reports",
  audit: "Changes",
}
