import { type CSSProperties, useEffect, useRef, useState } from "react"

import { formatNumber, shortMonth } from "@/lib/format"
import { cn } from "@/lib/utils"

import type { Amount, AreaChart as Chart, DayCount, MonthCount } from "./overview-areas"

/** An area's small chart. It takes no focus and no clicks: the whole card is one link. */
export function AreaChart({ chart, label }: { chart: Chart; label: string }) {
  switch (chart.kind) {
    case "months":
      return <TimeChart bars={chart.months.map(monthBar)} label={`${label} by month`} />
    case "days":
      return <TimeChart bars={chart.days.map(dayBar)} label={`${label} by day`} dense />
    case "share":
      return <ShareChart parts={chart.parts} />
    case "bars":
      return <BarsChart rows={chart.rows} />
    case "totals":
      return <Totals rows={chart.rows} />
  }
}

/** One bar of a chart over time. `tick`: its label under the baseline, if any. */
type Bar = { key: string; name: string; tick: string; count: number; ahead?: boolean; detail?: string }

function monthBar({ month, count, ahead, detail }: MonthCount): Bar {
  const name = shortMonth(month)
  return { key: month, name: `${name} ${month.slice(0, 4)}`, tick: name.charAt(0), count, ahead, detail }
}

/** Only Mondays are labelled: there is no room for every day. */
function dayBar({ date, count }: DayCount): Bar {
  const day = Number(date.slice(8, 10))
  const monday = new Date(`${date}T00:00:00Z`).getUTCDay() === 1
  return { key: date, name: `${day} ${shortMonth(date)} ${date.slice(0, 4)}`, tick: monday ? String(day) : "", count }
}

/** The bars' entrance follows its place in the chart (`pn-grow` in styles.css). */
function delay(index: number, step = 25): CSSProperties {
  return { animationDelay: `${index * step}ms` }
}

/**
 * One bar per month or day over a baseline, lighter for the months to come. Hovering anywhere over the card reads the
 * bar at the pointer: the card's link covers the chart, so the card is what receives the pointer.
 */
function TimeChart({ bars, label, dense = false }: { bars: Bar[]; label: string; dense?: boolean }) {
  const plot = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const count = bars.length
  const top = Math.max(1, ...bars.map((bar) => bar.count))

  useEffect(() => {
    const card = plot.current?.closest("[data-area-card]")
    if (!(card instanceof HTMLElement)) return
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch" || !plot.current) return
      const box = plot.current.getBoundingClientRect()
      const inside =
        event.clientX >= box.left &&
        event.clientX < box.right &&
        event.clientY >= box.top - 8 &&
        event.clientY < box.bottom
      setActive(inside ? Math.floor(((event.clientX - box.left) / box.width) * count) : null)
    }
    const leave = () => setActive(null)
    card.addEventListener("pointermove", move)
    card.addEventListener("pointerleave", leave)
    return () => {
      card.removeEventListener("pointermove", move)
      card.removeEventListener("pointerleave", leave)
    }
  }, [count])

  const shown = active === null ? undefined : bars[active]
  const values = bars
    .map((bar) => `${bar.name}: ${formatNumber(bar.count)}${bar.detail ? ` (${bar.detail})` : ""}`)
    .join(", ")
  return (
    <div ref={plot} role="img" aria-label={`${label}. ${values}`} className="relative flex h-full">
      {bars.map((bar, index) => (
        <div key={bar.key} className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 items-end border-b border-(--pn-line-strong) px-[12%]">
            <div
              style={{ height: `${(bar.count / top) * 100}%`, ...delay(index, dense ? 10 : 25) }}
              className={cn(
                "pn-grow-y w-full bg-(--pn-accent-solid) transition-[opacity] duration-120",
                dense ? "rounded-t-[2px]" : "rounded-t-[3px]",
                bar.count > 0 && "min-h-0.5",
                bar.ahead && "bg-(--pn-chart-soft)",
                active !== null && active !== index && "opacity-45"
              )}
            />
          </div>
          {/* A day's label is wider than its bar. */}
          <span className="flex h-5 justify-center pt-1 font-mono text-[11px] leading-4 whitespace-nowrap text-(--pn-fg-muted)">
            {bar.tick}
          </span>
        </div>
      ))}
      {shown && active !== null ? (
        <span
          aria-hidden
          style={{ left: `clamp(48px, ${((active + 0.5) / count) * 100}%, calc(100% - 48px))` }}
          className="pointer-events-none absolute bottom-full z-[2] mb-1 flex -translate-x-1/2 flex-col rounded-(--pn-r-3) border border-(--pn-line-strong) bg-(--pn-surface-raised) px-2.5 py-1.5 whitespace-nowrap shadow-(--pn-shadow-float)"
        >
          <span className="text-xs text-(--pn-fg-muted)">{shown.name}</span>
          <span className="text-[14px] font-semibold text-(--pn-fg) tabular-nums">{formatNumber(shown.count)}</span>
          {shown.detail ? <span className="text-xs text-(--pn-fg-muted)">{shown.detail}</span> : null}
        </span>
      ) : null}
    </div>
  )
}

/** The last 12 months of a key figure as bars, from zero. Its change is written beside it, so this is decoration. */
export function TrendBars({ months }: { months: readonly { month: string; count: number }[] }) {
  const bars = months.slice(-12)
  const top = Math.max(1, ...bars.map(({ count }) => count))
  return (
    <span aria-hidden className="flex h-6 w-15 items-end gap-px">
      {bars.map(({ month, count }, index) => (
        <span
          key={month}
          style={{ height: `${(count / top) * 100}%`, ...delay(index) }}
          className={cn(
            "pn-grow-y min-w-0 flex-1 rounded-t-[1px]",
            index === bars.length - 1 ? "bg-(--pn-accent-solid)" : "bg-(--pn-chart-soft)"
          )}
        />
      ))}
    </span>
  )
}

const PART_COLORS = ["bg-(--pn-accent-solid)", "bg-(--pn-chart-soft)", "bg-(--pn-fg-subtle)"]

/** The last part is what is missing (due, hidden, without an owner), so it is always the neutral one. */
function partColor(index: number, count: number, rest: boolean) {
  return rest && index === count - 1 ? "bg-(--pn-line-strong)" : PART_COLORS[index % PART_COLORS.length]
}

/** Parts of a whole as one split bar, its legend holding the amounts. `rest`: the last part is what is missing. */
export function ShareChart({ parts, rest = true }: { parts: Amount[]; rest?: boolean }) {
  const total = parts.reduce((sum, { value }) => sum + value, 0)
  return (
    <div className="flex flex-col gap-2.5">
      <div aria-hidden className="pn-grow-x flex h-3 gap-0.5 overflow-hidden rounded-[4px] bg-(--pn-muted)">
        {total > 0
          ? parts.map(({ label, value }, index) =>
              value > 0 ? (
                <span
                  key={label}
                  style={{ flexGrow: value }}
                  className={cn("min-w-1 basis-0", partColor(index, parts.length, rest))}
                />
              ) : null
            )
          : null}
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-5">
        {parts.map(({ label, value }, index) => (
          <div key={label} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-[2px]", partColor(index, parts.length, rest))} />
            <dt className="text-(--pn-fg-muted)">{label}</dt>
            <dd className="m-0 font-medium tabular-nums">{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** The rows a card has room for. */
const MAX_ROWS = 4

function BarsChart({ rows }: { rows: Amount[] }) {
  const top = Math.max(1, ...rows.map((row) => row.value))
  return (
    <dl className="grid grid-cols-[fit-content(45%)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-[13px] leading-5">
      {rows.slice(0, MAX_ROWS).map(({ label, value }, index) => (
        <div key={label} className="contents">
          <dt className="truncate text-(--pn-fg-muted)">{label}</dt>
          <dd aria-hidden className="m-0">
            <div
              style={{ width: `${(value / top) * 100}%`, ...delay(index * 2) }}
              className="pn-grow-x h-2.5 rounded-r-[4px] bg-(--pn-accent-solid)"
            />
          </dd>
          <dd className="m-0 text-right font-medium tabular-nums">{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

function Totals({ rows }: { rows: Amount[] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-x-3 gap-y-3">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex min-w-0 flex-col-reverse">
          <dt className="truncate text-[13px] leading-5 text-(--pn-fg-muted)">{label}</dt>
          <dd className="m-0 text-[18px] leading-6 font-semibold tabular-nums">{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  )
}
