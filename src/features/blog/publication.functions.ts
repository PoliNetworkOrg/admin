import { createServerFn } from "@tanstack/react-start"

import { postsReadMiddleware, postsReviewMiddleware, postsWriteMiddleware } from "@/server/auth.middleware"

import { blogApi } from "./blog.api.server"
import { answered, postIdInput } from "./blog.validation"
import { decided, postRevisionInput, publishInput, sendBackInput } from "./publication.validation"

/** What the website shows of the post, or will when its time comes; null while it is neither online nor scheduled. */
export const getPublishedPost = createServerFn({ method: "GET" })
  .middleware([postsReadMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }) => (await blogApi(context)).published(data))

/** How many posts wait for a review. */
export const getPostsToReviewCount = createServerFn({ method: "GET" })
  .middleware([postsReviewMiddleware])
  .handler(async ({ context }) => (await blogApi(context)).pendingCount())

/** Asks who publishes to look at the draft, or answers why not. The author can go on writing. */
export const requestPostReview = createServerFn({ method: "POST" })
  .middleware([postsWriteMiddleware])
  .validator(postRevisionInput)
  .handler(async ({ data, context }) => answered((await blogApi(context)).requestReview(data)))

export const withdrawPostReview = createServerFn({ method: "POST" })
  .middleware([postsWriteMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }) => answered((await blogApi(context)).withdrawReview(data)))

/** Ends the review with a note for the author. */
export const sendBackPost = createServerFn({ method: "POST" })
  .middleware([postsReviewMiddleware])
  .validator(sendBackInput)
  .handler(async ({ data, context }) => answered((await blogApi(context)).sendBack(data)))

/** Puts the draft at that revision online, now or at `at`, or answers why not: never a text the caller hasn't seen. */
export const publishPost = createServerFn({ method: "POST" })
  .middleware([postsReviewMiddleware])
  .validator(publishInput)
  .handler(async ({ data, context }) => answered((await blogApi(context)).publish(data)))

/** Takes the post offline, or cancels its schedule. The draft stays. */
export const unpublishPost = createServerFn({ method: "POST" })
  .middleware([postsReviewMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }) => answered((await blogApi(context)).unpublish(data)))

/** Deletes the post and its images. One's own while it was never published, anyone's for who manages the blog. */
export const deletePost = createServerFn({ method: "POST" })
  .middleware([postsWriteMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }) => decided((await blogApi(context)).delete(data)))

/** A link that shows the saved draft on the website to whoever has it, for 7 days. */
export const createPostPreviewLink = createServerFn({ method: "POST" })
  .middleware([postsReadMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }) => decided((await blogApi(context)).createPreviewLink(data)))

/** Ends every preview link of the post, whoever made it. */
export const revokePostPreviewLinks = createServerFn({ method: "POST" })
  .middleware([postsReadMiddleware])
  .validator(postIdInput)
  .handler(async ({ data, context }) => decided((await blogApi(context)).revokePreviewLinks(data)))
