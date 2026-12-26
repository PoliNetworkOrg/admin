import { Link } from "@tanstack/react-router"
import type { KeyboardEvent } from "react"

import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { cn } from "@/lib/utils"

import {
  isDeepPage,
  type PageMatch,
  type PendingCounts,
  type Section,
  sectionFor,
  sectionPending,
  type Service,
} from "./nav"
import { PendingCount } from "./pending"
import { ServiceGlyph } from "./service-glyph"

/** ↑/↓ move between the items of a section list; Tab still walks them in order. */
export function onSectionListKeyDown(event: KeyboardEvent<HTMLElement>) {
  const forward = event.key === "ArrowDown"
  if (!forward && event.key !== "ArrowUp") return
  // A collapsed area's pages stay mounted, but inert; an item may also be hidden at this width.
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>("[data-section-item]:not([inert] [data-section-item])")
  ).filter((item) => item.getClientRects().length > 0)
  const current = items.findIndex((item) => item === document.activeElement)
  if (current < 0) return
  event.preventDefault()
  const next = forward ? (current + 1) % items.length : (current - 1 + items.length) % items.length
  items[next]?.focus()
}

export type SectionItemsProps = {
  service: Service
  match: PageMatch
  /** Streams in from the `/dashboard` loader. */
  pending: PendingCounts
  /** `panel` for the desktop list, `sheet` for the taller rows of the section picker and the menu. */
  variant?: "panel" | "sheet"
  onNavigate?: () => void
}

const itemClass = {
  panel:
    "relative flex h-9.5 items-center gap-2.5 rounded-(--pn-r-3) px-2.5 text-[14px] font-medium text-(--pn-fg-muted) transition-[background-color,color] duration-120 hover:bg-(--pn-hover) hover:text-(--pn-fg)",
  sheet:
    "flex min-h-12 items-center gap-3 rounded-(--pn-r-4) px-2.5 text-[15px] font-medium text-(--pn-fg) transition-[background-color] duration-120 hover:bg-(--pn-hover) shell:min-h-10 shell:text-[14px]",
}
const activeClass = {
  panel: "bg-(--pn-nav-active) text-(--pn-fg) hover:bg-(--pn-nav-active)",
  sheet: "bg-(--pn-accent-soft) text-(--pn-accent) hover:bg-(--pn-accent-soft)",
}
// Active and ancestor share the fill and the accent icon; only the current page gets the indicator on the panel's
// left edge (items are inset 12px, hence -left-3).
const currentClass =
  "before:absolute before:inset-y-2.5 before:-left-3 before:w-[3px] before:rounded-r-[3px] before:bg-(--pn-accent-solid)"

/** The section links of one service, each group under its title. */
export function SectionItems({ service, match, pending, variant = "panel", onNavigate }: SectionItemsProps) {
  const current = sectionFor(match)
  const deep = isDeepPage(match)
  return service.sections.flatMap((section: Section, index) => {
    const active = current?.path === section.path
    const link = (
      <Link
        key={section.id}
        to={section.path}
        activeOptions={{ exact: true }}
        onClick={onNavigate}
        data-section-item=""
        aria-current={active && !deep ? "page" : undefined}
        data-ancestor={active && deep ? "" : undefined}
        className={cn(
          itemClass[variant],
          active && activeClass[variant],
          active && !deep && variant === "panel" && currentClass
        )}
      >
        <section.icon
          aria-hidden
          strokeWidth={1.75}
          className={cn("size-4.5 shrink-0", active ? "text-(--pn-accent)" : "text-(--pn-fg-muted)")}
        />
        <span className="truncate">{section.title}</span>
        <PendingCount
          count={sectionPending(service.id, section.id, pending)}
          className={active ? "bg-(--pn-surface)" : undefined}
        />
      </Link>
    )
    if (!section.group || section.group === service.sections[index - 1]?.group) return [link]
    return [
      <span
        key={`group-${section.group}`}
        className="px-2.5 pt-3 pb-1 text-xs font-semibold text-(--pn-fg-muted) first:pt-1"
      >
        {section.group}
      </span>,
      link,
    ]
  })
}

export type PanelProps = {
  service: Service
  match: PageMatch
  pending: PendingCounts
  className?: string
}

/** The 240px section panel, from 1100px. States the service name once, in its header, level with the top bar. */
export function Panel({ service, match, pending, className }: PanelProps) {
  return (
    <aside
      data-shell-panel=""
      className={cn(
        "flex h-full w-60 shrink-0 flex-col border-r border-(--pn-line) bg-(--pn-panel) select-none",
        className
      )}
    >
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-(--pn-line) px-5.5">
        <ServiceGlyph service={service} className="size-4.5 text-(--pn-fg)" />
        <span className="truncate text-[15px] font-semibold text-(--pn-fg)">{service.title}</span>
      </div>
      <CustomScrollbar
        as="nav"
        aria-label={`${service.title} sections`}
        scrollLabel={`${service.title} sections`}
        onKeyDown={onSectionListKeyDown}
        className="min-h-0 flex-1"
        viewportClassName="flex flex-col gap-0.5 p-3"
      >
        <SectionItems service={service} match={match} pending={pending} />
      </CustomScrollbar>
    </aside>
  )
}
