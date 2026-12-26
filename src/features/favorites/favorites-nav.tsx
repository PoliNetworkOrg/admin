import { Link } from "@tanstack/react-router"
import { CircleX, House, Pencil, Star } from "lucide-react"
import { usePresence } from "motion/react"
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from "react"

import logoUrl from "@/assets/logo.png"
import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { EmptyState } from "@/components/primitives/empty-state"
import { Hint, TOOLTIP_DELAY_SLOW } from "@/components/primitives/hint"
import { IconButton } from "@/components/primitives/icon-button"
import { InlineAlert } from "@/components/primitives/inline-alert"
import { LoadingButton } from "@/components/primitives/loading-button"
import { buttonMotion } from "@/components/primitives/motion"
import { Spinner } from "@/components/primitives/spinner"
import {
  type DashboardPath,
  isDeepPage,
  type PageMatch,
  type PendingCounts,
  sectionFor,
  sectionPending,
  serviceFor,
} from "@/components/shell/nav"
import { onSectionListKeyDown } from "@/components/shell/panel"
import { PendingCount, PendingDot } from "@/components/shell/pending"
import { railTile, railTileTone } from "@/components/shell/rail"
import { ServiceGlyph } from "@/components/shell/service-glyph"
import { useHome, useVisibleServices } from "@/components/shell/use-can"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import { type Favorite, favoriteLabel, favoriteOf, favoriteServices, isSinglePage, visibleFavorites } from "./favorites"
import { useFavorites } from "./favorites-provider"

/** What the user may keep in the favorites, and what they keep: null when it couldn't be loaded. */
export function useFavoritePages() {
  const { keys } = useFavorites()
  const services = favoriteServices(useVisibleServices(), useHome().path)
  return { services, favorites: keys && visibleFavorites(keys, services) }
}

const itemClass = {
  // A 38px row from 1100px; below it, a 40px tile of the rail.
  sidebar: cn(
    railTile,
    "relative flex h-9.5 shrink-0 scroll-my-2 items-center gap-2.5 px-2.5 text-[14px] font-medium max-desk:size-10 max-desk:justify-center max-desk:px-0"
  ),
  sheet:
    "flex min-h-12 items-center gap-3 rounded-(--pn-r-4) px-2.5 text-[15px] font-medium text-(--pn-fg) transition-[background-color] duration-120 hover:bg-(--pn-hover)",
}
/** The panel's mark of the current page. */
const currentClass =
  "desk:before:absolute desk:before:inset-y-2.5 desk:before:-left-3 desk:before:w-[3px] desk:before:rounded-r-[3px] desk:before:bg-(--pn-accent-solid)"

type Variant = keyof typeof itemClass

/** Whether the names in a row can be read in full: not when they are cut off, nor on the rail, which has icons only. */
function namesFit(row: Element) {
  return Array.from(row.querySelectorAll("[data-name]")).every((name) => name.scrollWidth <= name.clientWidth + 1)
}

/** A sidebar link that says its name in a tooltip when it can't be read in full. */
function SidebarLink({ label, link, children }: { label: string; link: ReactElement; children: ReactNode }) {
  return (
    <Tooltip
      onOpenChange={(open, details) => {
        if (open && details.trigger && namesFit(details.trigger)) details.cancel()
      }}
    >
      <TooltipTrigger delay={TOOLTIP_DELAY_SLOW} render={link}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

type FavoriteItemProps = {
  page: Favorite
  match: PageMatch
  pending: PendingCounts
  variant: Variant
  onNavigate?: () => void
}

/**
 * One favorite: the area's icon and name, then the page's. On the rail the page's icon stands alone, with the area's in
 * its corner.
 */
function FavoriteItem({ page, match, pending, variant, onNavigate }: FavoriteItemProps) {
  const { service, section } = page
  const active = sectionFor(match)?.path === section.path
  const deep = isDeepPage(match)
  const single = isSinglePage(service)
  const sheet = variant === "sheet"
  const count = sectionPending(service.id, section.id, pending)
  const iconTone = active ? "text-(--pn-accent)" : "text-(--pn-fg-muted)"
  const nameTone = sheet && active ? "text-(--pn-accent)" : "text-(--pn-fg)"
  const railHidden = !sheet && "max-desk:sr-only"

  const link = {
    to: section.path,
    activeOptions: { exact: true },
    onClick: onNavigate,
    "data-section-item": "",
    "aria-current": active && !deep ? ("page" as const) : undefined,
    "data-ancestor": active && deep ? "" : undefined,
    className: cn(
      itemClass[variant],
      sheet ? active && "bg-(--pn-accent-soft) text-(--pn-accent) hover:bg-(--pn-accent-soft)" : railTileTone(active),
      !sheet && active && !deep && currentClass
    ),
  }

  const content = (
    <>
      <ServiceGlyph
        service={service}
        className={cn(
          iconTone,
          "size-4.5",
          !sheet &&
            (single
              ? "max-desk:size-5"
              : "max-desk:absolute max-desk:right-1 max-desk:bottom-1 max-desk:size-3.5 max-desk:rounded-[4px] max-desk:bg-(--rail-tile) max-desk:shadow-[0_0_0_2px_var(--rail-tile)]")
        )}
      />
      {single ? (
        <span data-name="" className={cn("truncate", nameTone, railHidden)}>
          {service.title}
        </span>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5">
          {/* Short of room, the area gives way first. */}
          <span
            data-name=""
            className={cn("min-w-6 shrink-[99999] truncate font-normal", !active && "text-(--pn-fg-muted)", railHidden)}
          >
            {service.title}
          </span>
          <span className={cn("shrink-0 font-normal text-(--pn-fg-subtle)", railHidden)}>/</span>
          <section.icon
            aria-hidden
            strokeWidth={1.75}
            className={cn("size-4.5 shrink-0", !sheet && "max-desk:size-5", iconTone)}
          />
          <span data-name="" className={cn("truncate", nameTone, railHidden)}>
            {section.title}
          </span>
        </span>
      )}
      <PendingCount count={count} className={cn(active && "bg-(--pn-surface)", !sheet && "max-desk:hidden")} />
      {sheet ? null : (
        <PendingDot
          count={count}
          className="absolute top-1.5 right-1.5 shadow-[0_0_0_2px_var(--rail-tile)] desk:hidden"
        />
      )}
    </>
  )

  if (sheet) return <Link {...link}>{content}</Link>
  return (
    <SidebarLink label={favoriteLabel(page)} link={<Link {...link} />}>
      {content}
    </SidebarLink>
  )
}

/** Loads the favorites again, after they couldn't be. */
function useRetry() {
  const { reload } = useFavorites()
  const [retrying, setRetrying] = useState(false)

  async function retry() {
    if (retrying) return
    setRetrying(true)
    try {
      await reload()
    } catch (error) {
      console.error(error)
    } finally {
      setRetrying(false)
    }
  }

  return { retrying, retry: () => void retry() }
}

/** In place of the list: nothing chosen yet, or nothing loaded. */
function FavoritesNotice({ failed, onEdit, className }: { failed: boolean; onEdit: () => void; className?: string }) {
  const { retrying, retry } = useRetry()

  if (failed) {
    return (
      <InlineAlert
        className={className}
        action={
          <LoadingButton variant="outline" pending={retrying} onClick={retry}>
            Retry
          </LoadingButton>
        }
      >
        Couldn't load your favorites.
      </InlineAlert>
    )
  }
  return (
    <EmptyState
      icon={Star}
      title="No favorites yet"
      text="Press the star next to a page's title, or choose your pages from the whole list."
      className={cn("flex-none px-3 py-8", className)}
      action={
        <Button variant="outline" size="sm" data-edit-favorites="" onClick={onEdit} className={buttonMotion}>
          Choose pages
        </Button>
      }
    />
  )
}

/** Below 1100px, where the rail has no room for the notice: a tile that opens the tree, or retries a failed load. */
function EditTile({ failed, onEdit }: { failed: boolean; onEdit: () => void }) {
  const { retrying, retry } = useRetry()
  const label = failed ? "Couldn't load your favorites. Press to retry." : "Edit favorites"
  const Icon = failed ? CircleX : Pencil
  return (
    <Hint label={label} side="right">
      <button
        type="button"
        aria-label={label}
        aria-busy={retrying || undefined}
        data-edit-favorites=""
        onClick={failed ? retry : onEdit}
        className={cn(
          railTile,
          railTileTone(false),
          "mx-auto mt-1 mb-2 grid size-10 shrink-0 place-items-center desk:hidden"
        )}
      >
        {retrying ? (
          <Spinner />
        ) : (
          <Icon aria-hidden strokeWidth={1.75} className={cn("size-4.5", failed && "text-(--pn-danger-fg)")} />
        )}
      </button>
    </Hint>
  )
}

export type FavoritesSidebarProps = {
  match: PageMatch
  pending: PendingCounts
  atHome: boolean
  /** Opens the tree of pages. */
  onEdit: () => void
  /** The timing of the page that slides over the sidebar when it closes; null when it stays where it is. */
  leave: KeyframeAnimationOptions | null
}

/**
 * The favorites in place of rail and panel, as one level: as wide as the two together from 1100px, so nothing moves
 * when they trade places, and as the rail below. Its toggle is the shell's own (`FavoritesToggle`), over the header.
 */
export function FavoritesSidebar({ match, pending, atHome, onEdit, leave }: FavoritesSidebarProps) {
  const { favorites } = useFavoritePages()
  const home = useHome()
  const service = serviceFor(match)
  const section = sectionFor(match)
  const open = section && section.path !== home.path ? favoriteOf(service, section) : null
  const elsewhere = favorites && open && !favorites.some((favorite) => favorite.key === open.key) ? open : null
  const none = favorites?.length === 0

  // Closing, it stays under the rail and the page until the page has slid over it: an animation of its own, which changes
  // nothing, ends with the page's even when the browser starts them late.
  const sidebar = useRef<HTMLElement>(null)
  const [isPresent, safeToRemove] = usePresence()
  useEffect(() => {
    if (isPresent) return
    const hold = leave && sidebar.current?.animate({ opacity: [1, 1] }, leave)
    if (!hold) {
      safeToRemove()
      return
    }
    hold.onfinish = safeToRemove
    return () => hold.cancel()
  }, [isPresent, safeToRemove, leave])

  useEffect(() => {
    sidebar.current?.querySelector("[aria-current=page], [data-ancestor]")?.scrollIntoView({ block: "nearest" })
  }, [section?.path])

  return (
    <aside
      ref={sidebar}
      data-favorites-sidebar=""
      inert={!isPresent}
      className={cn(
        "flex h-full w-16 shrink-0 flex-col border-r border-(--pn-line) bg-(--pn-nav) select-none max-shell:hidden desk:w-79",
        isPresent ? "relative" : "absolute inset-y-0 left-0"
      )}
    >
      <div className="flex h-14 shrink-0 items-center border-b border-(--pn-line) max-desk:justify-center desk:pr-2.5 desk:pl-2.25">
        <img src={logoUrl} alt="" width={32} height={32} className="size-8 rounded-full desk:size-7" />
        <span className="ml-11 truncate text-[15px] font-semibold text-(--pn-fg) max-desk:hidden">Favorites</span>
        {favorites && !none ? (
          <IconButton
            label="Edit favorites"
            icon={Pencil}
            data-edit-favorites=""
            onClick={onEdit}
            className="ml-auto max-desk:hidden"
          />
        ) : null}
      </div>
      {/* The toggle's place below 1100px. */}
      <div aria-hidden className="h-12 shrink-0 desk:hidden" />
      <CustomScrollbar
        as="nav"
        aria-label="Favorites"
        scrollLabel="Favorites"
        onKeyDown={onSectionListKeyDown}
        // Below 1100px as tall as the list, so the tile follows it and stays in sight when the list scrolls.
        className="min-h-0 max-desk:[&>.custom-scroll-area\_\_track]:w-1.5! desk:flex-1"
        viewportClassName="flex flex-col gap-0.5 p-3 max-desk:items-center max-desk:gap-1 max-desk:px-0 max-desk:pt-2 max-desk:pb-0"
      >
        <HomeItem to={home.path} active={atHome} />
        <span aria-hidden className="my-1.5 h-px shrink-0 bg-(--pn-line) max-desk:w-8 desk:mx-2.5" />
        {favorites?.map((page) => (
          <FavoriteItem key={page.key} page={page} match={match} pending={pending} variant="sidebar" />
        ))}
        {!favorites || none ? (
          <FavoritesNotice failed={!favorites} onEdit={onEdit} className="max-desk:hidden" />
        ) : null}
        {/* From 1100px only the sidebar names the area: below, the top bar does. */}
        {elsewhere && !none ? (
          <div className="flex flex-col max-desk:hidden">
            <span className="px-2.5 pt-3 pb-1 text-xs font-semibold text-(--pn-fg-muted)">Not in favorites</span>
            <FavoriteItem page={elsewhere} match={match} pending={pending} variant="sidebar" />
          </div>
        ) : null}
      </CustomScrollbar>
      <EditTile failed={!favorites} onEdit={onEdit} />
    </aside>
  )
}

function HomeItem({ to, active }: { to: DashboardPath; active: boolean }) {
  return (
    <SidebarLink
      label="Home"
      link={
        <Link
          to={to}
          activeOptions={{ exact: true }}
          data-section-item=""
          aria-current={active ? "page" : undefined}
          className={cn(itemClass.sidebar, railTileTone(active), active && currentClass)}
        />
      }
    >
      <House
        aria-hidden
        strokeWidth={1.75}
        className={cn("size-4.5 max-desk:size-5", active ? "text-(--pn-accent)" : "text-(--pn-fg-muted)")}
      />
      <span data-name="" className="truncate text-(--pn-fg) max-desk:sr-only">
        Home
      </span>
    </SidebarLink>
  )
}

/** The favorites in the phone's Menu. Home is in the bottom bar. */
export function FavoritesSheet({
  match,
  pending,
  onNavigate,
  onEdit,
}: {
  match: PageMatch
  pending: PendingCounts
  onNavigate: () => void
  onEdit: () => void
}) {
  const { favorites } = useFavoritePages()
  if (!favorites || favorites.length === 0) {
    return <FavoritesNotice failed={!favorites} onEdit={onEdit} className={favorites ? undefined : "mx-2.5"} />
  }
  return favorites.map((page) => (
    <FavoriteItem key={page.key} page={page} match={match} pending={pending} variant="sheet" onNavigate={onNavigate} />
  ))
}
