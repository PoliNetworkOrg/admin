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

const EMAIL = String.raw`[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+`
const USERNAME = String.raw`@[\p{L}\p{N}_]+`
/** A People record's ID ("P-0142"), an account's UUID, a phone number with its prefix. */
const RECORD_ID = String.raw`P-\p{N}{4}`
const UUID = String.raw`[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}`
const PHONE = String.raw`\+\p{N}[\p{N} ]{6,}\p{N}`
/** A Telegram ID or a codice fiscale: five or more digits in one word, where a count has separators ("18,420"). */
const LONG_ID = String.raw`-?(?=(?:\p{L}*\p{N}){5})[\p{L}\p{N}]+`
/** A member number, padded with zeros ("0042"), not the end of "1,000". */
const PADDED = String.raw`(?<![\p{N}.,])0\p{N}{2,}`
/** Any number ("1,318", "57%", "3/12"). */
const NUMBER = String.raw`\p{N}[\p{N}.,/:]*\p{N}|\p{N}`

const identifiers = [EMAIL, USERNAME, RECORD_ID, UUID, PHONE, LONG_ID, PADDED].join("|")
const IDENTIFIERS = new RegExp(identifiers, "gu")
const IDENTIFIERS_AND_NUMBERS = new RegExp(`${identifiers}|${NUMBER}`, "gu")

/**
 * Splits a sentence around its emails, @usernames and identifiers: "@anna left 12 groups" hides only the username.
 * `numbers` hides every number too, for texts that may write a member number like a count.
 */
export function sentenceParts(sentence: string, numbers = false): SentencePart[] {
  const parts: SentencePart[] = []
  let end = 0
  for (const match of sentence.matchAll(numbers ? IDENTIFIERS_AND_NUMBERS : IDENTIFIERS)) {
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
