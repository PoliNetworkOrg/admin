import { Sensitive } from "@/components/primitives/sensitive"

import { isPublicText, postTitle } from "./blog-format"
import type { PostSummary } from "./types"

/** A post's title: hidden in privacy mode while the text may not be the one online. */
export function PostTitle({ post }: { post: Pick<PostSummary, "titleIt" | "titleEn" | "state"> }) {
  return isPublicText(post) ? postTitle(post) : <Sensitive>{postTitle(post)}</Sensitive>
}
