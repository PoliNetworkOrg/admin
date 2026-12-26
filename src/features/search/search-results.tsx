import { ArrowRight } from "lucide-react"
import { type ComponentProps, Fragment, type MouseEvent, type RefObject, useEffect, useState } from "react"

import { initialsOf } from "@/components/primitives/avatar-group"
import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { Sensitive, usePrivacy } from "@/components/primitives/sensitive"
import { StatusBadge } from "@/components/primitives/status-badge"
import { ServiceGlyph } from "@/components/shell/service-glyph"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

import { CategoryGlyph } from "./search-categories"
import { type Entry, highlight, matchedFact } from "./search-engine"
import { searchKind, type SearchKindId } from "./search-kinds"
import type { SearchPages } from "./search-pages"
import { isEntry, type Item, itemKey, type SearchView } from "./search-view"

export const LISTBOX_ID = "search-results"
export const optionId = (index: number) => `search-option-${index}`

/** Every row's height: the list draws only the ones on screen. */
const ROW = 52
/** Rows drawn beyond each edge, so a fast scroll doesn't show a gap. */
const OVERSCAN = 8

const PEOPLE: ReadonlySet<SearchKindId> = new Set(["people", "soci", "telegram-users", "m365-accounts", "grants"])

function isPersonal({ kind, doc }: Entry) {
  return doc.hidden ?? searchKind(kind).personal ?? false
}

/** `text` with what the query found in it marked. Personal text in privacy mode has no marks: they would spell it out. */
function Marked({ text, tokens, personal }: { text: string; tokens: readonly string[]; personal: boolean }) {
  const { privacy } = usePrivacy()
  if (personal && privacy) return <Sensitive>{text}</Sensitive>
  return highlight(text, tokens).map((part, index) =>
    part.match ? (
      // oxlint-disable-next-line react/no-array-index-key -- the parts of one text never reorder.
      <mark key={index} className="rounded-[3px] bg-(--pn-accent-soft) text-(--pn-accent)">
        {part.text}
      </mark>
    ) : (
      // oxlint-disable-next-line react/no-array-index-key -- as above.
      <Fragment key={index}>{part.text}</Fragment>
    )
  )
}

function EntryIcon({ entry, pages }: { entry: Entry; pages: SearchPages }) {
  const box = "grid size-8 shrink-0 place-items-center text-[11px] text-(--pn-fg-muted)"
  if (PEOPLE.has(entry.kind))
    return (
      <span
        aria-hidden
        className={cn(box, "rounded-full border border-(--pn-line-strong) bg-(--pn-muted) font-semibold")}
      >
        <Sensitive>{initialsOf(entry.doc.title)}</Sensitive>
      </span>
    )
  const page = entry.kind === "pages" ? pages.page(entry.doc.id) : undefined
  return (
    <span aria-hidden className={cn(box, "rounded-(--pn-r-3) bg-(--pn-muted)")}>
      {page?.icon ? (
        <page.icon strokeWidth={1.75} className="size-4.5" />
      ) : page?.service ? (
        <ServiceGlyph service={page.service} className="size-4.5" />
      ) : (
        <CategoryGlyph category={entry.kind} className="size-4.5" />
      )}
    </span>
  )
}

/** The second line: what identifies it, what it is, and, when neither says why it was found, the fact that does. */
function EntryDetail({ entry, tokens }: { entry: Entry; tokens: readonly string[] }) {
  const { contact, detail } = entry.doc
  const fact = tokens.length > 0 ? matchedFact(entry.doc, tokens) : null
  const parts = [
    contact ? <Marked key="contact" text={contact} tokens={tokens} personal /> : null,
    detail ? <Marked key="detail" text={detail} tokens={tokens} personal={false} /> : null,
    fact ? (
      <Fragment key="fact">
        {fact.label}: <Marked text={fact.value} tokens={tokens} personal={!fact.open} />
      </Fragment>
    ) : null,
  ].filter((part) => part !== null)
  if (parts.length === 0) return null
  return (
    <span className="block truncate text-xs leading-4 text-(--pn-fg-muted)">
      {parts.map((part, index) => (
        <Fragment key={part.key}>
          {index > 0 ? " · " : null}
          {part}
        </Fragment>
      ))}
    </span>
  )
}

type RowProps = {
  index: number
  active: boolean
  /** How many rows there are, for a list that draws only some. */
  size?: number
  onHover: (index: number) => void
  onRun: (index: number, newTab: boolean) => void
}

const rowClass =
  "flex h-13 w-full items-center gap-3 rounded-(--pn-r-3) px-3 text-left outline-none select-none aria-selected:bg-(--pn-accent-soft)"

/** Same behaviour for every row: the pointer over it makes it the active one, a press opens it. */
function rowProps({ index, active, size, onHover, onRun }: RowProps) {
  return {
    id: optionId(index),
    role: "option",
    "aria-selected": active,
    "aria-setsize": size,
    "aria-posinset": size === undefined ? undefined : index + 1,
    // The arrow keys reach it from the field; Tab goes to the categories.
    tabIndex: -1,
    // Not `mouseenter`: a list scrolling under a still pointer must not take the row from the keyboard.
    onMouseMove: () => {
      if (!active) onHover(index)
    },
    onClick: (event: MouseEvent) => {
      event.preventDefault()
      onRun(index, event.metaKey || event.ctrlKey || event.shiftKey)
    },
  } satisfies ComponentProps<"a">
}

function EntryRow({
  entry,
  tokens,
  pages,
  ...props
}: RowProps & { entry: Entry; tokens: readonly string[]; pages: SearchPages }) {
  const { doc } = entry
  const { privacy } = usePrivacy()
  // A `?q=` holds the record's email or name, which the browser would show on hover; a press still opens the row.
  const hidesPath = privacy && doc.path.includes("?")
  return (
    // A real link: its address shows, and the browser's menu can open or copy it. An action has none.
    <a
      {...rowProps(props)}
      href={hidesPath ? undefined : doc.path || undefined}
      className={cn(rowClass, "cursor-default", doc.past && "[&>span]:opacity-70")}
    >
      <EntryIcon entry={entry} pages={pages} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-5 font-medium text-(--pn-fg)">
          <Marked text={doc.title} tokens={tokens} personal={isPersonal(entry)} />
        </span>
        <EntryDetail entry={entry} tokens={tokens} />
      </span>
      {doc.badge ? <StatusBadge tone={doc.badge.tone}>{doc.badge.label}</StatusBadge> : null}
    </a>
  )
}

function MoreRow({ kind, count, ...props }: RowProps & { kind: SearchKindId; count: number }) {
  const { onClick, ...row } = rowProps(props)
  return (
    <div {...row} onClick={onClick} className={cn(rowClass, "h-10 text-[13px] font-medium text-(--pn-accent)")}>
      <span className="grid w-8 shrink-0 place-items-center">
        <ArrowRight aria-hidden strokeWidth={1.75} className="size-4" />
      </span>
      <span>
        Show all {formatNumber(count)} in {searchKind(kind).label}
      </span>
    </div>
  )
}

function Heading({ id, children }: { id: string; children: string }) {
  return (
    <h3 id={id} className="flex h-9 items-center px-3 text-[13px] font-semibold text-(--pn-fg-muted)">
      {children}
    </h3>
  )
}

export type ResultsProps = {
  view: SearchView
  pages: SearchPages
  activeIndex: number
  onActive: (index: number) => void
  onRun: (item: Item, newTab: boolean) => void
  /** The scrolling element. */
  scrollRef: RefObject<HTMLElement | null>
}

/** One kind can hold every Telegram user: only the rows on screen exist. */
function WindowedList({ view, pages, activeIndex, onActive, onRun, scrollRef }: ResultsProps) {
  const { items, query } = view
  const [range, setRange] = useState({ top: 0, height: 900 })

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const measure = () => setRange({ top: element.scrollTop, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    element.addEventListener("scroll", measure, { passive: true })
    return () => {
      observer.disconnect()
      element.removeEventListener("scroll", measure)
    }
  }, [scrollRef])

  const first = Math.max(0, Math.floor(range.top / ROW) - OVERSCAN)
  const last = Math.min(items.length, Math.ceil((range.top + range.height) / ROW) + OVERSCAN)
  const shown = Array.from({ length: Math.max(0, last - first) }, (_, offset) => first + offset)
  // `aria-activedescendant` must name an element that exists, wherever the list is scrolled.
  if (activeIndex >= 0 && activeIndex < items.length && !shown.includes(activeIndex)) shown.push(activeIndex)

  return (
    <div className="relative" style={{ height: items.length * ROW }}>
      {shown.map((index) => {
        const item = items[index]
        if (!isEntry(item)) return null
        return (
          <div key={itemKey(item)} role="presentation" className="absolute inset-x-0" style={{ top: index * ROW }}>
            <EntryRow
              index={index}
              entry={item}
              tokens={query.tokens}
              pages={pages}
              active={index === activeIndex}
              size={items.length}
              onHover={onActive}
              onRun={(at, newTab) => onRun(items[at], newTab)}
            />
          </div>
        )
      })}
    </div>
  )
}

/** Every kind with a match under its own heading or, before anything is typed, what was opened last. */
function GroupedList({ view, pages, activeIndex, onActive, onRun }: ResultsProps) {
  const { items, query, groups, searching } = view
  const row = (index: number): RowProps => ({
    index,
    active: index === activeIndex,
    onHover: onActive,
    onRun: (at, newTab) => onRun(items[at], newTab),
  })
  const entryRow = (item: Item, index: number) =>
    isEntry(item) ? (
      <EntryRow key={itemKey(item)} entry={item} tokens={query.tokens} pages={pages} {...row(index)} />
    ) : (
      <MoreRow key={itemKey(item)} kind={item.more} count={item.count} {...row(index)} />
    )

  if (!searching)
    return items.length > 0 ? (
      <div role="group" aria-labelledby="search-recent">
        <Heading id="search-recent">Recent</Heading>
        {items.map(entryRow)}
      </div>
    ) : null
  let start = 0
  return groups.map(({ kind, entries, total }) => {
    const from = start
    start += entries.length + (total > entries.length ? 1 : 0)
    return (
      <div key={kind} role="group" aria-labelledby={`search-group-${kind}`} className="pb-3">
        <Heading id={`search-group-${kind}`}>{searchKind(kind).label}</Heading>
        {items.slice(from, start).map((item, offset) => entryRow(item, from + offset))}
      </div>
    )
  })
}

/** One listbox, driven from the search field. */
export function Results(props: ResultsProps) {
  const { view, scrollRef } = props
  return (
    <CustomScrollbar
      scrollRef={(element) => {
        scrollRef.current = element
      }}
      scrollLabel="Search results"
      className="min-h-0 flex-1"
      viewportClassName="scroll-py-2 overscroll-contain p-2"
    >
      <div id={LISTBOX_ID} role="listbox" aria-label="Search results">
        {view.category === "all" ? <GroupedList {...props} /> : <WindowedList {...props} />}
      </div>
    </CustomScrollbar>
  )
}
