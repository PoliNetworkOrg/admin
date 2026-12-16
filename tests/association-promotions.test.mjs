import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import { portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import {
  cutText,
  earliestDesiredAt,
  firstFreeAt,
  groupsComplete,
  isOverdue,
  meetsNotice,
  promotableFor,
  promotionFromEvent,
  sortQueue,
  targetFromDraft,
  EMPTY_TARGET,
} from "../src/features/association-portal/portal-promotions.ts"
import {
  isRepresentativePromotionCommand,
  isReviewerPromotionAction,
  promotionCommandSchema,
  promotionContentSchema,
  promotionStatuses,
  representativePromotionActions,
  reviewerPromotionActions,
} from "../src/features/association-portal/portal.contract.ts"
import {
  groupConflicts,
  groupRows,
  nextFreeAt,
} from "../src/features/association-portal/portal.fake-promotions.server.ts"
import { createPortalFixture } from "../src/features/association-portal/portal.fake.server.ts"

const DAY = 86_400_000
const ALFA = "ad324998-e174-40f9-bf42-a8edb86a5b31"
const INFORMATICA = -1001234500531
const REVIEWER = ["admin:access", "associations:promotions:review"]
const SUBMITTED = "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e02"
const SCHEDULED = "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e04"
const PUBLISHED = "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e05"
const operatorUser = { sub: "local-operator", name: "Laura Neri", email: "laura@example.org" }
const giulia = { sub: "sample-responsible", name: "Giulia Bianchi" }
const marco = { sub: "sample-beta", name: "Marco Rossi" }

/** Agent mode's sample promotions, one in each state, seen by a reviewer and by Alfa's responsible. */
function fixture() {
  const f = createPortalFixture(operatorUser, "operator", { samples: true })
  return {
    ...f,
    reviewer: f.viewer(operatorUser, REVIEWER),
    approver: f.viewer(operatorUser, ["admin:access", "associations:review"]),
    responsible: f.viewer(giulia, []),
    outsider: f.viewer(marco, []),
  }
}
const refusal = (promise) =>
  promise.then(
    () => assert.fail("expected a refusal"),
    (error) => error.message
  )
const at = (days) => new Date(Date.now() + days * DAY).toISOString()
const content = (fields = {}) => ({
  title: "Serata di giochi",
  text: "Vi aspettiamo in aula studio.",
  link: null,
  poster: null,
  targets: [{ kind: "poliassociazioni" }],
  desiredAt: at(10),
  deadlineAt: null,
  noteForReviewers: "",
  ...fields,
})

void test("the representatives' and the reviewers' actions cover every command, and internal notes are the reviewers'", () => {
  const actions = promotionCommandSchema.options.map((option) => option.shape.action.value).sort()
  assert.deepEqual([...new Set([...representativePromotionActions, ...reviewerPromotionActions])].sort(), actions)
  assert.equal(isReviewerPromotionAction("approve"), true)
  assert.equal(isReviewerPromotionAction("submit"), false)
  const comment = { action: "comment", id: randomUUID(), revision: 1, body: "Ciao", internal: false }
  assert.equal(isRepresentativePromotionCommand(comment), true)
  assert.equal(isRepresentativePromotionCommand({ ...comment, internal: true }), false)
  assert.equal(
    isRepresentativePromotionCommand({ action: "approve", id: randomUUID(), revision: 1, groups: [] }),
    false
  )
})

void test("a message with a poster is a caption: at most 1024 characters, 4096 without", () => {
  assert.equal(promotionContentSchema.safeParse(content({ text: "a".repeat(4096) })).success, true)
  assert.equal(promotionContentSchema.safeParse(content({ text: "a".repeat(4097) })).success, false)
  const caption = promotionContentSchema.safeParse(
    content({ text: "a".repeat(1025), poster: "https://example.org/locandina.png" })
  )
  assert.equal(caption.success, false)
  assert.deepEqual(caption.error.issues[0].path, ["text"])
})

void test("agent mode has a promotion in every state, across two associations", async () => {
  const f = fixture()
  const all = await f.promotions.queue(f.reviewer, {})
  assert.deepEqual([...new Set(all.map((p) => p.status))].sort(), [...promotionStatuses].sort())
  assert.equal(new Set(all.map((p) => p.associationId)).size, 2)
  // Submitted first, then by desired date, as the page sorts them too.
  assert.equal(all[0].status, "submitted")
  assert.deepEqual(
    sortQueue(all).map((p) => p.id),
    all.map((p) => p.id)
  )
})

void test("only reviewers open the queue and the groups; representatives only their association's requests", async () => {
  const f = fixture()
  for (const v of [f.responsible, f.approver])
    assert.equal(await refusal(f.promotions.queue(v, {})), "Promotion review permission is required")
  assert.equal(
    await refusal(f.promotions.searchGroups(f.responsible, "Informatica")),
    "Promotion review permission is required"
  )
  assert.ok((await f.promotions.list(f.responsible, ALFA)).length >= 5)
  assert.equal(await refusal(f.promotions.list(f.outsider, ALFA)), "Association not found")
  assert.equal(await refusal(f.promotions.get(f.outsider, SUBMITTED)), "Promotion not found")
  // `associations:review` reads, and acts on nothing.
  const read = await f.promotions.get(f.approver, SUBMITTED)
  assert.equal(read.reviewer, false)
  assert.deepEqual([read.canEdit, read.canSubmit, read.canWithdraw, read.canComment], [false, false, false, false])
})

void test("internal notes reach reviewers only, and only reviewers write them", async () => {
  const f = fixture()
  const internal = (p) => p.transitions.filter((t) => t.internal)
  assert.equal(internal(await f.promotions.get(f.reviewer, SUBMITTED)).length, 1)
  assert.equal(internal(await f.promotions.get(f.responsible, SUBMITTED)).length, 0)
  const p = await f.promotions.get(f.responsible, SUBMITTED)
  const note = { action: "comment", id: p.id, revision: p.revision, body: "Solo per noi", internal: true }
  assert.equal(await refusal(f.promotions.command(f.responsible, note)), "Only reviewers can write internal notes")
  await f.promotions.command(f.reviewer, note)
  assert.equal(internal(await f.promotions.get(f.responsible, SUBMITTED)).length, 0)
  assert.equal(internal(await f.promotions.get(f.reviewer, SUBMITTED)).length, 2)
})

void test("a representative's request goes draft → submitted, with three days' notice and only by a responsible", async () => {
  const f = fixture()
  const id = randomUUID()
  const soon = content({ desiredAt: at(1) })
  await f.promotions.create(f.responsible, { id, associationId: ALFA, content: soon })
  // A retry of the same creation finds it; other content under the same ID is refused.
  await f.promotions.create(f.responsible, { id, associationId: ALFA, content: soon })
  assert.equal(
    await refusal(f.promotions.create(f.responsible, { id, associationId: ALFA, content: content() })),
    "The promotion was already saved. Reload it before changing it."
  )
  let p = await f.promotions.get(f.responsible, id)
  assert.deepEqual([p.status, p.canEdit, p.canSubmit, p.canWithdraw], ["draft", true, true, true])
  assert.equal(
    await refusal(f.promotions.command(f.responsible, { action: "submit", id, revision: p.revision })),
    "Choose a desired date at least 3 days ahead"
  )
  await f.promotions.command(f.responsible, { action: "save", id, revision: p.revision, content: content() })
  p = await f.promotions.get(f.responsible, id)
  // A stale revision is refused rather than overwriting.
  assert.equal(
    await refusal(f.promotions.command(f.responsible, { action: "submit", id, revision: p.revision - 1 })),
    "The promotion changed, reload it"
  )
  await f.promotions.command(f.responsible, { action: "submit", id, revision: p.revision })
  p = await f.promotions.get(f.responsible, id)
  assert.deepEqual([p.status, p.canEdit, p.canWithdraw], ["submitted", false, true])
  assert.equal(
    await refusal(f.promotions.command(f.responsible, { action: "approve", id, revision: p.revision, groups: [] })),
    "Promotion review permission is required"
  )
})

void test("the 15-day rule refuses a group with another promotion, names the first free date, and spares channels", async () => {
  const f = fixture()
  const p = await f.promotions.get(f.reviewer, SUBMITTED)
  const published = await f.promotions.get(f.reviewer, PUBLISHED)
  const informatica = { targetIndex: 0, telegramId: INFORMATICA, title: "Ingegneria Informatica" }
  const channel = { targetIndex: 1, telegramId: null, title: "PoliAssociazioni" }
  const { conflicts } = await f.promotions.checkGroups(f.reviewer, {
    promotionId: p.id,
    groups: [informatica, channel],
    at: p.content.desiredAt,
  })
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].promotionId, PUBLISHED)
  assert.equal(Date.parse(conflicts[0].nextFreeAt), Date.parse(published.published.at) + 15 * DAY)
  assert.equal(firstFreeAt(conflicts), conflicts[0].nextFreeAt)
  assert.equal(
    await refusal(
      f.promotions.command(f.reviewer, {
        action: "approve",
        id: p.id,
        revision: p.revision,
        groups: [informatica, channel],
      })
    ),
    "A group already has a promotion within 15 days"
  )
  // Every target needs a destination, and a group target a group the bot knows.
  assert.equal(
    await refusal(
      f.promotions.command(f.reviewer, { action: "approve", id: p.id, revision: p.revision, groups: [channel] })
    ),
    "Confirm at least one group or channel for each target"
  )
  const other = { targetIndex: 0, telegramId: -1001234509002, title: "PoliNetwork · Magistrali" }
  await f.promotions.command(f.reviewer, {
    action: "approve",
    id: p.id,
    revision: p.revision,
    groups: [other, channel],
  })
  const approved = await f.promotions.get(f.responsible, p.id)
  assert.equal(approved.status, "approved")
  assert.deepEqual(approved.resolution.groups, [other, channel])
})

void test("scheduling re-checks the groups and keeps to the deadline; publication records a link per group", async () => {
  const f = fixture()
  let p = await f.promotions.get(f.reviewer, SCHEDULED)
  assert.equal(
    await refusal(f.promotions.command(f.reviewer, { action: "schedule", id: p.id, revision: p.revision, at: at(-1) })),
    "Choose a time in the future"
  )
  await f.promotions.command(f.reviewer, { action: "schedule", id: p.id, revision: p.revision, at: at(3) })
  p = await f.promotions.get(f.reviewer, SCHEDULED)
  assert.deepEqual([p.status, p.scheduledAt], ["scheduled", p.transitions.at(-1).data.at])
  assert.equal(
    await refusal(
      f.promotions.command(f.reviewer, {
        action: "markPublished",
        id: p.id,
        revision: p.revision,
        at: at(0),
        links: [],
      })
    ),
    "Give one link for each confirmed group"
  )
  await f.promotions.command(f.reviewer, {
    action: "markPublished",
    id: p.id,
    revision: p.revision,
    at: at(0),
    links: [
      { resolutionIndex: 0, url: "https://t.me/c/1234509001/10" },
      { resolutionIndex: 1, url: null },
    ],
  })
  p = await f.promotions.get(f.responsible, SCHEDULED)
  assert.equal(p.status, "published")
  assert.deepEqual(
    p.published.links.map((link) => link.url),
    ["https://t.me/c/1234509001/10", null]
  )
  // Published is final: neither side can withdraw or reject it.
  assert.equal(p.canWithdraw, false)
  assert.equal(
    await refusal(f.promotions.command(f.reviewer, { action: "reject", id: p.id, revision: p.revision, reason: "No" })),
    "This promotion can no longer be rejected"
  )
})

void test("a withdrawn or rejected promotion frees its groups; the first free time skips every clash", () => {
  const base = {
    associationId: ALFA,
    content: { targets: [{ kind: "courseAll", courseCode: 531 }], desiredAt: at(5) },
    resolution: { groups: [{ targetIndex: 0, telegramId: INFORMATICA, title: "Informatica" }] },
    scheduledAt: null,
    published: null,
  }
  const rows = (status) => groupRows([{ ...base, id: "a", status }], () => "Alfa")
  assert.equal(rows("approved").length, 1)
  assert.equal(rows("withdrawn").length, 0)
  assert.equal(rows("rejected").length, 0)
  // A channel never holds a slot, and a promotion never clashes with itself.
  const targets = [{ kind: "courseAll", courseCode: 531 }, { kind: "poliassociazioni" }]
  const groups = [
    { targetIndex: 0, telegramId: INFORMATICA, title: "Informatica" },
    { targetIndex: 1, telegramId: null, title: "PoliAssociazioni" },
  ]
  assert.equal(groupConflicts(rows("approved"), targets, groups, at(10), "b").length, 1)
  assert.equal(groupConflicts(rows("approved"), targets, groups, at(10), "a").length, 0)
  assert.equal(groupConflicts(rows("approved"), targets, groups, at(21), "b").length, 0)
  // Two promotions 10 days apart: the first free time is 15 days after the second, not the first.
  const t = Date.parse("2027-01-10T18:00:00Z")
  assert.equal(nextFreeAt([t, t + 10 * DAY], t + DAY), t + 25 * DAY)
  assert.equal(nextFreeAt([t], t + 15 * DAY), t + 15 * DAY)
})

void test("only the organizer and the co-organizers credited online promote an event, from its published version", () => {
  const event = {
    associationId: "a",
    status: "approved",
    published: {
      coOrganizers: [{ id: "b", name: "Beta" }],
      content: {
        title: "Torneo",
        descriptionIt: "x".repeat(5000),
        link: "https://example.org",
        poster: "https://example.org/locandina.png",
        startsAt: "2027-02-20T18:00:00Z",
      },
    },
  }
  const own = [
    { id: "a", name: "Alfa" },
    { id: "b", name: "Beta" },
    { id: "c", name: "Gamma" },
  ]
  assert.deepEqual(
    promotableFor(event, own).map((a) => a.id),
    ["a", "b"]
  )
  assert.deepEqual(promotableFor({ ...event, status: "cancelled" }, own), [])
  assert.deepEqual(promotableFor({ ...event, published: null }, own), [])
  const now = Date.parse("2027-02-01T10:00:00Z")
  const start = promotionFromEvent(event, now)
  // With a poster the text is a caption: cut to 1024 characters, and the form says so.
  assert.equal(start.text.length, 1024)
  assert.equal(start.cut, true)
  assert.deepEqual(start.targets, [])
  assert.equal(start.desiredAt, "2027-02-17T18:00:00.000Z")
  // An event too close: the earliest date a submission accepts.
  const late = promotionFromEvent(event, Date.parse("2027-02-16T10:30:00Z"))
  assert.equal(late.desiredAt, earliestDesiredAt(Date.parse("2027-02-16T10:30:00Z")))
  assert.equal(meetsNotice(late.desiredAt, Date.parse("2027-02-16T10:30:00Z")), true)
})

void test("the form's helpers: cut text, targets in words or an error, complete groups, overdue schedules", () => {
  assert.deepEqual(cutText("  breve  ", 10), { text: "breve", cut: false })
  assert.deepEqual(cutText("abcdefghijkl", 5), { text: "abcd…", cut: true })
  assert.deepEqual(targetFromDraft(EMPTY_TARGET, 1).target, { kind: "poliassociazioni" })
  assert.equal(targetFromDraft({ ...EMPTY_TARGET, kind: "courseAll" }, 2).error, "Destinatario 2: scegli il corso.")
  assert.deepEqual(
    targetFromDraft({ ...EMPTY_TARGET, kind: "examGroup", examCode: "054322", courseCode: 531 }, 1).target,
    {
      kind: "examGroup",
      examCode: "054322",
      courseCode: 531,
    }
  )
  const targets = [
    { kind: "courseAll", courseCode: 531 },
    { kind: "other", description: "Bacheca" },
  ]
  assert.equal(groupsComplete(targets, [{ targetIndex: 0, telegramId: null, title: "Informatica" }]), false)
  assert.equal(
    groupsComplete(targets, [
      { targetIndex: 0, telegramId: INFORMATICA, title: "Informatica" },
      { targetIndex: 1, telegramId: null, title: "Bacheca del Leonardo" },
    ]),
    true
  )
  assert.equal(isOverdue({ status: "scheduled", scheduledAt: at(-1) }), true)
  assert.equal(isOverdue({ status: "scheduled", scheduledAt: at(1) }), false)
})

void test("every refusal a representative or reviewer can meet reads in Italian", () => {
  for (const message of [
    "A group already has a promotion within 15 days",
    "Only a responsible can send a promotion to PoliNetwork",
    "Choose a desired date at least 3 days ahead",
    "Unknown exam 054399",
  ])
    assert.notEqual(portalSubmissionError(message, "fallback"), "fallback", message)
})
