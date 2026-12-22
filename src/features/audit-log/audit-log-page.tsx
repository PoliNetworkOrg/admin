import { useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { History, ScrollText, X } from "lucide-react"
import { useEffect, useState } from "react"

import {
  buttonMotion,
  DataTable,
  DateField,
  type DataTableColumn,
  EmptyState,
  floatingMotion,
  IconButton,
  LoadingButton,
  raisedSurface,
  SegmentedControl,
  Sensitive,
  StatusBadge,
  Unset,
  useUnlessPrivate,
} from "@/components/primitives"
import { Hint } from "@/components/primitives/hint"
import { appToast, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { type AuditFilters, auditQuery, isFiltered } from "@/features/audit-log/audit-filters"
import {
  actionLabel,
  actorName,
  AREA_LABEL,
  areaLabel,
  OUTCOME,
  targetName,
  targetTypeLabel,
} from "@/features/audit-log/audit-labels"
import { AUDIT_AREAS, getAuditEvent, getAuditEvents, SEARCH_MAX } from "@/features/audit-log/audit-log.functions"
import { AuditEventDialog } from "@/features/audit-log/event-dialog"
import type { AuditEvent, AuditEventPage } from "@/lib/api/types"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

const ALL_AREAS = "all"
const SEARCH_DELAY_MS = 300

const columns: DataTableColumn<AuditEvent>[] = [
  {
    id: "action",
    label: "Action",
    minWidth: 200,
    mobile: "inline",
    cell: (event) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{actionLabel(event.action)}</span>
        <span className="truncate text-xs leading-4 font-normal text-(--pn-fg-muted)">{areaLabel(event.action)}</span>
      </span>
    ),
  },
  {
    id: "outcome",
    label: "Outcome",
    priority: 2,
    minWidth: 110,
    mobile: "end",
    cell: (event) => <StatusBadge tone={OUTCOME[event.outcome].tone}>{OUTCOME[event.outcome].label}</StatusBadge>,
  },
  {
    id: "target",
    label: "Target",
    priority: 1,
    minWidth: 160,
    fill: true,
    mobile: "text",
    cell: (event) => {
      const name = targetName(event)
      return name ? (
        <Hint overflowOnly label={<Sensitive>{name}</Sensitive>}>
          <span className="block truncate max-shell:whitespace-normal">
            <Sensitive>{name}</Sensitive>
          </span>
        </Hint>
      ) : (
        <Unset />
      )
    },
  },
  {
    id: "by",
    label: "By",
    priority: 3,
    minWidth: 150,
    mobile: "meta",
    cell: (event) => (
      <Hint overflowOnly label={<Sensitive>{actorName(event)}</Sensitive>}>
        <span className="block truncate">
          <Sensitive>{actorName(event)}</Sensitive>
        </span>
      </Hint>
    ),
  },
  {
    id: "reason",
    label: "Reason",
    priority: 5,
    minWidth: 140,
    mobile: "hidden",
    cell: (event) =>
      event.reason ? (
        <Hint overflowOnly label={<Sensitive>{event.reason}</Sensitive>}>
          <span className="block truncate">
            <Sensitive>{event.reason}</Sensitive>
          </span>
        </Hint>
      ) : (
        <Unset />
      ),
  },
  {
    id: "when",
    label: "When",
    priority: 4,
    minWidth: 150,
    mobile: "meta",
    className: "whitespace-nowrap tabular-nums",
    cell: (event) => formatDateTime(event.createdAt),
  },
]

type AuditLogPageProps = {
  page: AuditEventPage
  filters: AuditFilters
  /** The event open in the dialog, from `?event=`. */
  eventId: number | undefined
}

/** Every change made through the backend, newest first; filters reload from the backend, older pages append. */
export function AuditLogPage({ page, filters, eventId }: AuditLogPageProps) {
  const navigate = useNavigate({ from: "/dashboard/audit-log/" })
  const router = useRouter()
  const fetchEvents = useServerFn(getAuditEvents)
  const fetchEvent = useServerFn(getAuditEvent)
  const unlessPrivate = useUnlessPrivate()
  const [query, setQuery] = useState(filters.q)
  // The older pages appended to `page`, and where the next one starts.
  const [more, setMore] = useState<{ after: AuditEventPage; events: AuditEvent[]; cursor: number | null }>({
    after: page,
    events: [],
    cursor: page.nextCursor,
  })
  const [loadingOlder, setLoadingOlder] = useState(false)
  /** The event last fetched for `?event=`, null when it does not exist or could not be loaded. */
  const [linked, setLinked] = useState<{ id: number; event: AuditEvent | null } | null>(null)
  // The event last opened from this page, which pushed it on the history: closing it goes back to the list.
  const [openedHere, setOpenedHere] = useState<number | null>(null)

  // A new search or filter starts over from the newest page; the search field keeps its focus and text.
  if (more.after !== page) setMore({ after: page, events: [], cursor: page.nextCursor })
  const { cursor } = more
  // The search in the address changed while the field still showed the previous one (back, forward): the field
  // follows it. Once the person has typed since, the field keeps what they typed.
  const [shownQ, setShownQ] = useState(filters.q)
  if (filters.q !== shownQ) {
    setShownQ(filters.q)
    if (query.trim() === shownQ) setQuery(filters.q)
  }

  const events = [...page.events, ...more.events]
  const filtered = isFiltered(filters)

  // The search goes to the backend, so it waits for typing to pause.
  useEffect(() => {
    const q = query.trim().slice(0, SEARCH_MAX)
    if (q === filters.q) return
    const timer = setTimeout(
      () => void navigate({ search: (prev) => ({ ...prev, q: q || undefined }), replace: true }),
      SEARCH_DELAY_MS
    )
    return () => clearTimeout(timer)
  }, [query, filters.q, navigate])

  // An event opened from a link may be older than the pages loaded so far.
  const listed = eventId === undefined ? undefined : events.find((event) => event.id === eventId)
  useEffect(() => {
    if (eventId === undefined || listed) return
    let current = true
    fetchEvent({ data: { id: eventId } })
      .then((event) => {
        if (!current) return
        setLinked({ id: eventId, event })
        if (event) return
        // A link to an event that doesn't exist, or one the retention has deleted.
        appToast.error("That event doesn't exist.")
        void navigate({ search: ({ event: _event, ...rest }) => rest, replace: true })
      })
      .catch((error: Error) => {
        console.error(error)
        if (current) setLinked({ id: eventId, event: null })
        appToast.error("Couldn't load the event.")
      })
    return () => {
      current = false
    }
  }, [eventId, listed, fetchEvent, navigate])
  // An event fetched for another `?event=` never shows in place of this one.
  const fetched = linked !== null && linked.id === eventId ? linked.event : "loading"
  const selected = eventId === undefined ? null : (listed ?? fetched)

  function openEvent(event: AuditEvent) {
    setOpenedHere(event.id)
    void navigate({ search: (prev) => ({ ...prev, event: event.id }) })
  }

  function closeEvent() {
    if (openedHere !== null && openedHere === eventId) {
      setOpenedHere(null)
      router.history.back()
      return
    }
    void navigate({ search: ({ event: _event, ...rest }) => rest, replace: true })
  }

  function setFilters(next: Partial<Omit<AuditFilters, "q">>) {
    void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true })
  }

  function clearFilters() {
    setQuery("")
    void navigate({ search: {}, replace: true })
  }

  async function loadOlder() {
    if (cursor === null) return
    const after = page
    setLoadingOlder(true)
    try {
      const next = await fetchEvents({ data: auditQuery(filters, cursor) })
      // Older events of a search or filter left in the meantime don't belong to the new list.
      setMore((loaded) =>
        loaded.after === after ? { after, events: [...loaded.events, ...next.events], cursor: next.nextCursor } : loaded
      )
    } catch (error) {
      console.error(error)
      appToast.error("Couldn't load older events.")
    } finally {
      setLoadingOlder(false)
    }
  }

  const eventHref = (event: AuditEvent) =>
    router.buildLocation({ to: "/dashboard/audit-log", search: (prev) => ({ ...prev, event: event.id }) }).href

  return (
    <>
      <PageBar
        description="Who changed what across PoliNetwork, and when"
        left={
          <Toolbar
            search={{
              value: query,
              onChange: setQuery,
              // The backend matches the stored action path, not the names shown here.
              placeholder: "Search target, reason, error or action path…",
            }}
            filters={
              <>
                <Select
                  items={[
                    { value: ALL_AREAS, label: "All areas" },
                    ...AUDIT_AREAS.map((area) => ({ value: area, label: AREA_LABEL[area] })),
                  ]}
                  value={filters.area ?? ALL_AREAS}
                  onValueChange={(value) => setFilters({ area: AUDIT_AREAS.find((area) => area === value) })}
                >
                  <SelectTrigger
                    aria-label="Area"
                    className="h-10 w-44 rounded-[9px] border-(--pn-line-strong) bg-(--pn-surface) text-[14px] text-(--pn-fg) max-shell:w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className={cn(raisedSurface, floatingMotion)}>
                    <SelectItem value={ALL_AREAS} className="h-9 text-[13px]">
                      All areas
                    </SelectItem>
                    {AUDIT_AREAS.map((area) => (
                      <SelectItem key={area} value={area} className="h-9 text-[13px]">
                        {AREA_LABEL[area]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <ActorTargetFilters events={events} filters={filters} onRemove={setFilters} />
                <DateRange from={filters.from} to={filters.to} onChange={setFilters} />
                <SegmentedControl
                  label="Outcome"
                  items={[
                    { value: "all", label: "All" },
                    { value: "success", label: OUTCOME.success.label },
                    { value: "failure", label: OUTCOME.failure.label },
                    { value: "denied", label: OUTCOME.denied.label },
                  ]}
                  value={filters.outcome ?? "all"}
                  onValueChange={(value) => setFilters({ outcome: value === "all" ? undefined : value })}
                />
              </>
            }
          />
        }
      />
      <PageContent>
        <div className="flex flex-col gap-4">
          <DataTable
            label="Audit events"
            columns={columns}
            rows={events}
            getRowId={(event) => event.id}
            onRowClick={openEvent}
            rowLabel={(event) =>
              unlessPrivate(`${actionLabel(event.action)} ${targetName(event) ?? ""}`.trim(), actionLabel(event.action))
            }
            rowHref={eventHref}
            selectedRowId={eventId}
            empty={
              filtered ? (
                <EmptyState
                  icon={ScrollText}
                  title="No events match"
                  text="Try another search, area, outcome or dates."
                  action={
                    <Button variant="ghost" size="sm" className={buttonMotion} onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={ScrollText}
                  title="No events yet"
                  text="Every change made across PoliNetwork appears here, with its author, target, reason and outcome."
                />
              )
            }
          />
          {cursor !== null && (
            <div className="flex justify-center">
              <LoadingButton variant="outline" icon={History} pending={loadingOlder} onClick={() => void loadOlder()}>
                Load older events
              </LoadingButton>
            </div>
          )}
        </div>
      </PageContent>
      <AuditEventDialog event={selected} onClose={closeEvent} />
    </>
  )
}

const toolbarDate = "h-10 w-38 rounded-[9px] text-[14px] max-shell:w-auto max-shell:min-w-0 max-shell:flex-1"

/** The first and the last day of the changes shown, both included; either may stay open. */
function DateRange({
  from,
  to,
  onChange,
}: {
  from: string | undefined
  to: string | undefined
  onChange: (next: Pick<AuditFilters, "from" | "to">) => void
}) {
  return (
    <div className="flex items-center gap-2 max-shell:w-full">
      <label htmlFor="audit-from" className="sr-only">
        From
      </label>
      <DateField
        id="audit-from"
        value={from ?? ""}
        onChange={(value) => onChange({ from: value, to: to !== undefined && to < value ? value : to })}
        placeholder="From"
        futureYears={0}
        className={toolbarDate}
      />
      <label htmlFor="audit-to" className="sr-only">
        To
      </label>
      <DateField
        id="audit-to"
        value={to ?? ""}
        onChange={(value) => onChange({ to: value, from: from !== undefined && from > value ? value : from })}
        placeholder="To"
        futureYears={0}
        className={toolbarDate}
      />
      {(from !== undefined || to !== undefined) && (
        <IconButton label="Clear dates" icon={X} onClick={() => onChange({ from: undefined, to: undefined })} />
      )}
    </div>
  )
}

const activeFilter =
  "h-10 max-w-60 gap-1.5 rounded-[9px] border-[color-mix(in_oklab,var(--pn-accent)_40%,transparent)] bg-(--pn-surface) px-3 text-[14px] font-medium"

/**
 * The actor and target filters, set from an event's dialog: each names who or what it shows, from the events loaded
 * (all of which match it), and removes itself when pressed.
 */
function ActorTargetFilters({
  events,
  filters,
  onRemove,
}: {
  events: AuditEvent[]
  filters: AuditFilters
  onRemove: (next: Partial<AuditFilters>) => void
}) {
  const [first] = events
  const unlessPrivate = useUnlessPrivate()
  const actor =
    filters.by !== undefined || filters.byTelegram !== undefined
      ? first
        ? actorName(first)
        : (filters.by ?? `Telegram user ${filters.byTelegram}`)
      : null
  const target =
    filters.targetType !== undefined && filters.targetId !== undefined
      ? ((first && targetName(first)) ?? `${targetTypeLabel(filters.targetType)} ${filters.targetId}`)
      : null
  return (
    <>
      {actor !== null && (
        <Button
          variant="outline"
          aria-label={unlessPrivate(`Remove the filter By: ${actor}`, "Remove the filter By")}
          className={cn(buttonMotion, activeFilter)}
          onClick={() => onRemove({ by: undefined, byTelegram: undefined })}
        >
          <span className="text-(--pn-fg-muted)">By</span>
          <span className="truncate text-(--pn-accent)">
            <Sensitive>{actor}</Sensitive>
          </span>
          <X aria-hidden strokeWidth={1.75} className="size-4 text-(--pn-fg-muted)" />
        </Button>
      )}
      {target !== null && (
        <Button
          variant="outline"
          aria-label={unlessPrivate(`Remove the filter Target: ${target}`, "Remove the filter Target")}
          className={cn(buttonMotion, activeFilter)}
          onClick={() => onRemove({ targetType: undefined, targetId: undefined })}
        >
          <span className="text-(--pn-fg-muted)">Target</span>
          <span className="truncate text-(--pn-accent)">
            <Sensitive>{target}</Sensitive>
          </span>
          <X aria-hidden strokeWidth={1.75} className="size-4 text-(--pn-fg-muted)" />
        </Button>
      )}
    </>
  )
}
