import { diffWordsWithSpace } from "diff"

import { romeMoment, romeParts } from "@/features/association-portal/portal-dates"
import { OwnWordsError } from "@/lib/errors"

import type { Autosave } from "./autosave"
import { FIELDS, LANGUAGE_LABELS } from "./blog-format"
import type { PostAnswer } from "./blog.validation"
import {
  type Language,
  LANGUAGES,
  type PostDetail,
  type PostDraft,
  type PostField,
  type PublishedContent,
} from "./types"

const REFUSALS = new Map([
  ["NOT_ALLOWED", "Non hai più il permesso di farlo."],
  ["POST_NOT_FOUND", "Questo post non esiste più, o non puoi più aprirlo."],
  ["NO_CHANGES", "Il post è già online così com’è: non c’è niente da rivedere."],
  ["NOT_IN_REVIEW", "Il post non è più in revisione: l’autore l’ha ritirato o qualcuno ha già deciso."],
  ["NOT_PUBLISHED", "Il post non è più online né programmato."],
  ["ALREADY_ONLINE", "Il post è già andato online: chiudi e riapri questa finestra per pubblicare le modifiche."],
  ["DATE_IN_PAST", "Questa data è già passata: scegline una futura."],
  ["INCOMPLETE", "Manca qualcosa per pubblicare: chiudi e riapri questa finestra per vedere che cosa."],
  ["AUTHOR_WITHOUT_NAME", "L’autore non ha un nome in PoliNetwork Auth, e un post non può uscire senza."],
  ["DIRECTORY_UNAVAILABLE", "PoliNetwork Auth non risponde, e da lì arriva il nome dell’autore. Riprova tra poco."],
  ["SLUG_TAKEN", "L’indirizzo del post è appena stato preso da un altro: scegline uno e riprova."],
  ["TAG_SLUG_TAKEN", "Esiste già un tag con questo nome, o con uno molto simile."],
  ["TAG_NOT_FOUND", "Questo tag è già stato eliminato."],
])

/** Why a post could not be reviewed, published or deleted, or a tag changed. */
export function actionRefusalText(reason: string) {
  return REFUSALS.get(reason) ?? "L’operazione non è riuscita."
}

/**
 * Does `action` on the revision that was looked at, never on one saved since. What was written on this page meanwhile
 * is saved and only needs another look: it is not a conflict, which would stop the saves.
 */
export const onShown = <T extends PostAnswer>(
  autosave: Pick<Autosave<PostDraft>, "withSaved">,
  shown: number,
  action: (signal: AbortSignal) => Promise<T>
) =>
  autosave.withSaved(async (revision, signal) => {
    if (revision !== shown)
      throw new OwnWordsError("Il testo è cambiato mentre lo guardavi, ed è salvato. Chiudi e ripeti per rivederlo.")
    return action(signal)
  })

const TEXT_PARTS = [
  ["title", "titolo"],
  ["summary", "riassunto"],
  ["body", "testo"],
] as const

/** Where the editor shows a text that needs work. A body can say on which line. */
export type TextPlace = { language: Language; part: "title" | "summary" | "body" | "cover"; line?: number }
export type MissingItem = { label: string; place: TextPlace }

/** Everything the post still needs to be published, each with where to write it, the Italian first. */
export function missingItems({ missing, missingAlts, draft }: PostDetail): MissingItem[] {
  return LANGUAGES.flatMap((language) => {
    const cover: PostField = language === "it" ? "coverAltIt" : "coverAltEn"
    const { body } = FIELDS[language]
    return [
      ...TEXT_PARTS.flatMap(([part, name]) => {
        const field = FIELDS[language][part]
        if (!missing.includes(field)) return []
        // Not empty, so it is the Italian text again.
        return [{ label: draft[field].trim() ? `${name} da tradurre` : name, place: { language, part } }]
      }),
      ...(missing.includes(cover)
        ? [{ label: "testo alternativo della copertina", place: { language, part: "cover" as const } }]
        : []),
      ...missingAlts
        .filter(({ field }) => field === body)
        .map(({ line }) => ({
          label: `testo alternativo dell’immagine alla riga ${line}`,
          place: { language, part: "body" as const, line },
        })),
    ]
  })
}

type Published = NonNullable<PublishedContent>
type TextChange = { label: string; before: string; after: string }

/** What publishing the draft would change on the website, by language, with the tags and the cover on their own. */
export function changesSince(published: Published, draft: PostDraft) {
  const texts = (language: Language): TextChange[] => {
    const alt = language === "it" ? "altIt" : "altEn"
    return [
      ...TEXT_PARTS.map(([part, name]) => {
        const field = FIELDS[language][part]
        return { label: name, before: published[field], after: draft[field] }
      }),
      {
        label: "testo alternativo della copertina",
        before: published.cover?.[alt] ?? "",
        after: draft.cover?.[alt] ?? "",
      },
    ].filter(({ before, after }) => before !== after)
  }
  const changes = { it: texts("it"), en: texts("en") }
  const [only, ...others] = LANGUAGES.filter((language) => changes[language].length > 0)
  return {
    ...changes,
    /** The language whose text changed while the other's stayed: probably a translation left behind. */
    onlyIn: only && others.length === 0 ? only : null,
    cover: published.cover?.imageId !== draft.cover?.imageId,
    tags: {
      added: draft.tagIds.filter((id) => published.tags.every((tag) => tag.id !== id)),
      removed: published.tags.filter((tag) => !draft.tagIds.includes(tag.id)),
    },
  }
}

export function onlyInText(language: Language) {
  const other = LANGUAGE_LABELS[language === "it" ? "en" : "it"].toLowerCase()
  return `È cambiato solo il testo in ${LANGUAGE_LABELS[language].toLowerCase()}: controlla che quello in ${other} dica ancora la stessa cosa.`
}

/** How much of an unchanged stretch stays around a change. */
const CONTEXT = 120
/** Past this many changed words the two texts have little in common, and comparing them takes long. */
const MAX_EDITS = 2_000

export type DiffPart = { kind: "same" | "added" | "removed" | "skipped"; text: string }

/** The two texts as one, word by word, without what is far from any change. */
export function diffParts(before: string, after: string): DiffPart[] {
  const parts = diffWordsWithSpace(before, after, { maxEditLength: MAX_EDITS })
  if (!parts)
    return [
      { kind: "removed", text: before },
      { kind: "added", text: after },
    ]
  return parts.flatMap(({ value, added, removed }, index): DiffPart[] => {
    if (added || removed) return [{ kind: added ? "added" : "removed", text: value }]
    const head = index === 0 ? "" : value.slice(0, CONTEXT)
    const tail = index === parts.length - 1 ? "" : value.slice(-CONTEXT)
    if (value.length <= head.length + tail.length + CONTEXT) return [{ kind: "same", text: value }]
    return [
      { kind: "same" as const, text: head },
      { kind: "skipped" as const, text: "[…]" },
      { kind: "same" as const, text: tail },
    ].filter(({ text }) => text)
  })
}

/**
 * The instant of a day and time in Rome; null until both are there. Left as they were they keep the scheduled one: in
 * the hour that repeats when clocks go back they name two, and the first can only be scheduled elsewhere.
 */
export function chosenMoment({ day, time }: { day: string; time: string }, scheduledAt: string | null) {
  if (!day || !time) return null
  const scheduled = romeParts(scheduledAt)
  return scheduledAt && scheduled.day === day && scheduled.time === time ? scheduledAt : romeMoment(day, time)
}

/**
 * Whether to ask for the title before deleting: always when it is online or scheduled. The backend doesn't say that a
 * post was online once, but such a post kept its address, so one with an address asks too.
 */
export function asksTitle({ publication, slug }: Pick<PostDetail, "publication" | "slug">, canManage: boolean) {
  return publication !== null || (canManage && slug !== null)
}
