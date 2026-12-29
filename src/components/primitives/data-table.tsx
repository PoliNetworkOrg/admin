import { useRouter } from "@tanstack/react-router"
import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide-react"
import { type KeyboardEvent, type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

import { hideBelowClass } from "./container-hide"
import { InlineAlert } from "./inline-alert"
import { buttonMotion } from "./motion"
import { SkeletonRows } from "./skeletons"
import { PAGE_SIZES, type TablePagination, TablePaginationBar } from "./table-pagination"

export type DataTableColumn<T> = {
  id: string
  label: string
  cell: (row: T) => ReactNode
  sortable?: boolean
  /** `end` for numeric quantities. */
  align?: "start" | "end"
  /** Identifiers (Telegram IDs, chat ids, label paths). */
  mono?: boolean
  /** 1 = most important. Columns without a priority, the first column and actions never hide. */
  priority?: number
  /** Width in px this column needs; drives when lower-priority columns hide. Defaults to 140. */
  minWidth?: number
  /**
   * Below 760px rows become stacked cards: the first column takes the full width (`main`), the others follow inline as
   * meta (12px, muted), then the actions on their own line. `full` gives a column its own line (chip lists), `inline`
   * keeps a primary value on the current line taking the rest of it (a name after a short id), `end` pushes a value to
   * the line's end (a status badge), `text` is a full-width 14px line of body text (a reason), `hidden` drops it.
   */
  mobile?: "main" | "inline" | "end" | "text" | "meta" | "full" | "hidden"
  /**
   * Takes the width the other columns leave, so a `truncate` title uses the free space instead of a fixed
   * `max-w-*` cap. Use on one column: the title, or the free-text column when the title is short (Grants › Reason).
   */
  fill?: boolean
  /**
   * Fixed width in px, cell padding included. Setting it on any column switches the table to `table-layout: fixed`,
   * so column widths no longer follow the visible rows (search, filters, paging): the `fill` column takes what the
   * others leave and the actions column uses `actionsWidth`. Cell content must truncate to fit.
   */
  width?: number
  className?: string
}

export type TableSort = { column: string; direction: "asc" | "desc" }

export type DataTableError = { message: ReactNode; onRetry: () => void; retrying?: boolean }

export type DataTableRowProps = { className?: string; "data-state"?: string }

/**
 * A checkbox column before the first, for bulk actions on the rows: `selected` holds the ids (`getRowId`) of the rows
 * picked, on this page or others. The header checkbox picks or clears the rows on this page.
 */
export type DataTableSelection = {
  selected: ReadonlySet<string | number>
  onChange: (selected: Set<string | number>) => void
}

type DataTableProps<T> = {
  /** Accessible name of the table. */
  label: string
  columns: DataTableColumn<T>[]
  rows: T[]
  getRowId: (row: T) => string | number
  sort?: TableSort
  onSort?: (sort: TableSort) => void
  /** Opens the row. Defaults to navigating to `rowHref`, so a `rowHref` alone makes the row clickable. */
  onRowClick?: (row: T) => void
  /** Name used in the row's "Open {name}" label. */
  rowLabel?: (row: T) => string
  /**
   * Makes the first cell a real link too, so middle-click and ⌘-click open it. `null`/`undefined` marks a row with
   * nowhere to go: it is neither a link nor clickable (no focus stop, no pointer, `onRowClick` is not called).
   */
  rowHref?: (row: T) => string | null | undefined
  /** Icon buttons for the row; a `tone="danger"` button last gets the extra gap. */
  actions?: (row: T) => ReactNode
  /** Width in px the actions column needs (36px per icon plus gaps and padding). Defaults to 176. */
  actionsWidth?: number
  /** Extra row attributes, e.g. a fade-out class on a row being removed. */
  rowProps?: (row: T) => DataTableRowProps
  pagination?: TablePagination
  loading?: boolean
  loadingLabel?: string
  empty: ReactNode
  error?: DataTableError
  selectedRowId?: string | number
  selection?: DataTableSelection
  className?: string
  /** Keep short edition rows in one line on mobile. */
  compactMobile?: boolean
  /** The table's own words (the actions header, "Open {name}", loading) in Italian, for the Regolamenti pages. */
  locale?: "en" | "it"
}

const COPY = {
  en: {
    actions: "Actions",
    open: (name: string) => `Open ${name}`,
    loading: "Loading…",
    select: (name: string) => `Select ${name}`,
    selectPage: "Select the rows on this page",
  },
  it: {
    actions: "Azioni",
    open: (name: string) => `Apri ${name}`,
    loading: "Caricamento…",
    select: (name: string) => `Seleziona ${name}`,
    selectPage: "Seleziona le righe di questa pagina",
  },
} as const

/** The checkbox column: a 36px hit area around the 16px box. */
const SELECT_WIDTH = 52

const DEFAULT_MIN_WIDTH = 140
// `max-width: 0` drops the column's min-content width, so the auto table layout gives it the leftover space.
const fillClass = "w-full max-w-0"
const DEFAULT_ACTIONS_WIDTH = 176

function columnHideClasses<T>(columns: DataTableColumn<T>[], actionsWidth: number): Map<string, string> {
  const fixed = columns.filter((column, index) => index === 0 || column.priority === undefined)
  const ranked = columns
    .filter((column, index) => index > 0 && column.priority !== undefined)
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))

  let width = fixed.reduce((sum, column) => sum + (column.width ?? column.minWidth ?? DEFAULT_MIN_WIDTH), 0)
  width += actionsWidth

  const classes = new Map<string, string>()
  for (const column of ranked) {
    width += column.width ?? column.minWidth ?? DEFAULT_MIN_WIDTH
    const hide = hideBelowClass(width)
    if (hide) classes.set(column.id, hide)
  }
  return classes
}

const cellPadding = "px-4"

/** Below the shell breakpoint the table is a list of cards; these classes undo the table layout per part. */
const mobileTable = "max-shell:block"
const mobileRow =
  "max-shell:flex max-shell:h-auto max-shell:flex-wrap max-shell:items-center max-shell:gap-x-3 max-shell:gap-y-1.5 max-shell:px-3.5 max-shell:py-3"
const mobileCell = "max-shell:block max-shell:h-auto max-shell:w-auto max-shell:max-w-none max-shell:p-0"
const mobileCellRole = {
  main: "max-shell:basis-full max-shell:whitespace-normal",
  inline: "max-shell:min-w-0 max-shell:flex-1 max-shell:text-left max-shell:text-[14px] max-shell:font-medium",
  end: "max-shell:ml-auto max-shell:shrink-0",
  // An unset text line collapses to nothing but still ends the line above it, so the meta values never climb up beside
  // the name and status (the row gap above is cancelled by the negative margin).
  text: "max-shell:basis-full max-shell:min-w-0 max-shell:text-[14px] max-shell:whitespace-normal max-shell:text-(--pn-fg) max-shell:[&:has(>[data-unset])]:invisible max-shell:[&:has(>[data-unset])]:-mt-1.5 max-shell:[&:has(>[data-unset])]:max-h-0 max-shell:[&:has(>[data-unset])]:overflow-hidden",
  // An unset value (`Unset`, "—") is dropped from the card instead of showing a lone dash.
  meta: "max-shell:min-w-0 max-shell:text-left max-shell:text-xs max-shell:text-(--pn-fg-muted) max-shell:[&:has(>[data-unset])]:hidden",
  full: "max-shell:basis-full max-shell:min-w-0",
  hidden: "max-shell:hidden",
}
/** On a card with a checkbox, the first column shares its line with the box instead of taking the full width. */
const mobileMainBesideCheckbox = "max-shell:min-w-0 max-shell:basis-[calc(100%-3rem)] max-shell:whitespace-normal"

/** The checkbox in a selection cell, inside a 36px label so the whole area toggles it. */
function SelectionCheckbox({
  label,
  checked,
  indeterminate = false,
  onCheckedChange,
}: {
  label: string
  checked: boolean
  indeterminate?: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <label className="-m-2.5 flex size-9 cursor-pointer items-center justify-center">
      <Checkbox
        aria-label={label}
        checked={checked}
        indeterminate={indeterminate}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        className="border-(--pn-line-strong) shadow-none"
      />
    </label>
  )
}

function SortIcon({ direction }: { direction: "asc" | "desc" | null }) {
  if (direction === "asc") return <ChevronUp aria-hidden className="size-3 text-(--pn-fg)" />
  if (direction === "desc") return <ChevronDown aria-hidden className="size-3 text-(--pn-fg)" />
  return (
    <ChevronsUpDown
      aria-hidden
      className="size-3 text-(--pn-fg-subtle) opacity-0 transition-opacity duration-120 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100"
    />
  )
}

/**
 * Right-aligned monochrome icon actions, 2px apart; on mobile cards they start at the left. The gap is set on the
 * group, not between siblings, because an open menu inserts focus-guard spans beside its trigger.
 */
export function RowActions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-0.5 max-shell:-ml-1.5 max-shell:flex-wrap max-shell:justify-start",
        className
      )}
    >
      {children}
    </div>
  )
}

function isPlainClick(event: MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

/**
 * A click that belongs to a control inside the row (a link, a button, a field) rather than to the row itself. The
 * first cell's own link is the row's, so it opens the row.
 */
function isControlClick(event: MouseEvent<HTMLTableRowElement>) {
  if (!(event.target instanceof Element)) return false
  const control = event.target.closest("a, button, input, select, textarea, label, [role='button'], [role='menuitem']")
  return control !== null && event.currentTarget.contains(control) && !control.hasAttribute("data-row-link")
}

/** Text the user just selected by dragging across the row: releasing the mouse shouldn't open it. */
function isSelectingText() {
  return (globalThis.getSelection?.()?.toString() ?? "") !== ""
}

/**
 * Whether the table fits its container. While it does, the container clips instead of scrolling: a scroll container
 * would hold the sticky header, which then never sticks to the page's scroll area. A table wider than its container
 * scrolls sideways instead, and its header scrolls away with it.
 */
function useTableFits() {
  const tableRef = useRef<HTMLTableElement>(null)
  const [fits, setFits] = useState(true)

  useLayoutEffect(() => {
    const table = tableRef.current
    const container = table?.parentElement
    if (!table || !container) return
    const observer = new ResizeObserver(() => setFits(table.offsetWidth <= container.clientWidth))
    observer.observe(table)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  return { tableRef, fits }
}

/**
 * Surface, sortable 42px header, 52px rows, actions column, footer pagination, loading/empty/error slots. Below 760px
 * each row is a stacked card (see `DataTableColumn.mobile`).
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  getRowId,
  sort,
  onSort,
  onRowClick,
  rowLabel,
  rowHref,
  actions,
  actionsWidth = DEFAULT_ACTIONS_WIDTH,
  rowProps,
  pagination,
  loading = false,
  loadingLabel,
  empty,
  error,
  selectedRowId,
  selection,
  className,
  compactMobile = false,
  locale = "en",
}: DataTableProps<T>) {
  const copy = COPY[locale]
  const { tableRef, fits } = useTableFits()
  const router = useRouter()
  const hasActions = actions !== undefined
  const cellCount = columns.length + (hasActions ? 1 : 0) + (selection ? 1 : 0)
  const hideClasses = columnHideClasses(columns, (hasActions ? actionsWidth : 0) + (selection ? SELECT_WIDTH : 0))
  // In fixed layout the fill column simply gets no width; `w-full` would claim the whole table.
  const fixedLayout = columns.some((column) => column.width !== undefined)
  const fill = fixedLayout ? undefined : fillClass
  const showRows = !loading && !error && rows.length > 0
  // Hidden only when no page size would split the rows: keyed on the current size, a larger size picked to fit every
  // row on one page would hide the footer with the very control that changes it back.
  const showPagination = showRows && pagination !== undefined && pagination.total > Math.min(...PAGE_SIZES)

  const pageIds = rows.map(getRowId)
  const pageSelected = selection ? pageIds.filter((id) => selection.selected.has(id)).length : 0

  function selectPage(checked: boolean) {
    if (!selection) return
    const next = new Set(selection.selected)
    for (const id of pageIds) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    selection.onChange(next)
  }

  function selectRow(id: string | number, checked: boolean) {
    if (!selection) return
    const next = new Set(selection.selected)
    if (checked) next.add(id)
    else next.delete(id)
    selection.onChange(next)
  }

  function toggleSort(column: string) {
    if (!onSort) return
    const direction = sort?.column === column && sort.direction === "asc" ? "desc" : "asc"
    onSort({ column, direction })
  }

  function open(row: T) {
    if (onRowClick) return onRowClick(row)
    const href = rowHref?.(row)
    if (href != null) router.navigate({ href }).catch((error) => console.error(error))
  }

  function openRow(event: KeyboardEvent<HTMLTableRowElement>, row: T) {
    if (event.target !== event.currentTarget) return
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    open(row)
  }

  function renderFirstCell(href: string | null | undefined, content: ReactNode) {
    if (href == null) return content
    return (
      <a
        href={href}
        tabIndex={-1}
        data-row-link
        onClick={(event) => {
          if (isPlainClick(event)) event.preventDefault()
        }}
        className="text-inherit"
      >
        {content}
      </a>
    )
  }

  function renderBody() {
    if (loading) return <SkeletonRows columns={cellCount} />
    if (error) {
      return (
        <TableRow className={cn("border-0 hover:bg-transparent", mobileRow)}>
          <TableCell colSpan={cellCount} className={cn("p-4 whitespace-normal", mobileCell, mobileCellRole.full)}>
            <InlineAlert
              tone="danger"
              action={
                <Button
                  variant="outline"
                  size="sm"
                  disabled={error.retrying}
                  aria-busy={error.retrying || undefined}
                  onClick={error.onRetry}
                  className={buttonMotion}
                >
                  Retry
                </Button>
              }
            >
              {error.message}
            </InlineAlert>
          </TableCell>
        </TableRow>
      )
    }
    if (!rows.length) {
      return (
        <TableRow className="border-0 hover:bg-transparent max-shell:block">
          <TableCell colSpan={cellCount} className="p-0 whitespace-normal max-shell:block">
            {empty}
          </TableCell>
        </TableRow>
      )
    }
    return rows.map((row) => {
      const id = getRowId(row)
      const extra = rowProps?.(row)
      const href = rowHref?.(row)
      const interactive = rowHref === undefined ? onRowClick !== undefined : href != null
      const checked = selection?.selected.has(id) ?? false
      return (
        <TableRow
          key={id}
          data-state={extra?.["data-state"]}
          tabIndex={interactive ? 0 : undefined}
          aria-label={interactive && rowLabel ? copy.open(rowLabel(row)) : undefined}
          data-selected={selectedRowId === id || undefined}
          onClick={
            interactive
              ? (event) => {
                  if (isPlainClick(event) && !isControlClick(event) && !isSelectingText()) open(row)
                }
              : undefined
          }
          onKeyDown={interactive ? (event) => openRow(event, row) : undefined}
          className={cn(
            "h-13 border-(--pn-line) transition-[background-color] duration-120",
            mobileRow,
            interactive || hasActions ? "hover:bg-(--pn-hover)" : "hover:bg-transparent",
            interactive && "cursor-pointer",
            (selectedRowId === id || checked) && "bg-(--pn-accent-soft) hover:bg-(--pn-accent-soft-hover)",
            extra?.className
          )}
        >
          {selection ? (
            <TableCell
              className={cn("h-13 w-px py-0 pr-0 pl-4", mobileCell, "max-shell:shrink-0")}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
            >
              <SelectionCheckbox
                label={copy.select(rowLabel?.(row) ?? String(id))}
                checked={checked}
                onCheckedChange={(next) => selectRow(id, next)}
              />
            </TableCell>
          ) : null}
          {columns.map((column, index) => (
            <TableCell
              key={column.id}
              className={cn(
                "h-13 py-0 text-[14px] leading-5 text-(--pn-fg)",
                cellPadding,
                mobileCell,
                selection && (column.mobile ?? (index === 0 ? "main" : "meta")) === "main"
                  ? mobileMainBesideCheckbox
                  : mobileCellRole[column.mobile ?? (index === 0 ? "main" : "meta")],
                index === 0 && "font-medium",
                column.mono && "font-mono tabular-nums",
                column.align === "end" && "text-right tabular-nums",
                column.fill && fill,
                hideClasses.get(column.id),
                column.className
              )}
            >
              {index === 0 ? (
                renderFirstCell(href, column.cell(row))
              ) : (
                <>
                  {/* Stacked cards hide the header row: each value carries its column name for screen readers. */}
                  {column.label ? (
                    <span className="hidden max-shell:sr-only max-shell:inline">{column.label}: </span>
                  ) : null}
                  {column.cell(row)}
                </>
              )}
            </TableCell>
          ))}
          {hasActions && (
            <TableCell
              className={cn("h-13 w-px py-0 pr-4 pl-4", mobileCell, mobileCellRole.full)}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
            >
              <RowActions>{actions(row)}</RowActions>
            </TableCell>
          )}
        </TableRow>
      )
    })
  }

  return (
    <div
      className={cn(
        "@container overflow-clip rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) text-(--pn-fg)",
        compactMobile &&
          "max-shell:[&_tbody_tr]:flex-nowrap max-shell:[&_tbody_td]:basis-auto max-shell:[&_tbody_td:first-child]:min-w-0 max-shell:[&_tbody_td:first-child]:flex-1 max-shell:[&_tbody_td:last-child]:shrink-0 max-shell:[&_tbody_td]:text-xs",
        className
      )}
    >
      <span role="status" className="sr-only">
        {loading ? (loadingLabel ?? copy.loading) : ""}
      </span>
      <Table
        ref={tableRef}
        aria-busy={loading || undefined}
        className={cn(fixedLayout && "table-fixed", mobileTable, "max-shell:[&>tbody]:block")}
        containerClassName={fits ? "overflow-x-clip" : undefined}
      >
        <caption className="sr-only">{label}</caption>
        {/* Collapsed borders stay behind when the header sticks, so its rule is a shadow on the cells. */}
        <TableHeader className="sticky top-0 z-[1] bg-(--pn-surface) max-shell:hidden [&_th]:shadow-[inset_0_-1px_0_var(--pn-line)] [&_tr]:border-b-0">
          <TableRow className="border-(--pn-line) hover:bg-transparent">
            {selection ? (
              <TableHead className="h-10.5 w-px pr-0 pl-4" style={fixedLayout ? { width: SELECT_WIDTH } : undefined}>
                <SelectionCheckbox
                  label={copy.selectPage}
                  checked={pageIds.length > 0 && pageSelected === pageIds.length}
                  indeterminate={pageSelected > 0 && pageSelected < pageIds.length}
                  onCheckedChange={selectPage}
                />
              </TableHead>
            ) : null}
            {columns.map((column) => {
              const direction = sort?.column === column.id ? sort.direction : null
              const sortable = column.sortable && onSort !== undefined
              return (
                <TableHead
                  key={column.id}
                  style={column.width === undefined ? undefined : { width: column.width }}
                  aria-sort={sortable ? (direction === null ? "none" : `${direction}ending`) : undefined}
                  className={cn(
                    "h-10.5 text-xs font-medium text-(--pn-fg-muted)",
                    sortable ? "p-0" : cellPadding,
                    column.align === "end" && "text-right",
                    column.fill && fill,
                    hideClasses.get(column.id),
                    column.className
                  )}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.id)}
                      className={cn(
                        "group/sort flex h-10.5 w-full items-center gap-1 transition-[color] duration-120 hover:text-(--pn-fg)",
                        cellPadding,
                        column.align === "end" && "justify-end"
                      )}
                    >
                      {column.align === "end" && <SortIcon direction={direction} />}
                      {column.label}
                      {column.align !== "end" && <SortIcon direction={direction} />}
                    </button>
                  ) : (
                    column.label
                  )}
                </TableHead>
              )
            })}
            {hasActions && (
              <TableHead
                className="h-10.5 w-px pr-4 pl-4 text-right text-xs font-medium text-(--pn-fg-muted)"
                style={fixedLayout ? { width: actionsWidth } : undefined}
              >
                {copy.actions}
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>{renderBody()}</TableBody>
      </Table>
      {showPagination && <TablePaginationBar {...pagination} locale={locale} />}
    </div>
  )
}
