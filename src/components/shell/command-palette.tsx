import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { useNavigate } from "@tanstack/react-router"
import { Command } from "cmdk"
import { LogOut, type LucideIcon, Moon, Search, Sun, UserRound } from "lucide-react"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"

import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { Sensitive } from "@/components/primitives/sensitive"
import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog"
import { suppressNextFocusTooltip } from "@/components/ui/tooltip"

import { GithubIcon, REPOSITORY_URL } from "./github-icon"
import { ServiceGlyph } from "./service-glyph"
import { useTheme } from "./theme"
import { useVisibleServices } from "./use-can"

type PaletteEntry = {
  id: string
  /** What the query is matched against, and the row's text unless it has its own. */
  label: string
  text?: ReactNode
  glyph: ReactNode
  run: () => void
}
type PaletteGroup = { heading: string; entries: PaletteEntry[] }

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
}

function matches(haystack: string, query: string) {
  return query === "" || normalize(haystack).includes(query)
}

const glyphClass = "size-4 shrink-0 text-(--pn-fg-muted)"

function actionGlyph(Icon: LucideIcon) {
  return <Icon aria-hidden className={glyphClass} />
}

export type CommandPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSignOut: () => void
}

/**
 * ⌘K palette: every section, "Find “…” in {section}" for the sections that take `?q=`, and the shell actions. No
 * animation.
 */
export function CommandPalette({ open, onOpenChange, onSignOut }: CommandPaletteProps) {
  const [query, setQuery] = useState("")
  // Set when an entry runs, so closing does not hand focus back to the trigger (see `finalFocus`).
  const ranEntry = useRef(false)
  // The last element focused outside the palette: where a dismissal returns focus.
  const returnTarget = useRef<HTMLElement | null>(null)

  useEffect(() => {
    function remember(event: FocusEvent) {
      if (event.target instanceof HTMLElement && !event.target.closest("[data-command-palette]")) {
        returnTarget.current = event.target
      }
    }
    document.addEventListener("focusin", remember)
    return () => document.removeEventListener("focusin", remember)
  }, [])
  const panelServices = useVisibleServices().filter((service) => service.sections.length > 0)
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()

  const normalizedQuery = normalize(query)

  function setOpen(next: boolean) {
    if (!next) setQuery("")
    onOpenChange(next)
  }

  const groups = useMemo((): PaletteGroup[] => {
    const sections: PaletteEntry[] = panelServices.flatMap((service) =>
      service.sections.map((section) => ({
        id: `section:${service.id}:${section.id}`,
        label: `${service.title} › ${section.title}`,
        glyph: <ServiceGlyph service={service} className={glyphClass} />,
        run: () => void navigate({ to: section.path }),
      }))
    )

    const actions: PaletteEntry[] = [
      {
        id: "action:theme",
        label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        glyph: actionGlyph(theme === "dark" ? Sun : Moon),
        run: toggleTheme,
      },
      {
        id: "action:account",
        label: "Open account",
        glyph: actionGlyph(UserRound),
        run: () => void navigate({ to: "/dashboard/account" }),
      },
      {
        id: "action:github",
        label: "Open the GitHub repository",
        glyph: <GithubIcon aria-hidden className={glyphClass} />,
        run: () => void window.open(REPOSITORY_URL, "_blank", "noopener"),
      },
      { id: "action:sign-out", label: "Sign out", glyph: actionGlyph(LogOut), run: onSignOut },
    ]

    // With a query, each section that reads `?q=` offers to open its list searched for it.
    const trimmed = query.trim()
    const finds: PaletteEntry[] = trimmed
      ? panelServices.flatMap((service) =>
          service.sections
            .filter((section) => section.queryable)
            .map((section) => ({
              id: `find:${service.id}:${section.id}`,
              label: trimmed,
              text: (
                <>
                  Find “<Sensitive>{trimmed}</Sensitive>” in {service.title} › {section.title}
                </>
              ),
              glyph: actionGlyph(Search),
              run: () => void navigate({ href: `${section.path}?q=${encodeURIComponent(trimmed)}` }),
            }))
        )
      : []

    return [
      { heading: "Sections", entries: sections.filter((entry) => matches(entry.label, normalizedQuery)) },
      { heading: "Search", entries: finds },
      { heading: "Actions", entries: actions.filter((entry) => matches(entry.label, normalizedQuery)) },
    ].filter((group) => group.entries.length > 0)
  }, [query, normalizedQuery, navigate, theme, toggleTheme, onSignOut])

  const namesPage = groups.some((group) => group.heading !== "Search")

  function run(entry: PaletteEntry) {
    ranEntry.current = true
    setOpen(false)
    entry.run()
  }

  /**
   * Dismissing (Esc, outside press) returns focus to where it was, without opening that element's tooltip (the
   * Search button would otherwise announce "Search ⌘K" again). After an entry ran, the user has moved on (a new page,
   * a new theme), so focus is left alone rather than lighting up the trigger on the next page.
   */
  function finalFocus() {
    const ran = ranEntry.current
    ranEntry.current = false
    if (ran) return false
    const target = returnTarget.current
    if (!target?.isConnected) return true
    suppressNextFocusTooltip(target)
    return target
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogPortal>
        <DialogOverlay className="duration-0 data-closed:animate-none data-open:animate-none" />
        <DialogPrimitive.Popup
          data-command-palette=""
          finalFocus={finalFocus}
          className="fixed top-[15vh] left-1/2 z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-(--pn-r-5) bg-(--pn-surface-raised) text-(--pn-fg) shadow-(--pn-shadow-modal) outline-none"
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <Command shouldFilter={false} loop label="Command palette">
            <div className="flex h-12 items-center gap-2.5 border-b border-(--pn-line) px-4">
              <Search aria-hidden className="size-4 shrink-0 text-(--pn-fg-muted)" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Find a page, a user or a group…"
                // Privacy mode shows a typed name as dots, but not the name of a page.
                data-privacy-visible={namesPage ? "" : undefined}
                data-focus-ring="none"
                className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-(--pn-fg) outline-none placeholder:text-(--pn-fg-subtle)"
              />
            </div>
            <CustomScrollbar
              scrollLabel="Command suggestions"
              className="max-h-[min(440px,calc(85vh-48px))]"
              viewportClassName="max-h-[min(440px,calc(85vh-48px))] scroll-py-2 overscroll-contain p-2"
            >
              <Command.List className="outline-none">
                <Command.Empty className="p-8 text-center text-[13px] text-(--pn-fg-muted)">
                  Nothing matches “<Sensitive>{query}</Sensitive>”.
                </Command.Empty>
                {groups.map((group) => (
                  <Command.Group
                    key={group.heading}
                    heading={group.heading}
                    className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-(--pn-fg-muted)"
                  >
                    {group.entries.map((entry) => (
                      <Command.Item
                        key={entry.id}
                        value={entry.id}
                        onSelect={() => run(entry)}
                        className="flex h-10 cursor-default items-center gap-3 rounded-(--pn-r-2) px-2 text-[14px] select-none data-[selected=true]:bg-(--pn-muted)"
                      >
                        {entry.glyph}
                        <span className="min-w-0 flex-1 truncate">{entry.text ?? entry.label}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
              </Command.List>
            </CustomScrollbar>
          </Command>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}
