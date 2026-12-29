/**
 * What the preview does with a body before Markdown reads it, and with its links after: the same limits and addresses
 * the backend accepts (its `docs/blog.md`).
 */
const SITE = "https://polinetwork.org"

const MAX_LINES = 5_000
/** Quotes and lists opened on one line. */
const MAX_NESTING = 10
/** Formatting marks, and characters, between two blank lines. */
const MAX_DELIMITERS = 1_000
const MAX_BLOCK = 10_000

/** Whether reading it would hold up the page: the parser's time grows with the square of each of these. */
export function isTooComplex(source: string) {
  let delimiters = 0
  let block = 0
  const lines = source.split(/\r\n|\r|\n/)
  if (lines.length > MAX_LINES) return true
  return lines.some((text) => {
    const blank = !text.trim()
    delimiters = blank ? 0 : delimiters + (text.match(/[*_~`[\]]|<[!?]|www\./g)?.length ?? 0)
    block = blank ? 0 : block + text.length
    const containers = /^(?:[ \t]*(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t]|$)))+/.exec(text)?.[0]
    const nesting = containers?.match(/[>+*-]|\d+/g)?.length ?? 0
    return delimiters > MAX_DELIMITERS || block > MAX_BLOCK || nesting > MAX_NESTING
  })
}

/** Where a link of a post leads from the preview; null for an address a post can't have. */
export function linkTarget(url: string): string | null {
  if (/^https?:\/\//i.test(url)) return URL.canParse(url) ? url : null
  if (/^mailto:\S+$/i.test(url)) return url
  // URL parsing removes tabs and line breaks, and reads backslashes as slashes: `/\example.org` is another site.
  if (!/^\/(?![/\\])/.test(url.replace(/[\t\r\n]/g, "")) || !URL.canParse(url, SITE)) return null
  const page = new URL(url, SITE)
  return page.origin === SITE ? page.href : null
}

/** The id in an uploaded image's address (`image:123`), as the backend reads it. */
export function imageId(url: string): number | null {
  const id = Number(/^image:([1-9]\d{0,9})$/.exec(url)?.[1])
  return id <= 2_147_483_647 ? id : null
}
