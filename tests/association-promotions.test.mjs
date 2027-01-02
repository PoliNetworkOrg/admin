import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import { portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import {
  approvedAt,
  cutText,
  earliestDesiredAt,
  firstFreeAt,
  groupsComplete,
  isOverdue,
  jointFreeAt,
  meetsNotice,
  promotableFor,
  promotionFromEvent,
  publishedLink,
  sendWithFreshRevision,
  shownScheduledAt,
  sortQueue,
  STALE_PROMOTION,
  targetFromDraft,
  allConflicts,
  confirmGroup,
  contentKey,
  editTarget,
  EMPTY_TARGET,
  deliveredText,
  deliveryNote,
  deliveryStarted,
  fitsTelegram,
  needsCheck,
  splitByBot,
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
  createPromotionService,
  groupRows,
  nextFreeAt,
  pendingDelivery,
} from "../src/features/association-portal/portal.fake-promotions.server.ts"
import { createPortalFixture, fakePortalPromotionsApi } from "../src/features/association-portal/portal.fake.server.ts"
import { fakeSwitchesApi } from "../src/features/switches/switches.fake.server.ts"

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
  assert.deepEqual(new Set(all.map((p) => p.status)), new Set(promotionStatuses))
  assert.equal(new Set(all.map((p) => p.associationId)).size, 2)
  // The backend's order: submitted first, then by desired date.
  assert.equal(all[0].status, "submitted")
  const rest = all.filter((p) => p.status !== "submitted").map((p) => p.content.desiredAt)
  assert.deepEqual(
    rest,
    rest.toSorted((a, b) => a.localeCompare(b))
  )
})

void test("the queue page puts overdue promotions right after the submitted ones, by scheduled time", () => {
  const row = (id, status, desired, scheduled = null) => ({
    id,
    status,
    content: { desiredAt: at(desired) },
    scheduledAt: scheduled === null ? null : at(scheduled),
  })
  // X waits for day 20 (not late); Y and Z were due yesterday and two days ago.
  const rows = [
    row("x", "scheduled", 5, 20),
    row("y", "scheduled", 8, -1),
    row("z", "scheduled", 9, -2),
    row("s", "submitted", 30),
    row("a", "approved", 1),
  ]
  assert.deepEqual(
    sortQueue(rows).map((p) => p.id),
    ["s", "z", "y", "a", "x"]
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
  const read = await f.promotions.get(f.responsible, SUBMITTED)
  assert.equal(internal(read).length, 0)
  // Nor do the representatives notice that one was written.
  assert.deepEqual([read.revision, read.updatedAt], [p.revision, p.updatedAt])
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

void test("the 15-day rule covers an «Altro» confirmed as a Telegram group, not one by name alone", () => {
  const targets = [{ kind: "other", description: "Il gruppo del primo anno" }, { kind: "poliassociazioni" }]
  const at = new Date().toISOString()
  const rows = [
    { promotionId: "a", platform: "tg", id: INFORMATICA, title: "Informatica", associationName: "Beta", at },
  ]
  const found = (targetIndex, telegramId) =>
    groupConflicts(rows, targets, [{ targetIndex, telegramId, title: "Informatica" }], at, "b").length
  assert.equal(found(0, INFORMATICA), 1)
  assert.equal(found(0, null), 0)
  assert.equal(found(1, INFORMATICA), 0)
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

void test("published links follow their groups by Telegram ID or channel name, whatever order they were sent in", async () => {
  const f = fixture()
  const p = await f.promotions.get(f.reviewer, SCHEDULED)
  const [group, channel] = p.resolution.groups
  await f.promotions.command(f.reviewer, {
    action: "markPublished",
    id: p.id,
    revision: p.revision,
    at: at(0),
    links: [
      { resolutionIndex: 1, url: "https://t.me/poliassociazioni/7" },
      { resolutionIndex: 0, url: "https://t.me/c/1234509001/10" },
    ],
  })
  const published = (await f.promotions.get(f.responsible, SCHEDULED)).published
  assert.equal(publishedLink(published, group).url, "https://t.me/c/1234509001/10")
  assert.equal(publishedLink(published, channel).url, "https://t.me/poliassociazioni/7")
  // A backend that keeps the links in another order changes nothing.
  const reversed = { ...published, links: published.links.toReversed() }
  assert.equal(publishedLink(reversed, group).url, "https://t.me/c/1234509001/10")
  assert.equal(publishedLink(reversed, { telegramId: null, title: "Altro canale" }), null)
})

void test("archiving or deleting an association withdraws its open promotions for good; a merge moves them", async () => {
  const f = fixture()
  const send = async (id, command) =>
    f.service.command(f.approver, {
      ...command,
      id,
      revision: (await f.service.get(f.approver, id)).revision,
      commandId: randomUUID(),
    })
  const before = await f.promotions.list(f.reviewer, ALFA)
  const open = before.filter((p) =>
    ["draft", "submitted", "changes_requested", "approved", "scheduled"].includes(p.status)
  )
  assert.ok(open.length >= 4)
  await send(ALFA, { action: "delete", reason: "Chiusa" })
  await send(ALFA, { action: "restore", reason: "Errore" })
  const after = await f.promotions.list(f.reviewer, ALFA)
  for (const p of open) {
    const now = after.find((candidate) => candidate.id === p.id)
    assert.equal(now.status, "withdrawn", p.content.title)
    assert.equal(now.revision, p.revision + 1)
  }
  const scheduled = await f.promotions.get(f.reviewer, SCHEDULED)
  assert.deepEqual(
    [scheduled.transitions.at(-1).actorName, scheduled.transitions.at(-1).body],
    ["PoliNetwork", "Associazione eliminata"]
  )
  // Published stays published, and still holds its group; the scheduled one's group is free again.
  assert.equal((await f.promotions.get(f.reviewer, PUBLISHED)).status, "published")
  const rows = groupRows(await f.promotions.all(), () => "")
  assert.equal(
    rows.some((row) => row.promotionId === SCHEDULED),
    false
  )
  assert.equal(
    rows.some((row) => row.promotionId === PUBLISHED),
    true
  )

  // Beta merged into Alfa: its promotions move with their state.
  const g = fixture()
  const beta = (await g.promotions.queue(g.reviewer, {})).filter((p) => p.associationId !== ALFA)
  assert.ok(beta.length > 0)
  await g.service.command(g.approver, {
    action: "merge",
    id: beta[0].associationId,
    destinationId: ALFA,
    reason: "Doppione",
    revision: (await g.service.get(g.approver, beta[0].associationId)).revision,
    commandId: randomUUID(),
  })
  for (const p of beta) {
    const moved = await g.promotions.get(g.reviewer, p.id)
    assert.deepEqual([moved.associationId, moved.status], [ALFA, p.status])
  }
})

void test("the first date free in every chosen group asks again until no group clashes", async () => {
  const t = Date.parse("2027-01-10T18:00:00Z")
  const iso = (days) => new Date(t + days * DAY).toISOString()
  const A = -1001
  const B = -1002
  const row = (promotionId, id, days) => ({
    promotionId,
    platform: "tg",
    id,
    title: String(id),
    associationName: "Alfa",
    at: iso(days),
  })
  // Group A has promotions at T+1 and T+35, group B one at T+10.
  const rows = [row("a1", A, 1), row("a2", A, 35), row("b1", B, 10)]
  const targets = [
    { kind: "courseAll", courseCode: 531 },
    { kind: "courseAll", courseCode: 532 },
  ]
  const groups = [
    { targetIndex: 0, telegramId: A, title: "A" },
    { targetIndex: 1, telegramId: B, title: "B" },
  ]
  const recheck = async (when) => groupConflicts(rows, targets, groups, when, "new")
  const conflicts = await recheck(iso(0))
  // Each group alone: A is free from T+16, B from T+25; but T+25 is 10 days from A's T+35.
  assert.deepEqual(
    conflicts.map((c) => c.nextFreeAt),
    [iso(25), iso(16)]
  )
  assert.equal(firstFreeAt(conflicts), iso(25))
  assert.equal((await recheck(iso(25))).length, 1)
  assert.equal(await jointFreeAt(conflicts, recheck), iso(50))
  assert.equal((await recheck(iso(50))).length, 0)
  assert.equal(await jointFreeAt([], recheck), null)
})

void test("a withdrawn or rejected promotion frees its groups; the first free time skips every clash", () => {
  const base = {
    associationId: ALFA,
    content: { targets: [{ kind: "courseAll", courseCode: 531 }], desiredAt: at(5) },
    resolution: { groups: [{ targetIndex: 0, telegramId: INFORMATICA, title: "Informatica" }] },
    scheduledAt: null,
    deliveries: [],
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
  const now = Date.parse("2027-02-01T10:00:00Z")
  assert.deepEqual(
    promotableFor(event, own, now).map((a) => a.id),
    ["a", "b"]
  )
  assert.deepEqual(promotableFor({ ...event, status: "cancelled" }, own, now), [])
  assert.deepEqual(promotableFor({ ...event, published: null }, own, now), [])
  // Nor once it is over: at its end, or a day after the start when it has none.
  const ending = (endsAt) => ({
    ...event,
    published: { ...event.published, content: { ...event.published.content, endsAt } },
  })
  const offered = (e, at) => promotableFor(e, own, Date.parse(at)).length
  assert.equal(offered(ending(null), "2027-02-21T17:59:00Z"), 2)
  assert.equal(offered(ending(null), "2027-02-21T18:00:00Z"), 0)
  assert.equal(offered(ending("2027-02-20T20:00:00Z"), "2027-02-20T19:59:00Z"), 2)
  assert.equal(offered(ending("2027-02-20T20:00:00Z"), "2027-02-20T20:00:00Z"), 0)
  const start = promotionFromEvent(event, now)
  // With a poster the text is a caption: cut to what 1024 characters leave beside the link, and the form says so.
  assert.equal(deliveredText(start).length, 1024)
  assert.equal(start.cut, true)
  assert.deepEqual(start.targets, [])
  assert.equal(start.desiredAt, "2027-02-17T18:00:00.000Z")
  // An event too close: the earliest date a submission accepts.
  const late = promotionFromEvent(event, Date.parse("2027-02-16T10:30:00Z"))
  assert.equal(late.desiredAt, earliestDesiredAt(Date.parse("2027-02-16T10:30:00Z")))
  assert.equal(meetsNotice(late.desiredAt, Date.parse("2027-02-16T10:30:00Z")), true)
  // The extra day of margin is dropped when only that would put the date after the start.
  const close = promotionFromEvent(event, Date.parse("2027-02-17T10:30:00Z"))
  assert.equal(close.desiredAt, "2027-02-20T11:00:00.000Z")
  // No date in time is left: the earliest one, which the form warns about.
  const missed = Date.parse("2027-02-18T10:30:00Z")
  assert.equal(promotionFromEvent(event, missed).desiredAt, earliestDesiredAt(missed))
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
      groups: [],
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
    "Reactivate the association before approving",
    "The publication can't be before the approval",
    "The message and its link are at most 4096 characters, or 1024 with a poster",
    "The bot's posts are turned off",
    "The bot posts only in Telegram groups, and none is confirmed",
    "The bot can only post a poster uploaded through the portal",
    "Schedule the promotion before its deadline",
    "The promotion's deadline has passed",
    "The promotion is not scheduled",
    "Only a group the bot did not post in can be tried again",
    "Only a group in doubt can be settled",
    "The bot has already posted in a group, or may have: mark the promotion published instead",
    "The bot is still posting, or a group has to be checked first",
    "Leave out only groups the bot did not post in, and not every destination",
  ])
    assert.notEqual(portalSubmissionError(message, "fallback"), "fallback", message)
})

void test("a comment that made a revision stale is sent again once, unless the promotion itself changed", async () => {
  const base = content()
  const started = { status: "changes_requested", scheduledAt: null, content: base }
  const stale = new Error(STALE_PROMOTION)
  const run = async (fresh, failures = 1) => {
    const sent = []
    let reads = 0
    const result = await sendWithFreshRevision({
      started,
      revision: 3,
      read: async () => {
        reads++
        return fresh
      },
      send: async (revision) => {
        sent.push(revision)
        if (sent.length <= failures) throw stale
      },
    }).then(
      (revision) => ({ revision }),
      (error) => ({ error: error.message })
    )
    return { ...result, sent, reads }
  }
  // Nothing went wrong: no second read, no second send.
  assert.deepEqual(await run(null, 0), { revision: 3, sent: [3], reads: 0 })
  // A comment raised the revision: the same state and text are sent again with the new one.
  assert.deepEqual(await run({ status: "changes_requested", scheduledAt: null, content: base, revision: 4 }), {
    revision: 4,
    sent: [3, 4],
    reads: 1,
  })
  // Another status, or another text, is what the user must see first.
  const moved = await run({ status: "submitted", scheduledAt: null, content: base, revision: 4 })
  assert.deepEqual([moved.sent, moved.reads], [[3], 1])
  assert.match(moved.error, /«Inviata»/)
  const edited = await run({
    status: "changes_requested",
    scheduledAt: null,
    content: { ...base, title: "Altro" },
    revision: 4,
  })
  assert.deepEqual(edited.sent, [3])
  assert.match(edited.error, /qualcuno ha modificato/)
  assert.match(edited.error, /Copia quello che hai scritto qui, poi ricarica/)
  // Rescheduled meanwhile: a date chosen from the old one is not sent over it.
  const rescheduled = await run({ ...started, scheduledAt: at(2), revision: 4 })
  assert.deepEqual(rescheduled.sent, [3])
  assert.match(rescheduled.error, /qualcuno ha modificato/)
  // Once only: a second refusal reaches the user.
  const twice = await run({ status: "changes_requested", scheduledAt: null, content: base, revision: 4 }, 2)
  assert.deepEqual([twice.sent, twice.error], [[3, 4], STALE_PROMOTION])
  // Any other refusal is not retried, nor the promotion read.
  const other = await sendWithFreshRevision({
    started,
    revision: 3,
    read: async () => assert.fail("not read"),
    send: async () => {
      throw new Error("Altro")
    },
  }).catch((error) => error.message)
  assert.equal(other, "Altro")
})

void test("what a reviewer found about one attempt of the bot is never sent for a later one", async () => {
  const base = content()
  const scheduledAt = at(0)
  const promotion = (attempts) => ({
    status: "scheduled",
    scheduledAt,
    content: base,
    delivery: "bot",
    deliveries: [{ telegramId: INFORMATICA, state: "unknown", attempts }],
  })
  const started = promotion(1)
  const settle = async (attempts) => {
    const sent = []
    const error = await sendWithFreshRevision({
      started,
      revision: 3,
      read: async () => ({ ...promotion(attempts), revision: 4 }),
      send: async (revision) => {
        sent.push(revision)
        if (sent.length === 1) throw new Error(STALE_PROMOTION)
      },
    }).then(
      () => null,
      (reason) => reason.message
    )
    return { sent, error }
  }
  // Only a comment came in between: the answer is still about the same attempt.
  assert.deepEqual(await settle(1), { sent: [3, 4], error: null })
  // A colleague had the bot try again, and that attempt is in doubt too.
  const later = await settle(2)
  assert.deepEqual(later.sent, [3])
  assert.match(later.error, /qualcuno ha modificato/)
})

void test("text cut inside an emoji drops its half, dates compare as instants and the default date has room", () => {
  const cut = cutText(`${"a".repeat(9)}😀bcd`, 11)
  assert.equal(cut.text, `${"a".repeat(9)}…`)
  assert.equal(cut.cut, true)
  const now = Date.parse("2027-01-04T14:55:00Z")
  assert.equal(earliestDesiredAt(now), "2027-01-08T15:00:00.000Z")
  // Ten minutes later it still meets the three days' notice.
  assert.equal(meetsNotice(earliestDesiredAt(now), now + 10 * 60_000), true)
  const row = (id, desiredAt) => ({ id, status: "approved", scheduledAt: null, content: { desiredAt } })
  assert.deepEqual(
    sortQueue([row("b", "2027-01-10T09:30:00.000Z"), row("a", "2027-01-10T10:00:00+01:00")]).map((p) => p.id),
    ["a", "b"]
  )
})

void test("one group serving two targets keeps the link that was given; a rejected promotion shows no schedule", () => {
  const group = { telegramId: INFORMATICA, title: "Informatica" }
  const published = {
    at: at(0),
    links: [
      { ...group, url: null },
      { ...group, url: "https://t.me/c/1/2" },
    ],
  }
  assert.equal(publishedLink(published, group).url, "https://t.me/c/1/2")
  // Read once: `at` reads the clock, so two calls can differ by a millisecond.
  const scheduledAt = at(1)
  assert.equal(shownScheduledAt({ status: "scheduled", scheduledAt }), scheduledAt)
  assert.equal(shownScheduledAt({ status: "rejected", scheduledAt }), null)
  const transition = (to, when) => ({ kind: "transition", from: null, to, at: when })
  assert.equal(approvedAt({ transitions: [transition("submitted", "a"), transition("approved", "b")] }), "b")
  assert.equal(approvedAt({ transitions: [transition("submitted", "a")] }), null)
})

void test("the suggested free date starts no earlier than the date a representative can still send", async () => {
  const conflict = (nextFreeAt) => ({
    telegramId: 1,
    title: "G",
    promotionId: "x",
    associationName: "A",
    at: at(0),
    nextFreeAt,
  })
  const asked = []
  const free = await jointFreeAt(
    [conflict("2027-01-11T18:00:00.000Z")],
    async (when) => {
      asked.push(when)
      return []
    },
    10,
    "2027-01-14T10:00:00.000Z"
  )
  assert.deepEqual([free, asked], ["2027-01-14T10:00:00.000Z", ["2027-01-14T10:00:00.000Z"]])
})

/** The promotion service over a hand-made association and event, to try what the samples don't hold. */
function lone({ status = "active", event = null, promotion = {}, bot } = {}) {
  const record = {
    id: ALFA,
    status,
    registered: true,
    deletedAt: null,
    profile: { name: "Alfa" },
    members: [{ sub: giulia.sub, active: true, role: "responsible" }],
    published: { courses: [] },
  }
  const stored = {
    id: randomUUID(),
    associationId: ALFA,
    eventId: null,
    authorSub: giulia.sub,
    authorName: giulia.name,
    submittedBySub: giulia.sub,
    status: "submitted",
    revision: 1,
    content: content(),
    resolution: null,
    scheduledAt: null,
    delivery: "manual",
    deliveries: [],
    published: null,
    createdAt: at(-5),
    updatedAt: at(-5),
    transitions: [],
    ...promotion,
  }
  const service = createPromotionService(
    {
      registry: { get: async () => structuredClone(record), list: async () => [structuredClone(record)] },
      catalogue: async () => [],
      exams: [],
      groups: [],
      event: async () => event,
      isUpload: () => false,
      bot,
    },
    [stored]
  )
  return { service, stored }
}
const reviewerViewer = { sub: "rev", name: "Laura", promotionReviewer: true }

void test("a suspended association's promotions can't be approved or scheduled, only sent back, rejected or published", async () => {
  const channel = { targetIndex: 0, telegramId: null, title: "PoliAssociazioni" }
  const submitted = lone({ status: "suspended" })
  const id = submitted.stored.id
  assert.equal(
    await refusal(submitted.service.command(reviewerViewer, { action: "approve", id, revision: 1, groups: [channel] })),
    "Reactivate the association before approving"
  )
  const approved = lone({ status: "suspended", promotion: { status: "approved", resolution: { groups: [channel] } } })
  assert.equal(
    await refusal(
      approved.service.command(reviewerViewer, { action: "schedule", id: approved.stored.id, revision: 1, at: at(2) })
    ),
    "Reactivate the association before approving"
  )
  await approved.service.command(reviewerViewer, {
    action: "markPublished",
    id: approved.stored.id,
    revision: 1,
    at: at(0),
    links: [{ resolutionIndex: 0, url: null }],
  })
  await submitted.service.command(reviewerViewer, { action: "requestChanges", id, revision: 1, reason: "Rivedi" })
  assert.equal(
    portalSubmissionError("Reactivate the association before approving", "x"),
    "Riattiva l’associazione prima di approvare."
  )
})

void test("a publication can't be dated before the approval", async () => {
  const channel = { targetIndex: 0, telegramId: null, title: "PoliAssociazioni" }
  const approvedAtTime = at(-1)
  const { service, stored } = lone({
    promotion: {
      status: "approved",
      resolution: { groups: [channel] },
      transitions: [
        {
          id: randomUUID(),
          kind: "transition",
          from: "submitted",
          to: "approved",
          at: approvedAtTime,
          actorSub: "rev",
          actorName: "Laura",
          body: "",
          internal: false,
          data: null,
        },
      ],
    },
  })
  const publish = (when) =>
    service.command(reviewerViewer, {
      action: "markPublished",
      id: stored.id,
      revision: 1,
      at: when,
      links: [{ resolutionIndex: 0, url: null }],
    })
  assert.equal(await refusal(publish(at(-2))), "The publication can't be before the approval")
  await publish(at(-0.5))
})

void test("an organizer that declined the Direttivo's event can't promote it as its own", async () => {
  const event = (decision) => ({
    associationId: ALFA,
    managedBy: "polinetwork",
    status: "approved",
    content: { poster: null },
    published: { content: { poster: null, coOrganizerIds: [] }, collaborationDecisions: { [ALFA]: decision } },
  })
  const create = (e) =>
    lone({ event: e }).service.create(
      { sub: giulia.sub, name: giulia.name },
      { id: randomUUID(), associationId: ALFA, content: content(), eventId: randomUUID() }
    )
  assert.equal(
    await refusal(create(event("declined"))),
    "Promote an event of the association or one it confirmed as co-organizer"
  )
  await create(event("confirmed"))
  // An association's own event is not the Direttivo's: its decisions say nothing about the organizer.
  await create({ ...event("declined"), managedBy: "association" })
  // The same rule decides which associations the dashboard offers the button to.
  const own = [{ id: ALFA }]
  const shown = (managedBy, decision) =>
    promotableFor(
      {
        associationId: ALFA,
        managedBy,
        organizerConsent: { decision, canRespond: false },
        status: "approved",
        published: { coOrganizers: [], content: { startsAt: at(20), endsAt: null } },
      },
      own
    ).length
  assert.equal(shown("polinetwork", "declined"), 0)
  assert.equal(shown("polinetwork", "confirmed"), 1)
  assert.equal(shown("association", "declined"), 1)
})

const FONDINF = { platform: "tg", id: -1001234554322, title: "Fondamenti di Informatica" }
const FONDINF_WA = { platform: "wa", id: 13, title: "Fondamenti di Informatica · Scaglione A-L" }
const RESERVED = { platform: "tg", id: -1001234500999, title: "Rappresentanti Informatica (riservato)" }
const exam = (...groups) => ({ kind: "examGroup", examCode: "054322", courseCode: null, groups })

void test("representatives find Telegram and WhatsApp groups, never a hidden one, and only for their association", async () => {
  const f = fixture()
  const search = (viewer, query) => f.promotions.searchTargetGroups(viewer, { associationId: ALFA, query })
  const found = await search(f.responsible, "informatica")
  assert.deepEqual(
    ["tg", "wa"].filter((platform) => found.some((group) => group.platform === platform)),
    ["tg", "wa"]
  )
  assert.ok(found.every((group) => group.id !== RESERVED.id))
  assert.deepEqual(await search(f.responsible, "riservato"), [])
  // By label too: an exam's code is in no title.
  const byLabel = await search(f.responsible, "054322")
  assert.deepEqual(byLabel.map((group) => group.platform).sort(), ["tg", "wa"])
  // A reviewer correcting the choice searches as the representatives do; someone else's association stays closed.
  assert.equal((await search(f.reviewer, "informatica")).length, found.length)
  const refused = "Only the representatives of an active association can request a promotion"
  assert.equal(await refusal(search(f.outsider, "informatica")), refused)
  assert.equal(
    await refusal(
      f.promotions.firstFreeDate(f.outsider, { associationId: ALFA, groups: [FONDINF], at: new Date().toISOString() })
    ),
    refused
  )
})

void test("a request keeps the groups' real titles and refuses hidden, unknown, repeated or too many ones", async () => {
  const f = fixture()
  const create = async (targets) => {
    const id = randomUUID()
    await f.promotions.create(f.responsible, { id, associationId: ALFA, content: content({ targets }) })
    return (await f.promotions.get(f.responsible, id)).content.targets
  }
  assert.deepEqual(await create([exam({ ...FONDINF, title: "Un altro nome" }, FONDINF_WA)]), [
    exam(FONDINF, FONDINF_WA),
  ])
  // Hidden and unknown read the same: neither says whether the group exists.
  const gone = { platform: "tg", id: -1, title: "Gruppo sparito" }
  for (const group of [RESERVED, gone]) {
    const message = `The group "${group.title}" is not available: choose another one`
    assert.equal(await refusal(create([exam(group)])), message)
    const italian = `Il gruppo «${group.title}» non è più disponibile: toglilo e scegline un altro.`
    assert.equal(portalSubmissionError(message, "fallback"), italian)
    // The browser translates again what the server function already did.
    assert.equal(portalSubmissionError(italian, "fallback"), italian)
  }
  assert.equal(
    await refusal(create([exam(FONDINF), { kind: "courseAll", courseCode: 531, groups: [FONDINF] }])),
    "Choose each group once in a request"
  )
  const many = (from) => Array.from({ length: 60 }, (_, i) => ({ platform: "wa", id: from + i, title: "G" }))
  assert.equal(
    await refusal(create([exam(...many(100)), { kind: "courseAll", courseCode: 531, groups: many(200) }])),
    "Choose at most 100 groups in one request"
  )
})

void test("the first free date covers both platforms and never says who holds a group", async () => {
  const f = fixture()
  const published = await f.promotions.get(f.reviewer, PUBLISHED)
  const when = published.published.at
  const informatica = { platform: "tg", id: INFORMATICA }
  const wa = { platform: "wa", id: FONDINF_WA.id }
  const free = await f.promotions.firstFreeDate(f.responsible, {
    associationId: ALFA,
    groups: [informatica, wa],
    at: when,
  })
  const expected = Date.parse(when) + 15 * DAY
  assert.equal(Date.parse(free.at), expected)
  assert.deepEqual(
    free.groups.map((group) => [group.platform, group.id, Date.parse(group.freeAt)]),
    [
      ["tg", INFORMATICA, expected],
      ["wa", wa.id, Date.parse(when)],
    ]
  )
  assert.deepEqual(Object.keys(free).sort(), ["at", "groups"])
  for (const group of free.groups) assert.deepEqual(Object.keys(group).sort(), ["freeAt", "id", "platform"])
  assert.equal(
    await refusal(f.promotions.firstFreeDate(f.responsible, { associationId: ALFA, groups: [RESERVED], at: when })),
    "One of the groups is not available: choose another one"
  )
})

void test("only a reviewer is told which chosen groups nothing links to their target", async () => {
  const f = fixture()
  const unlinked = (await f.promotions.get(f.reviewer, SUBMITTED)).unlinkedGroups
  assert.deepEqual(unlinked, [{ targetIndex: 0, platform: "wa", id: 14 }])
  assert.deepEqual((await f.promotions.get(f.responsible, SUBMITTED)).unlinkedGroups, [])
  assert.deepEqual((await f.promotions.get(f.approver, SUBMITTED)).unlinkedGroups, [])
})

void test("a WhatsApp group confirmed at approval holds its 15 days like a Telegram one", async () => {
  const f = fixture()
  const approveWith = async (id, group) => {
    const p = await f.promotions.get(f.reviewer, id)
    return f.promotions.command(f.reviewer, { action: "approve", id, revision: p.revision, groups: [group] })
  }
  const send = async () => {
    const id = randomUUID()
    await f.promotions.create(f.responsible, {
      id,
      associationId: ALFA,
      content: content({ targets: [exam(FONDINF_WA)] }),
    })
    const p = await f.promotions.get(f.responsible, id)
    await f.promotions.command(f.responsible, { action: "submit", id, revision: p.revision })
    return id
  }
  const [first, second] = [await send(), await send()]
  const choice = confirmGroup(0, FONDINF_WA)
  assert.deepEqual(choice, { targetIndex: 0, telegramId: null, whatsappId: FONDINF_WA.id, title: FONDINF_WA.title })
  await approveWith(first, choice)
  const p = await f.promotions.get(f.reviewer, second)
  const answer = await f.promotions.checkGroups(f.reviewer, {
    promotionId: second,
    groups: [choice],
    at: p.content.desiredAt,
  })
  assert.deepEqual(answer.conflicts, [])
  assert.deepEqual(
    allConflicts(answer).map((conflict) => [conflict.whatsappId, conflict.promotionId]),
    [[FONDINF_WA.id, first]]
  )
  assert.equal(await refusal(approveWith(second, choice)), "A group already has a promotion within 15 days")
})

void test("a target's groups last until it names something else; a renamed group is the same content", () => {
  const draft = { ...EMPTY_TARGET, kind: "examGroup", examCode: "054322", groups: [FONDINF] }
  assert.deepEqual(editTarget(draft, { groups: [FONDINF, FONDINF_WA] }).groups, [FONDINF, FONDINF_WA])
  assert.deepEqual(editTarget(draft, { examCode: "054322" }).groups, [FONDINF])
  assert.deepEqual(editTarget(draft, { examCode: "054321" }).groups, [])
  assert.deepEqual(editTarget(draft, { kind: "courseAll" }).groups, [])
  const saved = content({ targets: [exam(FONDINF)] })
  assert.equal(contentKey(saved), contentKey({ ...saved, targets: [exam({ ...FONDINF, title: "Rinominato" })] }))
  assert.notEqual(contentKey(saved), contentKey({ ...saved, targets: [exam(FONDINF, FONDINF_WA)] }))
})

// The bot's posts (backend#322): one sample per state, with the switch on unless said otherwise.
const BOT = "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e"
const [PENDING, SENDING, FAILED, UNKNOWN, MIXED] = ["10", "11", "12", "13", "14"].map((n) => BOT + n)
const ANALISI = -1001234554321
const MAGISTRALI = -1001234509002
function botFixture(on = true) {
  const f = createPortalFixture(operatorUser, "operator", { samples: true, botSamples: true, bot: () => on })
  const reviewer = f.viewer(operatorUser, REVIEWER)
  const get = (id, viewer = reviewer) => f.promotions.get(viewer, id)
  return {
    ...f,
    reviewer,
    get,
    responsible: f.viewer(giulia, []),
    beta: f.viewer(marco, []),
    act: async (id, command, viewer = reviewer) =>
      f.promotions.command(viewer, { id, revision: (await get(id)).revision, ...command }),
  }
}

void test("a promotion is left to the bot only with its switch on and a Telegram group", async () => {
  const off = botFixture(false)
  assert.equal((await off.get(SCHEDULED)).canUseBot, false)
  const bot = { action: "schedule", at: at(3), delivery: "bot" }
  assert.equal(await refusal(off.act(SCHEDULED, bot)), "The bot's posts are turned off")
  // By hand works as before, and is what an answer without a choice means.
  await off.act(SCHEDULED, { action: "schedule", at: at(3) })
  assert.equal((await off.get(SCHEDULED)).delivery, "manual")

  const f = botFixture()
  assert.equal((await f.get(SCHEDULED)).canUseBot, true)
  assert.equal((await f.get(SCHEDULED, f.responsible)).canUseBot, false)
  await f.act(SCHEDULED, bot)
  const p = await f.get(SCHEDULED)
  assert.equal(p.delivery, "bot")
  assert.ok(p.deliveries.length > 0 && p.deliveries.every((d) => d.state === "pending"))
  // Rescheduling by hand takes it back from the bot.
  await f.act(SCHEDULED, { action: "schedule", at: at(3), delivery: "manual" })
  assert.deepEqual((await f.get(SCHEDULED)).deliveries, [])

  const channel = { targetIndex: 0, telegramId: null, title: "PoliAssociazioni" }
  const onlyChannel = lone({ promotion: { status: "approved", resolution: { groups: [channel] } }, bot: () => true })
  assert.equal(
    await refusal(
      onlyChannel.service.command(reviewerViewer, { ...bot, id: onlyChannel.stored.id, revision: 1, at: at(2) })
    ),
    "The bot posts only in Telegram groups, and none is confirmed"
  )
})

void test("the bot stops at the promotion's deadline, retries included", async () => {
  const deadlineAt = at(4)
  const group = { targetIndex: 0, telegramId: INFORMATICA, title: "Informatica" }
  const targets = [{ kind: "courseAll", courseCode: 531, groups: [] }]
  const planned = (promotion) => lone({ promotion: { resolution: { groups: [group] }, ...promotion }, bot: () => true })
  const schedule = async (when, delivery) => {
    const { service, stored } = planned({ status: "approved", content: content({ targets, deadlineAt }) })
    await service.command(reviewerViewer, { action: "schedule", id: stored.id, revision: 1, at: when, delivery })
    return service.get(reviewerViewer, stored.id)
  }
  // At the deadline itself someone may still post by hand; the bot has no time left.
  assert.equal(await refusal(schedule(deadlineAt, "bot")), "Schedule the promotion before its deadline")
  assert.equal((await schedule(deadlineAt, "manual")).status, "scheduled")
  const half = new Date(Date.parse(deadlineAt) - 1_800_000).toISOString()
  assert.equal((await schedule(half, "bot")).deliveries[0].notAfter, deadlineAt)

  const failed = (deadline) =>
    planned({
      status: "scheduled",
      scheduledAt: at(-1),
      delivery: "bot",
      content: content({ targets, deadlineAt: deadline }),
      deliveries: [
        { ...pendingDelivery(INFORMATICA, at(-1), deadline, at(-1)), state: "failed", reason: "late", attempts: 1 },
      ],
    })
  const retry = ({ service, stored }) =>
    service.command(reviewerViewer, {
      action: "retryDelivery",
      id: stored.id,
      revision: 1,
      telegramIds: [INFORMATICA],
    })
  assert.equal(await refusal(retry(failed(at(-0.1)))), "The promotion's deadline has passed")
  const soon = new Date(Date.now() + 600_000).toISOString()
  const open = failed(soon)
  await retry(open)
  const [row] = (await open.service.get(reviewerViewer, open.stored.id)).deliveries
  assert.deepEqual([row.state, row.reason, row.notAfter], ["pending", null, soon])
})

void test("a group in doubt can't be tried again before the reviewer says the message isn't there", async () => {
  const f = botFixture()
  const retry = { action: "retryDelivery", telegramIds: [MAGISTRALI] }
  const settle = { action: "settleDelivery", telegramId: MAGISTRALI }
  assert.equal(await refusal(f.act(UNKNOWN, retry)), "Only a group the bot did not post in can be tried again")
  await f.act(UNKNOWN, { ...settle, posted: false, url: null })
  assert.deepEqual(
    (await f.get(UNKNOWN)).deliveries.map((d) => [d.state, d.reason]),
    [["failed", "not_posted"]]
  )
  assert.equal(
    await refusal(f.act(UNKNOWN, { ...settle, posted: true, url: null })),
    "Only a group in doubt can be settled"
  )
  await f.act(UNKNOWN, retry)
  assert.equal((await f.get(UNKNOWN)).deliveries[0].state, "pending")

  // Found there, with nothing left to post by hand: the promotion is published.
  const g = botFixture()
  await g.act(UNKNOWN, { ...settle, posted: true, url: "https://t.me/c/1234509002/7" })
  const p = await g.get(UNKNOWN)
  assert.equal(p.status, "published")
  assert.deepEqual(
    p.published.links.map((l) => l.url),
    ["https://t.me/c/1234509002/7"]
  )
})

void test("once the bot has posted, or may have, a promotion is only marked published", async () => {
  const f = botFixture()
  const started = "The bot has already posted in a group, or may have: mark the promotion published instead"
  for (const id of [SENDING, UNKNOWN, MIXED]) {
    assert.equal(deliveryStarted(await f.get(id)), true)
    assert.equal(await refusal(f.act(id, { action: "reject", reason: "No" })), started)
    assert.equal(await refusal(f.act(id, { action: "schedule", at: at(3) })), started)
  }
  assert.equal(await refusal(f.act(MIXED, { action: "withdraw", reason: "" }, f.responsible)), started)
  assert.equal((await f.get(MIXED, f.responsible)).canWithdraw, false)
  const publish = { action: "markPublished", at: at(0), links: [] }
  for (const id of [SENDING, UNKNOWN])
    assert.equal(await refusal(f.act(id, publish)), "The bot is still posting, or a group has to be checked first")
  // Nothing posted yet: still open.
  await f.act(PENDING, { action: "withdraw", reason: "" }, f.responsible)
  assert.equal((await f.get(PENDING)).status, "withdrawn")
})

void test("marking a mixed promotion published asks only for what was posted by hand", async () => {
  const f = botFixture()
  assert.deepEqual(splitByBot(await f.get(MIXED)), {
    bot: ["PoliNetwork · Matricole Triennali"],
    byHand: ["Triennali PoliMi · WhatsApp", "PoliAssociazioni"],
  })
  const publish = { action: "markPublished", at: at(0) }
  assert.equal(
    await refusal(f.act(MIXED, { ...publish, links: [{ resolutionIndex: 1, url: null }] })),
    "Give one link for each confirmed group"
  )
  await f.act(MIXED, { ...publish, links: [1, 2].map((resolutionIndex) => ({ resolutionIndex, url: null })) })
  assert.deepEqual(
    (await f.get(MIXED)).published.links.map((l) => l.url),
    ["https://t.me/c/1234509003/1904", null, null]
  )
})

void test("a group the bot can't post in is left out, and is free again", async () => {
  const f = botFixture()
  const publish = { action: "markPublished", at: at(0) }
  const channel = { resolutionIndex: 1, url: null }
  const wrong = "Leave out only groups the bot did not post in, and not every destination"
  assert.equal(await refusal(f.act(FAILED, { ...publish, links: [], notPosted: [0, 1] })), wrong)
  assert.equal(
    await refusal(f.act(FAILED, { ...publish, links: [{ resolutionIndex: 0, url: null }], notPosted: [1] })),
    wrong
  )
  assert.equal(await refusal(f.act(MIXED, { ...publish, links: [channel], notPosted: [0] })), wrong)
  const holds = async () =>
    groupRows(await f.promotions.all(), () => "").some((r) => r.promotionId === FAILED && r.id === ANALISI)
  assert.equal(await holds(), true)
  await f.act(FAILED, { ...publish, links: [channel], notPosted: [0] })
  const p = await f.get(FAILED)
  assert.deepEqual(
    p.published.links.map((l) => l.title),
    ["PoliAssociazioni"]
  )
  assert.equal(needsCheck(p), false)
  assert.equal(await holds(), false)
})

void test("a group posted by hand where the bot could not counts as posted", async () => {
  const f = botFixture()
  const url = "https://t.me/analisi/12"
  const links = [
    { resolutionIndex: 0, url },
    { resolutionIndex: 1, url: null },
  ]
  assert.equal((await f.get(FAILED)).posts[0].posted, false)
  await f.act(FAILED, { action: "markPublished", at: at(0), links })
  const [post] = (await f.get(FAILED)).posts
  assert.deepEqual([post.posted, post.link], [true, url])
})

void test("representatives see where it was posted, never what went wrong", async () => {
  const f = botFixture()
  for (const [id, viewer] of [
    [MIXED, f.responsible],
    [SENDING, f.responsible],
    [FAILED, f.beta],
    [UNKNOWN, f.beta],
  ]) {
    const p = await f.get(id, viewer)
    assert.deepEqual([p.deliveries, p.deliveryIssues], [[], { failed: 0, unknown: 0 }])
    assert.equal(JSON.stringify(p).includes("no_answer") || JSON.stringify(p).includes("not_in_group"), false)
  }
  assert.deepEqual(
    (await f.get(SENDING, f.responsible)).posts.map((post) => [post.posted, post.link]),
    [
      [true, "https://t.me/c/1234500514/771"],
      [false, null],
    ]
  )
  assert.equal(
    await refusal(f.act(FAILED, { action: "retryDelivery", telegramIds: [ANALISI] }, f.beta)).then(Boolean),
    true
  )
  for (const action of ["retryDelivery", "settleDelivery"]) assert.ok(reviewerPromotionActions.includes(action))
})

void test("what needs a check comes after the submitted ones; the bot at work isn't late", async () => {
  const f = botFixture()
  const get = async (id) => ({ ...(await f.get(id)) })
  const [failed, unknown, sending, mixed] = await Promise.all([FAILED, UNKNOWN, SENDING, MIXED].map(get))
  assert.deepEqual([failed, unknown, sending, mixed].map(needsCheck), [true, true, false, false])
  assert.deepEqual(
    [sending, mixed].map((p) => isOverdue(p)),
    [false, true]
  )
  const submitted = await get(SUBMITTED)
  assert.deepEqual(
    sortQueue([sending, mixed, failed, submitted]).map((p) => p.id),
    [SUBMITTED, FAILED, MIXED, SENDING]
  )
})

void test("the bot's reasons read as sentences, and the link counts in the message's length", () => {
  assert.equal(
    deliveryNote({ state: "failed", reason: "rate_limited" }),
    "Il bot non è riuscito a inviare in quel momento."
  )
  assert.match(deliveryNote({ state: "pending", reason: "offline" }), /Riprova da solo\.$/)
  assert.equal(deliveryNote({ state: "failed", reason: "something_new" }), "Il bot non è riuscito a pubblicare.")
  assert.equal(deliveryNote({ state: "sent", reason: null }), null)
  assert.match(deliveryNote({ state: "unknown", reason: "no_answer" }), /potrebbe essere nel gruppo/)
  const link = "https://example.org"
  const poster = "https://example.org/locandina.png"
  assert.equal(fitsTelegram({ text: "x".repeat(1024 - link.length - 1), link, poster }), true)
  assert.equal(fitsTelegram({ text: "x".repeat(1024 - link.length), link, poster }), false)
  assert.equal(fitsTelegram({ text: "x".repeat(1024), link: null, poster }), true)
})

void test("agent mode's bot follows the Switches page", async () => {
  const switches = fakeSwitchesApi({ sub: "sample-admin", name: "Ada Admin" })
  const promotions = fakePortalPromotionsApi(operatorUser, REVIEWER, "operator")
  const flip = (on) =>
    switches.set({ name: "association-promotions-bot", on, expected: !on, reason: "Prova in anteprima." })
  const canUseBot = async () => (await promotions.get({ id: SCHEDULED })).canUseBot
  const { on } = (await switches.list()).find((s) => s.name === "association-promotions-bot")
  await flip(!on)
  assert.equal(await canUseBot(), !on)
  await flip(on)
  assert.equal(await canUseBot(), on)
})
