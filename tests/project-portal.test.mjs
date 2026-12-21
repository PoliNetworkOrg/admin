import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import {
  PROJECT_PORTAL_ERRORS,
  projectPortalError,
  projectPortalReasonOf,
} from "../src/features/project-portal/project-portal-errors.ts"
import { PROJECT_PORTAL_REASONS } from "../src/features/project-portal/project-portal.contract.ts"

const preview = { sub: "agent-preview-user", name: "Preview Agent", email: "agent@polinetwork.org" }
const itLead = ["admin:access", "projects:review"]

async function fixture(role) {
  const { createProjectPortalFixture } = await import("../src/features/project-portal/project-portal.fake.server.ts")
  return createProjectPortalFixture(preview, role)
}

/** The refusal's reason, as `projectPortalReasonOf` reads it from the fake (and the backend). */
function refusal(run) {
  try {
    run()
  } catch (error) {
    return projectPortalReasonOf(error)
  }
  assert.fail("expected a refusal")
}

void test("every reason the backend gives has Italian copy, and the fake refuses only with those", async () => {
  for (const reason of PROJECT_PORTAL_REASONS) assert.match(PROJECT_PORTAL_ERRORS[reason], /\.$/, reason)
  const source = await readFile(
    new URL("../src/features/project-portal/project-portal.fake.server.ts", import.meta.url),
    "utf8"
  )
  const used = new Set([...source.matchAll(/\bfail\("([A-Z_]+)"/g)].map((match) => match[1]))
  assert.ok(used.size >= 8, `only ${used.size} reasons found`)
  for (const reason of used) assert.ok(Object.hasOwn(PROJECT_PORTAL_ERRORS, reason), `untranslated: ${reason}`)
})

void test("a reason is read from the error or the error it wraps; anything else takes the fallback", () => {
  const backend = { data: { code: "CONFLICT", reason: "CLAIM_OPEN" } }
  assert.equal(projectPortalReasonOf(backend), "CLAIM_OPEN")
  assert.equal(projectPortalReasonOf(Object.assign(new Error("wrapped"), { cause: backend })), "CLAIM_OPEN")
  assert.equal(projectPortalReasonOf({ data: { reason: "SOMETHING_NEW" } }), null)
  assert.equal(projectPortalError(backend, "Riprova."), PROJECT_PORTAL_ERRORS.CLAIM_OPEN)
  // The backend's English message never reaches the page.
  assert.equal(projectPortalError(new Error('relation "x" does not exist'), "Riprova."), "Riprova.")
})

void test("every Progetti mutation shows the backend's refusal in Italian", async () => {
  for (const file of ["project-portal.functions.ts", "project-review.functions.ts"]) {
    const source = await readFile(new URL(`../src/features/project-portal/${file}`, import.meta.url), "utf8")
    for (const fn of source.split(/^export const /m).slice(1)) {
      if (!fn.includes('method: "POST"')) continue
      assert.match(
        fn,
        /projectPortalError\(error, "/,
        `${file}: ${fn.slice(0, fn.indexOf(" "))} shows untranslated errors`
      )
    }
  }
})

void test("the fake follows the backend through a claim: verification, one open claim, approval, leaving", async () => {
  const portal = await fixture("none")
  const { service } = portal
  const me = portal.viewer(preview, [])
  assert.equal(me.reviewer, false)
  const unowned = service.directory(me).find((project) => !project.hasOwners)
  assert.ok(unowned)
  // Never another account's owners for someone who doesn't own the project.
  assert.equal(service.get(me, 2).owners, null)
  assert.equal(service.get(me, 2).hasOwners, true)

  const message = "Ho creato io il progetto."
  assert.equal(
    refusal(() =>
      service.claim(me, {
        projectId: unowned.id,
        message,
        verification: { method: "message", channel: "email", to: "someone@example.org" },
      })
    ),
    "UNLISTED_CONTACT"
  )
  const [listed] = service.supportContacts().whatsapp
  const claim = service.claim(me, {
    projectId: unowned.id,
    message,
    verification: { method: "message", channel: "whatsapp", to: listed.replace(/ /g, "") },
  })
  assert.equal(claim.status, "submitted")
  assert.deepEqual(service.get(me, unowned.id).openClaim, { id: claim.id, revision: claim.revision })
  assert.equal(
    refusal(() =>
      service.claim(me, { projectId: unowned.id, message, verification: { method: "phone", phone: "+39 333 1234567" } })
    ),
    "CLAIM_OPEN"
  )
  assert.equal(
    refusal(() =>
      service.claim(me, { projectId: 999, message, verification: { method: "email", email: preview.email } })
    ),
    "PROJECT_NOT_FOUND"
  )

  // The IT Lead decides, oldest first; a stale revision and a decided request are refused.
  const lead = { sub: "sample-it-lead", reviewer: true }
  const queue = service.review.list()
  assert.ok(
    queue.every((item, index) => index === 0 || item.status !== "submitted" || queue[index - 1].status === "submitted")
  )
  assert.equal(service.review.get(claim.id).verification.method, "message")
  assert.equal(
    refusal(() => service.review.approve(lead, { id: claim.id, revision: claim.revision + 1 })),
    "STALE_REVISION"
  )
  const approved = service.review.approve(lead, { id: claim.id, revision: claim.revision })
  assert.equal(approved.status, "approved")
  assert.equal(
    refusal(() => service.review.reject(lead, { ...approved, reason: "No" })),
    "REQUEST_DECIDED"
  )
  assert.equal(
    refusal(() => service.withdraw(me, approved)),
    "REQUEST_DECIDED"
  )

  // An owner at once: the project is theirs, they see its owners, and can leave.
  assert.ok(service.mine(me).projects.some((project) => project.id === unowned.id))
  assert.equal(service.get(me, unowned.id).mine, true)
  assert.ok(service.get(me, unowned.id).owners.some((owner) => owner.sub === preview.sub))
  assert.equal(
    refusal(() =>
      service.claim(me, { projectId: unowned.id, message, verification: { method: "email", email: preview.email } })
    ),
    "ALREADY_OWNER"
  )
  service.leave(me, unowned.id)
  assert.equal(service.get(me, unowned.id).mine, false)
  assert.equal(
    refusal(() => service.leave(me, unowned.id)),
    "NOT_OWNER"
  )
})

void test("adding an owner by address approves the claim the account had waiting", async () => {
  const { service } = await fixture("reviewer")
  const lead = { sub: preview.sub, reviewer: true }
  const waiting = service.review.list({ status: "submitted" })
  assert.equal(waiting.length, service.review.pendingCount())
  const claim = waiting.find((request) => request.kind === "claim")
  const detail = service.review.get(claim.id)
  assert.equal(
    refusal(() => service.owners.add(lead, { projectId: claim.projectId, email: "nobody@example.org" })),
    "ACCOUNT_NOT_FOUND"
  )
  service.owners.add(lead, { projectId: claim.projectId, email: detail.requester.email.toUpperCase() })
  assert.equal(service.review.get(claim.id).status, "approved")
  assert.ok(service.owners.list(claim.projectId).some((owner) => owner.sub === detail.requester.sub))
  assert.equal(
    refusal(() => service.owners.add(lead, { projectId: claim.projectId, email: detail.requester.email })),
    "ALREADY_OWNER"
  )
  service.owners.remove({ projectId: claim.projectId, sub: detail.requester.sub })
  assert.equal(
    refusal(() => service.owners.remove({ projectId: claim.projectId, sub: detail.requester.sub })),
    "NOT_OWNER"
  )
})

void test("only the IT Lead's permissions in the reviewer preview open the queue", async () => {
  const { fakeProjectPortalApi } = await import("../src/features/project-portal/project-portal.fake.server.ts")
  await assert.rejects(fakeProjectPortalApi(preview, ["admin:access", "web:content:write"], "reviewer").reviewList())
  await assert.rejects(fakeProjectPortalApi(preview, itLead, "owner").pendingCount())
  assert.ok((await fakeProjectPortalApi(preview, itLead, "reviewer").pendingCount()) >= 1)
  // An owner reads the other owners of their project, without permissions.
  const owner = fakeProjectPortalApi(preview, [], "owner")
  const [mine] = (await owner.mine()).projects
  assert.ok((await owner.get({ projectId: mine.id })).owners.length >= 2)
})

async function refusalOf(run) {
  try {
    await run()
  } catch (error) {
    return projectPortalReasonOf(error)
  }
  assert.fail("expected a refusal")
}

const lead = { sub: "sample-it-lead", reviewer: true }
const content = (overrides = {}) => ({
  title: "Bacheca esami",
  descriptionIt: "Le date degli esami in un solo posto.",
  descriptionEn: "Exam dates in one place.",
  link: "https://example.org/esami",
  logo: null,
  resources: [{ kind: "web", url: "https://example.org/esami", labelIt: null, labelEn: null }],
  ...overrides,
})
const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0])

void test("a new project: a draft without verification, sent with one, approved in place with its requester as owner", async () => {
  const portal = await fixture("none")
  const { service } = portal
  const me = portal.viewer(preview, [])
  const id = crypto.randomUUID()
  const draft = service.saveCreation(me, { id, content: content(), message: "" })
  assert.equal(draft.status, "draft")
  assert.equal(draft.proposedTitle, "Bacheca esami")
  // The same save again (a retry) answers as the first did; a later save needs the draft's revision.
  assert.equal(service.saveCreation(me, { id, content: content(), message: "" }).revision, draft.revision)
  assert.equal(
    refusal(() => service.saveCreation(me, { id, content: content({ title: "Altro" }), message: "" })),
    "STALE_REVISION"
  )
  assert.equal(
    refusal(() =>
      service.saveCreation(me, { id, content: content({ slug: "polimappe" }), message: "", revision: draft.revision })
    ),
    "DUPLICATE_SLUG"
  )
  // Never in the IT Lead's queue while it is a draft.
  assert.ok(!service.review.list().some((request) => request.id === id))
  assert.equal(
    refusal(() => service.submit(me, { id, revision: draft.revision })),
    "MESSAGE_REQUIRED"
  )
  const withMessage = service.saveCreation(me, {
    id,
    content: content({ slug: "bacheca-esami" }),
    message: "L’ho scritta io.",
    revision: draft.revision,
  })
  assert.equal(
    refusal(() => service.submit(me, { id, revision: withMessage.revision })),
    "VERIFICATION_REQUIRED"
  )
  // The logo is uploaded into the saved draft, PNG or JPEG by its bytes; any other image is refused.
  const svg = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" })
  assert.equal(await refusalOf(() => service.uploadLogo(me, { requestId: id, file: svg })), "INVALID_LOGO_TYPE")
  const spoofed = new File([pngBytes], "logo.jpg", { type: "image/jpeg" })
  assert.equal(await refusalOf(() => service.uploadLogo(me, { requestId: id, file: spoofed })), "INVALID_LOGO_TYPE")
  const logo = await service.uploadLogo(me, {
    requestId: id,
    file: new File([pngBytes], "logo.png", { type: "image/png" }),
  })
  assert.equal(service.request(me, id).content.logo, logo.url)
  assert.equal(
    refusal(() =>
      service.saveCreation(me, {
        id,
        content: content({ logo: "https://example.org/other.png" }),
        message: "L’ho scritta io.",
        revision: logo.revision,
      })
    ),
    "LOGO_NOT_UPLOADED"
  )
  const ready = service.saveCreation(me, {
    id,
    content: content({ slug: "bacheca-esami", logo: logo.url }),
    message: "L’ho scritta io.",
    verification: { method: "email", email: preview.email },
    revision: logo.revision,
  })
  const sent = service.submit(me, { id, revision: ready.revision })
  assert.equal(sent.status, "submitted")
  assert.equal(
    refusal(() => service.saveCreation(me, { id, content: content(), message: "x", revision: sent.revision })),
    "REQUEST_SUBMITTED"
  )
  assert.equal(service.review.get(id).content.slug, "bacheca-esami")

  // The IT Lead picks another address; the project goes online and its requester owns it.
  assert.equal(
    refusal(() => service.review.approve(lead, { id, revision: sent.revision, slug: "polimappe" })),
    "DUPLICATE_SLUG"
  )
  const approved = service.review.approve(lead, { id, revision: sent.revision, slug: "esami" })
  assert.equal(approved.status, "approved")
  const created = service.directory(me).find((project) => project.slug === "esami")
  assert.ok(created?.mine)
  assert.equal(service.get(me, created.id).logo, logo.url)
  assert.equal(service.request(me, id).projectId, created.id)
})

void test("a new project that already exists becomes a claim on it, with the same verification", async () => {
  const portal = await fixture("reviewer")
  const { service } = portal
  const creation = service.review.list({ kind: "creation", status: "submitted" })[0]
  const detail = service.review.get(creation.id)
  const result = service.review.markDuplicate(lead, { id: creation.id, revision: creation.revision, projectId: 3 })
  assert.equal(result.status, "closed")
  assert.ok(result.claim)
  const claim = service.review.get(result.claim.id)
  assert.equal(claim.kind, "claim")
  assert.equal(claim.projectId, 3)
  assert.deepEqual(claim.verification, detail.verification)
  assert.equal(service.review.get(creation.id).duplicateOf, 3)
})

void test("a change: owners only, one shared proposal, nothing changes online until approved, direct edits kept", async () => {
  const portal = await fixture("owner")
  const { service } = portal
  const me = portal.viewer(preview, [])
  const stranger = { sub: "sample-requester", reviewer: false }
  const project = service.get(me, 1)
  // The owner preview finds its last proposal rejected, back in draft with the reason.
  const rejected = service.request(me, project.openChange.id)
  assert.equal(rejected.status, "draft")
  assert.ok(rejected.decisionReason)
  const published = {
    title: project.title,
    descriptionIt: project.descriptionIt,
    descriptionEn: project.descriptionEn,
    link: project.link,
    logo: project.logo,
    resources: project.resources.map(({ kind, url, labelIt, labelEn }) => ({ kind, url, labelIt, labelEn })),
  }
  assert.equal(
    refusal(() => service.saveChange(stranger, { projectId: 1, content: published })),
    "NOT_OWNER"
  )
  // Without the open proposal's revision, a save would overwrite it.
  assert.equal(
    refusal(() => service.saveChange(me, { projectId: 1, content: published })),
    "STALE_REVISION"
  )
  const same = service.saveChange(me, { projectId: 1, content: published, revision: rejected.revision })
  assert.equal(
    refusal(() => service.submit(me, { id: same.id, revision: same.revision })),
    "NO_CHANGES"
  )
  const proposal = { ...published, title: "PoliNetwork Bot 2" }
  const saved = service.saveChange(me, { projectId: 1, content: proposal, revision: same.revision })
  // Every owner reads the shared proposal; another account doesn't find it.
  assert.equal(service.request({ sub: "sample-owner", reviewer: false }, saved.id).content.title, "PoliNetwork Bot 2")
  assert.equal(
    refusal(() => service.request(stranger, saved.id)),
    "REQUEST_NOT_FOUND"
  )
  const sent = service.submit(me, { id: saved.id, revision: saved.revision })
  assert.equal(service.get(me, 1).title, "PoliNetwork Bot")
  assert.equal(
    refusal(() => service.saveChange(me, { projectId: 1, content: published, revision: sent.revision })),
    "REQUEST_SUBMITTED"
  )
  // Withdrawn while waiting: a draft again; rejected: a draft with the reason.
  const back = service.withdraw(me, { id: saved.id, revision: sent.revision })
  assert.equal(back.status, "draft")
  const again = service.submit(me, { id: saved.id, revision: back.revision })
  const reason = "Il titolo resta quello del bot."
  const draftAgain = service.review.reject(lead, { id: saved.id, revision: again.revision, reason })
  assert.equal(draftAgain.status, "draft")
  assert.equal(service.request(me, saved.id).decisionReason, reason)
  assert.equal(
    refusal(() => service.review.get(saved.id)),
    "REQUEST_NOT_FOUND"
  )
})

void test("approving a change applies only the fields it changed: a direct edit made since stays", async () => {
  const { service } = await fixture("reviewer")
  const change = service.review.list({ kind: "change", status: "submitted" })[0]
  const detail = service.review.get(change.id)
  // The sample change was sent before Web › Projects edited the English description.
  assert.notEqual(detail.published.descriptionEn, detail.base.descriptionEn)
  assert.equal(detail.content.descriptionEn, detail.base.descriptionEn)
  service.review.approve(lead, { id: change.id, revision: change.revision })
  const project = service.get(lead, detail.projectId)
  assert.equal(project.descriptionIt, detail.content.descriptionIt)
  assert.equal(project.descriptionEn, detail.published.descriptionEn)
  assert.deepEqual(
    project.resources.map((resource) => resource.kind),
    detail.content.resources.map((resource) => resource.kind)
  )
})

void test("a change sent back follows the direct edits made since, in the fields it leaves alone", async () => {
  const { service } = await fixture("reviewer")
  const owner = { sub: "sample-owner", reviewer: false }
  const change = service.review.list({ kind: "change", status: "submitted" })[0]
  const { content, published } = service.review.get(change.id)
  assert.notEqual(content.descriptionEn, published.descriptionEn)
  const back = service.review.reject(lead, { id: change.id, revision: change.revision, reason: "Da rivedere." })
  const draft = service.request(owner, change.id)
  assert.equal(draft.base, null)
  assert.equal(draft.content.descriptionEn, published.descriptionEn)
  assert.equal(draft.content.descriptionIt, content.descriptionIt)
  // Sent as it is, it is compared with the website as it is now; withdrawn, it keeps following it.
  const sent = service.submit(owner, { id: change.id, revision: back.revision })
  const detail = service.review.get(change.id)
  assert.deepEqual(detail.base, published)
  assert.equal(detail.content.descriptionEn, published.descriptionEn)
  const withdrawn = service.withdraw(owner, { id: change.id, revision: sent.revision })
  // Only the whitespace around a text: nothing to send.
  const spaces = { ...published, title: ` ${published.title} ` }
  const saved = service.saveChange(owner, {
    projectId: detail.projectId,
    content: spaces,
    revision: withdrawn.revision,
  })
  assert.equal(
    refusal(() => service.submit(owner, { id: saved.id, revision: saved.revision })),
    "NO_CHANGES"
  )
  // Whoever leaves the project no longer reads its open proposal, not even one they sent.
  service.leave(owner, detail.projectId)
  assert.equal(
    refusal(() => service.request(owner, change.id)),
    "REQUEST_NOT_FOUND"
  )
  assert.ok(!service.mine(owner).requests.some((request) => request.id === change.id))
})

void test("the comparison tells added, removed, relabelled and moved links apart", async () => {
  const { compareResources, changedFields, contentOf, slugError } =
    await import("../src/features/project-portal/project-content.ts")
  const link = (kind, url, labelIt = null) => ({ kind, url, labelIt, labelEn: null })
  const before = [
    link("web", "https://a.example"),
    link("windows", "https://b.example"),
    link("source", "https://c.example"),
  ]
  const relabelled = compareResources(before, [
    link("web", "https://a.example"),
    link("windows", "https://b.example", "x64"),
    link("android", "https://d.example"),
  ])
  assert.equal(relabelled.added.length, 1)
  assert.equal(relabelled.removed.length, 1)
  assert.equal(relabelled.changed.length, 1)
  assert.equal(relabelled.reordered, false)
  assert.equal(compareResources(before, [before[1], before[0], before[2]]).reordered, true)
  const base = { title: "A", descriptionIt: "", descriptionEn: "", link: null, logo: null, resources: before }
  assert.deepEqual(changedFields(base, { ...base, title: "B" }), { fields: ["title"], resources: false })

  const values = {
    title: " ",
    slug: "Bad Slug",
    descriptionIt: "",
    descriptionEn: "",
    link: "ftp://x",
    logo: null,
    resources: [],
  }
  const invalid = contentOf(values, { creation: true, complete: true })
  assert.deepEqual(Object.keys(invalid.errors).sort(), ["descriptionEn", "descriptionIt", "link", "slug", "title"])
  // A draft needs only a title; a change never carries a slug.
  const draft = contentOf({ ...values, title: "Ok", slug: "ok", link: "" }, { creation: false, complete: false })
  assert.equal(draft.content.slug, undefined)
  assert.equal(slugError("2048"), "Usa almeno una lettera: un indirizzo di sole cifre è un vecchio numero di progetto.")
  assert.equal(slugError(""), null)
})

void test("every Home kind has an Italian sentence and a destination; an unknown kind is kept, with a generic one", async () => {
  const { projectHomeEntry } = await import("../src/features/project-portal/project-home.ts")
  const { PROJECT_HOME_ITEM_KINDS, homeSchema } =
    await import("../src/features/project-portal/project-portal.contract.ts")
  const item = (kind, fields = {}) => ({
    kind,
    projectId: 7,
    requestId: "00000000-0000-4000-8000-000000000001",
    requestKind: kind.startsWith("change.") ? "change" : "claim",
    title: "Polimappe",
    at: "2026-12-01T10:00:00.000Z",
    urgency: "info",
    ...fields,
  })
  const generic = projectHomeEntry(item("invite.pending")).sentence
  const destinations = ["/dashboard/projects/$projectId", "/dashboard/projects/new", "/dashboard/projects"]
  for (const kind of PROJECT_HOME_ITEM_KINDS) {
    const variants = kind.startsWith("request.")
      ? [item(kind), item(kind, { requestKind: "creation", projectId: null })]
      : [item(kind, kind === "creation.draft" ? { requestKind: "creation", projectId: null } : {})]
    for (const variant of variants) {
      const entry = projectHomeEntry(variant)
      assert.notEqual(entry.sentence, generic, `${kind}: generic sentence`)
      assert.match(entry.sentence, /«Polimappe»/, kind)
      assert.match(entry.sentence, /\.$/, kind)
      assert.ok(entry.when, kind)
      assert.ok(destinations.includes(entry.destination.to), `${kind}: no destination`)
      // Nothing about a project nobody can open, nor a sentence without a title.
      const untitled = projectHomeEntry({ ...variant, title: null, projectId: null })
      assert.doesNotMatch(untitled.sentence, /«|null|undefined/, kind)
      if (untitled.destination.to === "/dashboard/projects/$projectId") assert.fail(`${kind}: a project without id`)
    }
  }
  // A proposal opens its project's Richieste; a draft new project its editor.
  assert.deepEqual(projectHomeEntry(item("change.rejected")).destination.search, { tab: "requests" })
  assert.equal(
    projectHomeEntry(item("creation.draft", { requestKind: "creation" })).destination.to,
    "/dashboard/projects/new"
  )

  // A kind the backend ships before this dashboard knows it is parsed, kept and given the generic sentence.
  const home = homeSchema.parse({ items: [item("invite.pending")], projects: [], counters: null })
  assert.equal(home.items[0].kind, "invite.pending")
  assert.match(generic, /«Polimappe»/)
  assert.equal(
    projectHomeEntry({ ...home.items[0], title: null, projectId: null }).destination.to,
    "/dashboard/projects"
  )
})

void test("the fake's Home follows the backend: the viewer's items by urgency, proposals shared, counters for the IT Lead", async () => {
  const owner = await fixture("owner")
  const me = owner.viewer(preview, [])
  const home = owner.service.home(me)
  // The owner preview: its proposal sent back first (action), then its new project's draft (todo).
  assert.deepEqual(
    home.items.map((item) => [item.kind, item.urgency]),
    [
      ["change.rejected", "action"],
      ["creation.draft", "todo"],
    ]
  )
  assert.deepEqual(
    home.projects.map((project) => [project.title, project.change?.state ?? null]),
    [["PoliNetwork Bot", "rejected"]]
  )
  assert.equal(home.counters, null)
  // Every owner shares the proposal; sent, it waits for the IT Lead.
  const change = owner.service.request(me, home.projects[0].change.id)
  const content = { ...change.content, title: "PoliNetwork Bot 2" }
  const saved = owner.service.saveChange(me, { projectId: 1, content, revision: change.revision })
  owner.service.submit(me, { id: saved.id, revision: saved.revision })
  const colleague = owner.service.home({ sub: "sample-owner", reviewer: false })
  assert.ok(colleague.items.some((item) => item.kind === "change.submitted" && item.projectId === 1))
  assert.ok(colleague.items.some((item) => item.kind === "change.submitted" && item.projectId === 2))
  assert.equal(owner.service.home(me).projects[0].change.state, "submitted")

  // A new account follows its own claim, and never anyone else's.
  const none = await fixture("none")
  const newcomer = none.viewer(preview, [])
  const own = none.service.home(newcomer)
  assert.deepEqual(
    own.items.map((item) => [item.kind, item.requestKind, item.title]),
    [["request.submitted", "claim", "Polimappe"]]
  )
  assert.deepEqual(own.projects, [])
  // Rejected, the claim stays on the Home until the account claims the project again.
  const claim = own.items[0]
  const revision = none.service.mine(newcomer).requests.find((request) => request.id === claim.requestId).revision
  none.service.review.reject(lead, { id: claim.requestId, revision, reason: "Non risulta tra gli sviluppatori." })
  assert.deepEqual(
    none.service.home(newcomer).items.map((item) => item.kind),
    ["request.rejected"]
  )
  const again = none.service.claim(newcomer, {
    projectId: 2,
    message: "Ecco il repository.",
    verification: { method: "email", email: preview.email },
  })
  assert.deepEqual(
    none.service.home(newcomer).items.map((item) => item.kind),
    ["request.submitted"]
  )
  // The later claim ended too: the first rejection stays old news.
  none.service.withdraw(newcomer, { id: again.id, revision: again.revision })
  assert.deepEqual(none.service.home(newcomer).items, [])

  // Counters only for the IT Lead, with both permissions.
  const reviewer = await fixture("reviewer")
  assert.equal(reviewer.service.home(reviewer.viewer(preview, ["admin:access"])).counters, null)
  assert.deepEqual(reviewer.service.home(reviewer.viewer(preview, itLead)).counters, {
    claims: 1,
    creations: 1,
    changes: 1,
  })
})

void test("the editor refuses what Web › Projects or the contract would, and says so in Italian", async () => {
  const { contentOf, lengthErrors } = await import("../src/features/project-portal/project-content.ts")
  const values = {
    title: "Ok",
    slug: "",
    descriptionIt: "a".repeat(5000),
    descriptionEn: "a",
    link: "https://example.org",
    logo: null,
    resources: [],
  }
  const check = (changes) => contentOf({ ...values, ...changes }, { creation: false, complete: true })
  assert.equal(check({}).errors, null)
  assert.equal(check({ title: "a".repeat(160) }).errors, null)
  // Published before the limits, or saved in a draft: named with its length, even in a draft not sent yet.
  assert.match(check({ title: "a".repeat(161) }).errors.title, /al massimo 160 caratteri: ora sono 161/)
  assert.match(lengthErrors({ ...values, descriptionIt: "a".repeat(5001) }).descriptionIt, /5000 .*5001/)
  assert.deepEqual(lengthErrors(values), {})
  // `new URL` reads these; the contract doesn't take the first.
  for (const link of ["https:example.org", "ftp://example.org", "example.org"])
    assert.match(check({ link }).errors.link, /^Inserisci un link HTTP o HTTPS valido/, link)
})

void test("a proposal sent back reads so even when the proposal itself could not be read", async () => {
  const { openChangeState } = await import("../src/features/project-portal/project-home.ts")
  const project = { id: 1, openChange: { status: "draft" } }
  const home = (state) => ({ items: [], projects: [{ id: 1, change: { state } }], counters: null })
  assert.equal(openChangeState(project, home("rejected"), null), "rejected")
  assert.equal(openChangeState(project, home("draft"), null), "draft")
  assert.equal(openChangeState(project, "error", { decisionReason: "Manca il link." }), "rejected")
  assert.equal(openChangeState(project, "error", null), "draft")
  assert.equal(openChangeState({ id: 1, openChange: { status: "submitted" } }, home("submitted"), null), "submitted")
  assert.equal(openChangeState({ id: 1, openChange: null }, home("rejected"), null), null)
})

void test("a claim decided while the page loads makes it read the project once more", async () => {
  const { projectAfterClaim } = await import("../src/features/project-portal/project-claim-state.ts")
  const open = { mine: false, openClaim: { id: "a", revision: 0 } }
  const owned = { mine: true, openClaim: null }
  let reads = 0
  const reread = async () => {
    reads++
    return owned
  }
  assert.equal(await projectAfterClaim(open, { status: "submitted" }, reread), open)
  // Not read, so nothing to disagree with.
  assert.equal(await projectAfterClaim(open, null, reread), open)
  assert.equal(await projectAfterClaim(null, null, reread), null)
  assert.equal(reads, 0)
  for (const status of ["approved", "rejected"]) assert.equal(await projectAfterClaim(open, { status }, reread), owned)
  assert.equal(reads, 2)
})
