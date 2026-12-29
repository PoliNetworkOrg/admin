import { useMemo } from "react"

import { InlineAlert, LanguageTag } from "@/components/primitives"

import { LANGUAGE_LABELS } from "./blog-format"
import { changesSince, diffParts, onlyInText } from "./publication-format"
import { type Language, LANGUAGES, type PostDraft, type PostTag, type PublishedContent } from "./types"

/** What changes on the website when the draft replaces the version already published. */
export function PublicationDiff({
  published,
  draft,
  tags,
}: {
  published: NonNullable<PublishedContent>
  draft: PostDraft
  /** The draft's own tags, for their names. */
  tags: PostTag[]
}) {
  const changes = useMemo(() => changesSince(published, draft), [published, draft])
  const added = tags.filter((tag) => changes.tags.added.includes(tag.id))
  const nothing =
    LANGUAGES.every((language) => changes[language].length === 0) &&
    !changes.cover &&
    added.length + changes.tags.removed.length === 0
  return (
    <section aria-label="Che cosa cambia" className="flex flex-col gap-3">
      <h3 className="text-[13px] font-medium">Che cosa cambia rispetto alla versione pubblicata</h3>
      {changes.onlyIn && <InlineAlert tone="warning">{onlyInText(changes.onlyIn)}</InlineAlert>}
      {nothing && <p className="text-[13px] text-(--pn-fg-muted)">Niente: testi, tag e copertina sono gli stessi.</p>}
      {LANGUAGES.map(
        (language) =>
          changes[language].length > 0 && (
            <LanguageChanges key={language} language={language} changes={changes[language]} />
          )
      )}
      {changes.cover && <p className="text-[13px]">La copertina cambia.</p>}
      {added.length > 0 && (
        <p className="text-[13px] wrap-anywhere">Tag aggiunti: {added.map((tag) => tag.nameIt).join(", ")}</p>
      )}
      {changes.tags.removed.length > 0 && (
        <p className="text-[13px] wrap-anywhere">
          Tag tolti: {changes.tags.removed.map((tag) => tag.nameIt).join(", ")}
        </p>
      )}
    </section>
  )
}

function LanguageChanges({
  language,
  changes,
}: {
  language: Language
  changes: { label: string; before: string; after: string }[]
}) {
  return (
    <div className="overflow-hidden rounded-(--pn-r-4) border border-(--pn-line)">
      <h4 className="flex items-center gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-3 py-2 text-[13px] font-medium">
        <LanguageTag lang={language} />
        {LANGUAGE_LABELS[language]}
      </h4>
      <dl className="divide-y divide-(--pn-line)">
        {changes.map(({ label, before, after }) => (
          <div key={label} className="flex flex-col gap-1 px-3 py-2.5">
            <dt className="text-xs text-(--pn-fg-muted) first-letter:uppercase">{label}</dt>
            <dd lang={language} data-private="" className="text-[13px] leading-5 wrap-anywhere whitespace-pre-wrap">
              <TextDiff before={before} after={after} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function TextDiff({ before, after }: { before: string; after: string }) {
  const parts = useMemo(() => diffParts(before, after), [before, after])
  return parts.map(({ kind, text }, index) => {
    if (kind === "removed")
      return (
        <del key={index} className="rounded-sm bg-(--pn-danger-bg) text-(--pn-danger-fg)">
          {text}
        </del>
      )
    if (kind === "added")
      return (
        <ins key={index} className="rounded-sm bg-(--pn-success-bg) text-(--pn-success-fg) no-underline [del+&]:ml-0.5">
          {text}
        </ins>
      )
    return (
      <span key={index} className={kind === "skipped" ? "px-1 text-(--pn-fg-muted)" : undefined}>
        {text}
      </span>
    )
  })
}
