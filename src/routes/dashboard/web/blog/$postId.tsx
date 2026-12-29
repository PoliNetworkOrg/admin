import { createFileRoute, notFound, redirect } from "@tanstack/react-router"

import { RecordSkeleton } from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { getIdpLinks } from "@/features/auth/auth.functions"
import { getPost, getPostTags } from "@/features/blog/blog.functions"
import { postIdInput } from "@/features/blog/blog.validation"
import { PostPage } from "@/features/blog/post-page"
import { canOpenPosts } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/web/blog/$postId")({
  beforeLoad: ({ context }) => {
    if (!canOpenPosts(context.permissions)) throw redirect({ to: "/unauthorized" })
  },
  loader: {
    handler: async ({ params }) => {
      const input = postIdInput.safeParse({ id: params.postId })
      if (!input.success) throw notFound()
      const [post, tags, { accountUrl }] = await Promise.all([
        getPost({ data: input.data }),
        getPostTags(),
        getIdpLinks(),
      ])
      if (!post) throw notFound()
      return { post, tags, accountUrl }
    },
    // The editor starts from what this loads, so it never opens on a draft kept from an earlier visit.
    staleReloadMode: "blocking",
  },
  // While the page stays open, only an invalidation reloads it: the text on screen is ahead of the loaded one.
  shouldReload: ({ cause }) => cause !== "stay",
  pendingComponent: PostPending,
  component: PostRoute,
})

function PostPending() {
  return (
    <>
      <PageBar width="record" back={{ label: "blog", link: { to: "/dashboard/web/blog" } }} />
      <PageContent width="record">
        <RecordSkeleton label="Caricamento del post…" />
      </PageContent>
    </>
  )
}

function PostRoute() {
  const { post, tags, accountUrl } = Route.useLoaderData()
  return <PostPage key={post.id} post={post} tags={tags} accountUrl={accountUrl} />
}
