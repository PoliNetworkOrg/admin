import { slugify } from "@/lib/slug"

import type { BlogApi } from "./blog.api.server"
import { draftKey, MAX_POSTS_PAGE, POST_LIMITS, postIdInput, type PostIssue } from "./blog.validation"
import { bodyImages } from "./body-images"
import { fakePostImage } from "./post-image.fake.server"
import type { PostDetail, PostDraft, PostField, PostImage, PostState, PostSummary, PostTag } from "./types"

/**
 * In-memory posts for agent mode, in every state and by several authors, with the backend's rules and refusals: who
 * opens and edits what, the draft's revision, the addresses. Its Markdown check knows only what a line can tell.
 */
type Sample = {
  id: string
  draft: PostDraft
  slug: string | null
  author: PostSummary["author"]
  revision: number
  reviewRequestedAt: string | null
  /** When it goes online, and the draft's revision that does. */
  published: { at: string; revision: number } | null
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

const sampleId = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

function samples(): Sample[] {
  const base = { slug: null, revision: 1, reviewRequestedAt: null, published: null, reviewNote: null }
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
    {
      ...base,
      id: sampleId(3),
      author: CHIARA,
      slug: "festa-di-primavera",
      revision: 5,
      published: { at: daysFromNow(3), revision: 5 },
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
    {
      ...base,
      id: sampleId(4),
      author: mine,
      slug: "come-nasce-un-gruppo",
      revision: 3,
      published: { at: daysFromNow(-20), revision: 3 },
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
    {
      ...base,
      id: sampleId(5),
      author: NAMELESS,
      slug: "materiali-aperti",
      revision: 9,
      published: { at: daysFromNow(-40), revision: 6 },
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
  ]
}

let state = samples()
/** The addresses that posts had while online, and whose they are: each leads to its post's new one. */
let formerSlugs = new Map<string, string>()
/** Every image uploaded, the ones no draft shows too. */
let uploads: { postId: string; by: string; at: number; image: PostImage }[] = []
let lastImageId = 0
const UPLOADS_AN_HOUR = 20
const HOUR_MS = 3_600_000

/** Back to the samples, for the tests. */
export function resetFakeBlog() {
  state = samples()
  formerSlugs = new Map()
  uploads = []
  lastImageId = 0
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

const slugTaken = (slug: string, id: string) =>
  state.some((post) => post.id !== id && post.slug === slug) || (formerSlugs.get(slug) ?? id) !== id

function suggestedSlug(post: Sample) {
  if (!post.draft.titleIt.trim()) return null
  const words = slugify(post.draft.titleIt, POST_LIMITS.slug)
  const base = words && !/[a-z]/.test(words) ? slugify(`post-${words}`, POST_LIMITS.slug) : words || "post"
  let slug = base
  for (let number = 2; slugTaken(slug, post.id) || slug === "anteprima"; number++)
    slug = `${slugify(base, POST_LIMITS.slug - `-${number}`.length)}-${number}`
  return slug
}

export function fakeBlogApi(viewer: Viewer): BlogApi {
  const manage = viewer.permissions.includes("web:posts:manage")
  // `web:posts:manage` implies the other two in PoliNetwork Auth.
  const write = manage || viewer.permissions.includes("web:posts:write")
  const publish = manage || viewer.permissions.includes("web:posts:publish")
  const mine = (post: Sample) => post.author.sub === viewer.sub
  const canEdit = (post: Sample) => manage || (write && mine(post))
  const canSetSlug = (post: Sample) => (post.published ? publish : canEdit(post))

  function find(id: string) {
    const post = state.find((item) => item.id === id)
    if (!post || !(publish || (write && mine(post)))) return refuse("NOT_FOUND", "POST_NOT_FOUND")
    return post
  }

  function summaryOf(post: Sample): PostSummary {
    const { id, draft, slug, author, revision, reviewRequestedAt, published, createdAt, updatedAt } = post
    return {
      id,
      titleIt: draft.titleIt,
      titleEn: draft.titleEn,
      slug,
      author,
      mine: mine(post),
      tags: TAGS.filter((tag) => draft.tagIds.includes(tag.id)),
      state: stateOf(post),
      revision,
      reviewRequestedAt,
      publication: published && {
        online: Date.parse(published.at) <= Date.now(),
        at: published.at,
        firstAt: published.at,
        updatedAt: published.at,
        hasChanges: published.revision !== revision,
      },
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
        previewLinks: 0,
        can: { edit: canEdit(post), publish, setSlug: canSetSlug(post), delete: manage || (write && mine(post)) },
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
        reviewNote: null,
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
      if (draft.tagIds.some((tagId) => TAGS.every((tag) => tag.id !== tagId))) refuse("CONFLICT", "TAG_NOT_FOUND")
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
      if (post.slug !== slug) {
        // The post can take back an address of its own.
        formerSlugs.delete(slug)
        if (post.slug && post.published && Date.parse(post.published.at) <= Date.now()) formerSlugs.set(post.slug, id)
        Object.assign(post, {
          slug,
          revision: post.published ? post.revision : post.revision + 1,
          updatedAt: new Date().toISOString(),
        })
      }
      return summaryOf(post)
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
      TAGS.map((tag) => ({ ...tag, posts: state.filter((post) => post.draft.tagIds.includes(tag.id)).length })),
  }
}
