import type { z } from "zod"

import type { ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

import type { postIdInput, postListInput, saveDraftInput, setSlugInput } from "./blog.validation"
import { MAX_POSTS_PAGE } from "./blog.validation"
import type { PostDetail, PostSummary } from "./types"

type Posts = ApiOutput["web"]["posts"]

/** The backend's `web.posts.*` procedures the dashboard writes posts with, one method each. */
export type BlogApi = {
  list: (input: z.output<typeof postListInput>) => Promise<{ items: PostSummary[]; total: number }>
  get: (input: z.output<typeof postIdInput>) => Promise<PostDetail>
  /** An empty draft under the id the browser generated: the same call again finds it. */
  create: (input: z.output<typeof postIdInput>) => Promise<PostSummary>
  saveDraft: (input: z.output<typeof saveDraftInput>) => Promise<{ id: string; revision: number }>
  setSlug: (input: z.output<typeof setSlugInput>) => Promise<PostSummary>
  tags: () => Promise<Posts["tags"]["list"]>
}

function backendBlogApi(accessToken: string | null): BlogApi {
  const { admin, tags } = createBackendClient(accessToken).web.posts
  return {
    list: (input) => admin.list.query(input),
    get: (input) => admin.get.query(input),
    create: (input) => admin.create.mutate(input),
    saveDraft: (input) => admin.saveDraft.mutate(input),
    setSlug: (input) => admin.setSlug.mutate(input),
    tags: () => tags.list.query(),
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
    return fakeBlogApi({ ...context.session.user, permissions: context.permissions })
  }
  return backendBlogApi(context.session.accessToken)
}

/** Every post the account can open, for the search. */
export async function allPosts(api: Pick<BlogApi, "list">): Promise<PostSummary[]> {
  const first = await api.list({ limit: MAX_POSTS_PAGE })
  const pages = Array.from({ length: Math.ceil(first.total / MAX_POSTS_PAGE) - 1 }, (_, index) => index + 2)
  const others = await Promise.all(pages.map((page) => api.list({ limit: MAX_POSTS_PAGE, page })))
  // A post saved between two pages moves to the first one and can come twice.
  return [...new Map([first, ...others].flatMap(({ items }) => items.map((post) => [post.id, post]))).values()]
}
