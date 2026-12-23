import type { SearchDoc } from "./search-doc"
import type { SearchKind, SearchKindId } from "./search-kinds"

/**
 * The search itself: every kind is a list in memory, prepared once, so a keystroke only compares strings. Pure, and
 * tested in tests/search.test.mjs.
 */

/** One document, with its text ready to compare. */
export type Entry = {
  kind: SearchKindId
  doc: SearchDoc
  title: string
  /** One per line, so a whole one is told from a part. */
  keys: string
  words: string
}

export type KindIndex = {
  kind: SearchKindId
  /** In the kind's own order, which breaks every tie. */
  entries: readonly Entry[]
  byId: ReadonlyMap<string, Entry>
}

/** What the person typed, ready to compare. */
export type Query = { tokens: readonly string[]; phrase: string }

const ASCII = /^[ -~\n]*$/
const APOSTROPHES = /['’‘`´]/g

/** Lowercase, without accents or apostrophes: "Nicolò D'Angelo" is found by "nicolo dangelo". */
export function fold(text: string) {
  const plain = ASCII.test(text) ? text : text.normalize("NFD").replace(/\p{Diacritic}/gu, "")
  return plain.toLowerCase().replace(APOSTROPHES, "")
}

function identifiers({ keys, facts }: SearchDoc): readonly string[] {
  const named = facts?.flatMap((fact) => (fact.id ? [fact.value.replace(/^@/, "")] : [])) ?? []
  return keys ? [...keys, ...named] : named
}

export function buildIndex(kind: Pick<SearchKind, "id" | "order">, docs: readonly SearchDoc[]): KindIndex {
  const entries = docs.map((doc) => ({
    kind: kind.id,
    doc,
    title: fold(doc.title),
    keys: fold(identifiers(doc).join("\n")),
    words: fold([doc.contact, doc.detail, doc.words].filter(Boolean).join(" ")),
  }))
  // Plain string comparison on the folded text: `localeCompare` takes seconds on every Telegram user.
  entries.sort((a, b) => {
    if (kind.order === "given") return 0
    if (kind.order === "newest" && a.doc.at !== b.doc.at) return (a.doc.at ?? "") < (b.doc.at ?? "") ? 1 : -1
    if (a.doc.past !== b.doc.past) return a.doc.past ? 1 : -1
    return a.title < b.title ? -1 : a.title > b.title ? 1 : 0
  })
  return { kind: kind.id, entries, byId: new Map(entries.map((entry) => [entry.doc.id, entry])) }
}

const MAX_TOKENS = 8
const PROFILE_LINK = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/(?!joinchat\/|\+)([a-z0-9_]+)\/?$/

/** "@Giulia  rossi" → "giulia", "rossi"; a pasted `t.me/username` is its username. */
export function parseQuery(text: string): Query {
  const tokens = fold(text)
    .split(/\s+/)
    .map((token) => (PROFILE_LINK.exec(token)?.[1] ?? token).replace(/^[@#+]+/, ""))
    .filter(Boolean)
    .slice(0, MAX_TOKENS)
  return { tokens, phrase: tokens.join(" ") }
}

const WORD = /[\p{L}\p{N}]/u

function isWordChar(text: string, index: number) {
  const code = text.charCodeAt(index)
  if (code < 128) return (code >= 48 && code <= 57) || (code >= 97 && code <= 122)
  return WORD.test(text[index])
}

type Place = "start" | "word" | "inside"

/** The best place `token` has in `text`: its beginning, the beginning of a word, or anywhere. */
function place(text: string, token: string): Place | null {
  let index = text.indexOf(token)
  if (index < 0) return null
  if (index === 0) return "start"
  while (index >= 0) {
    if (!isWordChar(text, index - 1)) return "word"
    index = text.indexOf(token, index + 1)
  }
  // One or two letters are inside almost everything.
  return token.length > 2 ? "inside" : null
}

const TITLE = { start: 8, word: 6, inside: 3 } satisfies Record<Place, number>
const KEYS = { start: 4, word: 4, inside: 2 } satisfies Record<Place, number>
const WORDS = { start: 2, word: 2, inside: 1 } satisfies Record<Place, number>

/** Zero when a word of the query is nowhere in it. */
function score(entry: Entry, { tokens, phrase }: Query) {
  let total = 0
  for (const token of tokens) {
    const title = place(entry.title, token)
    let best = title ? TITLE[title] : 0
    if (best < KEYS.start && entry.keys) {
      const key = place(entry.keys, token)
      if (key) best = Math.max(best, KEYS[key])
    }
    if (best < WORDS.start && entry.words) {
      const word = place(entry.words, token)
      if (word) best = Math.max(best, WORDS[word])
    }
    if (best === 0) return 0
    total += best
  }
  if (entry.title === phrase) total += 30
  else if (entry.title.startsWith(phrase)) total += 12
  if (tokens.length === 1 && hasLine(entry.keys, phrase)) total += 24
  return total
}

function hasLine(lines: string, line: string) {
  let index = lines.indexOf(line)
  while (index >= 0) {
    const end = index + line.length
    if ((index === 0 || lines[index - 1] === "\n") && (end === lines.length || lines[end] === "\n")) return true
    index = lines.indexOf(line, index + 1)
  }
  return false
}

const NO_ENTRIES: readonly Entry[] = []

/** Every match, the best first. Linear in the kind's size: matches fall into one bucket per score, in list order. */
export function searchIndex(index: KindIndex, query: Query): readonly Entry[] {
  if (query.tokens.length === 0) return index.entries
  return ranked(index.entries, (entry) => score(entry, query))
}

/**
 * How sure a kind's best match is, to order the kinds: 3 for a whole identifier, 2 when each word begins one of its title
 * or an identifier, 1 for anything else. No finer: a hundred Telegram users called just "Anna" don't come before the
 * volunteer Anna Rossi.
 */
export function certainty(entry: Entry, { tokens, phrase }: Query) {
  if (hasLine(entry.keys, phrase)) return 3
  const begins = (text: string, token: string) => (place(text, token) ?? "inside") !== "inside"
  return tokens.every((token) => begins(entry.title, token) || begins(entry.keys, token)) ? 2 : 1
}

function ranked(entries: readonly Entry[], scoreOf: (entry: Entry) => number): readonly Entry[] {
  const buckets: Entry[][] = []
  for (const entry of entries) {
    const points = scoreOf(entry)
    if (points > 0) (buckets[points] ??= []).push(entry)
  }
  if (buckets.length === 0) return NO_ENTRIES
  const found: Entry[] = []
  for (let points = buckets.length - 1; points > 0; points--) {
    for (const entry of buckets[points] ?? []) found.push(entry)
  }
  return found
}

/** Whether one letter added, dropped, changed or swapped with the next makes `token` the beginning of `word`. */
export function nearlyStarts(word: string, token: string) {
  let i = 0
  while (i < token.length && i < word.length && token[i] === word[i]) i++
  if (i === token.length) return true
  const rest = token.slice(i + 1)
  return (
    word.startsWith(rest, i + 1) ||
    word.startsWith(token.slice(i), i + 1) ||
    word.startsWith(rest, i) ||
    (token[i] === word[i + 1] && token[i + 1] === word[i] && word.startsWith(token.slice(i + 2), i + 2))
  )
}

/** When nothing matches: titles one typo away. Only for names; a wrong digit is a different ID. */
export function searchSimilar(index: KindIndex, { tokens }: Query): readonly Entry[] {
  if (!tokens.some((token) => token.length >= 4) || tokens.some((token) => /\d/.test(token))) return NO_ENTRIES
  return ranked(index.entries, (entry) => {
    const words = entry.title.split(" ")
    for (const token of tokens) {
      if (!words.some((word) => (token.length < 4 ? word.startsWith(token) : nearlyStarts(word, token)))) return 0
    }
    return words.length === tokens.length ? 2 : 1
  })
}

export type TextPart = { text: string; match: boolean }

/** `text` split around what the query found in it, for the marks in a result. */
export function highlight(text: string, tokens: readonly string[]): TextPart[] {
  if (tokens.length === 0) return [{ text, match: false }]
  // Folding can drop a character (an accent, an apostrophe): `origin` leads each folded one back.
  let folded = ""
  const origin: number[] = []
  for (let i = 0; i < text.length; i++) {
    const character = fold(text[i])
    for (let k = 0; k < character.length; k++) origin.push(i)
    folded += character
  }
  const marked = new Set<number>()
  for (const token of tokens) {
    const first = folded.indexOf(token)
    let index = first
    while (index > 0 && isWordChar(folded, index - 1)) index = folded.indexOf(token, index + 1)
    if (index < 0 && token.length > 2) index = first
    if (index < 0) continue
    // Whatever folding dropped in between belongs to the match: the apostrophe of "D'Angelo".
    for (let i = origin[index]; i <= origin[index + token.length - 1]; i++) marked.add(i)
  }
  const parts: TextPart[] = []
  for (let i = 0; i < text.length; i++) {
    const match = marked.has(i)
    const last = parts.at(-1)
    if (last && last.match === match) last.text += text[i]
    else parts.push({ text: text[i], match })
  }
  return parts
}

/** Whether the row already shows why it was found; otherwise it says which fact did. */
export function matchedFact(doc: SearchDoc, tokens: readonly string[]) {
  const shown = fold([doc.title, doc.contact, doc.detail].filter(Boolean).join(" "))
  const missing = tokens.filter((token) => !shown.includes(token))
  if (missing.length === 0) return null
  return (
    doc.facts?.find((fact) => {
      const value = fold(fact.value)
      return missing.some((token) => value.includes(token) || value.replace(/\W/g, "").includes(token))
    }) ?? null
  )
}
