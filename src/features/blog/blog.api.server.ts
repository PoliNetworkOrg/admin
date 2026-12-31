import type { z } from "zod"

import { env } from "@/env"
import type { ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

import type { postIdInput, postListInput, saveDraftInput, setSlugInput } from "./blog.validation"
import type { createTagInput, publishInput, sendBackInput, tagIdInput, updateTagInput } from "./publication.validation"
import type { PostDetail, PostImage, PostRevision, PostSummary, PostTag, PublishedContent } from "./types"

type Posts = ApiOutput["web"]["posts"]

/** The backend's `web.posts.*` procedures the dashboard writes and publishes posts with, one method each. */
export type BlogApi = {
  list: (input: z.output<typeof postListInput>) => Promise<{ items: PostSummary[]; total: number }>
  get: (input: z.output<typeof postIdInput>) => Promise<PostDetail>
  /** An empty draft under the id the browser generated: the same call again finds it. */
  create: (input: z.output<typeof postIdInput>) => Promise<PostSummary>
  saveDraft: (input: z.output<typeof saveDraftInput>) => Promise<{ id: string; revision: number }>
  setSlug: (input: z.output<typeof setSlugInput>) => Promise<PostSummary>
  /** The form has the post's `id` and the `file`. */
  uploadImage: (form: FormData) => Promise<PostImage>
  tags: () => Promise<Posts["tags"]["list"]>
  /** What is online or scheduled, to compare with the draft; null for a post that is neither. */
  published: (input: z.output<typeof postIdInput>) => Promise<PublishedContent>
  pendingCount: () => Promise<number>
  requestReview: (input: PostRevision) => Promise<PostSummary>
  withdrawReview: (input: z.output<typeof postIdInput>) => Promise<PostSummary>
  sendBack: (input: z.output<typeof sendBackInput>) => Promise<PostSummary>
  publish: (input: z.output<typeof publishInput>) => Promise<PostSummary>
  unpublish: (input: z.output<typeof postIdInput>) => Promise<PostSummary>
  delete: (input: z.output<typeof postIdInput>) => Promise<{ id: string }>
  /** The link is given only here: the backend keeps just its hash. */
  createPreviewLink: (input: z.output<typeof postIdInput>) => Promise<{ url: string; expiresAt: string }>
  revokePreviewLinks: (input: z.output<typeof postIdInput>) => Promise<{ revoked: number }>
  createTag: (input: z.output<typeof createTagInput>) => Promise<PostTag>
  updateTag: (input: z.output<typeof updateTagInput>) => Promise<PostTag>
  deleteTag: (input: z.output<typeof tagIdInput>) => Promise<{ id: number }>
}

function backendBlogApi(accessToken: string | null): BlogApi {
  const { admin, images, tags } = createBackendClient(accessToken).web.posts
  return {
    list: (input) => admin.list.query(input),
    get: (input) => admin.get.query(input),
    create: (input) => admin.create.mutate(input),
    saveDraft: (input) => admin.saveDraft.mutate(input),
    setSlug: (input) => admin.setSlug.mutate(input),
    uploadImage: (form) => images.upload.mutate(form),
    tags: () => tags.list.query(),
    published: (input) => admin.published.query(input),
    pendingCount: () => admin.pendingCount.query(),
    requestReview: (input) => admin.requestReview.mutate(input),
    withdrawReview: (input) => admin.withdrawReview.mutate(input),
    sendBack: (input) => admin.sendBack.mutate(input),
    publish: (input) => admin.publish.mutate(input),
    unpublish: (input) => admin.unpublish.mutate(input),
    delete: (input) => admin.delete.mutate(input),
    createPreviewLink: (input) => admin.createPreviewLink.mutate(input),
    revokePreviewLinks: (input) => admin.revokePreviewLinks.mutate(input),
    createTag: (input) => tags.create.mutate(input),
    updateTag: (input) => tags.update.mutate(input),
    deleteTag: (input) => tags.delete.mutate(input),
  }
}

type BlogContext = {
  agentMode: boolean
  permissions: readonly string[]
  session: { accessToken: string | null; user: { sub: string; name?: string | null } }
}

/**
 * The blog API for this request: in-memory samples in agent mode without a token, the backend otherwise (agent mode
 * with `AGENT_BACKEND_TOKEN` included).
 */
export async function blogApi(context: BlogContext): Promise<BlogApi> {
  if (import.meta.env.DEV && context.agentMode && context.session.accessToken === null) {
    const { fakeBlogApi } = await import("./blog.fake.server")
    return fakeBlogApi({ ...context.session.user, permissions: context.permissions }, env.AGENT_SHORT_LINKS)
  }
  return backendBlogApi(context.session.accessToken)
}
