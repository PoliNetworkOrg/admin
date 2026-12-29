import type { ApiInput, ApiOutput } from "@/lib/api/types"

type Admin = ApiOutput["web"]["posts"]["admin"]

/** A post in the list: everything but its texts. */
export type PostSummary = Admin["list"]["items"][number]
/** An open post, with its working draft and what the account may do to it. */
export type PostDetail = Admin["get"]
export type PostState = PostSummary["state"]
/** A text a post needs before it is published. */
export type PostField = PostDetail["missing"][number]
/** What the editor writes: both languages' texts, the tags and the cover. */
export type PostDraft = ApiInput["web"]["posts"]["admin"]["saveDraft"]["draft"]
/** An uploaded image, with the copies the website shows. */
export type PostImage = PostDetail["images"][number]
export type PostTag = PostSummary["tags"][number]
/** A tag with how many posts have it. */
export type CountedTag = ApiOutput["web"]["posts"]["tags"]["list"][number]
/** The post's id and the draft's revision an action was decided on. */
export type PostRevision = ApiInput["web"]["posts"]["admin"]["requestReview"]
/** What is online or scheduled; null for a post that is neither. */
export type PublishedContent = Admin["published"]

export const LANGUAGES = ["it", "en"] as const
export type Language = (typeof LANGUAGES)[number]
