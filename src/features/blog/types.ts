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

export const LANGUAGES = ["it", "en"] as const
export type Language = (typeof LANGUAGES)[number]
