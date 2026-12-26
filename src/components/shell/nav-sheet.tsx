import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { Link } from "@tanstack/react-router"
import { ChevronLeft, Moon, Pencil, Sun, X } from "lucide-react"
import { type ComponentProps, type ReactNode, Suspense, use, useEffect, useRef, useState } from "react"

import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { Button } from "@/components/ui/button"
import { FavoritesToggle } from "@/features/favorites/favorite-buttons"
import { FavoritesSheet, useFavoritePages } from "@/features/favorites/favorites-nav"
import { useFavorites } from "@/features/favorites/favorites-provider"
import { cn } from "@/lib/utils"

import {
  isRailService,
  type PageMatch,
  type PendingCounts,
  pendingList,
  sectionFor,
  type Service,
  type ServiceId,
  serviceById,
  serviceFor,
  servicePending,
} from "./nav"
import { onSectionListKeyDown, SectionItems } from "./panel"
import { PendingCount } from "./pending"
import { ServiceGlyph } from "./service-glyph"
import { themeToggleLabel, useTheme } from "./theme"
import { useVisibleServices } from "./use-can"

/** `sections`: the open area's, from the title in the top bar. `todo` and `menu`: from the phone's bottom bar. */
export type NavSheetView = "sections" | "todo" | "menu"

/** Where each view has its trigger: past that width the sheet closes by itself. */
const VIEW_QUERY = {
  sections: "(width < 1100px)",
  todo: "(width < 760px)",
  menu: "(width < 760px)",
} satisfies Record<NavSheetView, string>

export type NavSheetProps = {
  view: NavSheetView | null
  onViewChange: (view: NavSheetView | null) => void
  service: Service
  match: PageMatch
  pending: PendingCounts
  /** Opens the tree of pages, in place of the sheet. */
  onEditFavorites: () => void
}

/**
 * Navigation below 1100px. On a phone it rises from the bottom bar, which stays in reach: pressing another tab swaps the
 * view, pressing the same one closes it. From 760px, where only the section picker exists, it is a card under the
 * title.
 */
export function NavSheet({ view, onViewChange, service, match, pending, onEditFavorites }: NavSheetProps) {
  // The last view stays on screen while the sheet slides out.
  const [shown, setShown] = useState<NavSheetView>(view ?? "menu")
  if (view !== null && view !== shown) setShown(view)

  useEffect(() => {
    if (view === null) return
    const query = window.matchMedia(VIEW_QUERY[view])
    const closeWhenWide = () => {
      if (!query.matches) onViewChange(null)
    }
    query.addEventListener("change", closeWhenWide)
    return () => query.removeEventListener("change", closeWhenWide)
  }, [view, onViewChange])

  const popup = useRef<HTMLDivElement>(null)

  return (
    <DialogPrimitive.Root
      open={view !== null}
      // The bottom bar stays usable, so the page is covered by the scrim alone.
      modal="trap-focus"
      onOpenChange={(open, details) => {
        if (open) return
        // A press on the bar is that tab's to answer.
        const target = details.event.target
        if (details.reason === "outside-press" && target instanceof Element && target.closest("[data-bottom-bar]")) {
          details.cancel()
          return
        }
        onViewChange(null)
      }}
    >
      <DialogPrimitive.Portal>
        {/* Ends at the bottom bar's edge, so the sheet slides out from behind it. `clip`, not `hidden`: focus moves into
            the sheet while it is still below the edge, and would scroll a `hidden` box to it, lifting the sheet. */}
        <div className="pointer-events-none fixed inset-x-0 top-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-50 overflow-clip text-[14px] leading-5 text-(--pn-fg) shell:bottom-0">
          <DialogPrimitive.Backdrop className="pointer-events-auto absolute inset-0 bg-(--pn-scrim) duration-200 data-closed:animate-out data-closed:duration-150 data-closed:fade-out-0 data-open:animate-in data-open:fade-in-0 motion-reduce:animate-none shell:bg-transparent" />
          <DialogPrimitive.Popup
            ref={popup}
            data-nav-sheet=""
            // The section picker opens on the current section, as a select would; a touch leaves the list alone.
            initialFocus={(interaction) =>
              (interaction !== "touch" &&
                popup.current?.querySelector<HTMLElement>("[aria-current], [data-ancestor]")) ||
              true
            }
            className={cn(
              "pointer-events-auto absolute flex flex-col overflow-hidden bg-(--pn-surface-raised) outline-none motion-reduce:animate-none",
              "max-shell:inset-x-0 max-shell:bottom-0 max-shell:max-h-[calc(100%-72px)] max-shell:rounded-t-[18px] max-shell:shadow-(--pn-shadow-modal)",
              "duration-220 ease-(--pn-ease-out) data-closed:animate-out data-closed:duration-150 data-closed:ease-(--pn-ease-in) data-open:animate-in max-shell:data-closed:slide-out-to-bottom max-shell:data-open:slide-in-from-bottom",
              "shell:top-13 shell:left-19 shell:max-h-[calc(100%-76px)] shell:w-70 shell:rounded-(--pn-r-5) shell:shadow-(--pn-shadow-float) shell:duration-160 shell:data-closed:duration-120 shell:data-closed:fade-out-0 shell:data-open:fade-in-0"
            )}
          >
            {shown === "menu" ? (
              <MenuView
                key={String(view === null)}
                match={match}
                pending={pending}
                onClose={() => onViewChange(null)}
                onEditFavorites={onEditFavorites}
              />
            ) : shown === "todo" ? (
              <TodoView pending={pending} onClose={() => onViewChange(null)} />
            ) : (
              <>
                <SheetHeader title={service.title} />
                <SectionList service={service} match={match} pending={pending} onClose={() => onViewChange(null)} />
              </>
            )}
          </DialogPrimitive.Popup>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function SheetHeader({ title, onBack, children }: { title: string; onBack?: () => void; children?: ReactNode }) {
  const back = useRef<HTMLButtonElement>(null)
  // Opening an area takes away the tile that was pressed: focus moves to the way back.
  useEffect(() => back.current?.focus(), [])
  return (
    <header className="flex min-h-13 shrink-0 items-center gap-1 pt-1 pr-1.5 pl-4.5 shell:sr-only">
      {onBack ? (
        <Button
          ref={back}
          variant="ghost"
          size="icon"
          aria-label="Back to all areas"
          onClick={onBack}
          className="-ml-3 size-11 text-(--pn-fg-muted)"
        >
          <ChevronLeft aria-hidden strokeWidth={1.75} className="size-5" />
        </Button>
      ) : null}
      <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-[17px] font-semibold">
        {title}
      </DialogPrimitive.Title>
      {children}
      <DialogPrimitive.Close
        render={<Button variant="ghost" size="icon" aria-label="Close" className="size-11 text-(--pn-fg-muted)" />}
      >
        <X aria-hidden strokeWidth={1.75} className="size-5" />
      </DialogPrimitive.Close>
    </header>
  )
}

const body = "min-h-0 flex-1"
const bodyViewport = "overscroll-contain px-2 pt-1 pb-3.5 shell:p-2"

type SectionListProps = { service: Service; match: PageMatch; pending: PendingCounts; onClose: () => void }

function SectionList({ service, match, pending, onClose }: SectionListProps) {
  return (
    <CustomScrollbar
      as="nav"
      aria-label={`${service.title} sections`}
      scrollLabel={`${service.title} sections`}
      onKeyDown={onSectionListKeyDown}
      className={body}
      viewportClassName={cn(bodyViewport, "flex flex-col gap-0.5")}
    >
      <SectionItems service={service} match={match} pending={pending} variant="sheet" onNavigate={onClose} />
    </CustomScrollbar>
  )
}

const row =
  "flex min-h-12 w-full items-center gap-3 rounded-(--pn-r-4) px-2.5 text-left text-[15px] font-medium transition-[background-color] duration-120 hover:bg-(--pn-hover)"

function TodoView({ pending, onClose }: { pending: PendingCounts; onClose: () => void }) {
  return (
    <>
      <SheetHeader title="Needs your attention" />
      <CustomScrollbar scrollLabel="Needs your attention" className={body} viewportClassName={bodyViewport}>
        <Suspense fallback={<p className="px-2.5 py-3 text-(--pn-fg-muted)">Loading…</p>}>
          <TodoRows pending={pending} onClose={onClose} />
        </Suspense>
      </CustomScrollbar>
    </>
  )
}

function TodoRows({ pending, onClose }: { pending: PendingCounts; onClose: () => void }) {
  const { items, incomplete } = use(pendingList(pending))
  return (
    <>
      {items.map(({ item }) => (
        <PendingLink key={item.key} service={item.service} section={item.section} onClick={onClose} className={row}>
          <item.icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-(--pn-fg-muted)" />
          {item.label}
          <PendingCount count={pending[item.key]} />
        </PendingLink>
      ))}
      {items.length === 0 || incomplete ? (
        <p className="px-2.5 py-3 text-(--pn-fg-muted)">
          {incomplete ? "Some counts couldn't be loaded." : "Nothing needs your attention."}
        </p>
      ) : null}
    </>
  )
}

/** A link to the section where something waits. */
export function PendingLink({
  service,
  section,
  ...props
}: { service: ServiceId; section: string } & Omit<ComponentProps<"a">, "href">) {
  const target = serviceById(service)
  const to = target.sections.find((candidate) => candidate.id === section)?.path ?? target.path
  return <Link to={to} {...props} />
}

type MenuViewProps = {
  match: PageMatch
  pending: PendingCounts
  onClose: () => void
  onEditFavorites: () => void
}

/**
 * Every area as a tile, or the favorites as a list: the star in the header switches between them. An area with a single
 * section opens it; the others show their sections in place.
 */
function MenuView({ match, pending, onClose, onEditFavorites }: MenuViewProps) {
  const { sidebar: showFavorites } = useFavorites()
  const { favorites } = useFavoritePages()
  const areas = useVisibleServices().filter(isRailService)
  const [openId, setOpenId] = useState<ServiceId | null>(null)
  const { theme, toggleTheme } = useTheme()
  const open = areas.find((service) => service.id === openId)
  const current = sectionFor(match) ? serviceFor(match).id : null

  if (open && !showFavorites) {
    return (
      <>
        <SheetHeader key={open.id} title={open.title} onBack={() => setOpenId(null)} />
        <SectionList service={open} match={match} pending={pending} onClose={onClose} />
      </>
    )
  }

  const tile = (service: Service) =>
    cn(
      "relative flex h-21.5 min-w-0 flex-col items-center justify-center gap-2 rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) px-1 text-[13px] leading-4 font-medium text-(--pn-fg) transition-[border-color,background-color] duration-120 hover:border-(--pn-hover-line)",
      service.id === current && "border-transparent bg-(--pn-accent-soft) text-(--pn-accent)"
    )
  const content = (service: Service) => (
    <>
      <ServiceGlyph service={service} className="size-6" />
      <span className="max-w-full truncate">{service.short ?? service.title}</span>
      <PendingCount
        count={servicePending(service.id, pending)}
        className={cn("absolute top-1.5 right-1.5", service.id === current && "bg-(--pn-surface)")}
      />
    </>
  )

  return (
    <>
      <SheetHeader title={showFavorites ? "Favorites" : "Menu"}>
        {showFavorites && favorites && favorites.length > 0 ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Edit favorites"
            onClick={onEditFavorites}
            className="size-11 text-(--pn-fg-muted)"
          >
            <Pencil aria-hidden strokeWidth={1.75} className="size-5" />
          </Button>
        ) : null}
        <FavoritesToggle className="size-11" />
      </SheetHeader>
      {showFavorites ? (
        <CustomScrollbar
          as="nav"
          aria-label="Favorites"
          scrollLabel="Favorites"
          onKeyDown={onSectionListKeyDown}
          className={body}
          viewportClassName={cn(bodyViewport, "flex flex-col gap-0.5")}
        >
          <FavoritesSheet match={match} pending={pending} onNavigate={onClose} onEdit={onEditFavorites} />
        </CustomScrollbar>
      ) : (
        <CustomScrollbar
          as="nav"
          aria-label="Areas"
          scrollLabel="Areas"
          className={body}
          viewportClassName="px-3 pt-1 pb-3"
        >
          <div className="grid grid-cols-3 gap-2">
            {areas.map((service) => {
              const [only] = service.sections
              return service.sections.length === 1 && only ? (
                <Link
                  key={service.id}
                  to={only.path}
                  activeOptions={{ exact: true }}
                  onClick={onClose}
                  className={tile(service)}
                >
                  {content(service)}
                </Link>
              ) : (
                <button key={service.id} type="button" onClick={() => setOpenId(service.id)} className={tile(service)}>
                  {content(service)}
                </button>
              )
            })}
          </div>
        </CustomScrollbar>
      )}
      <footer className="shrink-0 border-t border-(--pn-line) p-3">
        <Button
          variant="outline"
          data-theme-toggle=""
          onClick={toggleTheme}
          className="h-11 w-full gap-2 border-(--pn-line-strong) bg-(--pn-surface) text-[14px]"
        >
          {theme === "dark" ? <Sun aria-hidden className="size-4.5" /> : <Moon aria-hidden className="size-4.5" />}
          {themeToggleLabel(theme)}
        </Button>
      </footer>
    </>
  )
}
