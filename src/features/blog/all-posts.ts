import type { BlogApi } from "./blog.api.server"
import { MAX_POSTS_PAGE } from "./blog.validation"
import type { PostSummary } from "./types"

async function readAllPosts(api: Pick<BlogApi, "list">) {
  const first = await api.list({ limit: MAX_POSTS_PAGE })
  const pages = Array.from({ length: Math.ceil(first.total / MAX_POSTS_PAGE) - 1 }, (_, index) => index + 2)
  const others = await Promise.all(pages.map((page) => api.list({ limit: MAX_POSTS_PAGE, page })))
  // A post saved between two pages moves to the first one and can come twice.
  const posts = new Map([first, ...others].flatMap(({ items }) => items.map((post) => [post.id, post])))
  return { posts: [...posts.values()], complete: posts.size >= first.total }
}

/** Every post the account can open, for the search. */
export async function allPosts(api: Pick<BlogApi, "list">): Promise<PostSummary[]> {
  let read = await readAllPosts(api)
  // The post that moved is then missing from the page it left: read again, but not forever while others keep saving.
  for (let again = 0; again < 2 && !read.complete; again++) read = await readAllPosts(api)
  return read.posts
}
