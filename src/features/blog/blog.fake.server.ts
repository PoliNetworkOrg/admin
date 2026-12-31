import type { AgentShortLinks } from "@/features/groups/short-links"
import { slugify } from "@/lib/slug"

import type { BlogApi } from "./blog.api.server"
import { draftKey, MAX_POSTS_PAGE, POST_LIMITS, postIdInput, type PostIssue } from "./blog.validation"
import { bodyImages } from "./body-images"
import { fakePostImage } from "./post-image.fake.server"
import type {
  PostDetail,
  PostDraft,
  PostField,
  PostImage,
  PostState,
  PostSummary,
  PostTag,
  PublishedContent,
} from "./types"

/**
 * In-memory posts for agent mode, in every state and by several authors, with the backend's rules and refusals: who
 * opens and edits what, the draft's revision, the addresses, reviews and publication. Its Markdown check knows only what
 * a line can tell. A post gets its short links a moment after it is first online, and keeps them.
 */
type Sample = {
  id: string
  draft: PostDraft
  slug: string | null
  author: PostSummary["author"]
  revision: number
  reviewRequestedAt: string | null
  /** When it goes online, and the text that does, with the draft's revision it was. */
  published: { at: string; updatedAt: string; revision: number; draft: PostDraft; authorName: string } | null
  /** When it was first online, or will be; it stays after an unpublication. */
  firstAt: string | null
  /** When each preview link expires. */
  previewLinks: string[]
  reviewNote: PostDetail["reviewNote"]
  createdAt: string
  updatedAt: string
}

type Viewer = { sub: string; name?: string | null; permissions: readonly string[] }

const PREVIEW_SUB = "agent-preview-user"
const CHIARA = { sub: "sample-chiara", name: "Chiara Fontana" }
const NAMELESS = { sub: "sample-nameless", name: null }

const TAGS: PostTag[] = [
  { id: 1, slug: "matricole", nameIt: "Matricole", nameEn: "Freshmen" },
  { id: 2, slug: "eventi", nameIt: "Eventi", nameEn: "Events" },
  { id: 3, slug: "progetti", nameIt: "Progetti", nameEn: "Projects" },
  { id: 4, slug: "vita-in-ateneo", nameIt: "Vita in ateneo", nameEn: "University life" },
]

const GUIDE_IT = `Il primo semestre inizia tra poco: ecco **le cose da fare subito**, in ordine.

## Prima dell’inizio delle lezioni

1. Attiva la mail di ateneo.
2. Controlla l’orario del tuo corso.
3. Entra nei [gruppi del tuo corso](/groups).

> I gruppi sono gestiti da studenti volontari, non dall’ateneo.

## Dove chiedere aiuto

| Per cosa | A chi |
| --- | --- |
| Iscrizioni e tasse | Segreteria |
| Gruppi e materiali | PoliNetwork |

- [x] Mail attivata
- [ ] Orario controllato

Per il resto scrivi a [direttivo@example.org](mailto:direttivo@example.org).[^1]

[^1]: Rispondiamo di solito in due giorni.
`
const GUIDE_EN = `The first semester starts soon: here are **the things to do right away**, in order.

## Before lectures start

1. Activate your university email.
2. Check your course timetable.
3. Join [your course's groups](/groups).

> The groups are run by student volunteers, not by the university.
`

const EMPTY: PostDraft = {
  titleIt: "",
  titleEn: "",
  summaryIt: "",
  summaryEn: "",
  bodyIt: "",
  bodyEn: "",
  tagIds: [],
  cover: null,
}

/** Where the sample links lead: never the real website. */
const WEBSITE = "https://example.org"
const PREVIEW_LINK_MS = 7 * 86_400_000

/** How long the shortener takes to have a post's links. */
const PUSH_MS = 2_000
const CODE_CHARACTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
const sampleId = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

/** A sample online since `at`, or scheduled for then, with the text it has now unless `changes` say it was another. */
function online(sample: Sample, at: string, authorName: string, changes?: Partial<PostDraft>): Sample {
  const revision = changes ? sample.revision - 1 : sample.revision
  const updatedAt = Date.parse(at) > Date.now() ? sample.updatedAt : at
  return {
    ...sample,
    firstAt: at,
    published: { at, updatedAt, revision, draft: { ...sample.draft, ...changes }, authorName },
  }
}

function samples(): Sample[] {
  const base = {
    slug: null,
    revision: 1,
    reviewRequestedAt: null,
    published: null,
    firstAt: null,
    reviewNote: null,
    previewLinks: [],
  }
  const mine = { sub: PREVIEW_SUB, name: "Preview Agent" }
  return [
    {
      ...base,
      id: sampleId(1),
      author: mine,
      revision: 7,
      draft: {
        ...EMPTY,
        titleIt: "Guida al primo semestre",
        titleEn: "Your first semester",
        summaryIt: "Che cosa fare nelle prime settimane, dalla mail di ateneo ai gruppi del corso.",
        bodyIt: GUIDE_IT,
        bodyEn: GUIDE_EN,
        tagIds: [1, 4],
      },
      createdAt: daysFromNow(-6),
      updatedAt: daysFromNow(-0.1),
    },
    {
      ...base,
      id: sampleId(2),
      author: CHIARA,
      revision: 4,
      reviewRequestedAt: daysFromNow(-0.5),
      draft: {
        ...EMPTY,
        titleIt: "Com’è andata la giornata dei progetti",
        titleEn: "How the projects day went",
        summaryIt: "Dodici gruppi, duecento persone e molte idee.",
        summaryEn: "Twelve teams, two hundred people and many ideas.",
        bodyIt: "Dodici gruppi hanno presentato i loro progetti.\n\n## I vincitori\n\n- Una mappa delle aule libere\n",
        bodyEn: "Twelve teams presented their projects.\n\n## The winners\n\n- A map of the free classrooms\n",
        tagIds: [2, 3],
      },
      createdAt: daysFromNow(-9),
      updatedAt: daysFromNow(-0.5),
    },
    online(
      {
        ...base,
        id: sampleId(3),
        author: CHIARA,
        slug: "festa-di-primavera",
        revision: 5,
        draft: {
          ...EMPTY,
          titleIt: "Festa di primavera",
          titleEn: "Spring party",
          summaryIt: "Musica e cibo nel cortile, aperta a tutti.",
          summaryEn: "Music and food in the courtyard, open to everyone.",
          bodyIt: "Ci vediamo in cortile dalle 18.\n",
          bodyEn: "See you in the courtyard from 6 pm.\n",
          tagIds: [2],
        },
        createdAt: daysFromNow(-12),
        updatedAt: daysFromNow(-2),
      },
      daysFromNow(3),
      CHIARA.name
    ),
    online(
      {
        ...base,
        id: sampleId(4),
        author: mine,
        slug: "come-nasce-un-gruppo",
        revision: 3,
        draft: {
          ...EMPTY,
          titleIt: "Come nasce un gruppo",
          titleEn: "How a group starts",
          summaryIt: "Dalla richiesta alla moderazione, passo per passo.",
          summaryEn: "From the request to moderation, step by step.",
          bodyIt: "Ogni gruppo nasce da una **richiesta** di studenti.\n",
          bodyEn: "Every group starts from a **request** by students.\n",
          tagIds: [4],
        },
        createdAt: daysFromNow(-30),
        updatedAt: daysFromNow(-20),
      },
      daysFromNow(-20),
      mine.name
    ),
    online(
      {
        ...base,
        id: sampleId(5),
        author: NAMELESS,
        slug: "materiali-aperti",
        revision: 9,
        draft: {
          ...EMPTY,
          titleIt: "Materiali aperti: a che punto siamo",
          titleEn: "Open materials: where we are",
          summaryIt: "Appunti, temi d’esame e chi li raccoglie.",
          summaryEn: "Notes, past exams and who collects them.",
          bodyIt: "Il repository cresce ogni settimana.\n",
          bodyEn: "The repository grows every week.\n",
          tagIds: [3],
        },
        createdAt: daysFromNow(-45),
        updatedAt: daysFromNow(-4),
      },
      daysFromNow(-40),
      "Dario Neri",
      { bodyIt: "Il repository cresce ogni mese.\n" }
    ),
  ]
}

/** A sample online whose links the shortener never takes, to show them being prepared. */
const UNSYNCED = sampleId(5)
/** The short codes given, by post and language: two of them for each post that was online. */
let codes = new Map<string, string>()

function shortUrl(id: string, language: "it" | "en") {
  const { length } = CODE_CHARACTERS
  const key = `${id}:${language}`
  const next = codes.size
  const code =
    codes.get(key) ??
    `B7K${CODE_CHARACTERS.charAt(Math.floor(next / length) % length)}${CODE_CHARACTERS.charAt(next % length)}`
  codes.set(key, code)
  return `https://polinet.cc/b/${code}`
}

let state = samples()
/** Every image uploaded, the ones no draft shows too. */
let uploads: { postId: string; by: string; at: number; image: PostImage }[] = []
let lastImageId = 0
const UPLOADS_AN_HOUR = 20
const HOUR_MS = 3_600_000
let tags = TAGS
/** Addresses that were online, with the post they lead to: null once it is deleted. */
let formerSlugs = new Map<string, string | null>()

/** Back to the samples, for the tests. */
export function resetFakeBlog() {
  state = samples()
  uploads = []
  lastImageId = 0
  tags = TAGS
  formerSlugs = new Map()
  codes = new Map()
}

/** A refusal where the real backend puts it (`error.data`). */
function refuse(code: string, reason: string, issues?: PostIssue[]): never {
  throw Object.assign(new Error(reason), { data: { code, reason, issues: issues ?? null } })
}

function stateOf(post: Sample): PostState {
  if (post.reviewRequestedAt) return "review"
  if (!post.published) return "draft"
  if (Date.parse(post.published.at) > Date.now()) return "scheduled"
  return post.published.revision === post.revision ? "published" : "changed"
}

const FIELD_PAIRS = [
  ["titleIt", "titleEn"],
  ["summaryIt", "summaryEn"],
  ["bodyIt", "bodyEn"],
] as const

function missing(draft: PostDraft): PostField[] {
  const { cover } = draft
  return [
    ...FIELD_PAIRS.flatMap(([it, en]) => [
      ...(draft[it].trim() ? [] : [it]),
      ...(draft[en].trim() && draft[en].trim() !== draft[it].trim() ? [] : [en]),
    ]),
    ...(cover && !cover.altIt ? ["coverAltIt" as const] : []),
    ...(cover && (!cover.altEn || cover.altEn === cover.altIt) ? ["coverAltEn" as const] : []),
  ]
}

const imagesOf = (postId: string) => uploads.flatMap((upload) => (upload.postId === postId ? [upload.image] : []))

/** The images a draft shows, its cover too. */
function shownImages({ id, draft }: Sample) {
  // Each on its own: a code block left open in one hides nothing of the other.
  const inBodies = [draft.bodyIt, draft.bodyEn].flatMap((body) => bodyImages(body).map((image) => image.id))
  const shown = [draft.cover?.imageId, ...inBodies]
  return imagesOf(id).filter((image) => shown.includes(image.id))
}

const missingAlts = (draft: PostDraft) =>
  (["bodyIt", "bodyEn"] as const).flatMap((field) =>
    bodyImages(draft[field]).flatMap(({ alt, line }) => (alt ? [] : [{ field, line }]))
  )

/** The problems a line can tell, outside fenced code: the backend parses the whole text. */
function problemsIn(postId: string, field: "bodyIt" | "bodyEn", text: string): PostIssue[] {
  const known = imagesOf(postId).map(({ id }) => id)
  const unknown = bodyImages(text).filter(({ id }) => !known.includes(id))
  let fenced = false
  return text.split("\n").flatMap((content, index) => {
    if (/^\s*(```|~~~)/.test(content)) fenced = !fenced
    if (fenced) return []
    const plain = content.replace(/`[^`]*`/g, "")
    const issue = (problem: string) => ({ field, problem, line: index + 1 })
    return [
      ...(/(?<!\\)<\/?[a-z][^>:@]*>|<!--/i.test(plain) ? [issue("RAW_HTML")] : []),
      ...(/^#\s/.test(plain) ? [issue("HEADING_LEVEL")] : []),
      ...(/(?<!!)\[[^\]]*\]\((?!https?:\/\/|mailto:|\/(?!\/))/i.test(plain) ? [issue("LINK_ADDRESS")] : []),
      ...(/!\[[^\]]*\]\((?!\s*<?image:[1-9]\d{0,9}>?[\s)])/.test(plain) ? [issue("IMAGE_ADDRESS")] : []),
      ...(unknown.some(({ line }) => line === index + 1) ? [issue("IMAGE_NOT_FOUND")] : []),
    ]
  })
}

const normalized = (draft: PostDraft): PostDraft => ({
  ...draft,
  titleIt: draft.titleIt.trim(),
  titleEn: draft.titleEn.trim(),
  summaryIt: draft.summaryIt.trim(),
  summaryEn: draft.summaryEn.trim(),
  tagIds: [...new Set(draft.tagIds)].toSorted((a, b) => a - b),
  cover: draft.cover && { ...draft.cover, altIt: draft.cover.altIt.trim(), altEn: draft.cover.altEn.trim() },
})

const isOnline = ({ published }: Sample) => published !== null && Date.parse(published.at) <= Date.now()
const wasOnline = ({ firstAt }: Sample) => firstAt !== null && Date.parse(firstAt) <= Date.now()
const slugTaken = (slug: string, id: string) =>
  state.some((other) => other.id !== id && other.slug === slug) ||
  (formerSlugs.has(slug) && formerSlugs.get(slug) !== id)

const tagsOf = ({ tagIds }: PostDraft) => tags.filter((tag) => tagIds.includes(tag.id))

function suggestedSlug(post: Sample) {
  if (!post.draft.titleIt.trim()) return null
  const words = slugify(post.draft.titleIt, POST_LIMITS.slug)
  const base = words && !/[a-z]/.test(words) ? slugify(`post-${words}`, POST_LIMITS.slug) : words || "post"
  let slug = base
  for (let number = 2; slugTaken(slug, post.id) || slug === "anteprima"; number++)
    slug = `${slugify(base, POST_LIMITS.slug - `-${number}`.length)}-${number}`
  return slug
}

export function fakeBlogApi(viewer: Viewer, shortLinks: AgentShortLinks = "on"): BlogApi {
  const hasShortLinks = ({ id, firstAt }: Sample) =>
    shortLinks === "on" && id !== UNSYNCED && firstAt !== null && Date.parse(firstAt) <= Date.now() - PUSH_MS
  const manage = viewer.permissions.includes("web:posts:manage")
  // `web:posts:manage` implies the other two in PoliNetwork Auth.
  const write = manage || viewer.permissions.includes("web:posts:write")
  const publish = manage || viewer.permissions.includes("web:posts:publish")
  const mine = (post: Sample) => post.author.sub === viewer.sub
  const canEdit = (post: Sample) => manage || (write && mine(post))
  const canSetSlug = (post: Sample) => (post.firstAt ? publish : canEdit(post))
  const canDelete = (post: Sample) => manage || (write && mine(post) && !post.firstAt)

  function find(id: string) {
    const post = state.find((item) => item.id === id)
    if (!post || !(publish || (write && mine(post)))) return refuse("NOT_FOUND", "POST_NOT_FOUND")
    return post
  }

  function toPublish(id: string) {
    const post = find(id)
    if (!publish) refuse("FORBIDDEN", "NOT_ALLOWED")
    return post
  }

  function toEdit(id: string) {
    const post = find(id)
    if (!canEdit(post)) refuse("FORBIDDEN", "NOT_ALLOWED")
    return post
  }

  function change(post: Sample, changes: Partial<Sample>) {
    Object.assign(post, { ...changes, updatedAt: new Date().toISOString() })
    return summaryOf(post)
  }

  const workingLinks = (post: Sample) => post.previewLinks.filter((expiresAt) => Date.parse(expiresAt) > Date.now())

  const toTag = (id: number) => tags.find((tag) => tag.id === id) ?? refuse("NOT_FOUND", "TAG_NOT_FOUND")

  function summaryOf(post: Sample): PostSummary {
    const { id, draft, slug, author, revision, reviewRequestedAt, published, firstAt, createdAt, updatedAt } = post
    return {
      id,
      titleIt: draft.titleIt,
      titleEn: draft.titleEn,
      slug,
      author,
      mine: mine(post),
      tags: tagsOf(draft),
      state: stateOf(post),
      revision,
      reviewRequestedAt,
      publication: published && {
        online: isOnline(post),
        at: published.at,
        firstAt: firstAt ?? published.at,
        updatedAt: published.updatedAt,
        hasChanges: published.revision !== revision,
      },
      urlIt: slug && `${WEBSITE}/blog/${slug}`,
      urlEn: slug && `${WEBSITE}/en/blog/${slug}`,
      shortUrlIt: hasShortLinks(post) ? shortUrl(id, "it") : null,
      shortUrlEn: hasShortLinks(post) ? shortUrl(id, "en") : null,
      shortLinksEnabled: shortLinks !== "off",
      createdAt,
      updatedAt,
    }
  }

  return {
    list: async ({ state: wanted, tagId, search, page = 1, limit = 25 }) => {
      const query = search?.toLowerCase()
      const found = state
        .filter((post) => publish || (write && mine(post)))
        .filter((post) => !wanted || stateOf(post) === wanted)
        .filter((post) => !tagId || post.draft.tagIds.includes(tagId))
        .filter(
          ({ draft }) => !query || [draft.titleIt, draft.titleEn].some((title) => title.toLowerCase().includes(query))
        )
        .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      const size = Math.min(limit, MAX_POSTS_PAGE)
      return { items: found.slice((page - 1) * size, page * size).map(summaryOf), total: found.length }
    },
    get: async ({ id }) => {
      const post = find(id)
      return {
        ...summaryOf(post),
        draft: structuredClone(post.draft),
        suggestedSlug: suggestedSlug(post),
        reviewNote: post.reviewNote,
        missing: missing(post.draft),
        missingAlts: missingAlts(post.draft),
        images: shownImages(post),
        previewLinks: workingLinks(post).length,
        can: { edit: canEdit(post), publish, setSlug: canSetSlug(post), delete: canDelete(post) },
      }
    },
    create: async ({ id }) => {
      if (!write) refuse("FORBIDDEN", "NOT_ALLOWED")
      const existing = state.find((post) => post.id === id)
      if (existing && !mine(existing)) refuse("CONFLICT", "POST_ID_TAKEN")
      if (existing) return summaryOf(existing)
      const now = new Date().toISOString()
      const post: Sample = {
        id,
        draft: EMPTY,
        slug: null,
        author: { sub: viewer.sub, name: viewer.name ?? null },
        revision: 0,
        reviewRequestedAt: null,
        published: null,
        firstAt: null,
        reviewNote: null,
        previewLinks: [],
        createdAt: now,
        updatedAt: now,
      }
      state = [post, ...state]
      return summaryOf(post)
    },
    saveDraft: async ({ id, revision, draft: sent }) => {
      const post = find(id)
      if (!canEdit(post)) refuse("FORBIDDEN", "NOT_ALLOWED")
      const draft = normalized(sent)
      // The same draft again changes nothing, so a retry whose answer was lost succeeds.
      if (draftKey(draft) === draftKey(post.draft)) return { id, revision: post.revision }
      if (post.revision !== revision) refuse("CONFLICT", "STALE_REVISION")
      const issues = [...problemsIn(id, "bodyIt", draft.bodyIt), ...problemsIn(id, "bodyEn", draft.bodyEn)]
      if (issues.length > 0) refuse("BAD_REQUEST", "INVALID_MARKDOWN", issues)
      if (draft.tagIds.some((tagId) => tags.every((tag) => tag.id !== tagId))) refuse("CONFLICT", "TAG_NOT_FOUND")
      const { cover } = draft
      if (cover && imagesOf(id).every((image) => image.id !== cover.imageId)) refuse("BAD_REQUEST", "COVER_NOT_FOUND")
      Object.assign(post, { draft, revision: revision + 1, updatedAt: new Date().toISOString() })
      return { id, revision: post.revision }
    },
    setSlug: async ({ id, revision, slug }) => {
      const post = find(id)
      if (!canSetSlug(post)) refuse("FORBIDDEN", "NOT_ALLOWED")
      if (post.revision !== revision) refuse("CONFLICT", "STALE_REVISION")
      if (slugTaken(slug, id)) refuse("CONFLICT", "SLUG_TAKEN")
      if (post.slug === slug) return summaryOf(post)
      formerSlugs.delete(slug)
      if (post.slug && wasOnline(post)) formerSlugs.set(post.slug, id)
      return change(post, { slug, revision: post.firstAt ? post.revision : post.revision + 1 })
    },
    uploadImage: async (form) => {
      const post = find(postIdInput.parse({ id: form.get("id") }).id)
      if (!canEdit(post)) refuse("FORBIDDEN", "NOT_ALLOWED")
      const now = Date.now()
      if (uploads.filter(({ by, at }) => by === viewer.sub && at > now - HOUR_MS).length >= UPLOADS_AN_HOUR)
        refuse("TOO_MANY_REQUESTS", "TOO_MANY_UPLOADS")
      const file = form.get("file")
      const image = file instanceof File ? await fakePostImage(++lastImageId, file) : null
      if (!image) return refuse("BAD_REQUEST", "INVALID_IMAGE")
      uploads = [...uploads, { postId: post.id, by: viewer.sub, at: now, image }]
      return image
    },
    tags: async () =>
      tags
        .map((tag) => ({ ...tag, posts: state.filter((post) => post.draft.tagIds.includes(tag.id)).length }))
        .toSorted((a, b) => a.nameIt.localeCompare(b.nameIt, "it")),
    published: async ({ id }): Promise<PublishedContent> => {
      const { published } = find(id)
      if (!published) return null
      const { tagIds: _, ...content } = structuredClone(published.draft)
      return { ...content, tags: tagsOf(published.draft), authorName: published.authorName, images: [] }
    },
    pendingCount: async () => state.filter((post) => post.reviewRequestedAt).length,
    requestReview: async ({ id, revision }) => {
      const post = toEdit(id)
      if (post.revision !== revision) refuse("CONFLICT", "STALE_REVISION")
      if (post.reviewRequestedAt) return summaryOf(post)
      if (post.published?.revision === post.revision) refuse("CONFLICT", "NO_CHANGES")
      return change(post, { reviewRequestedAt: new Date().toISOString() })
    },
    withdrawReview: async ({ id }) => {
      const post = toEdit(id)
      return post.reviewRequestedAt ? change(post, { reviewRequestedAt: null }) : summaryOf(post)
    },
    sendBack: async ({ id, note }) => {
      const post = toPublish(id)
      if (!post.reviewRequestedAt) refuse("CONFLICT", "NOT_IN_REVIEW")
      const by = { sub: viewer.sub, name: viewer.name ?? null }
      return change(post, {
        reviewRequestedAt: null,
        reviewNote: { text: note.trim(), by, at: new Date().toISOString() },
      })
    },
    publish: async ({ id, revision, at }) => {
      const post = toPublish(id)
      if (post.revision !== revision) refuse("CONFLICT", "STALE_REVISION")
      const now = new Date().toISOString()
      const already = isOnline(post)
      const { published, draft, author } = post
      const sameTime = at ? published !== null && Date.parse(at) === Date.parse(published.at) : already
      if (
        published?.revision === revision &&
        !post.reviewRequestedAt &&
        sameTime &&
        published.authorName === author.name
      )
        return summaryOf(post)
      if (at && already) refuse("CONFLICT", "ALREADY_ONLINE")
      if (at && Date.parse(at) <= Date.now()) refuse("BAD_REQUEST", "DATE_IN_PAST")
      if (missing(draft).length > 0 || missingAlts(draft).length > 0) refuse("CONFLICT", "INCOMPLETE")
      if (!author.name) return refuse("CONFLICT", "AUTHOR_WITHOUT_NAME")
      const publishedAt = already && published ? published.at : at ? new Date(at).toISOString() : now
      return change(post, {
        slug: post.slug ?? suggestedSlug(post),
        published: {
          at: publishedAt,
          updatedAt: now,
          revision,
          draft: structuredClone(draft),
          authorName: author.name,
        },
        firstAt: wasOnline(post) ? post.firstAt : publishedAt,
        reviewRequestedAt: null,
        reviewNote: null,
      })
    },
    unpublish: async ({ id }) => {
      const post = toPublish(id)
      if (!post.published) refuse("CONFLICT", "NOT_PUBLISHED")
      return change(post, { published: null, firstAt: wasOnline(post) ? post.firstAt : null })
    },
    delete: async ({ id }) => {
      const post = find(id)
      if (!canDelete(post)) refuse("FORBIDDEN", "NOT_ALLOWED")
      if (post.slug && wasOnline(post)) formerSlugs.set(post.slug, null)
      state = state.filter((other) => other !== post)
      return { id }
    },
    createPreviewLink: async ({ id }) => {
      const post = find(id)
      const expiresAt = new Date(Date.now() + PREVIEW_LINK_MS).toISOString()
      post.previewLinks = [...workingLinks(post), expiresAt].slice(-20)
      return { url: `${WEBSITE}/blog/anteprima/${crypto.randomUUID()}`, expiresAt }
    },
    revokePreviewLinks: async ({ id }) => {
      const post = find(id)
      const revoked = workingLinks(post).length
      post.previewLinks = []
      return { revoked }
    },
    createTag: async (input) => {
      if (!manage) refuse("FORBIDDEN", "NOT_ALLOWED")
      if (tags.some((tag) => tag.slug === input.slug)) refuse("CONFLICT", "TAG_SLUG_TAKEN")
      const tag = {
        id: Math.max(0, ...tags.map(({ id }) => id)) + 1,
        slug: input.slug,
        nameIt: input.nameIt.trim(),
        nameEn: input.nameEn.trim(),
      }
      tags = [...tags, tag]
      return tag
    },
    updateTag: async ({ id, nameIt, nameEn }) => {
      if (!manage) refuse("FORBIDDEN", "NOT_ALLOWED")
      const tag = { ...toTag(id), nameIt: nameIt.trim(), nameEn: nameEn.trim() }
      tags = tags.map((other) => (other.id === id ? tag : other))
      return tag
    },
    deleteTag: async ({ id }) => {
      if (!manage) refuse("FORBIDDEN", "NOT_ALLOWED")
      toTag(id)
      const without = (draft: PostDraft) => ({ ...draft, tagIds: draft.tagIds.filter((tagId) => tagId !== id) })
      tags = tags.filter((tag) => tag.id !== id)
      for (const post of state) {
        post.draft = without(post.draft)
        if (post.published) post.published = { ...post.published, draft: without(post.published.draft) }
      }
      return { id }
    },
  }
}
