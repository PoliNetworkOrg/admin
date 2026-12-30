import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { beforeEach } from "node:test"

import { history, redo, undo } from "@codemirror/commands"
import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { EditorState } from "@codemirror/state"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

// Run the source under Node, resolving the same extensionless imports as Vite.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier) && !context.parentURL.includes("node_modules")) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { bodyImages, imageMarkdown } = await import("../src/features/blog/body-images.ts")
const { fakeBlogApi, resetFakeBlog } = await import("../src/features/blog/blog.fake.server.ts")
const { missingIn } = await import("../src/features/blog/blog-format.ts")
const { cancelUpload, describeImage, imageAt, insertImage, pendingImages, uploadImages } =
  await import("../src/features/blog/image-field.ts")
const { MAX_POST_IMAGE_BYTES, postImageForm } = await import("../src/features/blog/post-image.ts")
const { createPostImages } = await import("../src/features/blog/post-images.ts")

const POST = "00000000-0000-4000-8000-0000000000aa"
const writer = { sub: "test-writer", name: "Ada Prova", permissions: ["web:posts:write"] }
const publisher = { sub: "test-publisher", name: "Bruno Prova", permissions: ["web:posts:publish"] }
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

const refused = (reason) => (error) => error.data?.reason === reason
const settled = () => new Promise((resolve) => setImmediate(resolve))
const imageOf = (id) => ({ id, width: 4, height: 3, copies: [], linkPreviewUrl: "" })
const fileOf = (name, type = "image/png") => new File(["x"], name, { type })

beforeEach(() => resetFakeBlog())

/** A `send` whose uploads end when the test says so. */
function manualSend() {
  const sent = []
  const send = (file, { signal, onProgress }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason))
      sent.push({ name: file.name, signal, onProgress, reject, resolve })
    })
  return { sent, send }
}

function editor(doc = "") {
  const target = {
    state: EditorState.create({
      doc,
      extensions: [markdown({ base: markdownLanguage }), history(), pendingImages],
    }),
    dispatch(...specs) {
      target.state = target.state.update(...specs).state
    },
  }
  return target
}

const textOf = (view) => view.state.doc.toString()
const pendingOf = (view) => view.state.field(pendingImages)

void test("what is typed as alternative text and caption is what the page shows", () => {
  const texts = [
    ['Aula "studio" [piena] *oggi* e `codice`', 'Foto di "Ada" (2026)'],
    ["a_b_c \\ ~~x~~ <b> | &amp; ![x](y)", "\\ fine\\"],
    ["semplice", "Foto di `Ada`"],
    ["un ` solo", "e un ` solo"],
    ["semplice", ""],
  ]
  for (const [alt, caption] of texts) {
    const source = imageMarkdown({ id: 12, alt, caption })
    const [found] = bodyImages(source)
    assert.deepEqual([found.id, found.alt, found.caption, found.to], [12, alt, caption, source.length])
    const shown = []
    const components = { img: (props) => void shown.push([props.alt, props.title ?? ""]) }
    renderToStaticMarkup(
      createElement(Markdown, { remarkPlugins: [remarkGfm], components, urlTransform: (url) => url }, source)
    )
    assert.deepEqual(shown, [[alt, caption]])
  }
})

void test("an image's texts are read as the page reads them, with code written in them too", () => {
  const source = '![Il comando `ls`](image:1 "Foto di `Ada`") e `![due](image:2)`'
  assert.deepEqual(
    bodyImages(source).map(({ id, alt, caption }) => [id, alt, caption]),
    [[1, "Il comando ls", "Foto di `Ada`"]]
  )
})

void test("images are found in a text but not in its code, and other sites' images aren't ours", () => {
  const source = [
    "![uno](image:1)",
    "`![due](image:2)`",
    "```\n![tre](image:3)\n```",
    "![quattro](https://example.org/a.png) \\![cinque](image:5)",
    "testo ![](image:6 'nota') testo",
  ].join("\n\n")
  assert.deepEqual(
    bodyImages(source).map(({ id, alt, caption, line }) => [id, alt, caption, line]),
    [
      [1, "uno", "", 1],
      [6, "", "nota", 11],
    ]
  )
})

void test("the images are the ones the page shows, where a block of code ends or starts", () => {
  const found = (source) => bodyImages(source).map(({ id, from, to }) => [id, source.slice(from, to)])
  assert.deepEqual(found("- un ` solo\n- ![](image:1)\n- un altro `"), [[1, "![](image:1)"]])
  assert.deepEqual(found("> ```\n> codice\n\n![](image:2)"), [[2, "![](image:2)"]])
  assert.deepEqual(found("Per esempio:\n\n    ![](image:3)\n\nfine"), [])
  assert.deepEqual(found("| a | b |\n| - | - |\n|\t![x \\| y](image:4) | ![](image:5) |"), [
    [4, "![x \\| y](image:4)"],
    [5, "![](image:5)"],
  ])
  assert.deepEqual(found("\uFEFF![](image:6) fine"), [[6, "![](image:6)"]])
})

void test("a caption added to an image doesn't change how its alternative text reads", () => {
  const source = "![Aula *Rogers* &amp; cortile](image:13)"
  const view = editor(source)
  const [{ alt }] = bodyImages(source)
  assert.equal(alt, "Aula Rogers & cortile")
  describeImage(view, { id: 13, nth: 0 }, { alt, caption: "Foto di prova" })
  assert.equal(textOf(view), '![Aula Rogers & cortile](image:13 "Foto di prova")')
})

void test("files are uploaded one at a time, in order, and only the valid ones", async () => {
  const { sent, send } = manualSend()
  const images = createPostImages({ images: [], send })
  const states = { a: [], b: [], svg: [] }
  images.upload(fileOf("a.png"), (state) => states.a.push(state)).start()
  images.upload(fileOf("b.jpg", "image/jpeg"), (state) => states.b.push(state)).start()
  images.upload(fileOf("c.svg", "image/svg+xml"), (state) => states.svg.push(state)).start()
  assert.deepEqual(
    sent.map(({ name }) => name),
    ["a.png"]
  )
  assert.equal(states.b.at(-1).status, "queued")
  assert.deepEqual([states.svg.at(-1).status, states.svg.at(-1).canRetry], ["failed", false])
  assert.equal(images.getSnapshot().isUploading, true)

  sent[0].onProgress(0.5)
  assert.deepEqual(states.a.at(-1), { status: "sending", progress: 0.5 })
  sent[0].resolve({ status: "uploaded", image: imageOf(1) })
  await settled()
  assert.equal(states.a.at(-1).status, "done")
  assert.deepEqual(
    sent.map(({ name }) => name),
    ["a.png", "b.jpg"]
  )
  sent[1].resolve({ status: "refused", reason: "INVALID_IMAGE" })
  await settled()
  assert.deepEqual([states.b.at(-1).status, states.b.at(-1).canRetry], ["failed", false])
  assert.equal(images.getSnapshot().isUploading, false)
  assert.equal(images.find(1).id, 1)
})

void test("a lost connection can be retried and doesn't hold the next upload", async (context) => {
  context.mock.method(console, "error", () => {})
  const { sent, send } = manualSend()
  const images = createPostImages({ images: [], send })
  let state
  const upload = images.upload(fileOf("a.png"), (next) => (state = next))
  upload.start()
  images.upload(fileOf("b.png"), () => {}).start()
  sent[0].reject(new TypeError("Failed to fetch"))
  await settled()
  assert.equal(state.status, "failed")
  assert.equal(state.canRetry, true)
  assert.match(state.text, /connessione/)
  assert.equal(sent[1].name, "b.png")
  upload.start()
  assert.equal(state.status, "queued")
  sent[1].resolve({ status: "uploaded", image: imageOf(1) })
  await settled()
  sent[2].resolve({ status: "uploaded", image: imageOf(2) })
  await settled()
  assert.equal(state.image.id, 2)
})

void test("cancelling or leaving the page aborts and says nothing more", async () => {
  const { sent, send } = manualSend()
  const images = createPostImages({ images: [], send })
  const states = []
  const first = images.upload(fileOf("a.png"), (state) => states.push(state.status))
  first.start()
  images.upload(fileOf("b.png"), () => {}).start()
  images.upload(fileOf("c.png"), () => {}).start()
  first.cancel()
  await settled()
  assert.equal(sent[0].signal.aborted, true)
  assert.deepEqual(states, ["queued", "sending"])
  assert.equal(sent[1].name, "b.png")
  images.stop()
  await settled()
  assert.equal(sent[1].signal.aborted, true)
  assert.equal(sent.length, 2)
})

void test("an upload is never in the text, survives undo and goes where it was put", async () => {
  const { sent, send } = manualSend()
  const images = createPostImages({ images: [], send })
  const view = editor("Prima.\n\nDopo.")
  const inserted = []
  const options = { images, position: 3, onInserted: (place) => inserted.push(place) }
  uploadImages(view, [fileOf("a.png"), fileOf("b.png")], options)
  assert.doesNotMatch(textOf(view), /image|a\.png/)
  assert.equal(pendingOf(view).length, 2)

  view.dispatch({ changes: { from: 0, insert: "Titolo\n\n" }, userEvent: "input" })
  undo(view)
  undo(view)
  assert.equal(textOf(view), "Prima.\n\nDopo.")
  assert.equal(pendingOf(view).length, 2)
  redo(view)
  redo(view)

  sent[0].resolve({ status: "uploaded", image: imageOf(1) })
  await settled()
  view.dispatch({ changes: { from: 0, insert: "Ancora. " } })
  sent[1].resolve({ status: "uploaded", image: imageOf(2) })
  await settled()
  assert.match(textOf(view), /^Ancora\. Titolo\n\nPrima\.\n\n!\[\]\(image:1\)\n\n!\[\]\(image:2\)\n\n\s*Dopo\.$/)
  assert.equal(pendingOf(view).length, 0)
  // Several at once: nobody is asked about one of them.
  assert.deepEqual(inserted, [])
})

void test("a lone upload asks for its description only if the text is as it was", async () => {
  const { sent, send } = manualSend()
  const images = createPostImages({ images: [], send })
  const view = editor()
  const inserted = []
  const options = { images, position: 0, onInserted: (place) => inserted.push(place) }
  uploadImages(view, [fileOf("a.png")], options)
  sent[0].resolve({ status: "uploaded", image: imageOf(1) })
  await settled()
  assert.deepEqual(inserted, [{ id: 1, nth: 0 }])
  uploadImages(view, [fileOf("b.png")], { ...options, position: view.state.doc.length })
  view.dispatch({ changes: { from: view.state.doc.length, insert: "scrivo" } })
  sent[1].resolve({ status: "uploaded", image: imageOf(2) })
  await settled()
  assert.equal(inserted.length, 1)
  assert.match(textOf(view), /image:2\)\n\nscrivo$/)
})

void test("a cancelled upload leaves no trace, and its aborted request neither", async () => {
  const { sent, send } = manualSend()
  const images = createPostImages({ images: [], send })
  const view = editor()
  uploadImages(view, [fileOf("a.png")], { images, position: 0, onInserted: () => {} })
  cancelUpload(view, pendingOf(view)[0])
  await settled()
  assert.equal(sent[0].signal.aborted, true)
  assert.deepEqual([textOf(view), pendingOf(view).length], ["", 0])
})

void test("an image goes after the table or code the cursor is in, and is described in place", () => {
  const table = "| a | b |\n| - | - |\n| c | d |"
  const view = editor(`${table}\n\nFine`)
  view.dispatch({ selection: { anchor: 3 } })
  const place = insertImage(view, 7)
  assert.ok(textOf(view).startsWith(`${table}\n\n![](image:7)\n\n`))
  // The same image again, before the first: each keeps its own texts.
  view.dispatch({ changes: { from: 0, insert: "![altra](image:7)\n\n" } })
  describeImage(view, { ...place, nth: 1 }, { alt: "Aula", caption: "Foto" })
  assert.equal(imageAt(textOf(view), { id: 7, nth: 0 }).alt, "altra")
  assert.deepEqual(
    [imageAt(textOf(view), { id: 7, nth: 1 }).alt, imageAt(textOf(view), { id: 7, nth: 1 }).caption],
    ["Aula", "Foto"]
  )
})

void test("an image at the first character of a block goes after it too", () => {
  for (const block of ["```\ncodice\n```", "| a | b |\n| - | - |\n| c | d |", "    codice\n    altro"]) {
    const view = editor(`Prima.\n\n${block}\n\nFine`)
    view.dispatch({ selection: { anchor: 8 } })
    insertImage(view, 7)
    assert.ok(textOf(view).startsWith(`Prima.\n\n${block}\n\n![](image:7)\n\n`), textOf(view))
  }
})

/** The first bytes of a picture: all the fake reads. */
function png(width, height) {
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes)
  bytes.writeUInt32BE(13, 8)
  bytes.write("IHDR", 12, "latin1")
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

function jpeg(width, height, orientation) {
  const exif = Buffer.alloc(36)
  exif.writeUInt16BE(0xffe1, 0)
  exif.writeUInt16BE(34, 2)
  exif.write("Exif\0\0MM\0*", 4, "latin1")
  exif.writeUInt32BE(8, 14)
  exif.writeUInt16BE(1, 18)
  exif.writeUInt16BE(0x0112, 20)
  exif.writeUInt16BE(3, 22)
  exif.writeUInt32BE(1, 24)
  exif.writeUInt16BE(orientation, 28)
  const frame = Buffer.alloc(19)
  frame.writeUInt16BE(0xffc0, 0)
  frame.writeUInt16BE(17, 2)
  frame.writeUInt8(8, 4)
  frame.writeUInt16BE(height, 5)
  frame.writeUInt16BE(width, 7)
  return Buffer.concat([Buffer.from([0xff, 0xd8]), exif, frame])
}

function formOf(bytes, type = "image/png", id = POST) {
  const form = new FormData()
  form.set("id", id)
  form.set("file", new File([bytes], "prova", { type }))
  return form
}

void test("the upload's form has a post and a PNG or JPEG up to 10 MB", () => {
  const isValid = (form) => postImageForm.safeParse(form).success
  assert.equal(isValid(formOf(png(4, 3))), true)
  assert.equal(isValid(formOf(Buffer.alloc(MAX_POST_IMAGE_BYTES))), true)
  assert.equal(isValid(formOf(Buffer.alloc(MAX_POST_IMAGE_BYTES + 1))), false)
  assert.equal(isValid(formOf("<svg/>", "image/svg+xml")), false)
  assert.equal(isValid(formOf("")), false)
  assert.equal(isValid(formOf(png(4, 3), "image/png", "1")), false)
  assert.equal(isValid({ id: POST }), false)
})

void test("the agent-mode backend stores an upload upright and refuses what it can't read", async (context) => {
  context.mock.method(console, "error", () => {})
  const api = fakeBlogApi(writer)
  await api.create({ id: POST })
  const upright = await api.uploadImage(formOf(jpeg(400, 300, 6), "image/jpeg"))
  assert.deepEqual([upright.width, upright.height], [300, 400])
  await assert.rejects(api.uploadImage(formOf("<svg/>")), refused("INVALID_IMAGE"))
  await assert.rejects(api.uploadImage(formOf(png(4, 3), "image/jpeg")), refused("INVALID_IMAGE"))
  await assert.rejects(api.uploadImage(formOf(png(10_000, 6_000))), refused("INVALID_IMAGE"))
  await assert.rejects(fakeBlogApi(publisher).uploadImage(formOf(png(4, 3))), refused("NOT_ALLOWED"))
  for (let done = 1; done < 20; done++) await api.uploadImage(formOf(png(4, 3)))
  await assert.rejects(api.uploadImage(formOf(png(4, 3))), refused("TOO_MANY_UPLOADS"))
})

void test("the agent-mode backend counts the uploads of the last hour and keeps the older images", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-01T10:00:00Z") })
  const api = fakeBlogApi(writer)
  await api.create({ id: POST })
  // Together, as from two tabs: each has its own id.
  const images = await Promise.all(Array.from({ length: 20 }, () => api.uploadImage(formOf(png(4, 3)))))
  assert.equal(new Set(images.map(({ id }) => id)).size, 20)
  await assert.rejects(api.uploadImage(formOf(png(4, 3))), refused("TOO_MANY_UPLOADS"))
  context.mock.timers.tick(3_600_000)
  const later = await api.uploadImage(formOf(png(4, 3)))
  const bodyIt = `![Aula](image:${images[0].id})\n\n![Aula](image:${later.id})`
  await api.saveDraft({ id: POST, revision: 0, draft: { ...EMPTY, bodyIt } })
  assert.equal((await api.get({ id: POST })).images.length, 2)
})

void test("the agent-mode backend reads each language's images on its own and refuses other addresses", async () => {
  const api = fakeBlogApi(writer)
  await api.create({ id: POST })
  const { id } = await api.uploadImage(formOf(png(4, 3)))
  const save = (bodyEn) =>
    api.saveDraft({ id: POST, revision: 0, draft: { ...EMPTY, bodyIt: "```\ncodice aperto", bodyEn } })
  const problem = (expected) => (error) => error.data.issues.map((issue) => issue.problem).join() === expected
  for (const address of ["image:0", `image:${id}junk`, "https://example.org/a.png"])
    await assert.rejects(save(`![Room](${address})`), problem("IMAGE_ADDRESS"))
  await assert.rejects(save("![Room](image:99)"), problem("IMAGE_NOT_FOUND"))
  await save(`![Room](<image:${id}> "Photo")`)
  assert.equal((await api.get({ id: POST })).images.length, 1)
})

void test("a post has the images its draft shows, says which lack a description, and takes only its own cover", async () => {
  const api = fakeBlogApi(writer)
  await api.create({ id: POST })
  const image = await api.uploadImage(formOf(png(4, 3)))
  assert.deepEqual((await api.get({ id: POST })).images, [])
  const cover = { imageId: image.id, altIt: "Aula", altEn: "" }
  const draft = { ...EMPTY, bodyIt: `![](image:${image.id})`, cover }
  await assert.rejects(
    api.saveDraft({ id: POST, revision: 0, draft: { ...draft, cover: { ...cover, imageId: 99 } } }),
    refused("COVER_NOT_FOUND")
  )
  await api.saveDraft({ id: POST, revision: 0, draft })
  const post = await api.get({ id: POST })
  assert.deepEqual(
    post.images.map(({ id }) => id),
    [image.id]
  )
  assert.equal(post.missingAlts.length, 1)
})

void test("each language says which descriptions are missing", () => {
  const draft = {
    ...EMPTY,
    titleIt: "Uno",
    titleEn: "One",
    summaryIt: "Due",
    summaryEn: "Two",
    bodyIt: "![](image:1)\n\n![](image:2)",
    bodyEn: "![A room](image:1)",
    cover: { imageId: 1, altIt: "Aula", altEn: "" },
  }
  assert.deepEqual(missingIn("it", draft), ["descrizione di 2 immagini"])
  assert.deepEqual(missingIn("en", draft), ["descrizione della copertina"])
})
