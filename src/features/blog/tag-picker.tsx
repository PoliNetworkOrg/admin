import { X } from "lucide-react"
import { useState } from "react"

import {
  Chip,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  fieldHintId,
  useFocusAfterRemoval,
} from "@/components/primitives"

import { POST_LIMITS } from "./blog.validation"
import type { PostTag } from "./types"

/** The post's tags as removable chips, and a searchable list of the others. */
export function TagPicker({
  id,
  tags,
  value,
  onChange,
  readOnly,
}: {
  id: string
  tags: readonly PostTag[]
  value: readonly number[]
  onChange: (ids: number[]) => void
  readOnly: boolean
}) {
  const [search, setSearch] = useState("")
  const chipFocus = useFocusAfterRemoval<HTMLDivElement>("li")
  const byId = new Map(tags.map((tag) => [tag.id, tag]))
  const full = value.length >= POST_LIMITS.tags
  return (
    <div ref={chipFocus.surfaceRef} className="flex flex-col gap-2">
      {value.length > 0 && (
        <ul aria-label="Tag scelti" className="flex flex-wrap gap-1.5">
          {value.map((tagId) => {
            const name = byId.get(tagId)?.nameIt ?? "Tag eliminato"
            return (
              <li key={tagId} className="max-w-full min-w-0">
                <Chip className="h-7 max-w-full gap-1 pr-0.5 text-[13px]">
                  <span className={readOnly ? "truncate pr-1.5" : "truncate"}>{name}</span>
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label={`Togli ${name}`}
                      onClick={(event) => {
                        // The last chip takes the list with it: the search field is what remains.
                        if (value.length === 1) document.getElementById(id)?.focus()
                        else chipFocus.capture(event.currentTarget, { restore: true })
                        onChange(value.filter((other) => other !== tagId))
                      }}
                      className="grid size-6 shrink-0 place-items-center rounded-full text-(--pn-fg-muted) hover:bg-(--pn-hover) hover:text-(--pn-fg)"
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  )}
                </Chip>
              </li>
            )
          })}
        </ul>
      )}
      {readOnly ? (
        value.length === 0 && <p className="text-[14px] text-(--pn-fg-muted)">Nessun tag</p>
      ) : (
        <Combobox
          multiple
          items={tags}
          value={tags.filter((tag) => value.includes(tag.id))}
          inputValue={search}
          onInputValueChange={setSearch}
          onValueChange={(chosen: PostTag[], details) => {
            // Base UI clears the selection on Escape with the list closed.
            if (details.reason === "escape-key") return details.cancel()
            const ids = chosen.map((tag) => tag.id)
            // The order they were chosen in, with a tag the list no longer has still there to be taken off.
            const kept = value.filter((tagId) => ids.includes(tagId) || !byId.has(tagId))
            const next = [...kept, ...ids.filter((tagId) => !value.includes(tagId))]
            if (next.length <= POST_LIMITS.tags || next.length < value.length) onChange(next)
            setSearch("")
          }}
          itemToStringLabel={(tag: PostTag) => tag.nameIt}
          itemToStringValue={(tag: PostTag) => String(tag.id)}
          isItemEqualToValue={(tag: PostTag, other: PostTag) => tag.id === other.id}
          autoHighlight
        >
          <ComboboxInput
            id={id}
            listLabel="tag"
            triggerLabel="Mostra i tag"
            placeholder={full ? `Al massimo ${POST_LIMITS.tags} tag` : "Aggiungi un tag…"}
            aria-describedby={fieldHintId(id)}
          />
          <ComboboxContent>
            <ComboboxEmpty>{tags.length > 0 ? "Nessun tag corrisponde." : "Il blog non ha ancora tag."}</ComboboxEmpty>
            <ComboboxList>
              {(tag: PostTag) => (
                <ComboboxItem key={tag.id} value={tag} disabled={full && !value.includes(tag.id)}>
                  {tag.nameIt}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
    </div>
  )
}
