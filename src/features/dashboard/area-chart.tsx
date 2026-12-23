import { type CSSProperties, useEffect, useRef, useState } from "react"

import { Sensitive, useUnlessPrivate } from "@/components/primitives"
import { formatNumber, SHORT_MONTHS } from "@/lib/format"
import { cn } from "@/lib/utils"

import type { Amount, AreaChart as Chart, MonthCount } from "./overview-areas"

/** An area's small chart. It takes no focus and no clicks: the whole card is one link. */
export function AreaChart({ chart, label }: { chart: Exclude<Chart, { kind: "changes" }>; label: string }) {
  switch (chart.kind) {
    case "months":
      return <MonthsChart months={chart.months} label={label} />
    case "share":
      return <ShareChart parts={chart.parts} />
    case "bars":
      return <BarsChart rows={chart.rows} />
    case "totals":
      return <Totals rows={chart.rows} />
  }
}

/** The bars' entrance follows its place in the chart (`pn-grow` in styles.css). */
function delay(index: number): CSSProperties {
  return { animationDelay: `${index * 25}ms` }
}

function monthName({ month }: MonthCount) {
  const [year, number] = month.split("-")
  return `${SHORT_MONTHS[Number(number) - 1]} ${year}`
}

/**
 * One bar per month over a baseline, lighter for the months to come. Hovering anywhere over the card reads the bar at
 * the pointer: the card's link covers the chart, so the card is what receives the pointer.
 */
function MonthsChart({ months, label }: { months: MonthCount[]; label: string }) {
  const unlessPrivate = useUnlessPrivate()
  const plot = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const count = months.length
  const top = Math.max(1, ...months.map((month) => month.count))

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

  const shown = active === null ? undefined : months[active]
  const values = months.map((month) => `${monthName(month)}: ${formatNumber(month.count)}`).join(", ")
  return (
    <div
      ref={plot}
      role="img"
      aria-label={`${label} by month${unlessPrivate(`. ${values}`, "")}`}
      className="relative flex h-full"
    >
      {months.map((month, index) => (
        <div key={month.month} className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 items-end border-b border-(--pn-line-strong) px-[12%]">
            <div
              style={{ height: `${(month.count / top) * 100}%`, ...delay(index) }}
              className={cn(
                "pn-grow-y w-full rounded-t-[3px] bg-(--pn-accent-solid) transition-[opacity] duration-120",
                month.count > 0 && "min-h-0.5",
                month.ahead && "bg-(--pn-chart-soft)",
                active !== null && active !== index && "opacity-45"
              )}
            />
          </div>
          <span className="pt-1 text-center font-mono text-[11px] leading-4 text-(--pn-fg-muted)">
            {monthName(month).charAt(0)}
          </span>
        </div>
      ))}
      {shown && active !== null ? (
        <span
          aria-hidden
          style={{ left: `clamp(48px, ${((active + 0.5) / count) * 100}%, calc(100% - 48px))` }}
          className="pointer-events-none absolute bottom-full z-[2] mb-1 flex -translate-x-1/2 flex-col rounded-(--pn-r-3) border border-(--pn-line-strong) bg-(--pn-surface-raised) px-2.5 py-1.5 whitespace-nowrap shadow-(--pn-shadow-float)"
        >
          <span className="text-xs text-(--pn-fg-muted)">{monthName(shown)}</span>
          <span className="text-[14px] font-semibold text-(--pn-fg) tabular-nums">
            <Sensitive>{formatNumber(shown.count)}</Sensitive>
          </span>
        </span>
      ) : null}
    </div>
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
            <dd className="m-0 font-medium tabular-nums">
              <Sensitive>{formatNumber(value)}</Sensitive>
            </dd>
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
          <dd className="m-0 text-right font-medium tabular-nums">
            <Sensitive>{formatNumber(value)}</Sensitive>
          </dd>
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
          <dd className="m-0 text-[18px] leading-6 font-semibold tabular-nums">
            <Sensitive>{formatNumber(value)}</Sensitive>
          </dd>
        </div>
      ))}
    </dl>
  )
}
