import { Outlet } from "@tanstack/react-router"
import { AnimatePresence, PresenceContext, usePresence, useReducedMotion } from "motion/react"
import {
  type ReactNode,
  type Ref,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { TOOLTIP_DELAY } from "@/components/primitives/hint"
import { TooltipProvider } from "@/components/ui/tooltip"
import { FavoritesToggle } from "@/features/favorites/favorite-buttons"
import { favoriteOf } from "@/features/favorites/favorites"
import { FavoritesDialog } from "@/features/favorites/favorites-dialog"
import { FavoritesSidebar } from "@/features/favorites/favorites-nav"
import { useFavorites } from "@/features/favorites/favorites-provider"
import { SearchHost } from "@/features/search/search-host"
import type { DashboardUser } from "@/lib/auth"

import type { ShellUser } from "./account-avatar"
import { BottomBar } from "./bottom-bar"
import {
  type DashboardPath,
  isDeepPage,
  matchPath,
  type PendingCounts,
  type Service,
  type ServiceId,
  sectionFor,
  serviceById,
  serviceFor,
  services,
} from "./nav"
import { NavSheet, type NavSheetView } from "./nav-sheet"
import { sectionPickerVisible, type ShellFrame, ShellFrameContext, useRenderedPathname } from "./page-bar"
import { Panel } from "./panel"
import { Rail } from "./rail"
import { TopBar } from "./top-bar"
import { useHome, useVisibleServices } from "./use-can"
import { useKeyboardShortcuts } from "./use-keyboard-shortcuts"
import { SignOutProvider, useSignOut } from "./use-sign-out"

/** Where the panel joins the layout (`desk:` in Tailwind). */
const PANEL_QUERY = "(min-width: 1100px)"

/**
 * The panel slides in from under the rail when a service page follows Overview/Account and back out the other way;
 * the content column follows with the same transform, so its edge stays locked to the panel's. Pages without a
 * panel give its space back, so their content centers between the rail and the window's edge. Exits run faster than
 * enters. Both slides are `Element.animate` calls made in the commit that mounts the next page: the browser holds their
 * first frame until that page is painted, then runs them together off the main thread. Motion's own animations count
 * from the commit instead, so a page that is slow to paint (Associazioni) ate the start of the slide, which froze and
 * then jumped.
 *
 * The favorites sidebar is as wide as rail and panel together: it trades places with them at once, and only where there
 * was no panel does the column move, uncovering the sidebar or sliding back over it.
 */
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)"
const panelEnter: KeyframeAnimationOptions = { duration: 220, easing: EASE }
const panelExit: KeyframeAnimationOptions = { duration: 180, easing: EASE }
/** The panel's width (`w-60`): how far the column moves. */
const PANEL_WIDTH = 240

/** How far the element is drawn from its place, mid-slide too. */
function drawnOffset(element: HTMLElement) {
  return new DOMMatrixReadOnly(getComputedStyle(element).transform).m41
}

function slide(
  running: RefObject<Animation | null>,
  element: HTMLElement,
  from: number,
  to: number,
  options: KeyframeAnimationOptions
) {
  running.current?.cancel()
  const animation = element.animate(
    { transform: [`translateX(${from}px)`, `translateX(${to}px)`] },
    // A leaving panel stays out until it unmounts.
    { ...options, fill: to === 0 ? "none" : "forwards" }
  )
  running.current = animation
  return animation
}

/** The panel's slide, inside `AnimatePresence`: none on first paint, and unmounts once it is out. */
function SlidingPanel({
  ref,
  animated,
  children,
}: {
  /** `popLayout`'s own ref: it takes the outer element out of the flow, the inner one slides. */
  ref?: Ref<HTMLDivElement>
  animated: boolean
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [isPresent, safeToRemove] = usePresence()
  const shown = useRef(use(PresenceContext)?.initial === false)
  const running = useRef<Animation | null>(null)

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel || shown.current === isPresent) return
    shown.current = isPresent
    if (!animated) {
      running.current?.cancel()
      return
    }
    if (isPresent) {
      // Back before it had left: from where it is drawn.
      slide(running, panel, running.current ? drawnOffset(panel) : -PANEL_WIDTH, 0, panelEnter)
    } else {
      slide(running, panel, drawnOffset(panel), -PANEL_WIDTH, panelExit).onfinish = () => safeToRemove?.()
    }
  }, [animated, isPresent, safeToRemove])

  // After the layout effects, where `AnimatePresence` records which children are left.
  useEffect(() => {
    if (!animated && !isPresent) safeToRemove?.()
  }, [animated, isPresent, safeToRemove])

  return (
    <div ref={ref} className="h-full shrink-0">
      <div ref={panelRef} className="flex h-full">
        {children}
      </div>
    </div>
  )
}

function subscribePanel(onChange: () => void) {
  const query = window.matchMedia(PANEL_QUERY)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** True where the panel is in the layout. */
function usePanelInLayout() {
  return useSyncExternalStore(
    subscribePanel,
    () => window.matchMedia(PANEL_QUERY).matches,
    () => true
  )
}

const sectionMemoryKey = (id: ServiceId) => `polinetwork-last-section:${id}`

/**
 * The last section visited per service this session, so the rail returns to it. Read after hydration: the
 * server renders every service's first section.
 */
function useRememberedSections(service: Service, sectionPath: DashboardPath | undefined) {
  const [remembered, setRemembered] = useState<ReadonlyMap<ServiceId, string>>(new Map())

  useEffect(() => {
    if (sectionPath) window.sessionStorage.setItem(sectionMemoryKey(service.id), sectionPath)
    const next = new Map<ServiceId, string>()
    for (const candidate of services) {
      const path = window.sessionStorage.getItem(sectionMemoryKey(candidate.id))
      if (path !== null) next.set(candidate.id, path)
    }
    setRemembered(next)
  }, [service.id, sectionPath])

  return useCallback(
    (target: Service) =>
      target.sections.find((section) => section.path === remembered.get(target.id))?.path ?? target.path,
    [remembered]
  )
}

function toShellUser(user: DashboardUser): ShellUser {
  return { name: user.name, email: user.email, image: user.picture }
}

export type DashboardShellProps = {
  /** The signed-in user `/dashboard` loaded: ID-token claims. */
  user: DashboardUser
  /** What waits for the user, streaming in. */
  pending: PendingCounts
}

/**
 * The dashboard frame: a top bar over the scrolling page at every width, with rail and panel beside them from 1100px, the
 * rail alone from 760px, and the bottom bar under them on phones. Below 1100px `NavSheet` holds the sections. Pages
 * render their header through `PageBar` and their body inside `PageContent`; both scroll.
 */
export function DashboardShell({ user, pending }: DashboardShellProps) {
  return (
    <SignOutProvider>
      <DashboardFrame user={user} pending={pending} />
    </SignOutProvider>
  )
}

function DashboardFrame({ user: dashboardUser, pending }: DashboardShellProps) {
  const pathname = useRenderedPathname()
  const match = matchPath(pathname)
  const rawService = serviceFor(match)
  const visibleServices = useVisibleServices()
  const service = visibleServices.find((candidate) => candidate.id === rawService.id) ?? rawService
  const section = sectionFor(match)
  const hasPanel = sectionPickerVisible(service)
  const { sidebar: favorites } = useFavorites()
  const [editingFavorites, setEditingFavorites] = useState(false)
  /** The column makes room for the panel, or for the part of the favorites that is wider than the rail. */
  const wideSidebar = favorites || hasPanel
  const panelInLayout = usePanelInLayout()
  const serviceHref = useRememberedSections(service, section?.path)

  const home = useHome()
  const atHome = pathname.replace(/\/$/, "") === home.path
  const favoritePage = useMemo(
    () =>
      section && section.path !== home.path && !isDeepPage(matchPath(pathname)) ? favoriteOf(service, section) : null,
    [section, home.path, pathname, service]
  )
  const account = visibleServices.find((candidate) => candidate.id === "account") ?? serviceById("account")

  const user = toShellUser(dashboardUser)
  const { signOut } = useSignOut()
  const onSignOut = useCallback(() => signOut(), [signOut])

  const [searchOpen, setSearchOpen] = useState(false)
  const [main, setMain] = useState<HTMLElement | null>(null)

  const [sheet, setSheet] = useState<NavSheetView | null>(null)
  const toggleSheet = useCallback((view: NavSheetView) => setSheet((open) => (open === view ? null : view)), [])
  // A page opened from the sheet, the bottom bar, the search or the browser's back button closes both.
  const [sheetPathname, setSheetPathname] = useState(pathname)
  if (sheetPathname !== pathname) {
    setSheetPathname(pathname)
    setSheet(null)
    setSearchOpen(false)
  }

  const toggleSearch = useCallback(() => setSearchOpen((open) => !open), [])
  const openSearch = useCallback(() => {
    setSheet(null)
    setSearchOpen(true)
  }, [])
  useKeyboardShortcuts(toggleSearch)
  const editFavorites = useCallback(() => {
    setSheet(null)
    setEditingFavorites(true)
  }, [])

  const slides = !useReducedMotion() && panelInLayout

  // The column is laid out at its new place already: start it where it was drawn (mid-slide too) and slide home.
  const columnRef = useRef<HTMLDivElement>(null)
  const columnSlide = useRef<Animation | null>(null)
  const columnMadeRoom = useRef(wideSidebar)
  useLayoutEffect(() => {
    const column = columnRef.current
    if (!column || columnMadeRoom.current === wideSidebar) return
    columnMadeRoom.current = wideSidebar
    if (!slides) {
      columnSlide.current?.cancel()
      return
    }
    const from = drawnOffset(column) + (wideSidebar ? -PANEL_WIDTH : PANEL_WIDTH)
    slide(columnSlide, column, from, 0, wideSidebar ? panelEnter : panelExit)
  }, [wideSidebar, slides])

  const frame = useMemo(
    (): ShellFrame => ({ main, setMain, service, section, favoritePage, serviceHref, openSearch }),
    [main, service, section, favoritePage, serviceHref, openSearch]
  )

  return (
    <ShellFrameContext.Provider value={frame}>
      <TooltipProvider delay={TOOLTIP_DELAY} closeDelay={0} timeout={300}>
        <div className="relative flex h-dvh overflow-hidden bg-(--pn-bg) text-[14px] leading-5 text-(--pn-fg)">
          {/* One button over both sidebars, so it stays put and keeps the focus while they trade places. */}
          <FavoritesToggle
            side="right"
            className="absolute top-16 left-[11.5px] z-20 max-shell:hidden desk:top-2.5 desk:left-9.25 desk:size-9"
          />
          <AnimatePresence initial={false}>
            {favorites ? (
              <FavoritesSidebar
                key="favorites"
                match={match}
                pending={pending}
                atHome={atHome}
                onEdit={editFavorites}
                leave={slides && !hasPanel ? panelExit : null}
              />
            ) : null}
          </AnimatePresence>
          {favorites ? null : (
            <Rail
              activeService={service}
              home={home}
              atHome={atHome}
              serviceHref={serviceHref}
              pending={pending}
              className="relative z-10 max-shell:hidden"
            />
          )}
          {/* No entrance on first paint, nor when the panel comes back from the favorites (`key`); `popLayout` lifts the
              leaving panel out of the flow at once. The leaving panel keeps the props it last rendered with. */}
          <div className="relative shrink-0 max-desk:hidden">
            <AnimatePresence key={favorites ? "favorites" : "areas"} initial={false} mode="popLayout">
              {hasPanel && !favorites ? (
                <SlidingPanel key="panel" animated={slides}>
                  <Panel service={service} match={match} pending={pending} />
                </SlidingPanel>
              ) : null}
            </AnimatePresence>
          </div>

          <div ref={columnRef} className="@container/column relative flex min-w-0 flex-1 flex-col bg-(--pn-bg)">
            <TopBar
              service={service}
              section={section}
              favoritePage={favoritePage}
              user={user}
              accountPath={serviceHref(account)}
              atHome={atHome}
              pending={pending}
              pickerOpen={sheet === "sections"}
              onOpenPicker={() => toggleSheet("sections")}
              onOpenSearch={openSearch}
            />
            {/* One scroll container per page: keyed so each page starts at the top, and back/forward restore it. */}
            <CustomScrollbar
              key={pathname}
              scrollRef={setMain}
              scrollLabel="Page content"
              data-scroll-restoration-id={`dashboard-main:${pathname}`}
              className="min-h-0 flex-1"
              viewportClassName="overscroll-contain"
            >
              <main className="flex min-h-full flex-col">
                <Outlet />
              </main>
            </CustomScrollbar>
            <BottomBar
              home={home}
              atHome={atHome}
              sheet={sheet}
              onSheet={toggleSheet}
              onOpenSearch={openSearch}
              pending={pending}
              className="shell:hidden"
            />
          </div>

          <NavSheet
            view={sheet}
            onViewChange={setSheet}
            service={service}
            match={match}
            pending={pending}
            onEditFavorites={editFavorites}
          />
          <FavoritesDialog open={editingFavorites} onOpenChange={setEditingFavorites} />

          <SearchHost open={searchOpen} onOpenChange={setSearchOpen} onSignOut={onSignOut} pending={pending} />
        </div>
      </TooltipProvider>
    </ShellFrameContext.Provider>
  )
}
