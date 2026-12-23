import { areaY, defineChart, dot, lineY } from "@tanstack/charts"
import { crosshair } from "@tanstack/charts/crosshair"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { tooltip } from "@tanstack/charts/tooltip"
import { Chart } from "@tanstack/react-charts/tooltip"
import { useMemo } from "react"

import { Sensitive, usePrivacy } from "@/components/primitives"
import { formatNumber } from "@/lib/format"
import { redact } from "@/lib/privacy"

import { type GrowthPoint, type GrowthSeries, growthAxis } from "./user-growth"

export const GROWTH_CHART_HEIGHT = 240

/**
 * One 2px accent line of the running total over its tinted area and a light grid, month labels below and distinct
 * counts on the left. Hover or keyboard focus shows a dashed guide, the point and a tooltip with the bucket's date,
 * total and growth. Paints are CSS variables, so the chart follows the theme without being rebuilt. Privacy mode hides
 * every count and keeps the line and the dates.
 */
export function UserGrowthChart({ series, description }: { series: GrowthSeries; description: string }) {
  const { privacy } = usePrivacy()
  const yAxis = useMemo(() => growthAxis(series.points), [series])
  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          areaY(series.points, {
            id: "telegram-users-area",
            x: "time",
            y: "total",
            key: "time",
            fill: "var(--pn-accent-solid)",
            fillOpacity: 0.09,
          }),
          lineY(series.points, {
            id: "telegram-users",
            x: "time",
            y: "total",
            key: "time",
            stroke: "var(--pn-accent-solid)",
            strokeWidth: 2,
          }),
          dot(series.points.slice(-1), {
            id: "latest-users",
            x: "time",
            y: "total",
            key: "time",
            r: 4,
            fill: "var(--pn-accent-solid)",
            stroke: "var(--pn-surface)",
            strokeWidth: 2,
          }),
          crosshair({ x: { stroke: "var(--pn-fg-subtle)", strokeDasharray: "3 3", strokeWidth: 1 }, y: false }),
        ],
        scales: {
          x: {
            scale: scaleLinear,
            axis: {
              line: false,
              ticks: { values: series.ticks, size: 0, padding: 10, format: series.tickLabel },
              tickLabels: { thin: { minGap: 12 } },
            },
          },
          y: {
            // Explicit ticks and domain from `growthAxis`, so grid lines and labels match and labels never repeat.
            scale: scaleLinear().domain(yAxis.domain),
            grid: { stroke: "var(--pn-line)", strokeOpacity: 1, strokeWidth: 1 },
            axis: {
              line: false,
              ticks: {
                values: yAxis.values,
                size: 0,
                padding: 8,
                format: (value) => (privacy ? redact(yAxis.format(value)) : yAxis.format(value)),
              },
            },
          },
        },
        theme: {
          foreground: "var(--pn-fg-muted)",
          muted: "var(--pn-fg-muted)",
          grid: "var(--pn-line)",
          focusRing: { radius: 5, fill: "var(--pn-accent-solid)", stroke: "var(--pn-surface)", strokeWidth: 2 },
        },
        focus: "nearest-x",
        maxFocusDistance: Number.POSITIVE_INFINITY,
        tooltip: {
          use: tooltip,
          motion: false,
          sticky: true,
          // The plain-text form is the live region's label; the visible body is `GrowthTooltip`.
          format: (point) =>
            privacy ? point.datum.label : `${point.datum.label}: ${formatNumber(point.datum.total)} users`,
        },
      }),
    [series, yAxis, privacy]
  )

  return (
    <div className="user-growth-chart font-mono text-[11px] text-(--pn-fg-muted)">
      <Chart
        definition={definition}
        height={GROWTH_CHART_HEIGHT}
        initialWidth={640}
        ariaLabel="Telegram users over time"
        ariaDescription={privacy ? undefined : description}
        renderTooltipBody={({ primaryPoint }) => (primaryPoint ? <GrowthTooltip point={primaryPoint.datum} /> : null)}
      />
    </div>
  )
}

function GrowthTooltip({ point }: { point: GrowthPoint }) {
  return (
    <span className="flex flex-col gap-0.5 rounded-(--pn-r-3) border border-(--pn-line-strong) bg-(--pn-surface-raised) px-2.5 py-2 font-sans whitespace-nowrap shadow-(--pn-shadow-float)">
      <span className="text-xs text-(--pn-fg-muted)">{point.label}</span>
      <span className="text-[14px] font-semibold text-(--pn-fg) tabular-nums">
        <Sensitive>{formatNumber(point.total)}</Sensitive>{" "}
        {point.added > 0 ? (
          <span className="font-normal text-(--pn-fg-muted)">
            <Sensitive>+{formatNumber(point.added)}</Sensitive>
          </span>
        ) : null}
      </span>
    </span>
  )
}
