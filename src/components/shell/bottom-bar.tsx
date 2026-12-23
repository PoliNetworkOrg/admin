import { Link } from "@tanstack/react-router"
import { House, ListChecks, type LucideIcon, Menu, Search } from "lucide-react"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

import type { PendingCounts } from "./nav"
import type { NavSheetView } from "./nav-sheet"
import { PendingTotal } from "./pending"
import type { Home } from "./use-can"

function tabClass(active: boolean) {
  return cn(
    "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs leading-3.75 font-medium text-(--pn-fg-muted) outline-offset-[-3px] transition-[color] duration-120 select-none",
    active &&
      "text-(--pn-accent) before:absolute before:inset-x-[30%] before:top-0 before:h-[3px] before:rounded-b-[3px] before:bg-(--pn-accent-solid)"
  )
}

function TabBody({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children?: ReactNode }) {
  return (
    <>
      <span className="relative">
        <Icon aria-hidden strokeWidth={1.75} className="size-5.5" />
      </span>
      <span>{label}</span>
      {children}
    </>
  )
}

export type BottomBarProps = {
  home: Home
  atHome: boolean
  sheet: NavSheetView | null
  onSheet: (view: NavSheetView) => void
  onOpenPalette: () => void
  pending: PendingCounts
  className?: string
}

/**
 * The phone's bar: Home, what waits, search and every area. It holds no area of its own, so it stays the same however
 * many there are; Menu is marked while the page is in one.
 */
export function BottomBar({ home, atHome, sheet, onSheet, onOpenPalette, pending, className }: BottomBarProps) {
  return (
    <nav
      aria-label="Main"
      data-bottom-bar=""
      className={cn(
        "flex h-[calc(64px+env(safe-area-inset-bottom))] shrink-0 items-stretch border-t border-(--pn-line) bg-(--pn-nav) pb-[env(safe-area-inset-bottom)]",
        className
      )}
    >
      <Link
        to={home.path}
        activeOptions={{ exact: true }}
        aria-current={atHome ? "page" : undefined}
        className={tabClass(atHome && sheet === null)}
      >
        <TabBody icon={House} label="Home" />
      </Link>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={sheet === "todo"}
        onClick={() => onSheet("todo")}
        className={tabClass(sheet === "todo")}
      >
        <TabBody icon={ListChecks} label="To do">
          <span className="absolute top-2.5 left-1/2">
            <PendingTotal pending={pending} />
          </span>
        </TabBody>
      </button>
      <button type="button" aria-haspopup="dialog" onClick={onOpenPalette} className={tabClass(false)}>
        <TabBody icon={Search} label="Search" />
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={sheet === "menu"}
        onClick={() => onSheet("menu")}
        className={tabClass(sheet === "menu" || (sheet === null && !atHome))}
      >
        <TabBody icon={Menu} label="Menu" />
      </button>
    </nav>
  )
}
