import { useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Check, Lightbulb, SearchX, Sparkles, X } from "lucide-react"
import { type KeyboardEvent, useDeferredValue, useRef, useState } from "react"

import {
  buttonMotion,
  checkboxControl,
  ConfirmDialog,
  EmptyState,
  FilterMenu,
  Kbd,
  LoadingButton,
  SectionCard,
} from "@/components/primitives"
import { appToast, Count, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useDialog } from "@/features/people/people-hooks"
import { errorMessage } from "@/lib/errors"
import { pluralize } from "@/lib/format"

import { BulkDecisionDialog } from "./bulk-decision-dialog"
import { CourseFilter } from "./course-filter"
import { acceptSuggestions, rejectSuggestions, runSuggestions } from "./group-suggestions.functions"
import {
  CONFIDENCE,
  countBy,
  type Decision,
  filterSuggestions,
  groupSuggestions,
  reasonText,
  SECTION,
  type SectionId,
  sectionOf,
  SECTIONS,
  SOURCE,
  suggestionName,
} from "./suggestion-format"
import { rowCheckboxId, SuggestionRow } from "./suggestion-row"
import {
  type CatalogueCourse,
  CONFIDENCES,
  SOURCES,
  type Suggestion,
  type SuggestionConfidence,
  type SuggestionSource,
} from "./types"

export type SuggestionSearch = {
  kind?: SectionId
  confidence?: SuggestionConfidence
  source?: SuggestionSource
  course?: number
}

type GroupSuggestionsPageProps = {
  /** Every pending suggestion the user may decide, about `search.course` when it is set. */
  suggestions: Suggestion[]
  courses: CatalogueCourse[]
  search: SuggestionSearch
}

/** Whether a key press belongs to a field or an open menu rather than to the list. */
const withModifier = (event: KeyboardEvent) => event.metaKey || event.ctrlKey || event.altKey

/** Web › Suggestions: what the matchers and the AI propose for groups, decided row by row or in bulk. */
export function GroupSuggestionsPage({ suggestions, courses, search }: GroupSuggestionsPageProps) {
  const navigate = useNavigate({ from: "/dashboard/web/group-suggestions" })
  const router = useRouter()
  const accept = useServerFn(acceptSuggestions)
  const reject = useServerFn(rejectSuggestions)
  const canRun = useCan("groups:labels:write")
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  // Decided here, before the list reloads without them.
  const [decided, setDecided] = useState<ReadonlySet<number>>(new Set())
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set())
  const [activeId, setActiveId] = useState<number | null>(null)
  const inFlight = useRef(0)
  const bulk = useDialog<{ decision: Decision; suggestions: Suggestion[] }>()

  const pending = suggestions.filter(({ id }) => !decided.has(id))
  const view = {
    query: deferredQuery,
    section: search.kind ?? null,
    confidence: search.confidence ?? null,
    source: search.source ?? null,
  }
  const sections = groupSuggestions(filterSuggestions(pending, view))
  const visible = sections.flatMap((section) => section.suggestions)
  const chosen = visible.filter(({ id }) => selected.has(id))
  const active = visible.find(({ id }) => id === activeId) ?? visible[0]
  const narrowed = Object.values(view).some(Boolean)
  const filtered = narrowed || search.course !== undefined

  // Each filter counts what it would show with the others as they are.
  const kindCounts = countBy(filterSuggestions(pending, { ...view, section: null }), sectionOf)
  const confidenceCounts = countBy(filterSuggestions(pending, { ...view, confidence: null }), (item) => item.confidence)
  const sourceCounts = countBy(filterSuggestions(pending, { ...view, source: null }), (item) => item.source)

  function setSearch(next: Partial<SuggestionSearch>) {
    void navigate({ search: (previous) => ({ ...previous, ...next }), replace: true })
  }

  function clearFilters() {
    setQuery("")
    void navigate({ search: {}, replace: true })
  }

  function select(ids: readonly number[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  function focusRow(suggestion: Suggestion | undefined) {
    if (!suggestion) return
    setActiveId(suggestion.id)
    document.getElementById(rowCheckboxId(suggestion.id))?.focus()
  }

  /** The row below, or above for the last one, which takes the focus when `suggestion` leaves. */
  function neighbour(suggestion: Suggestion) {
    const index = visible.findIndex(({ id }) => id === suggestion.id)
    return visible[index + 1] ?? visible[index - 1]
  }

  async function decide(suggestion: Suggestion, decision: Decision) {
    const { id } = suggestion
    const verb = decision === "accept" ? "accept" : "reject"
    focusRow(neighbour(suggestion))
    setDecided((current) => new Set(current).add(id))
    select([id], false)
    inFlight.current += 1
    const restore = () =>
      setDecided((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    try {
      const [row] = await (decision === "accept" ? accept : reject)({ data: { ids: [id] } })
      if (row?.status === "failed") {
        restore()
        appToast.error(`Couldn't ${verb} ${suggestionName(suggestion)}. ${reasonText(row.reason)}`)
      }
    } catch (error) {
      console.error(error)
      restore()
      appToast.error(
        errorMessage(error, `Couldn't ${verb} ${suggestionName(suggestion)}. Check the list and try again.`)
      )
    }
    inFlight.current -= 1
    // One reload once the last of a quick series is saved.
    if (inFlight.current > 0) return
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
      appToast.warning("The page couldn't refresh. Reload it to see what's left.")
    }
  }

  function onRowKeyDown(event: KeyboardEvent<HTMLElement>, suggestion: Suggestion) {
    if (withModifier(event)) return
    const index = visible.findIndex(({ id }) => id === suggestion.id)
    const move = (to: Suggestion | undefined) => {
      event.preventDefault()
      if (!to) return
      if (event.shiftKey) select([suggestion.id, to.id], true)
      focusRow(to)
    }
    switch (event.key) {
      case "ArrowDown":
      case "j":
        return move(visible[index + 1])
      case "ArrowUp":
      case "k":
        return move(visible[index - 1])
      case "Home":
        return move(visible[0])
      case "End":
        return move(visible.at(-1))
      case "a":
      case "r":
        event.preventDefault()
        // A held key must not run through the list.
        if (!event.repeat) void decide(suggestion, event.key === "a" ? "accept" : "reject")
    }
  }

  return (
    <>
      <PageBar
        description={`${pluralize(pending.length, "suggestion")} to review${search.course ? " for this course" : ""}, from the matcher and AI`}
        right={canRun && <RunButton />}
        left={
          <Toolbar
            search={{ value: query, onChange: setQuery }}
            filters={
              <>
                <FilterMenu<SectionId>
                  label="Kind"
                  allLabel="All kinds"
                  value={search.kind ?? null}
                  onChange={(kind) => setSearch({ kind: kind ?? undefined })}
                  options={SECTIONS.map((value) => ({
                    value,
                    label: SECTION[value].title,
                    count: kindCounts.get(value) ?? 0,
                  }))}
                />
                <FilterMenu<SuggestionConfidence>
                  label="Confidence"
                  allLabel="Any confidence"
                  value={search.confidence ?? null}
                  onChange={(confidence) => setSearch({ confidence: confidence ?? undefined })}
                  options={CONFIDENCES.map((value) => ({
                    value,
                    label: CONFIDENCE[value],
                    count: confidenceCounts.get(value) ?? 0,
                  }))}
                />
                <FilterMenu<SuggestionSource>
                  label="Source"
                  allLabel="Any source"
                  value={search.source ?? null}
                  onChange={(source) => setSearch({ source: source ?? undefined })}
                  options={SOURCES.map((value) => ({
                    value,
                    label: SOURCE[value],
                    count: sourceCounts.get(value) ?? 0,
                  }))}
                />
                <CourseFilter
                  courses={courses}
                  value={search.course ?? null}
                  onChange={(course) => setSearch({ course: course ?? undefined })}
                />
              </>
            }
            count={narrowed ? <Count value={visible.length} total={pending.length} noun="suggestion" /> : undefined}
          />
        }
      />
      <PageContent>
        {visible.length > 0 ? (
          <>
            <SelectionBar
              chosen={chosen.length}
              matching={visible.length}
              onSelectAll={() =>
                select(
                  visible.map(({ id }) => id),
                  true
                )
              }
              onClear={() => setSelected(new Set())}
              onDecide={(decision) => bulk.show({ decision, suggestions: chosen })}
            />
            <div className="flex flex-col gap-4">
              {sections.map(({ id, suggestions: rows }) => (
                <SuggestionSectionCard key={id} id={id} rows={rows} selected={selected} onSelect={select}>
                  {rows.map((suggestion) => (
                    <SuggestionRow
                      key={suggestion.id}
                      suggestion={suggestion}
                      selected={selected.has(suggestion.id)}
                      active={suggestion.id === active?.id}
                      onActive={() => setActiveId(suggestion.id)}
                      onSelect={(on) => select([suggestion.id], on)}
                      onDecide={(decision) => void decide(suggestion, decision)}
                      onKeyDown={(event) => onRowKeyDown(event, suggestion)}
                    />
                  ))}
                </SuggestionSectionCard>
              ))}
            </div>
          </>
        ) : filtered ? (
          <EmptyState
            icon={SearchX}
            title="No suggestions match"
            text="Try another search or fewer filters."
            action={
              <Button size="sm" variant="outline" className={buttonMotion} onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Lightbulb}
            title="No suggestions to review"
            text="New ones appear here after the nightly search over groups and exams."
          />
        )}
      </PageContent>
      {bulk.target && (
        <BulkDecisionDialog
          key={bulk.key}
          open={bulk.open}
          onOpenChange={bulk.onOpenChange}
          {...bulk.target}
          onDone={(left) => setSelected(new Set(left))}
        />
      )}
    </>
  )
}

type SuggestionSectionCardProps = {
  id: SectionId
  rows: readonly Suggestion[]
  selected: ReadonlySet<number>
  onSelect: (ids: readonly number[], on: boolean) => void
  children: React.ReactNode
}

/** One kind of suggestion, with a checkbox for all its visible rows. */
function SuggestionSectionCard({ id, rows, selected, onSelect, children }: SuggestionSectionCardProps) {
  const { title, description } = SECTION[id]
  const count = rows.filter((row) => selected.has(row.id)).length
  const all = count === rows.length
  return (
    <SectionCard
      title={title}
      count={rows.length}
      description={description}
      padding="flush"
      action={
        <label className="flex h-9 cursor-pointer items-center gap-2 text-[13px] text-(--pn-fg-muted)">
          <Checkbox
            checked={all}
            indeterminate={count > 0 && !all}
            onCheckedChange={(on) =>
              onSelect(
                rows.map((row) => row.id),
                on
              )
            }
            aria-label={`Select all: ${title}`}
            className={checkboxControl}
          />
          Select all
        </label>
      }
    >
      <ul aria-label={title} className="divide-y divide-(--pn-line)">
        {children}
      </ul>
    </SectionCard>
  )
}

type SelectionBarProps = {
  chosen: number
  matching: number
  onSelectAll: () => void
  onClear: () => void
  onDecide: (decision: Decision) => void
}

/** Always there, so selecting a row moves nothing: the shortcuts, or the selection and what to do with it. */
function SelectionBar({ chosen, matching, onSelectAll, onClear, onDecide }: SelectionBarProps) {
  if (chosen === 0)
    return (
      <div className="mb-3 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-1 text-[13px] text-(--pn-fg-muted)">
        <Button size="sm" variant="outline" className={buttonMotion} onClick={onSelectAll}>
          Select all {matching}
        </Button>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 pointer-coarse:hidden">
          <Shortcut keys={["↑", "↓"]}>move</Shortcut>
          <Shortcut keys={["Space"]}>select</Shortcut>
          <Shortcut keys={["⇧", "↓"]}>extend</Shortcut>
          <Shortcut keys={["A"]}>accept</Shortcut>
          <Shortcut keys={["R"]}>reject</Shortcut>
        </p>
      </div>
    )
  return (
    <section
      aria-label="Selection"
      className="sticky top-2 z-10 mb-3 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) bg-[linear-gradient(var(--pn-accent-soft),var(--pn-accent-soft))] px-3.5 py-2"
    >
      <p role="status" className="text-[14px] font-medium text-(--pn-fg) tabular-nums">
        {chosen} selected
      </p>
      {chosen < matching && (
        <Button size="sm" variant="ghost" className={buttonMotion} onClick={onSelectAll}>
          Select all {matching} matching
        </Button>
      )}
      <Button size="sm" variant="ghost" className={buttonMotion} onClick={onClear}>
        Clear selection
      </Button>
      <div className="flex items-center gap-2 shell:ml-auto">
        <Button size="sm" variant="outline" className={buttonMotion} onClick={() => onDecide("reject")}>
          <X aria-hidden data-icon="inline-start" />
          Reject {chosen}
        </Button>
        <Button size="sm" className={buttonMotion} onClick={() => onDecide("accept")}>
          <Check aria-hidden data-icon="inline-start" />
          Accept {chosen}
        </Button>
      </div>
    </section>
  )
}

function Shortcut({ keys, children }: { keys: readonly string[]; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex gap-1">
        {keys.map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
      </span>
      {children}
    </span>
  )
}

/** Runs the matchers now, for someone who doesn't want to wait for the night. */
function RunButton() {
  const router = useRouter()
  const run = useServerFn(runSuggestions)
  const [running, setRunning] = useState(false)

  async function start() {
    setRunning(true)
    try {
      const { status, pending, accepted } = await run()
      if (status === "busy") {
        appToast.warning("A search for suggestions is already running. Try again in a few minutes.")
        return
      }
      await router.invalidate({ sync: true })
      // Every kind the backend counts, also one it adds later.
      const found = `${pluralize(
        Object.values(pending).reduce((sum, count) => sum + count, 0),
        "new suggestion"
      )} to review`
      appToast.success(
        accepted
          ? `Search finished: ${found}, ${pluralize(accepted, "exact exam link")} added.`
          : `Search finished: ${found}.`
      )
    } catch (error) {
      console.error(error)
      appToast.error(errorMessage(error, "Couldn't search for suggestions. Try again."))
    } finally {
      setRunning(false)
    }
  }

  return (
    <ConfirmDialog
      tone="primary"
      icon={Sparkles}
      title="Find suggestions now?"
      description="Compares every group with the exams of every course, whatever the filters. Exact matches may be linked at once, without a review; the others are added to this list."
      confirmLabel="Find suggestions"
      // The search goes on behind the page, with the button as its progress.
      onConfirm={async () => void start()}
      trigger={
        <LoadingButton icon={Sparkles} variant="outline" size="default" pending={running}>
          Find suggestions
        </LoadingButton>
      }
    />
  )
}
