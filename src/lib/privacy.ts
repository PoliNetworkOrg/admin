/**
 * Privacy mode's text: what replaces a value on screen while the dashboard is shown to outsiders. Nothing here depends on
 * the page, so the server renders the same replacement the browser hydrates.
 */

/** Kept in a cookie, not localStorage: the server reads it and never sends the real values as text. */
export const PRIVACY_COOKIE = "polinetwork-privacy"
/** On `<html>`: "on" while privacy mode is active. */
export const PRIVACY_ATTRIBUTE = "data-privacy"

const UPPER = "ABCDEFGHLMNOPRSTUVZ"
const LOWER = "abcdeghilmnoprstuvz"
const DIGITS = "0123456789"

/** Another character of `alphabet`, never `original`. */
function pick(alphabet: string, original: string, random: number) {
  const candidate = alphabet[random % alphabet.length]
  return candidate === original ? alphabet[(random + 1) % alphabet.length] : candidate
}

/**
 * `text` with every letter and digit replaced by another one: same length, case and separators, so the layout stays, and
 * always the same result for the same text. It is drawn blurred, never on its own: it reads like a real value.
 */
export function redact(text: string) {
  // FNV-1a over the whole text seeds a small generator, so equal characters don't map to equal characters.
  let state = 2166136261
  for (const character of text) state = Math.imul(state ^ (character.codePointAt(0) ?? 0), 16777619) >>> 0
  return Array.from(text, (character) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const random = state >>> 16
    if (/\p{N}/u.test(character)) return pick(DIGITS, character, random)
    if (/\p{Lu}/u.test(character)) return pick(UPPER, character, random)
    return /\p{L}/u.test(character) ? pick(LOWER, character, random) : character
  }).join("")
}

/** One piece of a sentence, and whether it is a value to hide. */
export type SentencePart = { text: string; sensitive: boolean }

/** Emails, @usernames and numbers ("1,318", "57%", "3/12"). */
const DETAILS = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+|@[\p{L}\p{N}_]+|\p{N}[\p{N}.,/:]*\p{N}|\p{N}/gu

/** Splits a sentence around its emails, @usernames and numbers: "680 groups managed" hides only the 680. */
export function sentenceParts(sentence: string): SentencePart[] {
  const parts: SentencePart[] = []
  let end = 0
  for (const match of sentence.matchAll(DETAILS)) {
    if (match.index > end) parts.push({ text: sentence.slice(end, match.index), sensitive: false })
    parts.push({ text: match[0], sensitive: true })
    end = match.index + match[0].length
  }
  if (end < sentence.length) parts.push({ text: sentence.slice(end), sensitive: false })
  return parts
}

/** Whether a `Cookie` header (or `document.cookie`) turns privacy mode on. */
export function privacyFromCookies(cookies: string) {
  return cookies.split(";").some((cookie) => cookie.trim() === `${PRIVACY_COOKIE}=on`)
}
