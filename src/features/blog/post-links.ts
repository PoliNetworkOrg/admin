import type { Language, PostSummary } from "./types"

type Addressed = Pick<
  PostSummary,
  "urlIt" | "urlEn" | "shortUrlIt" | "shortUrlEn" | "shortLinksEnabled" | "publication"
>

export type PostLink = {
  language: Language
  /** What to copy and share: the short link, or the full address while there is none. */
  url: string
  short: boolean
}

/**
 * The post's links, one for each language that has an address. The short ones come from the backend: never build them.
 */
export function postLinks(post: Addressed): PostLink[] {
  return (
    [
      ["it", post.shortUrlIt, post.urlIt],
      ["en", post.shortUrlEn, post.urlEn],
    ] as const
  ).flatMap(([language, short, full]) => {
    const url = short ?? full
    return url ? [{ language, url, short: short !== null }] : []
  })
}

/** Online, with a short link the shortener doesn't have yet: it takes a moment after the publication. */
export function isShortLinkPending(post: Addressed) {
  return (
    post.publication?.online === true &&
    post.shortLinksEnabled &&
    (post.shortUrlIt === null || post.shortUrlEn === null)
  )
}

/** The post with the short links of a later reading, and whether there are any: they may have been turned off. */
export function withShortLinks<P extends Addressed>(
  post: P,
  { shortUrlIt, shortUrlEn, shortLinksEnabled }: Addressed
): P {
  return { ...post, shortUrlIt, shortUrlEn, shortLinksEnabled }
}
