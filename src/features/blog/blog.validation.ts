import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"
import { SLUG_PATTERN } from "@/lib/slug"

import type { PostDraft, PostImage } from "./types"

/** The backend's limits for a post. */
export const POST_LIMITS = { title: 150, summary: 400, body: 50_000, coverAlt: 300, slug: 100, tags: 10, search: 150 }
/** The backend's page of posts at most. */
export const MAX_POSTS_PAGE = 100
export const POST_STATES = ["draft", "review", "scheduled", "published", "changed"] as const
/** Addresses of the blog the website uses for its own pages. */
const RESERVED_SLUGS = ["anteprima"]
export const isReservedSlug = (slug: string) => RESERVED_SLUGS.includes(slug)

type Admin = ApiInput["web"]["posts"]["admin"]

const idSchema = z.uuid()
const integerId = z.int32().positive()
/** A new post is at revision 0. */
const revisionSchema = z.int32().nonnegative()

export const stored = z
  .string()
  .refine((value) => !value.includes("\u0000"), "Text cannot contain NUL characters")
  // The backend's `isWellFormed()`, which this dashboard's TypeScript lib doesn't have.
  .refine((value) => !/[\uD800-\uDFFF]/u.test(value), "Text must be valid Unicode")
export const line = (max: number) =>
  stored
    .refine((value) => value.trim().length <= max, `Use at most ${max} characters`)
    .refine((value) => !/[\r\n]/.test(value.trim()), "Use a single line")
const body = stored.refine((value) => value.length <= POST_LIMITS.body, `Use at most ${POST_LIMITS.body} characters`)
const summary = stored.refine((value) => value.trim().length <= POST_LIMITS.summary, "The summary is too long")

export const postListInput = z.object({
  state: z.enum(POST_STATES).optional(),
  tagId: integerId.optional(),
  search: z.string().trim().max(POST_LIMITS.search).optional(),
  page: z.int32().positive().optional(),
  limit: z.int().min(1).max(MAX_POSTS_PAGE).optional(),
}) satisfies z.ZodType<Admin["list"]>

export const postIdInput = z.object({ id: idSchema }) satisfies z.ZodType<Admin["get"]>

export const postDraftSchema = z.object({
  titleIt: line(POST_LIMITS.title),
  titleEn: line(POST_LIMITS.title),
  summaryIt: summary,
  summaryEn: summary,
  bodyIt: body,
  bodyEn: body,
  tagIds: z.array(integerId).max(POST_LIMITS.tags),
  cover: z
    .object({ imageId: integerId, altIt: line(POST_LIMITS.coverAlt), altEn: line(POST_LIMITS.coverAlt) })
    .nullable(),
})

/** Equal for drafts the backend stores alike: it trims the lines, and the tags have no order. */
export function draftKey({ cover, tagIds, bodyIt, bodyEn, ...lines }: PostDraft) {
  return JSON.stringify([
    [lines.titleIt, lines.titleEn, lines.summaryIt, lines.summaryEn].map((text) => text.trim()),
    bodyIt,
    bodyEn,
    [...tagIds].toSorted((a, b) => a - b),
    cover && [cover.imageId, cover.altIt.trim(), cover.altEn.trim()],
  ])
}

/** Why the backend would refuse this draft before reading its Markdown; null when it can be sent. */
export function draftRefusal(draft: PostDraft) {
  if (draft.bodyIt.length > POST_LIMITS.body || draft.bodyEn.length > POST_LIMITS.body) return "BODY_TOO_LONG"
  return postDraftSchema.safeParse(draft).success ? null : "INVALID_TEXT"
}

export const saveDraftInput = z.object({
  id: idSchema,
  /** The revision the text was written on: the backend refuses it when the post has changed since. */
  revision: revisionSchema,
  draft: postDraftSchema,
}) satisfies z.ZodType<Admin["saveDraft"]>

export const postSlugSchema = z
  .string()
  .max(POST_LIMITS.slug)
  .regex(SLUG_PATTERN)
  .regex(/[a-z]/, "Use at least one letter")
  .refine((slug) => !isReservedSlug(slug), "The website uses this address")

export const setSlugInput = z.object({
  id: idSchema,
  revision: revisionSchema,
  slug: postSlugSchema,
}) satisfies z.ZodType<Admin["setSlug"]>

export const MARKDOWN_PROBLEMS = [
  "RAW_HTML",
  "HEADING_LEVEL",
  "LINK_ADDRESS",
  "IMAGE_ADDRESS",
  "IMAGE_NOT_FOUND",
  "TOO_COMPLEX",
] as const
export type MarkdownProblem = (typeof MARKDOWN_PROBLEMS)[number]

const issueSchema = z.object({
  field: z.enum(["bodyIt", "bodyEn"]),
  // A problem this dashboard doesn't know yet is still shown on its line.
  problem: z.string(),
  line: z.int().positive(),
})
/** Something a body can't contain, on a line of it. */
export type PostIssue = z.output<typeof issueSchema>

export const refusal = z.object({ data: z.object({ reason: z.string(), issues: z.array(z.unknown()).nullish() }) })

/**
 * What a change to a post came to. Only an error's message reaches the browser, so what it has to act on travels as an
 * answer; anything else (a connection, a server that is down) is still thrown, and can be tried again.
 */
export type PostAnswer<T = object> =
  | ({ status: "saved"; revision: number } & T)
  /** The post is no longer at that revision: someone else changed it. */
  | { status: "stale" }
  | { status: "invalid"; issues: PostIssue[] }
  | { status: "refused"; reason: string }

export async function answered<T extends { revision: number }>(saving: Promise<T>): Promise<PostAnswer<T>> {
  try {
    return { status: "saved", ...(await saving) }
  } catch (error) {
    console.error(error)
    const parsed = refusal.safeParse(error)
    if (!parsed.success) throw error
    const { reason, issues } = parsed.data.data
    if (reason === "STALE_REVISION") return { status: "stale" }
    if (reason === "INVALID_MARKDOWN")
      return { status: "invalid", issues: (issues ?? []).flatMap((issue) => issueSchema.safeParse(issue).data ?? []) }
    return { status: "refused", reason }
  }
}

/** What an upload came to: a refusal is an answer, anything else is thrown and can be tried again. */
export type UploadAnswer = { status: "uploaded"; image: PostImage } | { status: "refused"; reason: string }

export async function answeredUpload(upload: Promise<PostImage>): Promise<UploadAnswer> {
  try {
    return { status: "uploaded", image: await upload }
  } catch (error) {
    console.error(error)
    const parsed = refusal.safeParse(error)
    if (!parsed.success) throw error
    return { status: "refused", reason: parsed.data.data.reason }
  }
}
