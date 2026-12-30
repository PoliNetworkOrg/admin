import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { beforeEach } from "node:test"

// Run the agent-mode API under Node, resolving the same extensionless source imports as Vite.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { fakeBlogApi, resetFakeBlog } = await import("../src/features/blog/blog.fake.server.ts")
const { createAutosave } = await import("../src/features/blog/autosave.ts")
const { asksTitle, changesSince, diffParts, missingItems, onlyInText, onShown } =
  await import("../src/features/blog/publication-format.ts")
const { momentFrom } = await import("../src/features/association-portal/portal-dates.ts")
const { isShortLinkPending, postLinks, withShortLinks } = await import("../src/features/blog/post-links.ts")
const { createTagInput, decided, publishInput, sendBackInput, tagSlug } =
  await import("../src/features/blog/publication.validation.ts")

const ID = "00000000-0000-4000-8000-0000000000aa"
const COMPLETE = {
  titleIt: "Festa d’estate",
  titleEn: "Summer party",
  summaryIt: "In cortile.",
  summaryEn: "In the courtyard.",
  bodyIt: "Alle 18.\n",
  bodyEn: "At 6 pm.\n",
  cover: null,
  tagIds: [2],
}
const writer = { sub: "test-writer", name: "Ada Prova", permissions: ["web:posts:write"] }
const publisher = { sub: "test-publisher", name: "Bruno Prova", permissions: ["web:posts:publish"] }
const manager = { sub: "test-manager", name: "Carla Prova", permissions: ["web:posts:manage"] }

const refused = (reason) => (error) => error.data?.reason === reason

beforeEach(() => resetFakeBlog())

/** A post of the writer's, with a draft, and the revision it is at. */
async function written(draft = COMPLETE) {
  const api = fakeBlogApi(writer)
  await api.create({ id: ID })
  return (await api.saveDraft({ id: ID, revision: 0, draft })).revision
}

void test("a post goes from the author to the reviewer, back with a note, and online", async () => {
  const [author, reviewer] = [fakeBlogApi(writer), fakeBlogApi(publisher)]
  const revision = await written()
  const waiting = await reviewer.pendingCount()
  assert.equal((await author.requestReview({ id: ID, revision })).state, "review")
  assert.equal(await reviewer.pendingCount(), waiting + 1)
  await assert.rejects(author.publish({ id: ID, revision }), refused("NOT_ALLOWED"))
  await assert.rejects(author.sendBack({ id: ID, note: "No" }), refused("NOT_ALLOWED"))

  await reviewer.sendBack({ id: ID, note: "Aggiungi l’orario." })
  const back = await author.get({ id: ID })
  assert.deepEqual(
    [back.state, back.reviewNote.text, back.reviewNote.by.name],
    ["draft", "Aggiungi l’orario.", publisher.name]
  )
  await assert.rejects(reviewer.sendBack({ id: ID, note: "Ancora" }), refused("NOT_IN_REVIEW"))

  await author.requestReview({ id: ID, revision })
  await reviewer.publish({ id: ID, revision })
  const online = await author.get({ id: ID })
  assert.deepEqual([online.state, online.reviewNote, online.slug], ["published", null, "festa-d-estate"])
  assert.equal((await author.published({ id: ID })).authorName, writer.name)
  assert.deepEqual([online.can.delete, online.can.setSlug], [false, false])
})

void test("only the text that was looked at is published, and only when nothing is missing", async () => {
  const reviewer = fakeBlogApi(publisher)
  const revision = await written({ ...COMPLETE, titleEn: "", bodyEn: COMPLETE.bodyIt })
  await assert.rejects(reviewer.publish({ id: ID, revision }), refused("INCOMPLETE"))
  await fakeBlogApi(writer).saveDraft({ id: ID, revision, draft: COMPLETE })
  await assert.rejects(reviewer.publish({ id: ID, revision }), refused("STALE_REVISION"))
  assert.equal((await reviewer.publish({ id: ID, revision: revision + 1 })).state, "published")
})

void test("what is typed while the text is looked at is saved, not published, and the saves go on", async (t) => {
  const server = { revision: 5, draft: "looked at" }
  const saved = () => ({ status: "saved", revision: server.revision })
  const autosave = createAutosave({
    initial: server.draft,
    revision: server.revision,
    keyOf: (draft) => draft,
    save: async ({ draft }) => {
      Object.assign(server, { draft, revision: server.revision + 1 })
      return saved()
    },
    reload: async () => ({ ...server }),
  })
  t.after(autosave.start())
  const publish = t.mock.fn(async () => saved())
  autosave.update("typed since")
  await assert.rejects(onShown(autosave, 5, publish), /Il testo è cambiato/)
  assert.deepEqual([publish.mock.callCount(), server.draft], [0, "typed since"])

  autosave.update("typed later")
  assert.equal(await autosave.flush(), true)
  assert.deepEqual([server.draft, autosave.getSnapshot().status], ["typed later", "saved"])
  assert.equal((await onShown(autosave, 7, publish)).status, "saved")
})

void test("a scheduled post goes online at its time, with the version that was scheduled", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-05-04T10:00:00Z") })
  const reviewer = fakeBlogApi(publisher)
  const revision = await written()
  await assert.rejects(reviewer.publish({ id: ID, revision, at: "2026-05-04T11:59:00+02:00" }), refused("DATE_IN_PAST"))
  const scheduled = await reviewer.publish({ id: ID, revision, at: "2026-05-04T18:00:00+02:00" })
  assert.deepEqual([scheduled.state, scheduled.publication.online], ["scheduled", false])
  await fakeBlogApi(writer).saveDraft({ id: ID, revision, draft: { ...COMPLETE, titleIt: "Festa rimandata" } })

  t.mock.timers.setTime(Date.parse("2026-05-04T16:00:00Z"))
  const after = await reviewer.get({ id: ID })
  assert.deepEqual([after.state, after.publication.online], ["changed", true])
  assert.equal((await reviewer.published({ id: ID })).titleIt, COMPLETE.titleIt)
  await assert.rejects(
    reviewer.publish({ id: ID, revision: after.revision, at: "2026-05-05T18:00:00+02:00" }),
    refused("ALREADY_ONLINE")
  )
})

void test("taking a post offline keeps its draft, and its address once it was online", async () => {
  const reviewer = fakeBlogApi(publisher)
  const revision = await written()
  await reviewer.publish({ id: ID, revision })
  const { state, publication, slug } = await reviewer.unpublish({ id: ID })
  assert.deepEqual([state, publication, slug], ["draft", null, "festa-d-estate"])
  await assert.rejects(reviewer.unpublish({ id: ID }), refused("NOT_PUBLISHED"))
  // It was online: only who manages the blog deletes it, and nobody gets its address again.
  await assert.rejects(fakeBlogApi(writer).delete({ id: ID }), refused("NOT_ALLOWED"))
  await fakeBlogApi(manager).delete({ id: ID })
  assert.notEqual((await fakeBlogApi(writer).create({ id: ID })).slug, slug)
  await assert.rejects(fakeBlogApi(writer).setSlug({ id: ID, revision: 0, slug }), refused("SLUG_TAKEN"))
})

void test("preview links are counted and revoked together", async () => {
  await written()
  const api = fakeBlogApi(writer)
  const { url } = await api.createPreviewLink({ id: ID })
  assert.match(url, /\/blog\/anteprima\//)
  await api.createPreviewLink({ id: ID })
  assert.equal((await api.get({ id: ID })).previewLinks, 2)
  assert.deepEqual(await api.revokePreviewLinks({ id: ID }), { revoked: 2 })
  assert.equal((await api.get({ id: ID })).previewLinks, 0)
})

void test("tags are changed only by who manages the blog, on the posts online too", async () => {
  const api = fakeBlogApi(manager)
  const names = { nameIt: "Guide", nameEn: "Guides" }
  await assert.rejects(fakeBlogApi(publisher).createTag({ slug: "guide", ...names }), refused("NOT_ALLOWED"))
  const tag = await api.createTag({ slug: "guide", ...names })
  await assert.rejects(api.createTag({ slug: "guide", ...names }), refused("TAG_SLUG_TAKEN"))
  const revision = await written({ ...COMPLETE, tagIds: [tag.id] })
  await api.publish({ id: ID, revision })
  await api.updateTag({ id: tag.id, nameIt: "Manuali", nameEn: "Handbooks" })
  assert.deepEqual(
    (await api.published({ id: ID })).tags.map(({ nameIt }) => nameIt),
    ["Manuali"]
  )
  assert.equal((await api.tags()).find(({ id }) => id === tag.id).posts, 1)
  await api.deleteTag({ id: tag.id })
  assert.deepEqual((await api.published({ id: ID })).tags, [])
  // It isn't a change left to publish.
  assert.equal((await api.get({ id: ID })).state, "published")
})

void test("what is missing says where it is written, with the lines of the images", () => {
  const post = {
    draft: { ...COMPLETE, summaryEn: "", bodyEn: COMPLETE.bodyIt },
    missing: ["summaryEn", "bodyEn", "coverAltIt"],
    missingAlts: [{ field: "bodyIt", line: 7 }],
  }
  assert.deepEqual(missingItems(post), [
    { label: "testo alternativo della copertina", place: { language: "it", part: "cover" } },
    { label: "testo alternativo dell’immagine alla riga 7", place: { language: "it", part: "body", line: 7 } },
    { label: "riassunto", place: { language: "en", part: "summary" } },
    { label: "testo da tradurre", place: { language: "en", part: "body" } },
  ])
})

void test("a change in one language only is told apart from one in both", async () => {
  const reviewer = fakeBlogApi(publisher)
  const revision = await written()
  await reviewer.publish({ id: ID, revision })
  const published = await reviewer.published({ id: ID })
  const italian = changesSince(published, { ...COMPLETE, bodyIt: "Alle 19.\n", tagIds: [3] })
  assert.equal(italian.onlyIn, "it")
  assert.deepEqual(
    italian.it.map(({ label }) => label),
    ["testo"]
  )
  assert.deepEqual([italian.tags.added, italian.tags.removed.map(({ id }) => id)], [[3], [2]])
  assert.match(onlyInText("it"), /solo il testo in italiano.*in inglese/)
  assert.equal(changesSince(published, { ...COMPLETE, bodyIt: "Alle 19.\n", bodyEn: "At 7 pm.\n" }).onlyIn, null)
  assert.equal(changesSince(published, COMPLETE).onlyIn, null)
})

void test("a comparison leaves out what is far from a change, and nothing else", () => {
  assert.deepEqual(diffParts("Alle 18 in cortile", "Alle 19 in cortile"), [
    { kind: "same", text: "Alle " },
    { kind: "removed", text: "18" },
    { kind: "added", text: "19" },
    { kind: "same", text: " in cortile" },
  ])
  const long = "parola ".repeat(200)
  const kinds = diffParts(`${long}uno`, `${long}due`).map(({ kind }) => kind)
  assert.deepEqual(kinds, ["skipped", "same", "removed", "added"])
})

void test("deleting asks for the title of what is, or may have been, on the website", () => {
  const publication = { online: true }
  assert.equal(asksTitle({ publication, slug: "festa" }, false), true)
  assert.equal(asksTitle({ publication: null, slug: "festa" }, true), true)
  assert.equal(asksTitle({ publication: null, slug: "festa" }, false), false)
  assert.equal(asksTitle({ publication: null, slug: null }, true), false)
})

void test("the inputs refuse an empty note, a time without its offset and a two-line name", () => {
  assert.equal(sendBackInput.safeParse({ id: ID, note: "  \n" }).success, false)
  assert.equal(sendBackInput.safeParse({ id: ID, note: "x".repeat(2_001) }).success, false)
  assert.equal(publishInput.safeParse({ id: ID, revision: 1, at: "2026-05-04T18:00:00" }).success, false)
  assert.equal(publishInput.safeParse({ id: ID, revision: 1, at: "2026-05-04T18:00:00+02:00" }).success, true)
  assert.equal(createTagInput.safeParse({ slug: "guide", nameIt: "Gui\nde", nameEn: "Guides" }).success, false)
})

void test("a new tag's address always has the letter the backend asks for", () => {
  assert.deepEqual(["Vita d’ateneo", "2026", "1".repeat(100), "!!!"].map(tagSlug), [
    "vita-d-ateneo",
    "tag-2026",
    `tag-${"1".repeat(96)}`,
    null,
  ])
  assert.equal(createTagInput.safeParse({ slug: "tag-2026", nameIt: "2026", nameEn: "2026" }).success, true)
  assert.equal(createTagInput.safeParse({ slug: "2026", nameIt: "2026", nameEn: "2026" }).success, false)
})

void test("a refusal becomes an answer, and anything else is still thrown", async (t) => {
  t.mock.method(console, "error", () => {})
  assert.deepEqual(await decided(fakeBlogApi(manager).deleteTag({ id: 99 })), {
    status: "refused",
    reason: "TAG_NOT_FOUND",
  })
  await assert.rejects(decided(Promise.reject(new Error("offline"))), /offline/)
})

void test("a schedule left as it was keeps its instant, in the hour that repeats too", () => {
  const first = "2027-10-31T00:30:00.000Z"
  const shown = { day: "2027-10-31", time: "02:30" }
  assert.equal(momentFrom(first, shown), first)
  assert.equal(momentFrom(null, shown), "2027-10-31T01:30:00.000Z")
  assert.equal(momentFrom(first, { ...shown, time: "04:00" }), "2027-10-31T03:00:00.000Z")
})

void test("a published post gets its two short links a moment later, and keeps them offline", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() })
  const api = fakeBlogApi(publisher)
  const revision = await written()
  await api.publish({ id: ID, revision })

  const pending = await api.get({ id: ID })
  assert.equal(pending.shortUrlIt, null)
  assert.equal(isShortLinkPending(pending), true)
  assert.deepEqual(postLinks(pending), [
    { language: "it", url: pending.urlIt, short: false },
    { language: "en", url: pending.urlEn, short: false },
  ])

  t.mock.timers.tick(5_000)
  const ready = await api.get({ id: ID })
  assert.equal(isShortLinkPending(ready), false)
  assert.notEqual(ready.shortUrlIt, ready.shortUrlEn)
  assert.deepEqual(postLinks(ready), [
    { language: "it", url: ready.shortUrlIt, short: true },
    { language: "en", url: ready.shortUrlEn, short: true },
  ])

  await api.unpublish({ id: ID })
  const offline = await api.get({ id: ID })
  assert.equal(offline.shortUrlIt, ready.shortUrlIt)
  assert.equal(isShortLinkPending(offline), false)
})

void test("with short links off there is only the full address, and nothing is awaited", async () => {
  const api = fakeBlogApi(publisher, "off")
  const revision = await written()
  await api.publish({ id: ID, revision })
  const post = await api.get({ id: ID })
  assert.equal(post.shortLinksEnabled, false)
  assert.equal(isShortLinkPending(post), false)
  assert.deepEqual(
    postLinks(post).map(({ url, short }) => [url, short]),
    [
      [post.urlIt, false],
      [post.urlEn, false],
    ]
  )
})

void test("short links turned off while they were awaited are awaited no more", async () => {
  const revision = await written()
  await fakeBlogApi(publisher).publish({ id: ID, revision })
  const pending = await fakeBlogApi(publisher).get({ id: ID })
  assert.equal(isShortLinkPending(pending), true)

  const post = withShortLinks(pending, await fakeBlogApi(publisher, "off").get({ id: ID }))
  assert.equal(isShortLinkPending(post), false)
  assert.equal(postLinks(post)[0].url, pending.urlIt)
})
