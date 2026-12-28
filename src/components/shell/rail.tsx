import { Link } from "@tanstack/react-router"
import { House } from "lucide-react"
import { type FocusEvent, Fragment, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react"

import logoUrl from "@/assets/logo.png"
import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { TOOLTIP_DELAY_SLOW } from "@/components/primitives/hint"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import { type DashboardPath, isRailService, type PendingCounts, type Service } from "./nav"
import { ServiceDot } from "./pending"
import { ServiceGlyph } from "./service-glyph"
import { type Home, useVisibleServices } from "./use-can"

/** `--rail-tile` is the opaque fill under a tile's icon, which the ring of its dot or badge repeats. */
export const railTile =
  "rounded-(--pn-r-3) bg-(--rail-tile) transition-[background-color,color] duration-120 hover:text-(--pn-fg)"

export function railTileTone(active: boolean) {
  return active
    ? "text-(--pn-fg) [--rail-tile:var(--pn-nav-active)] dark:[--rail-tile:color-mix(in_oklab,white_10%,var(--pn-nav))]"
    : "text-(--pn-fg-muted) [--rail-tile:var(--pn-nav)] hover:[--rail-tile:var(--pn-hover)]"
}

/** One rail entry: a labelled 64 × 52px tile from 1100px, a 40px icon with a tooltip below. */
function RailItem({
  to,
  title,
  label = title,
  active,
  focusable,
  children,
}: {
  to: DashboardPath
  title: string
  /** The visible label, when the title doesn't fit. */
  label?: string
  active: boolean
  focusable: boolean
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        delay={TOOLTIP_DELAY_SLOW}
        render={
          <Link
            to={to}
            activeOptions={{ exact: true }}
            aria-label={title}
            aria-current={active ? "page" : undefined}
            data-rail-item=""
            tabIndex={focusable ? 0 : -1}
            className={cn(
              railTile,
              "flex shrink-0 scroll-my-2 flex-col items-center justify-center gap-0.75 focus-visible:relative focus-visible:z-1 max-desk:size-10 desk:h-13 desk:w-16",
              railTileTone(active),
              active && "[&_svg]:text-(--pn-accent)"
            )}
          />
        }
      >
        {children}
        <span aria-hidden className="max-w-full truncate text-[11px] leading-3.5 font-medium max-desk:hidden">
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className={label === title ? "desk:hidden" : undefined}>
        {title}
      </TooltipContent>
    </Tooltip>
  )
}

export type RailProps = {
  activeService: Service
  home: Home
  atHome: boolean
  /** Where a service's rail item leads: its last visited section, or its first. */
  serviceHref: (service: Service) => DashboardPath
  pending: PendingCounts
  className?: string
}

/**
 * The areas, from 760px: icons on 64px, with their names on 76px from 1100px. One tab stop; ↑/↓, Home and End move between
 * items. It scrolls in a short window.
 */
export function Rail({ activeService, home, atHome, serviceHref, pending, className }: RailProps) {
  const railServices = useVisibleServices().filter(isRailService)
  const navRef = useRef<HTMLElement>(null)
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null)

  const activeIndex = atHome ? 0 : railServices.findIndex((service) => service.id === activeService.id) + 1
  const tabStop = focusedIndex ?? activeIndex

  function items() {
    return Array.from(navRef.current?.querySelectorAll<HTMLElement>("[data-rail-item]") ?? [])
  }

  useEffect(() => {
    navRef.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  function onFocus(event: FocusEvent<HTMLElement>) {
    const index = items().indexOf(event.target)
    if (index >= 0) setFocusedIndex(index)
  }

  function onBlur(event: FocusEvent<HTMLElement>) {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
      setFocusedIndex(null)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const all = items()
    const current = all.findIndex((item) => item === document.activeElement)
    if (current < 0) return
    let next: number | null = null
    if (event.key === "ArrowDown") next = (current + 1) % all.length
    if (event.key === "ArrowUp") next = (current - 1 + all.length) % all.length
    if (event.key === "Home") next = 0
    if (event.key === "End") next = all.length - 1
    if (event.key === " ") {
      event.preventDefault()
      all[current]?.click()
      return
    }
    if (next === null) return
    event.preventDefault()
    all[next]?.focus()
  }

  return (
    <nav
      ref={navRef}
      aria-label="Areas"
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className={cn(
        "flex h-full w-16 shrink-0 flex-col border-r border-(--pn-line) bg-(--pn-nav) select-none desk:w-19",
        className
      )}
    >
      {/* Level with the panel's header and the top bar, so one line runs across all three. */}
      <div className="flex h-14 shrink-0 items-center border-b border-(--pn-line) max-desk:justify-center desk:pl-2.25">
        <img src={logoUrl} alt="" width={32} height={32} className="size-8 rounded-full desk:size-7" />
      </div>
      {/* `FavoritesToggle`'s place below 1100px; from there it sits next to the logo. */}
      <div aria-hidden className="h-12 shrink-0 desk:hidden" />
      <CustomScrollbar
        scrollLabel="Areas"
        // The scrollbar keeps to the edge, clear of the longest names.
        className="min-h-0 flex-1 [&>.custom-scroll-area\_\_track]:w-1.5!"
        viewportClassName="flex flex-col items-center gap-1 py-2 desk:gap-0.5"
      >
        <RailItem to={home.path} title="Home" active={atHome} focusable={tabStop === 0}>
          <House aria-hidden strokeWidth={1.75} className="size-5" />
        </RailItem>
        {railServices.map((service, index) => (
          <Fragment key={service.id}>
            {service.group !== railServices[index - 1]?.group ? (
              <span aria-hidden className="my-1.5 h-px w-8 shrink-0 bg-(--pn-line)" />
            ) : null}
            <RailItem
              to={serviceHref(service)}
              title={service.title}
              label={service.short}
              active={!atHome && activeService.id === service.id}
              focusable={tabStop === index + 1}
            >
              <span className="relative">
                <ServiceGlyph service={service} className="size-5" />
                <ServiceDot
                  service={service}
                  pending={pending}
                  className="absolute -top-1 -right-1.5 shadow-[0_0_0_2px_var(--rail-tile)]"
                />
              </span>
            </RailItem>
          </Fragment>
        ))}
      </CustomScrollbar>
    </nav>
  )
}
