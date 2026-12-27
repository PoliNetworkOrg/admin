import { Check, Search, X } from "lucide-react"
import { type KeyboardEvent, useState } from "react"

import {
  fieldControl,
  InlineAlert,
  PlatformGlyph,
  SectionEmpty,
  SegmentedControl,
  SensitiveDetails,
  sensitiveDetails,
  Spinner,
} from "@/components/primitives"
import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { Hint } from "@/components/primitives/hint"
import { Input } from "@/components/ui/input"
import { ConfidenceMark } from "@/features/group-suggestions/confidence-mark"
import type { Suggestion } from "@/features/group-suggestions/types"
import { normalizeGroupQuery } from "@/features/groups-by-label/label-groups"
import type { GroupWithLabels } from "@/lib/api/types"
import { pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"

type GroupType = GroupWithLabels["type"]
export type PickedGroup = { type: GroupType; id: number; title: string }
/** The pending suggestions about groups to offer first; `null` while they load. */
export type PickerSuggestions = { suggestions: readonly Suggestion[] | null; failed: boolean }

const platformName = { tg: "Telegram", wa: "WhatsApp" } satisfies Record<GroupType, string>
const PLATFORMS = ["tg", "wa"] as const satisfies readonly GroupType[]
const NO_TAGS: ReadonlyMap<number, string> = new Map()

export function pickedKey(group: Pick<PickedGroup, "type" | "id">) {
  return `${group.type}:${group.id}`
}

/** The group a suggestion is about, as the picker selects it. */
function suggestedGroup({ group }: Suggestion): PickedGroup | null {
  return group && { type: group.platform, id: group.groupId, title: group.title }
}

/** The pending suggestion of each group, by `pickedKey`: accepting it is what labels or links that group. */
export function suggestionsByGroup(suggestions: readonly Suggestion[]) {
  return new Map(
    suggestions.flatMap((suggestion) => {
      const group = suggestedGroup(suggestion)
      return group ? [[pickedKey(group), suggestion] as const] : []
    })
  )
}

type GroupPickerProps = {
  /** The search field, for focusing it when the picker appears. */
  searchId: string
  /** The groups to choose from, without those that already have the label or the exam. `null` while they load. */
  groups: readonly PickedGroup[] | null
  /** Telegram tags by group id, searched and shown as `@tag`. */
  tags?: ReadonlyMap<number, string>
  selected: readonly PickedGroup[]
  onToggle: (group: PickedGroup) => void
  suggested?: PickerSuggestions
}

/**
 * Chooses groups in a dialog: the suggested ones first, with why, then every group of a platform. The selection stays
 * in sight above the list, across platforms and searches.
 */
export function GroupPicker({ searchId, groups, tags = NO_TAGS, selected, onToggle, suggested }: GroupPickerProps) {
  const [platform, setPlatform] = useState<GroupType>("tg")
  const [query, setQuery] = useState("")
  const needle = normalizeGroupQuery(query)
  const selectedKeys = new Set(selected.map(pickedKey))
  const matches = (group: PickedGroup) => {
    const tag = group.type === "tg" ? (tags.get(group.id) ?? "") : ""
    return !needle || `${group.title} ${tag}`.toLocaleLowerCase().includes(needle)
  }

  const known = new Map(groups?.map((group) => [pickedKey(group), group]))
  // A suggestion about a group that already has the label, or that left the list, has nothing to offer here.
  const byGroup = suggestionsByGroup(suggested?.suggestions ?? [])
  const first = [...byGroup].flatMap(([key, suggestion]) => {
    const group = known.get(key)
    return group && matches(group) ? [{ group, suggestion }] : []
  })
  const rest = (groups ?? []).filter(
    (group) => group.type === platform && !byGroup.has(pickedKey(group)) && matches(group)
  )

  return (
    <>
      <div className="flex flex-col gap-2 min-[480px]:flex-row min-[480px]:items-center">
        <SegmentedControl
          label="Platform"
          items={PLATFORMS.map((type) => ({
            value: type,
            label: platformName[type],
            icon: <PlatformGlyph platform={type} className="text-current" />,
          }))}
          value={platform}
          onValueChange={setPlatform}
        />
        <PickSearch
          id={searchId}
          value={query}
          onChange={setQuery}
          placeholder={`Search ${platformName[platform]} groups…`}
        />
      </div>

      {selected.length > 0 && (
        <CustomScrollbar
          as="section"
          aria-label={pluralize(selected.length, "selected group")}
          className="max-h-[76px] min-w-0"
          viewportClassName="flex items-start gap-2"
        >
          <span className="pt-0.5 text-xs font-medium whitespace-nowrap text-(--pn-fg-muted) tabular-nums">
            {selected.length} selected
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap gap-1">
            {selected.map((group) => (
              <Hint key={pickedKey(group)} label={group.title}>
                <button
                  type="button"
                  aria-label={`Remove ${group.title}`}
                  onClick={() => onToggle(group)}
                  className="inline-flex h-6 max-w-56 items-center gap-1.5 rounded-(--pn-r-full) bg-(--pn-muted) pr-1.5 pl-2 text-xs font-medium text-(--pn-fg) transition-[background-color] duration-120 hover:bg-(--pn-hover)"
                >
                  <PlatformGlyph platform={group.type} className="size-3" />
                  <span className="truncate">{group.title}</span>
                  <X aria-hidden className="size-3 shrink-0 text-(--pn-fg-muted)" />
                </button>
              </Hint>
            ))}
          </div>
        </CustomScrollbar>
      )}

      {suggested?.failed && (
        <InlineAlert tone="warning">Couldn't load the suggestions. You can still choose from every group.</InlineAlert>
      )}

      <CustomScrollbar
        role="group"
        aria-label="Groups"
        className={cn("min-w-0 shrink-0", first.length > 0 ? "h-80" : "h-64")}
        viewportClassName="rounded-(--pn-r-3) border border-(--pn-line) bg-(--pn-surface) p-1"
      >
        {first.length > 0 && (
          <div role="group" aria-label="Suggested">
            <PickHeading>Suggested</PickHeading>
            {first.map(({ group, suggestion }) => (
              <PickOption
                key={pickedKey(group)}
                group={group}
                pressed={selectedKeys.has(pickedKey(group))}
                onToggle={onToggle}
                leading={<PlatformGlyph platform={group.type} />}
                detail={suggestion.reason}
                trailing={
                  <span className="shrink-0 text-xs text-(--pn-fg-muted)">
                    <ConfidenceMark confidence={suggestion.confidence} />
                  </span>
                }
              />
            ))}
            <PickHeading>{`All ${platformName[platform]} groups`}</PickHeading>
          </div>
        )}
        {groups === null || (suggested && !suggested.failed && suggested.suggestions === null) ? (
          <div role="status" className="flex items-center gap-2 px-3 py-2.5 text-[13px] text-(--pn-fg-muted)">
            <Spinner /> {groups === null ? "Loading groups…" : "Looking for suggestions…"}
          </div>
        ) : null}
        {rest.map((group) => {
          const tag = group.type === "tg" ? tags.get(group.id) : undefined
          return (
            <PickOption
              key={pickedKey(group)}
              group={group}
              pressed={selectedKeys.has(pickedKey(group))}
              onToggle={onToggle}
              trailing={tag && <span className="shrink-0 font-mono text-xs text-(--pn-fg-muted)">@{tag}</span>}
            />
          )
        })}
        {groups !== null && rest.length === 0 && <SectionEmpty title="No matching groups" className="px-3" />}
      </CustomScrollbar>
    </>
  )
}

function PickHeading({ children }: { children: string }) {
  return <p className="px-3 pt-2.5 pb-1 text-xs font-medium text-(--pn-fg-muted)">{children}</p>
}

type PickOptionProps = {
  group: PickedGroup
  pressed: boolean
  onToggle: (group: PickedGroup) => void
  leading?: React.ReactNode
  detail?: string
  trailing?: React.ReactNode
}

function PickOption({ group, pressed, onToggle, leading, detail, trailing }: PickOptionProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onToggle({ type: group.type, id: group.id, title: group.title })}
      className="flex min-h-10 w-full min-w-0 items-center gap-3 rounded-(--pn-r-2) px-3 py-1.5 text-left text-[13px] text-(--pn-fg) transition-[background-color] duration-120 hover:bg-(--pn-hover) aria-pressed:bg-(--pn-accent-soft) aria-pressed:hover:bg-(--pn-accent-soft-hover)"
    >
      {leading}
      <Hint overflowOnly label={detail ? sensitiveDetails(`${group.title}: ${detail}`) : group.title}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">{group.title}</span>
          {detail && (
            <span className="truncate text-xs text-(--pn-fg-muted)">
              <SensitiveDetails>{detail}</SensitiveDetails>
            </span>
          )}
        </span>
      </Hint>
      {trailing}
      <Check aria-hidden className={cn("size-4 shrink-0 text-(--pn-accent)", pressed ? "opacity-100" : "opacity-0")} />
    </button>
  )
}

type PickSearchProps = { id: string; value: string; onChange: (value: string) => void; placeholder: string }

/** Dialog-local search: not the page search, so no `/` shortcut; the dialog turns Enter-to-submit off with it. */
function PickSearch({ id, value, onChange, placeholder }: PickSearchProps) {
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && value !== "") {
      event.preventDefault()
      event.stopPropagation()
      onChange("")
    }
  }

  return (
    <div className="relative min-w-0 flex-1">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-(--pn-fg-muted)"
      />
      <Input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={placeholder.replace(/…$/, "")}
        autoComplete="off"
        spellCheck={false}
        className={cn("h-9 pl-8 [&::-webkit-search-cancel-button]:appearance-none", fieldControl)}
      />
    </div>
  )
}
