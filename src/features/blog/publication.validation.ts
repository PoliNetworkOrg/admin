import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"
import { SLUG_PATTERN, slugify } from "@/lib/slug"

import { line, POST_LIMITS, postIdInput, refusal, setSlugInput, stored } from "./blog.validation"

export const PUBLICATION_LIMITS = { reviewNote: 2_000, tagName: 50 }

type Posts = ApiInput["web"]["posts"]

export const postRevisionInput = setSlugInput.omit({ slug: true }) satisfies z.ZodType<Posts["admin"]["requestReview"]>

export const sendBackInput = postIdInput.extend({
  note: stored.refine((note) => {
    const length = note.trim().length
    return length > 0 && length <= PUBLICATION_LIMITS.reviewNote
  }, `Write a note of at most ${PUBLICATION_LIMITS.reviewNote} characters`),
}) satisfies z.ZodType<Posts["admin"]["sendBack"]>

export const publishInput = postRevisionInput.extend({
  at: z.iso
    .datetime({ offset: true })
    .optional()
    .describe("When it goes online, with its offset (2026-05-04T18:00:00+02:00). Now when left out."),
}) satisfies z.ZodType<Posts["admin"]["publish"]>

const tagId = z.int32().positive()
const tagName = line(PUBLICATION_LIMITS.tagName).refine((name) => name.trim() !== "", "Write a name")

export const tagIdInput = z.object({ id: tagId }) satisfies z.ZodType<Posts["tags"]["delete"]>

export const createTagInput = z.object({
  slug: z.string().max(POST_LIMITS.slug).regex(SLUG_PATTERN).regex(/[a-z]/, "Use at least one letter"),
  nameIt: tagName,
  nameEn: tagName,
}) satisfies z.ZodType<Posts["tags"]["create"]>

/** The address of a new tag, from its Italian name; null without a letter or digit. */
export function tagSlug(name: string) {
  const slug = slugify(name, POST_LIMITS.slug)
  if (!slug) return null
  return /[a-z]/.test(slug) ? slug : slugify(`tag-${slug}`, POST_LIMITS.slug)
}

/** Only the names: a tag keeps the address it was created with, which the website's links carry. */
export const updateTagInput = createTagInput.omit({ slug: true }).extend({ id: tagId }) satisfies z.ZodType<
  Posts["tags"]["update"]
>

/** A change that names no revision: done, or refused for a reason. Anything else is thrown, and can be tried again. */
export type Decided<T = object> = ({ status: "done" } & T) | { status: "refused"; reason: string }

export async function decided<T extends object>(change: Promise<T>): Promise<Decided<T>> {
  try {
    return { status: "done", ...(await change) }
  } catch (error) {
    console.error(error)
    const parsed = refusal.safeParse(error)
    if (!parsed.success) throw error
    return { status: "refused", reason: parsed.data.data.reason }
  }
}
