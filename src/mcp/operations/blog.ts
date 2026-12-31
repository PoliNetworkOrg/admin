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
import {
  createPostPreviewLink,
  deletePost,
  getPostsToReviewCount,
  getPublishedPost,
  publishPost,
  requestPostReview,
  revokePostPreviewLinks,
  sendBackPost,
  unpublishPost,
  withdrawPostReview,
} from "@/features/blog/publication.functions"
import {
  createTagInput,
  postRevisionInput,
  publishInput,
  sendBackInput,
  tagIdInput,
  updateTagInput,
} from "@/features/blog/publication.validation"
import { createPostTag, deletePostTag, updatePostTag } from "@/features/blog/tags.functions"

import { destructive, read, write } from "../operation"

const ANSWER =
  'It answers {status: "saved", revision} with the new revision; {status: "stale"} when the post changed since that revision (read it again and tell the user, never retry over their text); {status: "invalid", issues} with the field, the problem and the line of what the Markdown can\'t contain; or {status: "refused", reason}.'

const DECIDED = 'It answers {status: "saved"} with the post, or {status: "refused", reason}.'
const DONE = 'It answers {status: "done"} with the result, or {status: "refused", reason}.'

export const blogOperations = [
  read("blog.posts.list", getPosts, {
    guard: "postsReadMiddleware",
    input: postListInput,
    description:
      "List the blog's posts, last changed first, by page (limit up to 100): titles, author, state (draft, review, scheduled, published, changed: published with changes not online yet), tags, slug and links, without the texts. To share a post that is online give shortUrlIt or shortUrlEn, or urlIt or urlEn while that is null; never build a short link. The links of a post that is not online lead to a page that isn't there. An account that can publish or manage posts sees everyone's; one that can only write sees its own. Filter by state, by tagId (from blog.tags.list) and by title with search.",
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
    description: `Replace a post's whole draft: send every field, starting from blog.posts.get, with the revision read there. Nothing goes online: blog.posts.publish does that. Either language may stay empty in a draft; both are needed to publish. Titles and summaries are plain text; bodies are Markdown with GFM: headings from ##, no raw HTML, links to https://, http://, mailto: or a website path starting with /, images only as ![alternative text](image:<id> "optional caption"), with an id from blog.images.upload or already in the post. Every image needs an alternative text to publish, in each language's body. The cover is one image for both languages, {imageId, altIt, altEn}, or null. ${ANSWER}`,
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
  read("blog.posts.getPublished", getPublishedPost, {
    guard: "postsReadMiddleware",
    input: postIdInput,
    description:
      "What the website shows of a post, or will show when its scheduled time comes: both languages' texts, tags, cover and author's name. Null when it's neither online nor scheduled. Compare it with the draft of blog.posts.get before publishing changes: when only one language changed, the other may need the same change.",
  }),
  read("blog.posts.toReviewCount", getPostsToReviewCount, {
    guard: "postsReviewMiddleware",
    description: "How many posts wait for a review. blog.posts.list with state review lists them.",
  }),
  write("blog.posts.requestReview", requestPostReview, {
    guard: "postsWriteMiddleware",
    input: postRevisionInput,
    description: `Ask who publishes posts to review the draft at that revision. It can be asked with something still missing, but the post can't be published until nothing is: tell the user what missing and missingAlts in blog.posts.get list. ${ANSWER} NO_CHANGES: it is online as it is.`,
  }),
  write("blog.posts.withdrawReview", withdrawPostReview, {
    guard: "postsWriteMiddleware",
    input: postIdInput,
    description: `Take a post out of review; it stays a draft its author goes on writing. ${DECIDED}`,
  }),
  destructive("blog.posts.sendBack", sendBackPost, {
    guard: "postsReviewMiddleware",
    input: sendBackInput,
    description: `Reject a post waiting for review: it goes back to its author, who reads the note (up to 2,000 characters, in Italian) at the top of the post until it is published. ${DECIDED} NOT_IN_REVIEW: someone already decided, or the author withdrew it.`,
  }),
  destructive("blog.posts.publish", publishPost, {
    guard: "postsReviewMiddleware",
    input: publishInput,
    description: `Put a post's draft online on polinetwork.org in both languages, for everyone: now, or at \`at\`, a future moment with its offset (the hours people say are Italy's). Read blog.posts.get first, show the user what goes out and send the revision they saw. A post already online takes no \`at\`: its new version replaces the old at once. A post without an address gets suggestedSlug. ${ANSWER} INCOMPLETE: missing or missingAlts in blog.posts.get isn't empty. AUTHOR_WITHOUT_NAME: the author has to add their name in PoliNetwork Auth.`,
  }),
  destructive("blog.posts.unpublish", unpublishPost, {
    guard: "postsReviewMiddleware",
    input: postIdInput,
    description: `Take a post offline, or cancel its schedule: its page and every link to it stop working, in both languages. The draft stays and can be published again. ${DECIDED}`,
  }),
  destructive("blog.posts.delete", deletePost, {
    guard: "postsWriteMiddleware",
    input: postIdInput,
    description: `Delete a post with its texts and images, online or not. It can't be undone. An account deletes its own posts that were never published; with web:posts:manage, anyone's (can.delete in blog.posts.get). Read the post first and have the user confirm its title. ${DONE}`,
  }),
  write("blog.posts.createPreviewLink", createPostPreviewLink, {
    guard: "postsReadMiddleware",
    input: postIdInput,
    description: `Create a link that shows the post's saved draft on the website to anyone who has it, without an account, for 7 days. Tell the user so when you give it to them: it isn't shown again. ${DONE}`,
  }),
  destructive("blog.posts.revokePreviewLinks", revokePostPreviewLinks, {
    guard: "postsReadMiddleware",
    input: postIdInput,
    description: `Turn off every preview link of a post, whoever created it (previewLinks in blog.posts.get counts them). ${DONE}`,
  }),
  write("blog.tags.create", createPostTag, {
    guard: "postsManageMiddleware",
    input: createTagInput,
    description: `Create a tag with its Italian and English name. slug is lowercase kebab-case, from the Italian name, and can't change later. ${DONE} TAG_SLUG_TAKEN: a tag like it exists.`,
  }),
  write("blog.tags.rename", updatePostTag, {
    guard: "postsManageMiddleware",
    input: updateTagInput,
    description: `Change a tag's Italian and English name, on every post that has it, online ones included. ${DONE}`,
  }),
  destructive("blog.tags.delete", deletePostTag, {
    guard: "postsManageMiddleware",
    input: tagIdInput,
    description: `Delete a tag and take it off every post, online ones included. It can't be undone. ${DONE}`,
  }),
]
