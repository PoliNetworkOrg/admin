import { createFileRoute, redirect } from "@tanstack/react-router"
import { z } from "zod"

import { PAGE_SIZES, TableSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { BlogPage, type PostFilters } from "@/features/blog/blog-page"
import { getPosts, getPostTags } from "@/features/blog/blog.functions"
import { POST_LIMITS, POST_STATES } from "@/features/blog/blog.validation"
import type { PostState } from "@/features/blog/types"
import { canOpenPosts } from "@/server/permissions"

/** A type of its own: TanStack Router makes every inferred key required, even an `undefined` one. */
type PostSearch = { q?: string; state?: PostState; tag?: number; page?: number; size?: number }

export const Route = createFileRoute("/dashboard/web/blog/")({
  // Whatever an address mistypes is left out rather than failing the page.
  validateSearch: (search): PostSearch => ({
    q: z.string().safeParse(search.q).data,
    state: z.enum(POST_STATES).safeParse(search.state).data,
    tag: z.int32().positive().safeParse(search.tag).data,
    page: z.int().min(1).max(100_000).safeParse(search.page).data,
    size: PAGE_SIZES.find((size) => size === search.size),
  }),
  beforeLoad: ({ context }) => {
    if (!canOpenPosts(context.permissions)) throw redirect({ to: "/unauthorized" })
  },
  loaderDeps: ({ search }): PostFilters => ({
    q: search.q?.trim().slice(0, POST_LIMITS.search) ?? "",
    state: search.state,
    tag: search.tag,
    page: search.page ?? 1,
    size: search.size ?? 20,
  }),
  loader: async ({ deps }) => {
    const { q, state, tag, page, size } = deps
    const [posts, tags] = await Promise.all([
      getPosts({ data: { search: q || undefined, state, tagId: tag, page, limit: size } }),
      getPostTags(),
    ])
    return { posts, tags, filters: deps }
  },
  pendingComponent: () => (
    <>
      <PageBar />
      <PageContent>
        <TableSkeleton columns={4} label="Caricamento dei post…" />
      </PageContent>
    </>
  ),
  component: BlogRoute,
})

function BlogRoute() {
  return <BlogPage {...Route.useLoaderData()} />
}
