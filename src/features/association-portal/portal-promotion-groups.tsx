// Choosing the groups of a promotion (admin#296): the search a representative and a reviewer use, the groups already
// chosen, and the first date the 15-day rule leaves free in them.

import { useServerFn } from "@tanstack/react-start"
import { Check, Search, X } from "lucide-react"
import { type ReactNode, useEffect, useId, useRef, useState } from "react"

import { FormField, InlineAlert, PlatformGlyph } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { formatMoment } from "./portal-dates"
import { type GroupRef, groupKey, POSTED_BY_HAND } from "./portal-promotions"
import type { PromotionFoundGroup, PromotionFreeDate, PromotionTargetGroup } from "./portal.contract"
import { getPromotionFreeDate } from "./promotion.functions"

/** A group the search shows; `tag` only for a reviewer, who also finds the groups kept out of the public list. */
export type SearchedGroup = PromotionFoundGroup & { tag?: string | null }

/** The backend answers with this many groups at most. */
const FOUND_MAX = 20

/** Telegram and WhatsApp groups by name: each result is a toggle, so more than one can be chosen from a search. */
export function GroupSearch({
  label,
  hint,
  placeholder = "Nome del gruppo",
  search,
  chosen,
  taken,
  full = false,
  onToggle,
}: {
  label: string
  hint?: string
  placeholder?: string
  search: (query: string) => Promise<SearchedGroup[]>
  /** `groupKey` of the groups this destination has. */
  chosen: ReadonlySet<string>
  /** `groupKey` of those another destination has: a request names each group once. */
  taken?: ReadonlySet<string>
  /** No more groups fit in the request. */
  full?: boolean
  onToggle: (group: SearchedGroup) => void
}) {
  const id = useId()
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<SearchedGroup[] | null>(null)
  const [error, setError] = useState("")
  const [searching, setSearching] = useState(false)
  const latest = useRef(0)
  async function run() {
    if (query.trim().length < 2) {
      setError("Scrivi almeno 2 caratteri del nome.")
      return
    }
    const call = ++latest.current
    setError("")
    setSearching(true)
    try {
      const found = await search(query.trim())
      if (call === latest.current) setResults(found)
    } catch (caught) {
      console.error(caught)
      if (call === latest.current) setError(caught instanceof Error ? caught.message : "Impossibile cercare i gruppi.")
    } finally {
      if (call === latest.current) setSearching(false)
    }
  }
  return (
    <FormField htmlFor={id} label={label} hint={hint} error={error}>
      <div className="space-y-2">
        <div className="flex gap-2">
          <Input
            id={id}
            type="search"
            enterKeyHint="search"
            value={query}
            maxLength={100}
            placeholder={placeholder}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return
              e.preventDefault()
              void run()
            }}
          />
          <Button variant="outline" disabled={searching} onClick={() => void run()}>
            <Search data-icon="inline-start" aria-hidden />
            {searching ? "Ricerca…" : "Cerca"}
          </Button>
        </div>
        <p role="status" className="sr-only">
          {results &&
            (results.length === 0
              ? "Nessun gruppo trovato"
              : results.length === 1
                ? "1 gruppo trovato"
                : `${results.length} gruppi trovati`)}
        </p>
        {results && (
          <ul
            aria-label="Gruppi trovati"
            className="max-h-64 space-y-0.5 overflow-y-auto rounded-lg border border-(--pn-line) p-1"
          >
            {results.length === 0 && (
              <li className="px-2 py-1.5 text-sm text-(--pn-fg-muted)">Nessun gruppo trovato.</li>
            )}
            {results.map((group) => {
              const key = groupKey(group)
              const pressed = chosen.has(key)
              const elsewhere = !pressed && !!taken?.has(key)
              const details = [
                elsewhere && "Già scelto per un altro destinatario",
                group.platform === "wa" && POSTED_BY_HAND,
                group.tag && `@${group.tag}`,
                ...group.labels,
              ].filter(Boolean)
              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-pressed={pressed}
                    disabled={elsewhere || (full && !pressed)}
                    onClick={() => onToggle(group)}
                    className="flex min-h-10 w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-(--pn-hover) disabled:opacity-60 disabled:hover:bg-transparent aria-pressed:bg-(--pn-accent-soft) aria-pressed:hover:bg-(--pn-accent-soft-hover)"
                  >
                    <PlatformGlyph platform={group.platform} />
                    <span className="min-w-0 flex-1">
                      <span className="block wrap-anywhere">{group.title}</span>
                      {details.length > 0 && (
                        <span className="block text-xs wrap-anywhere text-(--pn-fg-muted)">{details.join(" · ")}</span>
                      )}
                    </span>
                    {pressed && <Check aria-hidden className="size-4 shrink-0" />}
                  </button>
                </li>
              )
            })}
            {results.length >= FOUND_MAX && (
              <li className="px-2 py-1.5 text-xs text-(--pn-fg-muted)">
                Potrebbero essercene altri: scrivi un nome più preciso.
              </li>
            )}
          </ul>
        )}
      </div>
    </FormField>
  )
}

/** The groups and channels chosen for a destination, each with what must be known of it and a button to remove it. */
export function ChosenGroups<T extends { title: string }>({
  label,
  items,
  refOf,
  note,
  onRemove,
}: {
  label: string
  items: readonly T[]
  /** The group an item is; null for a channel known only by name. */
  refOf: (item: T) => GroupRef | null
  /** A warning about an item, under its name. */
  note?: (item: T) => ReactNode
  onRemove: (item: T) => void
}) {
  if (!items.length) return null
  return (
    <ul className="space-y-1" aria-label={label}>
      {items.map((item) => {
        const ref = refOf(item)
        return (
          <li
            key={ref ? groupKey(ref) : `title:${item.title}`}
            className="flex min-h-10 items-center gap-2.5 rounded-lg border border-(--pn-line) py-1 pr-1 pl-2.5 text-sm"
          >
            {ref && <PlatformGlyph platform={ref.platform} />}
            <span className="min-w-0 flex-1">
              <span className="block wrap-anywhere">{item.title}</span>
              <GroupNotes group={ref}>{note?.(item)}</GroupNotes>
            </span>
            <button
              type="button"
              aria-label={`Togli ${item.title}`}
              className="grid size-8 shrink-0 place-items-center rounded-md text-(--pn-fg-muted) hover:bg-(--pn-hover)"
              onClick={(e) => {
                // The button goes with its row: the keyboard moves to the next one, or back to the search.
                const row = e.currentTarget.closest("li")
                const next =
                  (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector("button") ??
                  row?.parentElement?.parentElement?.querySelector<HTMLElement>("input[type=search]")
                onRemove(item)
                next?.focus()
              }}
            >
              <X aria-hidden className="size-4" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Under a group's name: that a WhatsApp one is posted by hand, and `children`, a warning about it. */
export function GroupNotes({ group, children }: { group: GroupRef | null; children?: ReactNode }) {
  return (
    <>
      {group?.platform === "wa" && <span className="block text-xs text-(--pn-fg-muted)">{POSTED_BY_HAND}</span>}
      {children}
    </>
  )
}

/** For a reviewer: nothing in the directory ties the group to the destination it was chosen for. */
export function UnlinkedNote() {
  return (
    <span className="block text-xs text-(--pn-warning-fg)">
      Non risulta collegato a questo destinatario: controlla che sia quello giusto.
    </span>
  )
}

/**
 * Under the desired date: which of the chosen groups the 15-day rule keeps taken then, and the first date free in all
 * of them, never whose promotion it is. Says nothing while every group is free.
 */
export function FreeDateNotice({
  associationId,
  groups,
  at,
  onUse,
}: {
  associationId: string
  groups: readonly PromotionTargetGroup[]
  /** The desired date; null while it is incomplete. */
  at: string | null
  onUse: (at: string) => void
}) {
  const find = useServerFn(getPromotionFreeDate)
  const [answer, setAnswer] = useState<{ question: string; free: PromotionFreeDate | null } | null>(null)
  const question = at && groups.length ? JSON.stringify([associationId, at, groups.map(groupKey)]) : null
  useEffect(() => {
    if (!question || !at) return
    let current = true
    // A date or a time is typed one key at a time: ask once it has stopped changing.
    const timer = setTimeout(() => {
      find({ data: { associationId, groups: groups.map(({ platform, id }) => ({ platform, id })), at } })
        .then((free) => {
          if (current) setAnswer({ question, free })
        })
        .catch((error) => {
          console.error(error)
          if (current) setAnswer({ question, free: null })
        })
    }, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // `question` holds what the call reads.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [question, find])
  const known = answer && answer.question === question ? answer : null
  const free = known?.free
  // The form has no seconds: rounded down, the date would still be a moment too early.
  const first = free && new Date(Math.ceil(Date.parse(free.at) / 60_000) * 60_000).toISOString()
  const taken =
    free && at
      ? groups.filter((group) => free.groups.some((g) => groupKey(g) === groupKey(group) && isLater(g.freeAt, at)))
      : []
  return (
    <div aria-live="polite">
      {known && !free && (
        <InlineAlert tone="neutral">
          Non è stato possibile controllare se i gruppi scelti sono liberi in questa data: lo controlla PoliNetwork
          prima di approvare.
        </InlineAlert>
      )}
      {free && first && at && isLater(free.at, at) && (
        <InlineAlert tone="warning">
          <p>
            In questa data{" "}
            {taken.length === 1 ? "un gruppo scelto non è libero" : "alcuni gruppi scelti non sono liberi"}: due
            promozioni nello stesso gruppo devono distare almeno 15 giorni.
          </p>
          <ul className="mt-1 list-disc pl-5">
            {taken.map((group) => (
              <li key={groupKey(group)} className="wrap-anywhere">
                {group.title}
              </li>
            ))}
          </ul>
          <p className="mt-1">
            Prima data libera in tutti i gruppi scelti: <strong>{formatMoment(first)}</strong>.
          </p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => onUse(first)}>
            Usa questa data
          </Button>
        </InlineAlert>
      )}
    </div>
  )
}

const isLater = (a: string, b: string) => Date.parse(a) > Date.parse(b)
