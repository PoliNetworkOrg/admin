import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { postsReadMiddleware, postsWriteMiddleware } from "@/server/auth.middleware"

import { blogApi } from "./blog.api.server"
import { answered, answeredUpload, postIdInput, postListInput, saveDraftInput, setSlugInput } from "./blog.validation"
import { postImageForm } from "./post-image"
import type { PostDetail } from "./types"

/** The posts the account can open, last changed first: its own, or everyone's for whoever publishes them. */
export const getPosts = createServerFn({ method: "GET" })
  .middleware([postsReadMiddleware])
  .validator(postListInput)
  .handler(async ({ data, context }) => (await blogApi(context)).list(data))

const notFound = z.object({ data: z.object({ reason: z.literal("POST_NOT_FOUND") }) })

/** A post with its working draft; null when it doesn't exist, or isn't one the account can open. */
export const getPost = createServerFn({ method: "GET" })
  .middleware([postsReadMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }): Promise<PostDetail | null> => {
    try {
      return await (await blogApi(context)).get(data)
    } catch (error) {
      console.error(error)
      if (notFound.safeParse(error).success) return null
      throw error
    }
  })

/** The blog's tags, with how many posts have each. */
export const getPostTags = createServerFn({ method: "GET" })
  .middleware([postsReadMiddleware])
  .handler(async ({ context }) => (await blogApi(context)).tags())

/** An empty draft of the account's under the id the caller generated: the same call again finds the same post. */
export const createPost = createServerFn({ method: "POST" })
  .middleware([postsWriteMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }) => (await blogApi(context)).create(data))

/** Saves the whole draft, or answers why it was not saved. It never replaces a revision the caller has not seen. */
export const savePostDraft = createServerFn({ method: "POST" })
  .middleware([postsWriteMiddleware])
  .validator(saveDraftInput)
  .handler(async ({ data, context }) => answered((await blogApi(context)).saveDraft(data)))

/** Uploads an image to the post, or answers why not. It is in the post once the draft names it. */
export const uploadPostImage = createServerFn({ method: "POST" })
  .middleware([postsWriteMiddleware])
  .validator(postImageForm)
  .handler(async ({ data, context }) => answeredUpload((await blogApi(context)).uploadImage(data)))

/**
 * Sets the post's address, or answers why not. Whoever writes it before its first publication, whoever publishes after:
 * the backend decides, so opening the blog is enough here.
 */
export const setPostSlug = createServerFn({ method: "POST" })
  .middleware([postsReadMiddleware])
  .validator(setSlugInput)
  .handler(async ({ data, context }) => answered((await blogApi(context)).setSlug(data)))
