import { Link } from "@tanstack/react-router"
import { ChevronDown, Moon, Search, Sun } from "lucide-react"

import logoUrl from "@/assets/logo.png"
import { Hint } from "@/components/primitives/hint"
import { Sensitive } from "@/components/primitives/sensitive"
import { useModifierKey } from "@/components/primitives/use-modifier-key"
import { Button } from "@/components/ui/button"
import { PageStar } from "@/features/favorites/favorite-buttons"
import type { Favorite } from "@/features/favorites/favorites"
import { cn } from "@/lib/utils"

import { AccountAvatar, type ShellUser } from "./account-avatar"
import type { DashboardPath, PendingCounts, Section, Service } from "./nav"
import { columnClass, gutter, sectionPickerVisible, starInTopBar, widthClass } from "./page-bar"
import { PageWidthToggle } from "./page-width"
import { ServiceDot } from "./pending"
import { PrivacyToggle } from "./privacy-toggle"
import { themeToggleLabel, useTheme } from "./theme"

const control =
  "size-10 shrink-0 text-(--pn-fg-muted) hover:text-(--pn-fg) active:not-aria-[haspopup]:translate-y-0 max-shell:size-11"

const hiddenStar = { desk: "desk:hidden", shell: "shell:hidden" }

export type TopBarProps = {
  service: Service
  section: Section | null
  favoritePage: Favorite | null
  user: ShellUser
  accountPath: DashboardPath
  /** The user's own home is open: Home marks it, so the avatar doesn't. */
  atHome: boolean
  pending: PendingCounts
  pickerOpen: boolean
  onOpenPicker: () => void
  onOpenSearch: () => void
}

/**
 * The 56px bar over the page, on every screen: where you are on the left (below 1100px, where no panel says it), search
 * from 760px, then the switches and the account. It shares its edges with the page below.
 */
export function TopBar({
  service,
  section,
  favoritePage,
  user,
  accountPath,
  atHome,
  pending,
  pickerOpen,
  onOpenPicker,
  onOpenSearch,
}: TopBarProps) {
  const { theme, toggleTheme } = useTheme()
  const modifierKey = useModifierKey()
  const overview = service.id === "overview"

  return (
    <header className={cn("h-14 shrink-0 border-b border-(--pn-line) bg-(--pn-nav) max-shell:pr-2", gutter)}>
      <div
        className={cn(
          columnClass,
          widthClass[overview ? "overview" : "wide"],
          "flex h-full items-center gap-1 in-data-page-width-moving:pointer-events-none"
        )}
      >
        {section && sectionPickerVisible(service) ? (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={pickerOpen}
            onClick={onOpenPicker}
            className="-ml-2.5 flex h-11 min-w-0 items-center gap-2 rounded-(--pn-r-3) px-2.5 text-left transition-[background-color] duration-120 hover:bg-(--pn-hover) aria-expanded:bg-(--pn-hover) desk:hidden"
          >
            <span className="min-w-0">
              <span className="block truncate text-xs leading-3.75 text-(--pn-fg-muted)">{service.title}</span>
              <span className="block truncate text-[16px] leading-4.75 font-semibold text-(--pn-fg)">
                {section.title}
              </span>
            </span>
            <span className="relative shrink-0 text-(--pn-fg-muted)">
              <ChevronDown aria-hidden strokeWidth={1.75} className="size-4.5" />
              <ServiceDot service={service} pending={pending} className="absolute -top-1 -right-1" />
            </span>
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-2.5 text-[17px] font-semibold text-(--pn-fg) shell:hidden">
            {overview ? <img src={logoUrl} alt="" width={28} height={28} className="size-7 rounded-full" /> : null}
            <span className="truncate">{overview ? "PoliNetwork" : service.title}</span>
          </span>
        )}
        <PageStar page={favoritePage} className={cn("size-10 max-shell:size-11", hiddenStar[starInTopBar(service)])} />

        <button
          type="button"
          onClick={onOpenSearch}
          aria-haspopup="dialog"
          className="flex h-10 max-w-110 min-w-0 flex-1 items-center gap-2.5 rounded-(--pn-r-3) border border-(--pn-line-strong) bg-(--pn-surface) px-3 text-left text-(--pn-fg-muted) transition-[border-color] duration-120 hover:border-(--pn-hover-line) max-desk:not-first:ml-3 max-shell:hidden"
        >
          <Search aria-hidden strokeWidth={1.75} className="size-4.5 shrink-0" />
          <span className="flex-1 truncate">Search</span>
          <kbd
            aria-hidden
            className="rounded-[5px] border border-(--pn-line-strong) bg-(--pn-surface-raised) px-1.5 font-mono text-[11px] leading-4 pointer-coarse:hidden"
          >
            {modifierKey === "⌘" ? "⌘K" : "Ctrl K"}
          </kbd>
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-1 pl-2 max-shell:gap-0">
          <PageWidthToggle wide={overview} className={control} />
          <PrivacyToggle className={control} />
          <Hint label={themeToggleLabel(theme)}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={themeToggleLabel(theme)}
              data-theme-toggle=""
              onClick={toggleTheme}
              className={cn(control, "max-shell:hidden")}
            >
              {/* Both icons render and the theme class picks one, so the server-rendered icon is right before hydration. */}
              <Sun aria-hidden strokeWidth={1.75} className="hidden size-5 dark:block" />
              <Moon aria-hidden strokeWidth={1.75} className="size-5 dark:hidden" />
            </Button>
          </Hint>
          <Hint label={<Sensitive>{user.name || user.email}</Sensitive>}>
            <Link
              to={accountPath}
              aria-label="Account"
              aria-current={service.id === "account" && !atHome ? "page" : undefined}
              className="grid size-10 shrink-0 place-items-center rounded-full max-shell:size-11 shell:-mr-1.25 aria-[current=page]:[&>span]:shadow-[0_0_0_2px_var(--pn-nav),0_0_0_4px_var(--pn-accent-solid)]"
            >
              <AccountAvatar user={user} className="size-7.5" />
            </Link>
          </Hint>
        </div>
      </div>
    </header>
  )
}
