import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import {
  associationsWithItems,
  counterTiles,
  eventActions,
  GENERIC_HOME_ITEM,
  HOME_ITEMS,
  HOME_PREVIEW,
  homeGroups,
  homeItemCopy,
  homeItemTitle,
  homeItemWhen,
  inRequestQueue,
  myPortal,
  itemsFor,
  homeHasContent,
  relativeDate,
} from "../src/features/association-portal/portal-home.ts"
import { readyRequests } from "../src/features/association-portal/portal-queue.ts"
import {
  createHomeService,
  HOME_URGENCY,
  eventItems,
  sortHomeItems,
} from "../src/features/association-portal/portal.fake-home.server.ts"
import { createPortalFixture } from "../src/features/association-portal/portal.fake.server.ts"

const ALFA = "ad324998-e174-40f9-bf42-a8edb86a5b31"
const BETA = "911846f9-c589-4b6c-9892-ffdeaafcfc7f"
/** Every kind of the backend's: the table is checked against its type. */
const homeItemKinds = Object.keys(HOME_URGENCY).sort()
const DETAIL_TABS = ["home", "profile", "contacts", "events", "promozioni", "requests", "members", "activity"]
const OPERATOR = ["admin:access", "associations:review"]
const user = { sub: "local-user", name: "Utente", email: "utente@example.org" }
const approver = { sub: "local-operator", name: "Operator", operator: true }

const item = (fields = {}) => ({
  kind: "profile.changes",
  associationId: ALFA,
  associationName: "Associazione Alfa",
  targetId: randomUUID(),
  urgency: "action",
  at: null,
  ...fields,
})

/** Agent mode's register for `scenario`, with the samples that give "Da fare" every kind. */
function home(scenario, permissions = []) {
  const fixture = createPortalFixture(user, scenario, { samples: true, homeSamples: true })
  return { fixture, load: (as = fixture.viewer(user, permissions)) => fixture.home.home(as) }
}

void test("every kind has a sentence and leads where it is resolved", () => {
  assert.deepEqual(Object.keys(HOME_ITEMS).sort(), homeItemKinds)
  for (const kind of homeItemKinds) {
    const copy = HOME_ITEMS[kind]
    assert.ok(copy.text.trim().length > 10, kind)
    assert.notEqual(copy.text, GENERIC_HOME_ITEM.text, kind)
    const target = item({ kind })
    const to = copy.destination(target)
    if (to.to === "/dashboard/associations/events/$eventId") assert.equal(to.params.eventId, target.targetId, kind)
    else if (to.to === "/dashboard/associations/promotions/$promotionId")
      assert.equal(to.params.promotionId, target.targetId, kind)
    else {
      assert.equal(to.to, "/dashboard/associations/$id", kind)
      assert.equal(to.params.id, ALFA, kind)
      assert.ok(DETAIL_TABS.includes(to.search.tab), kind)
    }
  }
  const target = item()
  // The proposal on Scheda pubblica, a contact highlighted in Contatti, the event's own page.
  assert.deepEqual(HOME_ITEMS["profile.changes"].destination(target).search, {
    tab: "profile",
    request: target.targetId,
  })
  assert.deepEqual(HOME_ITEMS["contact.stale"].destination(target).search, {
    tab: "contacts",
    contact: target.targetId,
  })
  assert.deepEqual(HOME_ITEMS["access.toConfirm"].destination(target).search, {
    tab: "requests",
    request: target.targetId,
  })
  assert.deepEqual(HOME_ITEMS["event.toAnswer"].destination(target), {
    to: "/dashboard/associations/events/$eventId",
    params: { eventId: target.targetId },
  })
  // Without a target, the tab itself.
  assert.deepEqual(HOME_ITEMS["profile.unpublished"].destination(item({ targetId: null })).search, { tab: "profile" })
  assert.deepEqual(HOME_ITEMS["event.draft"].destination(item({ targetId: null })).search, { tab: "events" })
})

void test("a kind from a newer backend is shown generically, never thrown", () => {
  const unknown = item({ kind: "newer.kind", targetId: null })
  const copy = homeItemCopy(unknown)
  assert.equal(copy, GENERIC_HOME_ITEM)
  assert.deepEqual(copy.destination(unknown).search, { tab: "home" })
  assert.equal(homeItemCopy(item()).text, HOME_ITEMS["profile.changes"].text)
})

void test("the panel groups by urgency and shows the first eight until expanded", () => {
  const items = [
    ...Array.from({ length: 6 }, () => item()),
    ...Array.from({ length: 3 }, () => item({ kind: "event.draft", urgency: "todo" })),
    item({ kind: "event.upcoming", urgency: "info" }),
  ]
  const collapsed = homeGroups(items, false)
  assert.deepEqual(
    collapsed.map((group) => [group.title, group.items.length]),
    [
      ["Ti aspettano", 6],
      ["Da completare", 2],
    ]
  )
  assert.equal(collapsed.flatMap((group) => group.items).length, HOME_PREVIEW)
  assert.deepEqual(
    homeGroups(items, true).map((group) => [group.title, group.items.length]),
    [
      ["Ti aspettano", 6],
      ["Da completare", 3],
      ["Promemoria", 1],
    ]
  )
  assert.deepEqual(homeGroups([], false), [])
  // An urgency from a newer backend is a reminder, not an item that disappears.
  assert.deepEqual(
    homeGroups([item({ urgency: "later" }), item()], false).map((group) => [group.title, group.items.length]),
    [
      ["Ti aspettano", 1],
      ["Promemoria", 1],
    ]
  )
})

void test("a counter tile shows only with its counter, linking to its queue filtered", () => {
  assert.deepEqual(counterTiles(null), [])
  const tiles = counterTiles({ profiles: 2, registrations: 0, access: 1, events: 3 })
  assert.deepEqual(
    tiles.map((tile) => tile.label),
    ["Schede", "Registrazioni", "Accessi", "Eventi"]
  )
  assert.deepEqual(tiles.find((tile) => tile.key === "access").link, {
    to: "/dashboard/associations",
    search: { view: "requests", filter: "ready", kind: "access" },
  })
  assert.deepEqual(tiles.find((tile) => tile.key === "events").link, {
    to: "/dashboard/associations/events",
    search: { status: "submitted" },
  })
})

void test("the request queue's types: access counts representatives' requests too", () => {
  assert.equal(inRequestQueue("access", { kind: "membership" }), true)
  assert.equal(inRequestQueue("access", { kind: "access" }), true)
  assert.equal(inRequestQueue("access", { kind: "content" }), false)
  assert.equal(inRequestQueue("content", { kind: "content" }), true)
  assert.equal(inRequestQueue("registration", { kind: "access" }), false)
})

void test("the Eventi tab takes its actions from the items: one per event, invitations first", () => {
  const invited = randomUUID()
  const draft = randomUUID()
  const items = [
    item({ kind: "event.upcoming", targetId: invited, urgency: "info" }),
    item({ kind: "event.draft", targetId: draft, urgency: "todo" }),
    item({ kind: "event.toAnswer", targetId: invited }),
    item({ kind: "event.changes", targetId: randomUUID(), associationId: BETA }),
  ]
  assert.deepEqual(
    [...eventActions(items, ALFA)],
    [
      [invited, "Rispondi all’invito"],
      [draft, "Apri bozza"],
    ]
  )
  assert.equal(itemsFor(items, BETA).length, 1)
})

void test("My area lists each association, those waiting on the account first", () => {
  const rows = associationsWithItems(
    [
      { id: "a", name: "Zeta" },
      { id: "b", name: "Beta" },
      { id: "c", name: "Alfa" },
    ],
    [
      item({ associationId: "a", associationName: "Zeta" }),
      item({ associationId: "b", associationName: "Beta", urgency: "todo" }),
      // An urgency from a newer backend ranks as a reminder.
      item({ associationId: "d", associationName: "Delta", urgency: "later" }),
    ]
  )
  assert.deepEqual(
    rows.map((row) => [row.name, row.items.length]),
    [
      ["Zeta", 1],
      ["Beta", 1],
      ["Delta", 1],
      ["Alfa", 0],
    ]
  )
  // Delta comes from its item alone: no role or request to label it with.
  assert.deepEqual(
    rows.map((row) => [row.name, row.own]),
    [
      ["Zeta", true],
      ["Beta", true],
      ["Delta", false],
      ["Alfa", true],
    ]
  )
  // The list unread: every row from the items, none labelled «Richiesta aperta».
  assert.ok(associationsWithItems([], [item()]).every((row) => !row.own))
})

void test("dates read relative to now, in Italian", () => {
  const now = Date.parse("2026-12-16T12:00:00Z")
  assert.equal(relativeDate(null, now), null)
  assert.equal(relativeDate("not a date", now), null)
  assert.equal(relativeDate("2026-12-19T12:00:00Z", now), "tra 3 giorni")
  assert.equal(relativeDate("2026-12-15T12:00:00Z", now), "ieri")
  assert.equal(relativeDate("2026-12-16T09:00:00Z", now), "3 ore fa")
  // Days are Rome's calendar days, not 24-hour units: Monday 14 December 2026.
  const day = (from, to) => relativeDate(to, Date.parse(from))
  assert.equal(day("2026-12-14T08:00:00+01:00", "2026-12-15T21:00:00+01:00"), "domani")
  assert.equal(day("2026-12-14T20:00:00+01:00", "2026-12-16T07:00:00+01:00"), "dopodomani")
  assert.equal(day("2026-12-16T07:00:00+01:00", "2026-12-14T20:00:00+01:00"), "l’altro ieri")
  // Across the change of hour (25 October 2026).
  assert.equal(day("2026-10-24T12:00:00+02:00", "2026-10-26T00:30:00+01:00"), "dopodomani")
})

void test("the Home shows to an account without associations once it has items or counters", () => {
  assert.equal(homeHasContent("unavailable"), false)
  assert.equal(homeHasContent({ items: [], counters: null }), false)
  assert.equal(homeHasContent({ items: [item()], counters: null }), true)
  assert.equal(homeHasContent({ items: [], counters: { events: 0 } }), true)
})

void test("agent mode: a responsible gets every kind, sorted as the backend sorts", async () => {
  const { load, fixture } = home("responsible")
  // The handover's item, once the account starts handing Alfa over.
  const viewer = fixture.viewer(user, [])
  const alfa = await fixture.service.get(viewer, ALFA)
  await fixture.service.command(viewer, {
    id: ALFA,
    revision: alfa.revision,
    commandId: randomUUID(),
    action: "handoverStart",
  })
  const { items, counters } = await load()
  assert.equal(counters, null)
  assert.deepEqual(new Set(items.map((i) => i.kind)), new Set(homeItemKinds))
  const order = { action: 0, todo: 1, info: 2 }
  for (let index = 1; index < items.length; index++) {
    const [a, b] = [items[index - 1], items[index]]
    assert.ok(order[a.urgency] <= order[b.urgency], `${a.kind} before ${b.kind}`)
    if (a.urgency === b.urgency && a.at && b.at) assert.ok(a.at <= b.at, `${a.kind} before ${b.kind}`)
  }
  assert.deepEqual(sortHomeItems([...items].reverse()), items)
  const stale = items.find((i) => i.kind === "contact.stale")
  assert.equal(stale.associationName, "Associazione Gamma")
  assert.equal(stale.targetId, "d7e1f5a9-6b0c-4d4e-8f8a-1b5c9d7e3f44")
})

void test("agent mode: a collaborator sees only what collaborators act on", async () => {
  const { items } = await home("collaborator").load()
  // A collaborator's own draft promotion is theirs to finish; the rest every representative sees.
  assert.deepEqual(
    new Set(items.map((i) => i.kind)),
    new Set([
      "event.changes",
      "event.draft",
      "event.upcoming",
      "promotion.changes",
      "promotion.draft",
      "promotion.published",
      "promotion.scheduled",
    ])
  )
  assert.ok(items.every((i) => i.associationId === ALFA))
})

void test("agent mode: an applicant with a registration sent back sees request.changes", async () => {
  const { items, counters } = await home("none").load()
  assert.equal(counters, null)
  assert.deepEqual(
    items.map((i) => [i.kind, i.associationName]),
    [
      ["request.changes", "Associazione Zeta"],
      ["profile.draft", "Associazione Zeta"],
    ]
  )
  // Without the sample, nothing at all.
  const plain = createPortalFixture(user, "none", { samples: true })
  assert.deepEqual(await plain.home.home(plain.viewer(user, [])), { items: [], counters: null })
})

void test("agent mode: approvers get the counters, each as its queue's «Da valutare»", async () => {
  const { load, fixture } = home("operator", OPERATOR)
  const result = await load()
  assert.deepEqual(result.items, [])
  assert.deepEqual(Object.keys(result.counters).sort(), ["access", "events", "handovers", "profiles", "registrations"])
  assert.deepEqual(result.counters, { profiles: 1, registrations: 0, access: 1, events: 4, handovers: 0 })
  // Without `associations:review`, no counters.
  assert.equal((await load(fixture.viewer(user, ["admin:access"]))).counters, null)
})

void test("agent mode: only a promotions reviewer counts what the bot left to check", async () => {
  const f = createPortalFixture(user, "operator", { samples: true, botSamples: true, bot: () => true })
  const reviewing = await f.home.home(f.viewer(user, ["admin:access", "associations:promotions:review"]))
  // One group the bot did not post in, one in doubt.
  assert.equal(reviewing.counters.promotionsToCheck, 2)
  const approver = await f.home.home(f.viewer(user, OPERATOR))
  assert.equal(Object.hasOwn(approver.counters, "promotionsToCheck"), false)
})

void test("agent mode: a group in doubt still counts once its association is archived, not once deleted", async () => {
  const promotion = (associationId) => ({ associationId, status: "published", deliveries: [{ state: "unknown" }] })
  const registry = [
    { id: "archived", status: "archived", deletedAt: null },
    { id: "deleted", status: "archived", deletedAt: "2026-12-01T10:00:00.000Z" },
  ]
  const service = createHomeService(
    { list: async () => registry },
    {},
    { all: async () => registry.map((r) => promotion(r.id)) }
  )
  const { items, counters } = await service.home({ sub: "reviewer", operator: false, promotionReviewer: true })
  assert.deepEqual(items, [])
  assert.equal(counters.promotionsToCheck, 1)
})

void test("«Da valutare» leaves out what no one can decide yet, as the counters do", () => {
  const association = (id, fields = {}) => ({ id, status: "active", registered: true, ...fields })
  const request = (associationId, fields = {}) => ({ associationId, kind: "content", status: "submitted", ...fields })
  const associations = [
    association("active"),
    association("archived", { status: "archived" }),
    association("new", { registered: false }),
  ]
  const ready = (...requests) => readyRequests({ associations, requests }).length
  assert.equal(ready(request("active"), request("active", { kind: "access" })), 2)
  assert.equal(ready(request("archived"), request("archived", { kind: "access" })), 0)
  assert.equal(ready(request("new")), 0)
  assert.equal(ready(request("new", { kind: "registration" })), 1)
})

void test("agent mode: a suspended association keeps only what someone waits on; an archived one nothing", async () => {
  const { fixture, load } = home("responsible")
  const gamma = "a4b8c2d6-3e7f-4a1b-9c5d-8e2f6a4b0c11"
  const delta = "e8f2a6b0-7c1d-4e5f-9a9b-2c6d0e8f4a55"
  const epsilon = "0b4c8d2e-9f3a-4b7c-9d1e-4f8a2b0c6d77"
  const status = async (id, next) =>
    fixture.service.command(approver, {
      id,
      revision: (await fixture.service.get(approver, id)).revision,
      commandId: randomUUID(),
      action: "status",
      status: next,
      hide: false,
      reason: "Verifica",
    })
  const before = await load()
  assert.deepEqual(
    itemsFor(before.items, delta).map((i) => i.kind),
    ["profile.toSubmit"]
  )
  assert.deepEqual(
    itemsFor(before.items, epsilon).map((i) => i.kind),
    ["profile.unpublished"]
  )
  await status(gamma, "suspended")
  await status(delta, "suspended")
  await status(epsilon, "archived")
  const { items } = await load()
  // Nobody can confirm access there, and a suspended association can't be changed: no stale contact, no proposal to
  // integrate.
  assert.deepEqual(itemsFor(items, gamma), [])
  assert.deepEqual(itemsFor(items, delta), [])
  assert.deepEqual(itemsFor(items, epsilon), [])
})

void test("an event is not upcoming once its organizer is archived, which takes it off the website", async () => {
  const member = { sub: user.sub, name: user.name, role: "responsible", active: true }
  const record = (id, status, members) => ({
    id,
    status,
    members,
    registered: true,
    published: {},
    profile: { name: id, contacts: [] },
    contacts: [],
    requests: [],
  })
  const startsAt = new Date(Date.now() + 86_400_000).toISOString()
  const event = {
    id: randomUUID(),
    associationId: BETA,
    status: "approved",
    canEdit: false,
    organizerConsent: null,
    organizerNamed: true,
    coOrganizers: [],
    content: { startsAt },
    published: { content: { startsAt }, coOrganizers: [{ id: ALFA }] },
  }
  const kinds = async (status) => {
    const records = [record(ALFA, "active", [member]), record(BETA, status, [])]
    const service = createHomeService({ list: async () => records }, { forHome: async () => [event] })
    return (await service.home({ ...user, operator: false })).items.map((i) => i.kind)
  }
  assert.deepEqual(await kinds("active"), ["event.upcoming"])
  assert.deepEqual(await kinds("archived"), [])
})

void test("a representative never gets items about an association they don't deal with", async () => {
  const { items } = await home("responsible").load()
  assert.equal(
    items.some((i) => i.associationId === BETA),
    false
  )
})

void test("the event items port the former eventsNeedingAttention case by case", () => {
  const now = Date.parse("2026-12-16T12:00:00Z")
  const day = 86_400_000
  const at = (days) => new Date(now + days * day).toISOString()
  const event = (fields) => ({
    id: randomUUID(),
    associationId: ALFA,
    organizerConsent: null,
    coOrganizers: [],
    status: "draft",
    canEdit: true,
    published: null,
    content: { startsAt: at(10) },
    organizerNamed: true,
    ...fields,
  })
  const published = (days, coOrganizers = []) => ({ content: { startsAt: at(days) }, coOrganizers })
  const cases = [
    // An invitation to answer, as co-organizer or as the organizer of a Direttivo's event: whatever its status.
    [
      event({ associationId: BETA, status: "submitted", coOrganizers: [{ id: ALFA, canRespond: true }] }),
      ["event.toAnswer"],
    ],
    [event({ organizerConsent: { decision: null, canRespond: true }, status: "submitted" }), ["event.toAnswer"]],
    // Answered, or not for this account to answer: nothing.
    [event({ associationId: BETA, status: "submitted", coOrganizers: [{ id: ALFA, canRespond: false }] }), []],
    // Its own event sent back, or a draft, if the account can edit it.
    [event({ status: "changes_requested" }), ["event.changes"]],
    [event({ status: "draft" }), ["event.draft"]],
    [event({ status: "draft", canEdit: false }), []],
    [event({ status: "submitted" }), []],
    // Someone else's event, even editable, is not this association's to integrate.
    [event({ associationId: BETA, status: "changes_requested" }), []],
    // Published in the next 7 days, its own or co-organized; not later, not past, not cancelled.
    [event({ status: "approved", canEdit: false, published: published(3) }), ["event.upcoming"]],
    [event({ associationId: BETA, status: "approved", published: published(3, [{ id: ALFA }]) }), ["event.upcoming"]],
    [event({ status: "approved", published: published(8) }), []],
    [event({ status: "approved", published: published(-1) }), []],
    [event({ status: "cancelled", published: published(3) }), []],
    // A change in review keeps the approved version online: both.
    [event({ status: "changes_requested", published: published(2) }), ["event.changes", "event.upcoming"]],
  ]
  for (const [e, kinds] of cases)
    assert.deepEqual(
      eventItems([e], ALFA, now).map((i) => i.kind),
      kinds,
      JSON.stringify({ status: e.status, associationId: e.associationId })
    )
})

void test("agent mode: an operator gets the Direttivo's draft for an association, as its Eventi tab's «Da seguire»", async () => {
  const { load, fixture } = home("operator", OPERATOR)
  const operator = fixture.viewer(user, OPERATOR)
  // «Giornata delle associazioni»: the Direttivo's event for Alfa, sent to the associations, then withdrawn to change it.
  const id = "8a2e4c6d-0f1b-4d3e-a5c7-9e8f7a6b5c4d"
  const event = await fixture.events.get(operator, id)
  assert.equal(event.managedBy, "polinetwork")
  await fixture.events.command(operator, { id, revision: event.revision, action: "withdraw" })
  assert.equal((await fixture.events.get(operator, id)).canEdit, true)
  const { items } = await load()
  assert.deepEqual(
    items.map((i) => [i.kind, i.associationId, i.targetId]),
    [["event.draft", ALFA, id]]
  )
  assert.deepEqual([...eventActions(items, ALFA)], [[id, "Apri bozza"]])
})

void test("a row names what it is about where the page knows it: an event, a request, a contact", () => {
  const [a, b, c, d, e] = Array.from({ length: 5 }, () => randomUUID())
  const named = {
    events: [
      { id: a, content: { title: "Cena sociale" }, published: { content: { title: "Cena di Natale" } } },
      { id: b, content: { title: " " }, published: null },
    ],
    requests: [{ id: c, title: "Richiesta di accesso" }],
    promotions: [{ id: e, content: { title: "Aperitivo" } }],
    contacts: [{ id: d, label: "Tesoreria" }],
  }
  const title = (kind, targetId) => homeItemTitle(item({ kind, targetId }), named)
  assert.equal(title("event.draft", a), "Cena sociale")
  // The reminder names the event as the website does, not as a change in review would.
  assert.equal(title("event.upcoming", a), "Cena di Natale")
  assert.equal(title("event.upcoming", b), "Evento senza titolo")
  assert.equal(title("event.changes", randomUUID()), null)
  assert.equal(title("access.toConfirm", c), "Richiesta di accesso")
  assert.equal(title("promotion.draft", e), "Aperitivo")
  assert.equal(title("promotion.draft", a), null)
  assert.equal(title("contact.stale", d), "Tesoreria")
  assert.equal(title("contact.stale", null), null)
  // Two drafts of the same kind get different titles, so their rows no longer read the same.
  assert.notEqual(title("event.draft", a), title("event.draft", b))
})

void test("each kind words its date for what `at` is", () => {
  const now = Date.parse("2026-12-16T12:00:00Z")
  assert.equal(homeItemWhen(item({ kind: "event.draft", at: "2026-12-19T12:00:00Z" }), now), "inizia tra 3 giorni")
  assert.equal(
    homeItemWhen(item({ kind: "profile.changes", at: "2026-10-16T12:00:00Z" }), now),
    "proposta creata 2 mesi fa"
  )
  assert.equal(
    homeItemWhen(item({ kind: "request.changes", at: "2026-12-15T12:00:00Z" }), now),
    "richiesta inviata ieri"
  )
  assert.equal(
    homeItemWhen(item({ kind: "profile.draft", at: "2026-12-14T12:00:00Z" }), now),
    "bozza creata l’altro ieri"
  )
  assert.equal(
    homeItemWhen(item({ kind: "event.draft", at: "2026-12-13T12:00:00Z" }), now),
    "inizio previsto 3 giorni fa"
  )
  assert.equal(homeItemWhen(item({ kind: "contact.stale", at: null }), now), null)
  for (const kind of homeItemKinds) assert.ok(HOME_ITEMS[kind].date("ieri").includes("ieri"), kind)
})

void test("My area gets only the account's own associations, never the register", () => {
  const request = (fields) => ({
    status: "submitted",
    by: "other",
    targetSub: null,
    staffProposal: false,
    associationId: BETA,
    associationName: "Associazione Beta",
    ...fields,
  })
  const portal = {
    operator: true,
    associations: [
      { id: ALFA, name: "Associazione Alfa", role: "responsible", deletedAt: null, status: "active" },
      { id: BETA, name: "Associazione Beta", role: null, deletedAt: null, status: "active" },
      { id: "gone", name: "Eliminata", role: "responsible", deletedAt: "2026-01-01T00:00:00Z", status: "active" },
    ],
    requests: [request({ by: "other", explanation: "segreto" })],
  }
  assert.deepEqual(myPortal(portal, "me"), {
    operator: true,
    associations: [{ id: ALFA, name: "Associazione Alfa", role: "responsible" }],
  })
  const mine = (fields) => myPortal({ ...portal, requests: [request(fields)] }, "me").associations.map((a) => a.id)
  assert.deepEqual(mine({ by: "me" }), [ALFA, BETA])
  assert.deepEqual(mine({ by: "me", status: "approved" }), [ALFA])
  // An invitation an approver sent is not their request: only the invited account has it.
  assert.deepEqual(mine({ by: "me", staffProposal: true, targetSub: "someone" }), [ALFA])
  assert.deepEqual(mine({ by: "boss", staffProposal: true, targetSub: "me" }), [ALFA, BETA])
  // Nothing of the register's requests reaches the result.
  assert.doesNotMatch(JSON.stringify(myPortal(portal, "me")), /segreto|requests/)
})

void test("My area reads through the filtered server function, not the whole register", async () => {
  const { readFile } = await import("node:fs/promises")
  const functions = await readFile("src/features/association-portal/portal.functions.ts", "utf8")
  assert.match(
    functions,
    /getMyPortalAssociations = createServerFn\(\)\s*\.middleware\(\[associationSelfMiddleware\]\)/
  )
  const card = await readFile("src/features/association-portal/portal-home-ui.tsx", "utf8")
  assert.match(card, /getMyPortalAssociations\(\)/)
  assert.doesNotMatch(card, /\bgetPortal\(\)/)
})

void test("a counter tile and the tabs clear the search before opening another queue", async () => {
  const { readFile } = await import("node:fs/promises")
  const index = await readFile("src/features/association-portal/portal-index.tsx", "utf8")
  assert.match(index, /<HomePanel home=\{home\} onNavigate=\{resetSearch\} \/>/)
  assert.match(index, /onClick=\{resetSearch\}/)
  const ui = await readFile("src/features/association-portal/portal-home-ui.tsx", "utf8")
  assert.match(ui, /onClick=\{onNavigate\}/)
})

void test("agent mode: an applicant also integrates a proposal sent back, until the association is registered", async () => {
  const { fixture } = home("none")
  const zeta = "e1c5b7a2-9d3f-4c8e-b6a1-5f2d4e3c7b98"
  const at = new Date().toISOString()
  const request = (by, status) => ({ id: randomUUID(), kind: "content", status, by, createdAt: at })
  const kinds = async (records, as = user) =>
    (
      await createHomeService({ list: async () => records }, { forHome: async () => [], queue: async () => [] }).home({
        ...as,
        operator: false,
      })
    ).items.map((i) => i.kind)
  const record = (fields) => ({
    id: zeta,
    status: "pending",
    registered: false,
    published: null,
    profile: { name: "Zeta", contacts: [] },
    contacts: [],
    members: [],
    requests: [],
    ...fields,
  })
  assert.deepEqual(await kinds([record({ requests: [request(user.sub, "changes")] })]), ["profile.changes"])
  // Another applicant's proposal, or a registered association's (no member: not theirs), is not theirs to integrate.
  assert.deepEqual(await kinds([record({ requests: [request("other", "changes")] })]), [])
  assert.deepEqual(await kinds([record({ registered: true, requests: [request(user.sub, "changes")] })]), [])
  assert.ok(fixture)
})

void test("agent mode: the organizer that declined the Direttivo's event is not reminded of it", () => {
  const now = Date.parse("2026-12-16T12:00:00Z")
  const startsAt = new Date(now + 86_400_000).toISOString()
  const event = (organizerNamed) => ({
    id: randomUUID(),
    associationId: ALFA,
    managedBy: "polinetwork",
    organizerConsent: null,
    organizerNamed,
    coOrganizers: [],
    status: "approved",
    canEdit: false,
    content: { startsAt },
    published: { content: { startsAt }, coOrganizers: [] },
  })
  const kinds = (e, id = ALFA) => eventItems([e], id, now).map((i) => i.kind)
  assert.deepEqual(kinds(event(true)), ["event.upcoming"])
  assert.deepEqual(kinds(event(false)), [])
  // An answer to a later version doesn't change what the website says.
  const later = { ...event(true), organizerConsent: { decision: "declined", canRespond: false } }
  assert.deepEqual(kinds(later), ["event.upcoming"])
  // A co-organizer the website credits is reminded whatever the organizer answered.
  const co = { ...event(false), associationId: BETA }
  co.published.coOrganizers = [{ id: ALFA }]
  assert.deepEqual(kinds(co), ["event.upcoming"])
})

void test("agent mode: the organizer of a Direttivo's event declines a later version, not the one online", async () => {
  const { fixture } = home("operator", OPERATOR)
  const operator = fixture.viewer(user, OPERATOR)
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const id = randomUUID()
  const day = 86_400_000
  const content = {
    title: "Serata informativa",
    descriptionIt: "Descrizione",
    descriptionEn: "Description",
    startsAt: new Date(Date.now() + day).toISOString(),
    endsAt: new Date(Date.now() + day + 3_600_000).toISOString(),
    online: false,
    venue: "Aula",
    link: "",
    poster: null,
    coOrganizerIds: [],
  }
  const run = async (command, viewer = operator) =>
    fixture.events.command(viewer, { ...command, id, revision: (await fixture.events.get(viewer, id)).revision })
  const answer = (accept) => run({ action: "respondCollaboration", associationId: ALFA, accept }, responsible)
  await fixture.events.createAsPoliNetwork(operator, { id, associationId: ALFA, content })
  await run({ action: "submit" })
  await answer(true)
  // A new co-organizer to ask, then everyone again.
  await run({ action: "save", content: { ...content, title: "Serata spostata", coOrganizerIds: [BETA] } })
  await run({ action: "withdraw" })
  await run({ action: "submit" })
  await answer(false)
  const event = (await fixture.events.forHome(responsible, ALFA)).find((e) => e.id === id)
  assert.equal(event.organizerConsent.decision, "declined")
  assert.equal(event.published.content.title, "Serata informativa")
  assert.deepEqual(
    eventItems([event], ALFA).map((i) => i.kind),
    ["event.upcoming"]
  )
})

void test("agent mode: an accepted invitation sent back for changes, for whoever can answer", async () => {
  const invitee = { sub: "invitee", name: "Invitee", email: "invitee@example.org" }
  const q = {
    id: randomUUID(),
    kind: "membership",
    membershipSource: "invite",
    accepted: true,
    status: "changes",
    by: user.sub,
    targetSub: invitee.sub,
    createdAt: new Date().toISOString(),
  }
  const seen = async (viewer, { status = "active", request = {} } = {}) => {
    const record = {
      id: ALFA,
      status,
      registered: true,
      published: {},
      profile: { name: "Alfa", contacts: [] },
      contacts: [],
      members: ["responsible", "collaborator"].map((role) => ({
        sub: role === "responsible" ? user.sub : role,
        name: role,
        role,
        active: true,
      })),
      requests: [{ ...q, ...request }],
    }
    const service = createHomeService(
      { list: async () => [record] },
      { forHome: async () => [], queue: async () => [] }
    )
    return (await service.home({ ...viewer, operator: false })).items.map((i) => [i.kind, i.targetId])
  }
  assert.deepEqual(await seen(user), [["request.changes", q.id]])
  assert.deepEqual(await seen(invitee), [["request.changes", q.id]])
  assert.deepEqual(await seen({ ...user, sub: "collaborator" }), [])
  // A role change is answered by whoever proposed it, not by its subject.
  const role = { membershipSource: "member" }
  assert.deepEqual(await seen(user, { request: role }), [["request.changes", q.id]])
  assert.deepEqual(await seen(invitee, { request: role }), [])
  for (const viewer of [user, invitee]) assert.deepEqual(await seen(viewer, { status: "suspended" }), [])
})

void test("agent mode: a suspended association gives no stale contact, proposal to integrate or access request back", async () => {
  const member = { sub: user.sub, name: user.name, role: "responsible", active: true }
  const at = new Date().toISOString()
  const access = { id: randomUUID(), kind: "access", status: "changes", by: user.sub, createdAt: at }
  const registration = { id: randomUUID(), kind: "registration", status: "changes", by: user.sub, createdAt: at }
  const proposal = {
    id: randomUUID(),
    kind: "content",
    status: "changes",
    by: "other",
    createdAt: at,
    profile: { contacts: [] },
  }
  const stale = { id: randomUUID(), linkedSub: "gone", visibility: "polinetwork" }
  const kinds = async (status) => {
    const records = [
      {
        id: ALFA,
        status,
        registered: true,
        published: {},
        profile: { name: "Alfa", contacts: [] },
        contacts: [stale],
        members: [member],
        requests: [access, registration, proposal],
      },
    ]
    const service = createHomeService({ list: async () => records }, { forHome: async () => [], queue: async () => [] })
    return (await service.home({ ...user, operator: false })).items.map((i) => i.kind).sort()
  }
  assert.deepEqual(await kinds("active"), ["contact.stale", "profile.changes", "request.changes", "request.changes"])
  // Registration integrations stay: it is the account's own, still waiting on it.
  assert.deepEqual(await kinds("suspended"), ["request.changes"])
})
