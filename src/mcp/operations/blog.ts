import {
  createPost,
  getPost,
  getPosts,
  getPostTags,
  savePostDraft,
  setPostSlug,
  uploadPostImage,
} from "@/features/blog/blog.functions"
import { postIdInput, postListInput, saveDraftInput, setSlugInput } from "@/features/blog/blog.validation"

import { read, write } from "../operation"

const ANSWER =
  'It answers {status: "saved", revision} with the new revision; {status: "stale"} when the post changed since that revision (read it again and tell the user, never retry over their text); {status: "invalid", issues} with the field, the problem and the line of what the Markdown can\'t contain; or {status: "refused", reason}.'

export const blogOperations = [
  read("blog.posts.list", getPosts, {
    guard: "postsReadMiddleware",
    input: postListInput,
    description:
      "List the blog's posts, last changed first, by page (limit up to 100): titles, author, state (draft, review, scheduled, published, changed: published with changes not online yet), tags and slug, without the texts. An account that can publish or manage posts sees everyone's; one that can only write sees its own. Filter by state, by tagId (from blog.tags.list) and by title with search.",
  }),
  read("blog.posts.get", getPost, {
    guard: "postsReadMiddleware",
    input: postIdInput,
    description:
      "One post with its working draft in both languages, its revision, the fields still missing before it can be published (missing), the lines of the images without alternative text (missingAlts), the images the draft shows with their copies (images), and what the account may do to it (can). Null when it doesn't exist or the account can't open it. The draft may differ from what the website shows.",
  }),
  read("blog.tags.list", getPostTags, {
    guard: "postsReadMiddleware",
    description: "List the blog's tags in both languages, with their ids and how many posts have each.",
  }),
  write("blog.posts.create", createPost, {
    guard: "postsWriteMiddleware",
    input: postIdInput,
    description:
      "Create an empty draft, private to its author and to who publishes posts, under a new UUID you generate: the same call again finds the same post. The author is the account and can't be changed. Write its texts with blog.posts.saveDraft.",
  }),
  write("blog.posts.saveDraft", savePostDraft, {
    guard: "postsWriteMiddleware",
    input: saveDraftInput,
    description: `Replace a post's whole draft: send every field, starting from blog.posts.get, with the revision read there. Nothing goes online: publishing is a person's decision. Either language may stay empty in a draft; both are needed to publish. Titles and summaries are plain text; bodies are Markdown with GFM: headings from ##, no raw HTML, links to https://, http://, mailto: or a website path starting with /, images only as ![alternative text](image:<id> "optional caption"), with an id from blog.images.upload or already in the post. Every image needs an alternative text to publish, in each language's body. The cover is one image for both languages, {imageId, altIt, altEn}, or null. ${ANSWER}`,
  }),
  write("blog.images.upload", uploadPostImage, {
    guard: "postsWriteMiddleware",
    input: postIdInput,
    files: [{ field: "file", required: true, description: "One PNG or JPEG image, up to 10 MiB and 50 megapixels." }],
    description:
      'Upload an image to a post the account can edit (id). It answers {status: "uploaded", image} with the image\'s id, its size and its copies, or {status: "refused", reason}. The image shows only once blog.posts.saveDraft puts it in a body or makes it the cover; the same id works in both languages, so never upload it twice. One at a time, 20 an hour.',
  }),
  write("blog.posts.setSlug", setPostSlug, {
    guard: "postsReadMiddleware",
    input: setSlugInput,
    description: `Set the post's address, polinetwork.org/blog/<slug>: lowercase kebab-case, never used by another post. can.setSlug in blog.posts.get tells whether the account may, which can.edit doesn't: until the post is published or scheduled whoever can edit it sets the address (suggestedSlug in blog.posts.get comes from the Italian title); from then on only who can publish, and only when the user asks for it. ${ANSWER} SLUG_TAKEN: choose another one.`,
  }),
]
