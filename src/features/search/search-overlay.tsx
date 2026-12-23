import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { useNavigate } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Search, SearchX, X } from "lucide-react"
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react"

import { EmptyState } from "@/components/primitives/empty-state"
import { IconButton } from "@/components/primitives/icon-button"
import { InlineAlert } from "@/components/primitives/inline-alert"
import { buttonMotion } from "@/components/primitives/motion"
import { Sensitive } from "@/components/primitives/sensitive"
import { Spinner } from "@/components/primitives/spinner"
import type { PendingCounts } from "@/components/shell/nav"
import { Button } from "@/components/ui/button"
import { suppressNextFocusTooltip } from "@/components/ui/tooltip"
import { pluralNoun } from "@/lib/format"
import { cn } from "@/lib/utils"

import { CategoryButtons } from "./search-categories"
import type { Entry } from "./search-engine"
import { searchKind } from "./search-kinds"
import { useSearchPages } from "./search-pages"
import { readRecent, rememberRecent } from "./search-recent"
import { LISTBOX_ID, optionId, Results } from "./search-results"
import { createSearchStore } from "./search-store"
import {
  categoryNames,
  isEntry,
  isSource,
  type Item,
  itemKey,
  type SearchView,
  useSearchView,
  useVisibleKinds,
} from "./search-view"
import { getSearchSource } from "./search.functions"

export type SearchOverlayProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSignOut: () => void
  /** `/dashboard`'s loader data: a new one means something changed, or time passed. */
  pending: PendingCounts
}

const PAGE = 8

/** The field and the results, on the overlay's own surface. */
const card = "rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)"

/**
 * The search (`⌘K`, Search in the bars): one surface over four fifths of the window, holding a field, the results and,
 * between them, the few categories to narrow them to. Every kind of record the user may read is searched in memory as
 * they type, and pressing a result opens it. No animation.
 */
export function SearchOverlay({ open, onOpenChange, onSignOut, pending }: SearchOverlayProps) {
  const load = useServerFn(getSearchSource)
  const [store] = useState(() => createSearchStore((kind) => load({ data: { kind } })))
  const kinds = useVisibleKinds()
  const pages = useSearchPages(onSignOut)
  const [recent, setRecent] = useState<readonly string[]>([])
  const view = useSearchView(store, kinds, pages.index, recent)
  const navigate = useNavigate()

  const input = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLElement | null>(null)
  /** Set when the keyboard moves the active row. */
  const follow = useRef(false)
  // Set when a result opens, so closing doesn't hand the focus back to the trigger (see `finalFocus`).
  const ran = useRef(false)
  // The last element focused outside the search: where a dismissal returns the focus.
  const returnTarget = useRef<HTMLElement | null>(null)

  // The active row by what it is, so results arriving above it don't move it; null is the first one.
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const found = activeKey === null ? 0 : view.items.findIndex((item) => itemKey(item) === activeKey)
  const activeIndex = view.items.length === 0 ? -1 : Math.max(0, found)
  const active = view.items[activeIndex]

  useEffect(() => store.expire(), [store, pending])
  useEffect(() => {
    if (!open) return
    setRecent(readRecent())
    store.refresh(kinds.filter(isSource))
  }, [open, store, kinds])

  useEffect(() => {
    function remember(event: FocusEvent) {
      if (event.target instanceof HTMLElement && !event.target.closest("[data-search-overlay]"))
        returnTarget.current = event.target
    }
    document.addEventListener("focusin", remember)
    return () => document.removeEventListener("focusin", remember)
  }, [])

  function show(next: () => void) {
    setActiveKey(null)
    next()
    if (scroller.current) scroller.current.scrollTop = 0
  }

  /** A dismissed search starts over; one that led somewhere is as it was left, to try the next result. */
  function dismiss() {
    show(view.reset)
    onOpenChange(false)
  }

  function openEntry(entry: Entry, newTab: boolean) {
    rememberRecent(entry)
    if (newTab && entry.doc.path) {
      window.open(entry.doc.path, "_blank", "noopener")
      return
    }
    ran.current = true
    onOpenChange(false)
    const page = entry.kind === "pages" ? pages.page(entry.doc.id) : undefined
    if (page) page.run()
    else void navigate({ href: entry.doc.path })
  }

  function run(item: Item, newTab: boolean) {
    if (isEntry(item)) openEntry(item, newTab)
    else controls.setCategory(item.more)
  }

  function move(step: number) {
    const count = view.items.length
    if (count === 0) return
    const next = activeIndex + step
    // One step past an end wraps; a page stops there.
    const index = Math.abs(step) === 1 ? (next + count) % count : Math.min(count - 1, Math.max(0, next))
    follow.current = true
    setActiveKey(itemKey(view.items[index]))
  }

  // The keyboard's row stays in view; the one under the pointer already is.
  useEffect(() => {
    if (!follow.current) return
    follow.current = false
    // The first row brings the heading above it back, too.
    if (activeIndex === 0 && scroller.current) scroller.current.scrollTop = 0
    else document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  function onInputKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE }[event.key]
    if (step !== undefined) {
      event.preventDefault()
      move(step)
    } else if (event.key === "Enter" && active) {
      event.preventDefault()
      run(active, event.metaKey || event.ctrlKey)
    }
  }

  /** A letter typed while a button has the focus belongs to the search. */
  function onKeyDown(event: KeyboardEvent) {
    if (event.target === input.current || event.key.length !== 1 || event.key === " ") return
    if (event.metaKey || event.ctrlKey || event.altKey) return
    input.current?.focus()
  }

  /**
   * Dismissing (Esc, the close button) returns the focus to where it was without opening that element's tooltip (the
   * Search button would otherwise announce itself again). After a result opened, the user has moved on, so the focus
   * is left alone.
   */
  function finalFocus() {
    const left = ran.current
    ran.current = false
    if (left) return false
    const target = returnTarget.current
    if (!target?.isConnected) return true
    suppressNextFocusTooltip(target)
    return target
  }

  // Whatever changes the results starts them over, from the first one.
  const controls: SearchView = { ...view, setCategory: (next) => show(() => view.setCategory(next)) }

  // Nothing typed, chosen or opened before: the field is all there is.
  const showing = view.searching || view.category !== "all" || view.items.length > 0

  // Privacy mode shows a typed name as dots, but not the name of a page.
  const namesPage = view.searching && (view.hits.get("pages")?.length ?? 0) > 0

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => (next ? onOpenChange(true) : dismiss())}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-(--pn-scrim) backdrop-blur-[6px]" />
        <DialogPrimitive.Popup
          data-search-overlay=""
          // Results take the full height whatever their number, so it doesn't jump with every letter.
          data-full={view.searching || view.category !== "all" ? "" : undefined}
          initialFocus={() => {
            // The last search is still there after opening one of its results: typing replaces it.
            input.current?.select()
            return input.current
          }}
          finalFocus={finalFocus}
          onKeyDown={onKeyDown}
          className="fixed inset-x-0 top-[8dvh] z-50 mx-auto flex max-h-[84dvh] w-[80vw] max-w-[1600px] flex-col gap-2.5 rounded-[20px] bg-(--pn-bg) p-2.5 text-[14px] leading-5 text-(--pn-fg) shadow-(--pn-shadow-modal) outline-none data-full:h-[84dvh] max-desk:w-[86vw] max-shell:top-[calc(env(safe-area-inset-top)+8px)] max-shell:w-[calc(100vw-16px)] max-shell:gap-2 max-shell:p-2"
        >
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
          <div className={cn(card, "flex h-14 shrink-0 items-center gap-3 pr-2.5 pl-4")}>
            {view.waiting && (view.searching || view.category !== "all") ? (
              <Spinner className="size-5 shrink-0 text-(--pn-fg-muted)" />
            ) : (
              <Search aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-(--pn-fg-muted)" />
            )}
            <input
              ref={input}
              value={view.text}
              onChange={(event) => {
                const { value } = event.target
                show(() => view.setText(value))
              }}
              onKeyDown={onInputKeyDown}
              role="combobox"
              aria-label="Search"
              aria-expanded={showing}
              aria-autocomplete="list"
              aria-controls={showing ? LISTBOX_ID : undefined}
              aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
              placeholder={
                view.category === "all"
                  ? "Search people, groups, reports, documents…"
                  : `Search ${pluralNoun(0, categoryNames(view.category).noun)}…`
              }
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              data-privacy-visible={namesPage ? "" : undefined}
              data-focus-ring="none"
              className="h-full min-w-0 flex-1 bg-transparent text-[18px]! text-(--pn-fg) outline-none placeholder:text-(--pn-fg-subtle)"
            />
            <IconButton label="Close" icon={X} onClick={dismiss} />
          </div>

          <CategoryButtons view={controls} kinds={kinds} />

          {showing ? (
            <section aria-label="Results" className={cn(card, "flex min-h-0 flex-1 flex-col overflow-hidden")}>
              <Problems view={view} onRetry={() => view.failed.forEach(store.reload)} />
              {view.similar && view.items.length > 0 ? (
                <p role="status" className="px-5 pt-4 text-[13px] text-(--pn-fg-muted)">
                  No exact matches. These are similar.
                </p>
              ) : null}
              <Nothing view={controls} />
              <Results
                view={view}
                pages={pages}
                activeIndex={activeIndex}
                onActive={(index) => setActiveKey(itemKey(view.items[index]))}
                onRun={run}
                scrollRef={scroller}
              />
            </section>
          ) : null}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

const listFormat = new Intl.ListFormat("en-GB", { type: "conjunction" })

function Problems({ view: { failed }, onRetry }: { view: SearchView; onRetry: () => void }) {
  if (failed.length === 0) return null
  return (
    <InlineAlert
      className="mx-4 mt-4"
      tone="warning"
      action={
        <Button variant="outline" size="sm" onClick={onRetry} className={buttonMotion}>
          Retry
        </Button>
      }
    >
      Couldn’t load {listFormat.format(failed.map((kind) => searchKind(kind).label))}.
    </InlineAlert>
  )
}

/** In place of the results there aren't: still loading, or nothing matches. */
function Nothing({ view }: { view: SearchView }) {
  const { category, items, waiting, searching, failed, hits } = view
  if (items.length > 0) return null
  const noun = category === "all" ? null : pluralNoun(0, categoryNames(category).noun)
  if (waiting)
    return (
      <p role="status" className="p-12 text-center text-[13px] text-(--pn-fg-muted)">
        Loading {noun ?? "the results"}…
      </p>
    )
  // Its own message is already above.
  if (noun && failed.length > 0) return null
  if (!searching)
    return <EmptyState icon={SearchX} title={`No ${noun} yet`} text="They show here as soon as there are some." />
  const elsewhere = noun !== null && Array.from(hits.values()).some((entries) => entries.length > 0)
  let action: ReactNode = null
  if (elsewhere)
    action = (
      <Button variant="outline" size="sm" onClick={() => view.setCategory("all")} className={buttonMotion}>
        Search everything
      </Button>
    )
  return (
    <EmptyState
      icon={SearchX}
      title={noun ? `No ${noun} match` : "Nothing matches"}
      text={
        <>
          Nothing found for “<Sensitive>{view.text.trim()}</Sensitive>”.{" "}
          {elsewhere
            ? "There are matches in other categories."
            : "Try a name, an email, a username, a phone number or an ID."}
        </>
      }
      action={action}
    />
  )
}
