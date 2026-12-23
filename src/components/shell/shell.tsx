import { Outlet } from "@tanstack/react-router"
import { animate, AnimatePresence, motion, type Transition, useReducedMotion } from "motion/react"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"

import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { TOOLTIP_DELAY } from "@/components/primitives/hint"
import { TooltipProvider } from "@/components/ui/tooltip"
import { SearchHost } from "@/features/search/search-host"
import type { DashboardUser } from "@/lib/auth"

import type { ShellUser } from "./account-avatar"
import { BottomBar } from "./bottom-bar"
import {
  type DashboardPath,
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
 * enters. Both slides animate `transform` strings, which Motion hands to WAAPI: they start in the commit that
 * mounts the next page and keep running off the main thread while it renders (an `x` or `layout` animation is
 * driven per frame from JS and stalls behind that commit).
 */
const panelEnter: Transition = { duration: 0.22, ease: [0.32, 0.72, 0, 1] }
const panelExit: Transition = { duration: 0.18, ease: [0.32, 0.72, 0, 1] }
/** The panel's width (`w-60`): how far the column moves. */
const PANEL_WIDTH = 240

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
  const panelInLayout = usePanelInLayout()
  const serviceHref = useRememberedSections(service, section?.path)

  const home = useHome()
  const atHome = pathname.replace(/\/$/, "") === home.path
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

  const reduceMotion = useReducedMotion()

  // The column is laid out at its new place already: start it where it was drawn (mid-slide too) and slide home.
  // The start is set inline first so the commit's paint never shows it at the end.
  const columnRef = useRef<HTMLDivElement>(null)
  const columnHadPanel = useRef(hasPanel)
  useLayoutEffect(() => {
    const column = columnRef.current
    if (!column || columnHadPanel.current === hasPanel) return
    columnHadPanel.current = hasPanel
    if (reduceMotion || !panelInLayout) return
    const offset = new DOMMatrixReadOnly(getComputedStyle(column).transform).m41
    const from = `translateX(${offset + (hasPanel ? -PANEL_WIDTH : PANEL_WIDTH)}px)`
    column.style.transform = from
    animate(
      column,
      { transform: [from, "translateX(0px)"], transitionEnd: { transform: "none" } },
      hasPanel ? panelEnter : panelExit
    )
  }, [hasPanel, panelInLayout, reduceMotion])

  const frame = useMemo(
    (): ShellFrame => ({ main, setMain, service, section, serviceHref, openSearch }),
    [main, service, section, serviceHref, openSearch]
  )

  return (
    <ShellFrameContext.Provider value={frame}>
      <TooltipProvider delay={TOOLTIP_DELAY} closeDelay={0} timeout={300}>
        <div className="relative flex h-dvh overflow-hidden bg-(--pn-bg) text-[14px] leading-5 text-(--pn-fg)">
          <Rail
            activeService={service}
            home={home}
            atHome={atHome}
            serviceHref={serviceHref}
            pending={pending}
            className="relative z-10 max-shell:hidden"
          />
          {/* No entrance on first paint; `popLayout` lifts the leaving panel out of the flow at once. The leaving panel
              keeps the props it last rendered with, so `exit` names its own transition. */}
          <div className="relative shrink-0 max-desk:hidden">
            <AnimatePresence initial={false} mode="popLayout">
              {hasPanel ? (
                <motion.div
                  key="panel"
                  initial={reduceMotion ? false : { transform: "translateX(-100%)" }}
                  animate={{
                    transform: "translateX(0%)",
                    transitionEnd: { transform: "none" },
                    transition: reduceMotion ? { duration: 0 } : panelEnter,
                  }}
                  exit={{ transform: "translateX(-100%)", transition: reduceMotion ? { duration: 0 } : panelExit }}
                  className="flex h-full shrink-0"
                >
                  <Panel service={service} match={match} pending={pending} />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <div ref={columnRef} className="@container/column relative flex min-w-0 flex-1 flex-col">
            <TopBar
              service={service}
              section={section}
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

          <NavSheet view={sheet} onViewChange={setSheet} service={service} match={match} pending={pending} />

          <SearchHost open={searchOpen} onOpenChange={setSearchOpen} onSignOut={onSignOut} pending={pending} />
        </div>
      </TooltipProvider>
    </ShellFrameContext.Provider>
  )
}
