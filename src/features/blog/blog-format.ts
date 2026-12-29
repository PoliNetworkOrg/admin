import type { StatusTone } from "@/components/primitives"

import { type MarkdownProblem, POST_STATES } from "./blog.validation"
import type { Language, PostDraft, PostField, PostState, PostSummary } from "./types"

export const STATE_LABELS = {
  draft: "Bozza",
  review: "In revisione",
  scheduled: "Programmato",
  published: "Pubblicato",
  changed: "Pubblicato con modifiche",
} satisfies Record<PostState, string>

export const STATE_TONES = {
  draft: "neutral",
  review: "warning",
  scheduled: "brand",
  published: "success",
  changed: "success",
} satisfies Record<PostState, StatusTone>

export const LANGUAGE_LABELS = { it: "Italiano", en: "Inglese" } satisfies Record<Language, string>

/** The draft's fields for one language. */
export const FIELDS = {
  it: { title: "titleIt", summary: "summaryIt", body: "bodyIt" },
  en: { title: "titleEn", summary: "summaryEn", body: "bodyEn" },
} as const satisfies Record<Language, Record<"title" | "summary" | "body", keyof PostDraft & PostField>>

const sameText = (a: string, b: string) => a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ")

/**
 * What a language still lacks for the post to be published, as the backend counts it: a text that is empty, or an
 * English one identical to the Italian, which was copied and not translated.
 */
export function missingIn(language: Language, draft: PostDraft): string[] {
  const text = (part: "title" | "summary" | "body") => {
    const own = draft[FIELDS[language][part]]
    if (!own.trim()) return "empty"
    return language === "en" && sameText(own, draft[FIELDS.it[part]]) ? "copied" : null
  }
  const parts = [
    { label: "titolo", problem: text("title") },
    { label: "riassunto", problem: text("summary") },
    { label: "testo", problem: text("body") },
  ]
  return parts.flatMap(({ label, problem }) =>
    problem === null ? [] : [problem === "copied" ? `${label} da tradurre` : label]
  )
}

const PROBLEM_TEXTS = {
  RAW_HTML: "L’HTML non è ammesso. Per mostrare un tag scrivi \\< o usa il codice.",
  HEADING_LEVEL: "Usa i titoli dal livello 2 (##): il livello 1 è il titolo del post.",
  LINK_ADDRESS: "Il link deve iniziare con https://, http://, mailto: o con / per una pagina del sito.",
  IMAGE_ADDRESS: "Le immagini si inseriscono solo caricandole nel post.",
  IMAGE_NOT_FOUND: "Questa immagine non è stata caricata in questo post.",
  TOO_COMPLEX: "Troppa formattazione in un punto solo: dividi il testo con qualche riga vuota.",
} satisfies Record<MarkdownProblem, string>

export function problemText(problem: string) {
  return new Map<string, string>(Object.entries(PROBLEM_TEXTS)).get(problem) ?? "Questa parte non è ammessa in un post."
}

const REFUSALS = new Map([
  ["NOT_ALLOWED", "Non puoi più modificare questo post."],
  ["POST_NOT_FOUND", "Questo post non esiste più, o non puoi più aprirlo."],
  ["TAG_NOT_FOUND", "Uno dei tag scelti è stato eliminato: toglilo dal post."],
  ["IMAGE_NOT_FOUND", "La copertina non è un’immagine di questo post."],
  ["SLUG_TAKEN", "Questo indirizzo è già di un altro post, o lo è stato."],
  ["BODY_TOO_LONG", "Il testo supera i 50.000 caratteri: accorcialo per salvarlo."],
  [
    "INVALID_TEXT",
    "Il testo contiene caratteri che non si possono salvare. Prova a riscrivere l’ultima parte incollata.",
  ],
])

/** Why the backend, or the check before it, refused a change that trying again won't fix. */
export function refusalText(reason: string) {
  return REFUSALS.get(reason) ?? "Il post non è stato salvato."
}

export const POST_STATE_ITEMS = POST_STATES.map((value) => ({ value, label: STATE_LABELS[value] }))

/** What to call a post in the dashboard: its Italian title, the English one while that is all there is. */
export function postTitle({ titleIt, titleEn }: Pick<PostSummary, "titleIt" | "titleEn">) {
  return titleIt || titleEn || "Senza titolo"
}
