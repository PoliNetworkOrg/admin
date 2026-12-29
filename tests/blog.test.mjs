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
const { answered, draftKey, draftRefusal, postSlugSchema, saveDraftInput, setSlugInput } =
  await import("../src/features/blog/blog.validation.ts")
const { missingIn, problemText, refusalText, slugFromTitle, slugProblem, wasOnline } =
  await import("../src/features/blog/blog-format.ts")
const { allPosts } = await import("../src/features/blog/all-posts.ts")
const { imageId, isTooComplex, linkTarget } = await import("../src/features/blog/markdown-rules.ts")

const EMPTY = {
  titleIt: "",
  titleEn: "",
  summaryIt: "",
  summaryEn: "",
  bodyIt: "",
  bodyEn: "",
  cover: null,
  tagIds: [],
}
const NEW_ID = "00000000-0000-4000-8000-0000000000aa"
const writer = { sub: "test-writer", name: "Ada Prova", permissions: ["web:posts:write"] }
const publisher = { sub: "test-publisher", name: "Bruno Prova", permissions: ["web:posts:publish"] }
const manager = { sub: "test-manager", name: "Carla Prova", permissions: ["web:posts:manage"] }

const refused = (reason) => (error) => error.data?.reason === reason

beforeEach(() => resetFakeBlog())

void test("a writer sees and edits only their own posts", async () => {
  const mine = fakeBlogApi(writer)
  assert.equal((await mine.list({})).total, 0)
  await mine.create({ id: NEW_ID })
  assert.deepEqual(
    (await mine.list({})).items.map(({ id }) => id),
    [NEW_ID]
  )
  const [other] = (await fakeBlogApi(publisher).list({})).items.filter((post) => post.id !== NEW_ID)
  await assert.rejects(mine.get({ id: other.id }), refused("POST_NOT_FOUND"))
  await assert.rejects(mine.saveDraft({ id: other.id, revision: 1, draft: EMPTY }), refused("POST_NOT_FOUND"))
})

void test("who publishes opens everyone's posts without writing them, who manages writes them too", async () => {
  await fakeBlogApi(writer).create({ id: NEW_ID })
  const reading = await fakeBlogApi(publisher).get({ id: NEW_ID })
  assert.deepEqual([reading.can.edit, reading.can.publish], [false, true])
  const draft = { ...EMPTY, titleIt: "Titolo" }
  const change = { id: NEW_ID, revision: 0, draft }
  await assert.rejects(fakeBlogApi(publisher).saveDraft(change), refused("NOT_ALLOWED"))
  await assert.rejects(fakeBlogApi(publisher).create({ id: NEW_ID }), refused("NOT_ALLOWED"))
  assert.equal((await fakeBlogApi(manager).saveDraft(change)).revision, 1)
})

void test("a save names its revision, and an old one becomes an answer that saved nothing", async (t) => {
  t.mock.method(console, "error", () => {})
  const api = fakeBlogApi(writer)
  await api.create({ id: NEW_ID })
  const first = { ...EMPTY, titleIt: "Primo" }
  assert.deepEqual(await answered(api.saveDraft({ id: NEW_ID, revision: 0, draft: first })), {
    status: "saved",
    id: NEW_ID,
    revision: 1,
  })
  // The same text again, as after an answer that was lost.
  assert.equal((await answered(api.saveDraft({ id: NEW_ID, revision: 0, draft: first }))).status, "saved")
  const late = await answered(api.saveDraft({ id: NEW_ID, revision: 0, draft: { ...EMPTY, titleIt: "Altro" } }))
  assert.deepEqual(late, { status: "stale" })
  assert.equal((await api.get({ id: NEW_ID })).draft.titleIt, "Primo")
})

void test("refused Markdown says what and on which line, and a lost connection is thrown", async (t) => {
  t.mock.method(console, "error", () => {})
  const api = fakeBlogApi(writer)
  await api.create({ id: NEW_ID })
  const draft = { ...EMPTY, bodyIt: "Ciao\n\n<b>grassetto</b>", bodyEn: "# Hello" }
  const answer = await answered(api.saveDraft({ id: NEW_ID, revision: 0, draft }))
  assert.equal(answer.status, "invalid")
  assert.deepEqual(
    answer.issues.map(({ field, problem, line }) => [field, problem, line]),
    [
      ["bodyIt", "RAW_HTML", 3],
      ["bodyEn", "HEADING_LEVEL", 1],
    ]
  )
  await assert.rejects(answered(Promise.reject(new Error("fetch failed"))), /fetch failed/)
})

void test("a problem or a refusal this dashboard doesn't know still has a text", async (t) => {
  t.mock.method(console, "error", () => {})
  const issues = [{ field: "bodyIt", problem: "SOMETHING_NEW", line: 2 }, "not an issue"]
  const error = Object.assign(new Error("x"), { data: { reason: "INVALID_MARKDOWN", issues } })
  assert.deepEqual((await answered(Promise.reject(error))).issues, [issues[0]])
  for (const text of [problemText("SOMETHING_NEW"), refusalText("SOMETHING_NEW")]) assert.ok(text.length > 0)
  assert.notEqual(refusalText("SLUG_TAKEN"), refusalText("SOMETHING_NEW"))
})

void test("the address is null until it is set, which changes the revision before the first publication", async () => {
  const api = fakeBlogApi(writer)
  await api.create({ id: NEW_ID })
  await api.saveDraft({ id: NEW_ID, revision: 0, draft: { ...EMPTY, titleIt: "Come nasce un gruppo" } })
  const post = await api.get({ id: NEW_ID })
  assert.equal(post.slug, null)
  // Another post has the one the title would give.
  assert.equal(post.suggestedSlug, "come-nasce-un-gruppo-2")
  const taken = { id: NEW_ID, revision: 1, slug: "come-nasce-un-gruppo" }
  await assert.rejects(api.setSlug(taken), refused("SLUG_TAKEN"))
  const set = await api.setSlug({ id: NEW_ID, revision: 1, slug: post.suggestedSlug })
  assert.deepEqual([set.slug, set.revision], ["come-nasce-un-gruppo-2", 2])
})

void test("a post just created can be saved, and given an address", async () => {
  const { revision } = await fakeBlogApi(writer).create({ id: NEW_ID })
  assert.equal(revision, 0)
  assert.equal(saveDraftInput.safeParse({ id: NEW_ID, revision, draft: EMPTY }).success, true)
  assert.equal(setSlugInput.safeParse({ id: NEW_ID, revision, slug: "festa" }).success, true)
  assert.equal(saveDraftInput.safeParse({ id: NEW_ID, revision: -1, draft: EMPTY }).success, false)
})

void test("a title suggests only an address a post can have, and each refused one says why", () => {
  assert.equal(slugFromTitle("Festa d’estate 2026"), "festa-d-estate-2026")
  for (const title of ["", "!!!"]) assert.equal(slugFromTitle(title), null, title)
  assert.deepEqual(["2026", "Anteprima", "1".repeat(100)].map(slugFromTitle), [
    "post-2026",
    "anteprima-2",
    `post-${"1".repeat(95)}`,
  ])
  assert.equal(slugProblem("festa"), null)
  assert.equal(new Set(["anteprima", "2026", "Festa"].map(slugProblem)).size, 3)
})

void test("a scheduled post's address was never public, one online or back from offline was", () => {
  const now = Date.parse("2026-06-01T00:00:00Z")
  const publication = {
    online: false,
    at: "2026-06-02T00:00:00Z",
    updatedAt: "2026-06-02T00:00:00Z",
    hasChanges: false,
  }
  assert.equal(wasOnline(null, now), false)
  assert.equal(wasOnline({ ...publication, firstAt: "2026-06-02T00:00:00Z" }, now), false)
  assert.equal(wasOnline({ ...publication, firstAt: "2026-05-01T00:00:00Z" }, now), true)
})

void test("an address is lowercase words joined by hyphens", () => {
  for (const slug of ["festa", "festa-2026"]) assert.equal(postSlugSchema.safeParse(slug).success, true, slug)
  for (const slug of ["", "2026", "anteprima", "Festa", "festa di", "festa--x", "-festa", "è"])
    assert.equal(postSlugSchema.safeParse(slug).success, false, slug)
})

void test("a language lacks its empty texts, and English ones copied from the Italian", () => {
  assert.deepEqual(missingIn("it", EMPTY), ["titolo", "riassunto", "testo"])
  const draft = { ...EMPTY, titleIt: "Festa", summaryIt: "Una festa", bodyIt: "Ciao", titleEn: " Festa ", bodyEn: "Hi" }
  assert.deepEqual(missingIn("it", draft), [])
  assert.deepEqual(missingIn("en", draft), ["titolo da tradurre", "riassunto"])
})

void test("drafts the backend stores alike have one key, any other change has its own", () => {
  const draft = { ...EMPTY, titleIt: "Festa", bodyIt: "Ciao", tagIds: [1, 2] }
  assert.equal(draftKey(draft), draftKey({ ...draft, titleIt: " Festa ", tagIds: [2, 1] }))
  for (const change of [{ titleEn: "Festa" }, { bodyIt: "Ciao " }, { tagIds: [1] }])
    assert.notEqual(draftKey(draft), draftKey({ ...draft, ...change }))
})

void test("a draft that can't be sent says why before trying", () => {
  assert.equal(draftRefusal(EMPTY), null)
  assert.equal(draftRefusal({ ...EMPTY, bodyIt: "a".repeat(50_000) }), null)
  assert.equal(draftRefusal({ ...EMPTY, bodyEn: "a".repeat(50_001) }), "BODY_TOO_LONG")
  assert.equal(draftRefusal({ ...EMPTY, bodyIt: "\uD800" }), "INVALID_TEXT")
})

void test("the preview follows only the addresses a post can have", () => {
  assert.equal(linkTarget("https://example.org/a"), "https://example.org/a")
  assert.equal(linkTarget("mailto:info@example.org"), "mailto:info@example.org")
  assert.equal(linkTarget("/progetti#uno"), "https://polinetwork.org/progetti#uno")
  for (const url of [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html,x",
    "//example.org",
    "/\\example.org",
    "/\t/example.org",
    "pagina",
    "#sezione",
    "",
  ])
    assert.equal(linkTarget(url), null, JSON.stringify(url))
})

void test("only an uploaded image has an id", () => {
  assert.equal(imageId("image:123"), 123)
  for (const url of ["image:0", "image:01", "image:9999999999", "image:1x", "https://example.org/a.png"])
    assert.equal(imageId(url), null, url)
})

void test("the preview doesn't read a body that would hold up the page", () => {
  assert.equal(isTooComplex("Un paragrafo **normale**.\n\n> - uno\n"), false)
  assert.equal(isTooComplex("a\n".repeat(5_001)), true)
  assert.equal(isTooComplex("*".repeat(1_001)), true)
  assert.equal(isTooComplex(`${"*".repeat(600)}\n\n${"*".repeat(600)}`), false)
  assert.equal(isTooComplex(`${"> ".repeat(11)}a`), true)
})

void test("an address that was online stays its post's, and a suggested one always fits", async () => {
  const manager = fakeBlogApi({ sub: "sample-chiara", name: "Chiara", permissions: ["web:posts:manage"] })
  const online = (await manager.list({ state: "published" })).items[0]
  const { id, revision, slug: old } = online
  await manager.setSlug({ id, revision, slug: "nuovo-indirizzo" })
  await manager.create({ id: NEW_ID })
  await assert.rejects(manager.setSlug({ id: NEW_ID, revision: 0, slug: old }), refused("SLUG_TAKEN"))
  for (const titleIt of ["1".repeat(100), "a".repeat(100)]) {
    const post = await manager.get({ id: NEW_ID })
    await manager.saveDraft({ id: NEW_ID, revision: post.revision, draft: { ...EMPTY, titleIt } })
    const { suggestedSlug } = await manager.get({ id: NEW_ID })
    assert.equal(slugProblem(suggestedSlug), null)
    // The next one has to make room for a number.
    await manager.setSlug({ id, revision, slug: suggestedSlug })
    const next = (await manager.get({ id: NEW_ID })).suggestedSlug
    assert.notEqual(next, suggestedSlug)
    assert.equal(slugProblem(next), null)
  }
  assert.equal((await manager.setSlug({ id, revision, slug: old })).slug, old)
})

void test("a cover has to be one of the post's images", async () => {
  const api = fakeBlogApi(writer)
  await api.create({ id: NEW_ID })
  const cover = { imageId: 1, altIt: "", altEn: "" }
  await assert.rejects(
    api.saveDraft({ id: NEW_ID, revision: 0, draft: { ...EMPTY, cover } }),
    refused("COVER_NOT_FOUND")
  )
})

void test("the search reads the posts again when one moves between two pages, and not forever", async () => {
  const posts = Array.from({ length: 101 }, (_, index) => ({ id: `post-${index}` }))
  /** The last post is saved, and moves to the front, before each of the first `moves` second pages. */
  const api = (moves) => {
    let order = posts
    let reads = 0
    return {
      reads: () => reads,
      list: async ({ page = 1, limit }) => {
        reads++
        if (page === 2 && moves-- > 0) order = [order.at(-1), ...order.slice(0, -1)]
        return { items: order.slice((page - 1) * limit, page * limit), total: order.length }
      },
    }
  }
  const once = api(1)
  assert.equal((await allPosts(once)).length, 101)
  assert.equal(once.reads(), 4)
  const always = api(Infinity)
  assert.equal((await allPosts(always)).length, 100)
  assert.equal(always.reads(), 6)
})
