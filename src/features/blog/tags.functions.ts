import { createServerFn } from "@tanstack/react-start"

import { postsManageMiddleware } from "@/server/auth.middleware"

import { blogApi } from "./blog.api.server"
import { createTagInput, decided, tagIdInput, updateTagInput } from "./publication.validation"

export const createPostTag = createServerFn({ method: "POST" })
  .middleware([postsManageMiddleware])
  .validator(createTagInput)
  .handler(async ({ data, context }) => decided((await blogApi(context)).createTag(data)))

/** Renames a tag everywhere, on the posts already online too. */
export const updatePostTag = createServerFn({ method: "POST" })
  .middleware([postsManageMiddleware])
  .validator(updateTagInput)
  .handler(async ({ data, context }) => decided((await blogApi(context)).updateTag(data)))

/** Deletes a tag and takes it off every post, the ones online included. */
export const deletePostTag = createServerFn({ method: "POST" })
  .middleware([postsManageMiddleware])
  .validator(tagIdInput)
  .handler(async ({ data, context }) => decided((await blogApi(context)).deleteTag(data)))
