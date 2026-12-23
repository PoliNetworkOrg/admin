import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import { PORTAL_COMMAND_FALLBACK, portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import { eventDetail, eventLabel } from "../src/features/association-portal/portal-events.ts"
import {
  blocksHandover,
  closedByLeaving,
  earlierCopy,
  earlierCopyUntil,
  handoverContactIds,
  handoverHistoryText,
  handoverProgress,
  handoverView,
  isPersonalContact,
  openItemLinks,
  outgoingName,
  personalContactRows,
  successorStatus,
} from "../src/features/association-portal/portal-handover.ts"
import { COUNTER_TILES, HOME_ITEMS } from "../src/features/association-portal/portal-home.ts"
import {
  commandSchema,
  dashboardSchema,
  detailSchema,
  handoverChecklistSchema,
  isApplicantAction,
  isOperatorAction,
  isReviewAction,
} from "../src/features/association-portal/portal.contract.ts"
import { ownUpcoming } from "../src/features/association-portal/portal.fake-events.server.ts"
import {
  completeRefusal,
  contactsRefusal,
  handoverEnded,
  pendingSuccessors,
  personalContacts,
} from "../src/features/association-portal/portal.fake-handover.server.ts"
import { createPortalFixture } from "../src/features/association-portal/portal.fake.server.ts"
import { eventActionLabel } from "../src/features/audit-log/audit-labels.ts"

const ALFA = "ad324998-e174-40f9-bf42-a8edb86a5b31"
const BETA = "911846f9-c589-4b6c-9892-ffdeaafcfc7f"
const DELTA = "e8f2a6b0-7c1d-4e5f-9a9b-2c6d0e8f4a55"
const ETA = "f4a6c8e0-2b3d-4f5a-8c7e-9d1b3a5c7e62"
const TREASURY = "e2a8c4f6-1b3d-4e5f-8a7b-9c0d1e2f3a46"
const user = { sub: "local-responsible", name: "Giorgia Neri", email: "giorgia@example.org" }
const approver = { sub: "local-operator", name: "Operator", operator: true }
const sara = { sub: "sample-collaborator", name: "Sara Conti", operator: false }
const refusal = (promise) =>
  promise.then(
    () => null,
    (error) => error.message
  )

/** Agent mode's register as the responsible of Alfa, with the handover samples, and helpers to act as anyone. */
function register(scenario = "responsible", options = {}) {
  const fixture = createPortalFixture(user, scenario, { samples: true, handoverSamples: true, ...options })
  const me = fixture.viewer(user, scenario === "operator" ? ["admin:access", "associations:review"] : [])
  const { service } = fixture
  const load = (as = me, id = ALFA) => service.get(as, id)
  const send = async (command, as = me, id = ALFA) =>
    service.command(as, { id, revision: (await load(as, id)).revision, commandId: randomUUID(), ...command })
  return { fixture, me, service, load, send }
}

void test("the handover's commands: applicant actions, and the Direttivo closes one through the review function", () => {
  for (const action of ["handoverStart", "handoverConfirm", "handoverComplete", "handoverCancel"]) {
    assert.equal(isApplicantAction(action), true, action)
    assert.equal(isOperatorAction(action), false, action)
  }
  assert.equal(isReviewAction("handoverCancel"), true)
  assert.equal(isReviewAction("handoverStart"), false)
  assert.equal(isReviewAction("review"), true)
  const base = { id: randomUUID(), revision: 1, commandId: randomUUID() }
  const confirm = commandSchema.parse({ ...base, action: "handoverConfirm", step: "openItems" })
  assert.deepEqual(confirm.contactIds, [])
  assert.equal(commandSchema.safeParse({ ...base, action: "handoverConfirm", step: "other" }).success, false)
  assert.equal(commandSchema.parse({ ...base, action: "handoverCancel" }).reason, "")
  assert.equal(commandSchema.safeParse({ ...base, action: "handoverComplete" }).success, false)
})

void test("a backend that predates handovers still parses: none in progress, no checklist, no badge", () => {
  const detail = detailSchema.shape
  assert.equal(detail.handover.parse(undefined), null)
  assert.equal(detail.handoverChecklist.parse(undefined), null)
  const row = dashboardSchema.shape.associations.element.parse({
    id: ALFA,
    name: "Alfa",
    status: "active",
    registered: true,
    published: true,
    role: null,
    pending: 0,
    unrepresented: false,
  })
  assert.equal(row.handoverOngoing, false)
  // The checklist's personal contacts are read from their IDs, or from the contacts sent whole.
  const checklist = handoverChecklistSchema.parse({ successorReady: false, personalContacts: [TREASURY, { id: ALFA }] })
  assert.deepEqual(checklist.personalContacts, [TREASURY, ALFA])
  assert.deepEqual(checklist.openItems, { profileRequests: [], events: [], promotions: [] })
})

void test("who sees what on Referenti: collaborators never the controls", () => {
  const base = { registered: true, status: "active", deletedAt: null, operator: false, handover: null }
  const handover = {
    id: randomUUID(),
    outgoingSub: "a",
    startedAt: "",
    contactsConfirmedAt: null,
    openItemsReviewedAt: null,
  }
  assert.equal(handoverView({ ...base, role: "responsible" }, "a"), "start")
  assert.equal(handoverView({ ...base, role: "responsible", status: "suspended" }, "a"), null)
  assert.equal(handoverView({ ...base, role: "collaborator" }, "a"), null)
  assert.equal(handoverView({ ...base, role: "responsible", handover }, "a"), "outgoing")
  assert.equal(handoverView({ ...base, role: "responsible", handover }, "b"), "responsible")
  assert.equal(handoverView({ ...base, role: "collaborator", handover }, "b"), null)
  assert.equal(handoverView({ ...base, role: null, operator: true, handover }, "op"), "operator")
  assert.equal(handoverView({ ...base, role: null, operator: true }, "op"), null)
  assert.equal(handoverView({ ...base, role: "responsible", handover, deletedAt: "2026-01-01" }, "a"), null)
  assert.equal(outgoingName({ members: [{ sub: "a", name: "Anna" }], handover }), "Anna")
  assert.equal(outgoingName({ members: [], handover }), "Un responsabile")
})

void test("the steps' state, the personal contacts and the open work's links come from the checklist", () => {
  const handover = { contactsConfirmedAt: "2026-12-01", openItemsReviewedAt: null }
  assert.deepEqual(handoverProgress({ handover, handoverChecklist: { successorReady: true } }), {
    successor: true,
    contacts: true,
    openItems: false,
    complete: false,
  })
  const rows = [
    { id: "1", label: "A", stale: false },
    { id: "2", label: "B", stale: true },
  ]
  // Every contact the checklist names is shown, so that the confirmation can send exactly the backend's list: one only
  // the published profile carries, read-only, and one the page can't show at all, as a placeholder.
  const checklist = { personalContacts: ["2", "missing", "web", "1"] }
  const published = [{ id: "web", label: "Sul sito", linkedSub: "gone", visibility: "public" }]
  const personal = personalContactRows(rows, checklist, published)
  assert.deepEqual(
    personal.map((p) => [p.id, p.source, p.contact?.label, p.contact?.stale]),
    [
      ["2", "listed", "B", true],
      ["missing", "unknown", undefined, undefined],
      ["web", "published", "Sul sito", false],
      ["1", "listed", "A", false],
    ]
  )
  assert.deepEqual(handoverContactIds(checklist), ["2", "missing", "web", "1"])
  assert.deepEqual(handoverContactIds(null), [])
  const links = openItemLinks(ALFA, {
    openItems: {
      profileRequests: [{ id: "p", title: "", status: "draft" }],
      events: [{ id: "e", title: "Cena", status: "changes_requested" }],
      promotions: [{ id: "m", title: "", status: "scheduled" }],
    },
  })
  assert.deepEqual(
    links.map((l) => [l.label, l.status, l.to]),
    [
      ["Proposta di scheda pubblica", "Bozza", "/dashboard/associations/$id"],
      ["Evento: Cena", "Modifiche richieste", "/dashboard/associations/events/$eventId"],
      ["Promozione: senza titolo", "Programmata", "/dashboard/associations/promotions/$promotionId"],
    ]
  )
  assert.deepEqual(links[0].search, { tab: "profile", request: "p" })
  assert.equal(successorStatus({ kind: "invitation", status: "submitted", accepted: false }), "Invito da accettare")
  assert.equal(successorStatus({ kind: "invitation", status: "submitted", accepted: true }), "In attesa di PoliNetwork")
  assert.equal(successorStatus({ kind: "role", status: "changes", accepted: true }), "Integrazioni richieste")
})

void test("a personal contact's row says where its earlier version still shows, and only its current copy can block", () => {
  const contact = (fields) => ({
    id: "1",
    function: "presidency",
    label: "Presidenza",
    email: "p@example.org",
    name: "",
    phone: "",
    visibility: "public",
    linkedSub: null,
    stale: false,
    ...fields,
  })
  const row = (fields, online = null, approved = true) => ({
    id: "1",
    source: "listed",
    contact: contact(fields),
    online,
    approved,
  })
  const old = contact({ name: "Anna", phone: "+39 02 1234" })
  assert.equal(earlierCopy(row({ name: "Anna", phone: "+39 02 1234" }, old), "a"), null)
  assert.equal(earlierCopy(row({ name: "Luca" }, old), "a"), "changed")
  // Name and phone cleared: listed only for the website's copy.
  assert.equal(earlierCopy(row({}, old), "a"), "changed")
  assert.equal(earlierCopy(row({ name: "Anna", visibility: "polinetwork" }, old), "a"), "removed")
  assert.equal(earlierCopy({ id: "1", source: "published", contact: old }, "a"), "removed")
  assert.equal(earlierCopy(row({ linkedSub: "b" }, contact({ linkedSub: "a" })), "a"), "link")
  assert.equal(earlierCopy(row({ name: "Anna" }), "a"), null)
  // Only in the proposal: new, or renamed while it was made public, with the old copy still in the portal.
  assert.equal(earlierCopy(row({ name: "Luca" }, null, false), "a"), "proposed")
  assert.equal(earlierCopy(row({ name: "Luca", visibility: "polinetwork" }, null, false), "a"), null)
  // Impersonal, and not on the website: those who saw it before it was made public still do.
  assert.equal(earlierCopy(row({}), "a"), "portal")
  assert.equal(earlierCopy({ id: "1", source: "unknown" }, "a"), null)

  assert.equal(blocksHandover(row({ name: "Anna", stale: true }), "a"), true)
  assert.equal(blocksHandover(row({ linkedSub: "gone", stale: true }, old), "a"), false)
  assert.equal(blocksHandover({ id: "1", source: "unknown" }, "a"), false)

  assert.match(earlierCopyUntil(undefined), /nuova proposta/)
  assert.match(earlierCopyUntil({ status: "submitted" }), /in revisione/)
  for (const status of ["draft", "changes"]) assert.match(earlierCopyUntil({ status }), /ancora da inviare/)
})

void test("leaving names the invitations and role changes it closes, not the access requests or the Direttivo's", () => {
  const q = (fields) => ({
    id: "q",
    kind: "membership",
    by: "a",
    targetSub: null,
    targetName: null,
    targetEmail: "",
    email: "",
    status: "submitted",
    remove: false,
    staffProposal: false,
    ...fields,
  })
  const closing = closedByLeaving(
    [
      q({ id: "invite", membershipSource: "invite", email: "luca@example.org", accepted: true }),
      q({ id: "role", targetSub: "s", targetName: "Sara", status: "changes" }),
      q({ id: "removal", targetSub: "s", targetName: "Sara", remove: true }),
      q({ id: "staff", staffProposal: true }),
      q({ id: "access", kind: "access" }),
      q({ id: "other", by: "b" }),
      q({ id: "done", status: "approved" }),
      q({ id: "waiting", membershipSource: "invite", role: "responsible", email: "eva@example.org" }),
      q({ id: "expired", membershipSource: "invite", role: "responsible", email: "ugo@example.org" }),
      q({ id: "collaborator", membershipSource: "invite", role: "collaborator", email: "ida@example.org" }),
    ],
    "a",
    { pendingSuccessors: [{ requestId: "waiting" }] }
  )
  assert.deepEqual(closing, [
    { id: "invite", mayHaveExpired: false, what: "Invito", name: "luca@example.org" },
    { id: "role", mayHaveExpired: false, what: "Cambio di ruolo", name: "Sara" },
    { id: "removal", mayHaveExpired: false, what: "Rimozione", name: "Sara" },
    { id: "waiting", mayHaveExpired: false, what: "Invito", name: "eva@example.org" },
    { id: "collaborator", mayHaveExpired: true, what: "Invito", name: "ida@example.org" },
  ])
})

void test("the fake's rules: personal contacts, pending successors, refusals and automatic closure", () => {
  const contact = (fields) => ({ id: randomUUID(), name: "", phone: "", linkedSub: null, ...fields })
  assert.equal(isPersonalContact(contact({ linkedSub: "a" }), "a"), true)
  assert.equal(isPersonalContact(contact({ name: "Anna" }), "a"), true)
  assert.equal(isPersonalContact(contact({ phone: "+39 02 1234" }), "a"), true)
  assert.equal(isPersonalContact(contact({ linkedSub: "b" }), "a"), false)
  const shown = contact({ name: "Anna" })
  assert.equal(contactsRefusal([shown], false, [shown.id.toUpperCase()]), null)
  assert.match(contactsRefusal([shown], true, [shown.id]), /stale/)
  assert.match(contactsRefusal([shown], false, []), /changed/)
  // A copy only the website shows is reviewed too, each contact once.
  const web = contact({ name: "Luca" })
  assert.deepEqual(
    personalContacts({ listed: [{ ...web, name: "" }, shown], kept: [], published: [web, shown] }, "a").map(
      (c) => c.id
    ),
    [shown.id, web.id]
  )
  // So is the one other associations keep seeing until the proposal that made it public, and impersonal, is approved.
  assert.deepEqual(
    personalContacts({ listed: [{ ...web, name: "" }], kept: [web], published: [] }, "a").map((c) => c.id),
    [web.id]
  )
  const event = (startsAt, extra = {}) => ({ associationId: "x", managedBy: null, content: { startsAt }, ...extra })
  const [soon, past] = [1, -3].map((days) => new Date(Date.now() + days * 86_400_000).toISOString())
  const own = [event(soon), event(null)]
  const others = [event(past), event(soon, { managedBy: "polinetwork" }), event(soon, { associationId: "y" })]
  assert.deepEqual(ownUpcoming([...own, ...others], "x"), own)
  const members = [{ sub: "a", name: "A", role: "responsible", active: true }]
  const h = { outgoingSub: "a", contactsConfirmedAt: "x", openItemsReviewedAt: "x" }
  assert.match(completeRefusal(h, members, false), /new responsible/)
  const two = [...members, { sub: "b", name: "B", role: "responsible", active: true }]
  assert.match(completeRefusal({ ...h, openItemsReviewedAt: null }, two, false), /both steps/)
  assert.equal(completeRefusal(h, two, false), null)
  assert.match(completeRefusal(h, two, true), /stale/)
  assert.equal(handoverEnded({ status: "active", members }, h), false)
  assert.equal(handoverEnded({ status: "archived", members }, h), true)
  assert.equal(handoverEnded({ status: "active", deletedAt: "x", members }, h), true)
  assert.equal(handoverEnded({ status: "active", members: [{ ...members[0], role: "collaborator" }] }, h), true)
  const request = (fields) => ({
    id: randomUUID(),
    kind: "membership",
    status: "submitted",
    role: "responsible",
    remove: false,
    targetSub: null,
    targetName: null,
    email: "",
    byName: "A",
    accepted: false,
    ...fields,
  })
  assert.deepEqual(
    pendingSuccessors(
      [
        request({ membershipSource: "invite", email: "luca@example.org" }),
        request({ targetSub: "s", targetName: "Sara", accepted: true }),
        request({ kind: "access", targetName: "Elena" }),
        request({ role: "collaborator" }),
        request({ remove: true }),
        request({ status: "approved" }),
      ],
      "a"
    ).map((p) => [p.kind, p.name]),
    [
      ["invitation", "luca@example.org"],
      ["role", "Sara"],
      ["access", "Elena"],
    ]
  )
})

void test("end to end: start, a successor, the contacts after fixing a stale one, the open work, then complete", async () => {
  const { load, send } = register()
  // Starting needs an active responsible, once: a collaborator can't, nor can a second start.
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverStart" }, sara)), ""),
    "Solo un responsabile attivo può avviare il passaggio di consegne."
  )
  await send({ action: "handoverStart" })
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverStart" })), ""),
    "C’è già un passaggio di consegne in corso. Ricarica la pagina."
  )
  let detail = await load()
  assert.equal(detail.handover.outgoingSub, user.sub)
  assert.equal(detail.handoverChecklist.successorReady, false)
  // Alfa's open work: its events not over and its promotion requests not published.
  const open = detail.handoverChecklist.openItems
  assert.ok(
    open.events.length > 0 && open.events.every((e) => ["draft", "submitted", "changes_requested"].includes(e.status))
  )
  assert.ok(open.promotions.some((p) => p.status === "draft") && !open.promotions.some((p) => p.status === "published"))
  // The collaborator reads the handover but no checklist, and can't move it.
  const asSara = await load(sara)
  assert.equal(asSara.handover.id, detail.handover.id)
  assert.equal(asSara.handoverChecklist, null)
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverConfirm", step: "openItems" }, sara)), ""),
    "Solo il responsabile che ha avviato il passaggio di consegne può portarlo avanti."
  )
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverCancel" }, sara)), ""),
    "Solo il responsabile che ha avviato il passaggio di consegne può portarlo avanti."
  )

  // Complete is refused without a successor.
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverComplete", leave: false })), ""),
    "Per completare il passaggio serve un altro responsabile attivo, approvato da PoliNetwork."
  )
  // 1. An invitation for a responsible, and Sara proposed as responsible: both wait, the Direttivo approves Sara.
  await send({ action: "invite", email: "luca@example.org", role: "responsible", explanation: "Nuovo responsabile" })
  await send({ action: "membership", sub: sara.sub, role: "responsible", remove: false, explanation: "Mi succede" })
  detail = await load()
  assert.deepEqual(
    detail.handoverChecklist.pendingSuccessors.map((p) => [p.kind, p.name]),
    [
      ["invitation", "luca@example.org"],
      ["role", "Sara Conti"],
    ]
  )
  const proposal = detail.handoverChecklist.pendingSuccessors.find((p) => p.kind === "role")
  await send({ action: "review", requestId: proposal.requestId, decision: "approve", reason: "Ok" }, approver)
  detail = await load()
  assert.equal(detail.handoverChecklist.successorReady, true)
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverComplete", leave: false })), ""),
    "Prima di completare conferma i contatti personali e i lavori aperti."
  )

  // 2. The treasury contact is linked to a former collaborator: refused until it's fixed.
  const personal = detail.handoverChecklist.personalContacts
  assert.ok(personal.includes(TREASURY))
  assert.equal(detail.contacts.find((c) => c.id === TREASURY).stale, true)
  assert.equal(
    portalSubmissionError(
      await refusal(send({ action: "handoverConfirm", step: "contacts", contactIds: personal })),
      ""
    ),
    "Alcuni contatti sono collegati a chi non è più referente: aggiornali o rimuovili, poi conferma."
  )
  const contacts = detail.contacts.map(({ stale: _stale, ...c }) =>
    c.id === TREASURY ? { ...c, linkedSub: sara.sub, name: "Sara Conti" } : c
  )
  await send({ action: "contacts", contacts })
  detail = await load()
  assert.equal(detail.contacts.find((c) => c.id === TREASURY).stale, false)
  // A list that isn't the current one is refused: the page reloads and shows it again.
  assert.equal(
    portalSubmissionError(
      await refusal(send({ action: "handoverConfirm", step: "contacts", contactIds: personal.slice(1) })),
      ""
    ),
    "Nel frattempo i contatti sono cambiati: ricontrollali e conferma di nuovo."
  )
  await send({ action: "handoverConfirm", step: "contacts", contactIds: detail.handoverChecklist.personalContacts })
  // 3. The open work, always allowed.
  await send({ action: "handoverConfirm", step: "openItems" })
  detail = await load()
  assert.ok(detail.handover.contactsConfirmedAt && detail.handover.openItemsReviewedAt)
  assert.equal(handoverProgress(detail).complete, true)

  // Completing and staying: nothing else changes, and another can start.
  await send({ action: "handoverComplete", leave: false })
  detail = await load()
  assert.equal(detail.handover, null)
  assert.equal(detail.role, "responsible")
  const history = detail.events
    .filter((e) => e.action.startsWith("handover."))
    .map((e) => eventDetail(e.action, e.detail))
  assert.deepEqual(history, [
    "",
    "Contatti personali controllati",
    "Lavori aperti controllati",
    "Il responsabile uscente resta referente",
  ])
  // No personal data in the history: never a contact's name or a phone number.
  for (const e of detail.events.filter((e) => e.action.startsWith("handover.")))
    assert.doesNotMatch(e.detail, /Sara|Andrea|\+39/)

  // Completing and leaving: exactly `leave`, so the account no longer represents Alfa.
  await send({ action: "handoverStart" })
  await send({
    action: "handoverConfirm",
    step: "contacts",
    contactIds: (await load()).handoverChecklist.personalContacts,
  })
  await send({ action: "handoverConfirm", step: "openItems" })
  // A pending request of theirs closes with them.
  await send({ action: "invite", email: "nuovo@example.org", role: "collaborator", explanation: "Nuovo collaboratore" })
  await send({ action: "handoverComplete", leave: true })
  detail = await load(approver)
  assert.equal(detail.handover, null)
  assert.equal(detail.members.find((m) => m.sub === user.sub).active, false)
  assert.ok(detail.events.some((e) => e.action === "Representative left"))
  assert.ok(
    detail.requests.filter((q) => q.by === user.sub && q.kind === "membership").every((q) => q.status !== "submitted")
  )
})

void test("starting needs an active association, and leaving, a revocation or archiving close the handover by itself", async () => {
  const { send, load } = register()
  await send({ action: "status", status: "suspended", hide: false, reason: "Verifica" }, approver)
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverStart" })), ""),
    "Il passaggio di consegne si avvia solo con l’associazione attiva: la gestione è sospesa."
  )
  await send({ action: "status", status: "active", hide: false, reason: "Ok" }, approver)
  await send({ action: "handoverStart" })
  await send({ action: "revoke", sub: user.sub, reason: "Fine mandato" }, approver)
  let detail = await load(approver)
  assert.equal(detail.handover, null)
  const closed = detail.events.at(-1)
  assert.equal(closed.action, "handover.cancelled")
  assert.match(eventDetail(closed.action, closed.detail), /automaticamente/)

  // Delta (with the "Da fare" samples): archiving closes it too.
  const withHome = register("responsible", { homeSamples: true })
  await withHome.send({ action: "handoverStart" }, withHome.me, DELTA)
  assert.ok((await withHome.load(withHome.me, DELTA)).handover)
  await withHome.send({ action: "status", status: "archived", hide: true, reason: "Chiusa" }, approver, DELTA)
  assert.equal((await withHome.load(approver, DELTA)).handover, null)

  // Merged away: Alfa's handover closes with it.
  const merged = register()
  await merged.send({ action: "handoverStart" })
  await merged.send({ action: "merge", destinationId: BETA, reason: "Doppione" }, approver)
  assert.equal((await merged.load(approver)).handover, null)
  // Leaving on one's own closes it too.
  const left = register("responsible", { homeSamples: true })
  await left.send({ action: "handoverStart" }, left.me, DELTA)
  await left.send({ action: "leave", reason: "Fine mandato" }, left.me, DELTA)
  assert.equal((await left.load(approver, DELTA)).handover, null)
})

void test("Delta's second responsible lets the handover complete in agent mode", async () => {
  const { send, load, me } = register("responsible", { homeSamples: true })
  await send({ action: "handoverStart" }, me, DELTA)
  const detail = await load(me, DELTA)
  assert.equal(detail.handoverChecklist.successorReady, true)
  await send(
    { action: "handoverConfirm", step: "contacts", contactIds: detail.handoverChecklist.personalContacts },
    me,
    DELTA
  )
  await send({ action: "handoverConfirm", step: "openItems" }, me, DELTA)
  await send({ action: "handoverComplete", leave: true }, me, DELTA)
  const after = await load(approver, DELTA)
  assert.equal(after.members.find((m) => m.sub === user.sub).active, false)
  assert.equal(after.unrepresented, false)
})

void test("the Direttivo sees Beta's handover, closes it with a reason, and the counter and badge follow", async () => {
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true, handoverSamples: true })
  const viewer = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const beta = () => fixture.service.get(viewer, BETA)
  const row = async () => (await fixture.service.list(viewer)).associations.find((a) => a.id === BETA)
  assert.equal((await row()).handoverOngoing, true)
  assert.equal((await fixture.home.home(viewer)).counters.handovers, 1)
  assert.equal((await beta()).handover.outgoingSub, "sample-beta")
  assert.equal((await beta()).handoverChecklist, null)
  // Without a reason, refused.
  const close = async (reason) =>
    fixture.service.command(viewer, {
      id: BETA,
      revision: (await beta()).revision,
      commandId: randomUUID(),
      action: "handoverCancel",
      reason,
    })
  assert.equal(portalSubmissionError(await refusal(close("")), ""), "Indica perché chiudi il passaggio di consegne.")
  await close("Fermo da settimane")
  assert.equal((await beta()).handover, null)
  assert.equal((await row()).handoverOngoing, false)
  assert.equal((await fixture.home.home(viewer)).counters.handovers, 0)
  const last = (await beta()).events.at(-1)
  assert.equal(eventLabel(last.action), "Passaggio di consegne chiuso")
  assert.equal(eventDetail(last.action, last.detail), "Chiuso da PoliNetwork: Fermo da settimane")
  // A representative never reads the registry's flag.
  const plain = createPortalFixture(user, "responsible", { samples: true, handoverSamples: true })
  const rows = (await plain.service.list(plain.viewer(user, []))).associations
  assert.ok(rows.every((a) => a.handoverOngoing === false))
})

void test("a suspended association's handover still moves: the steps and Complete check no status, as leave", async () => {
  const { send, load, me } = register("responsible", { homeSamples: true })
  await send({ action: "handoverStart" }, me, DELTA)
  await send({ action: "status", status: "suspended", hide: false, reason: "Verifica" }, approver, DELTA)
  await send({ action: "handoverConfirm", step: "openItems" }, me, DELTA)
  await send(
    {
      action: "handoverConfirm",
      step: "contacts",
      contactIds: handoverContactIds((await load(me, DELTA)).handoverChecklist),
    },
    me,
    DELTA
  )
  await send({ action: "handoverComplete", leave: true }, me, DELTA)
  const after = await load(approver, DELTA)
  assert.equal(after.handover, null)
  assert.equal(after.members.find((m) => m.sub === user.sub).active, false)
})

void test("as operator, Eta runs the whole handover in one preview, and its outgoing responsible cancels without a reason", async () => {
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true, handoverSamples: true })
  const viewer = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const load = () => fixture.service.get(viewer, ETA)
  const send = async (command) =>
    fixture.service.command(viewer, { id: ETA, revision: (await load()).revision, commandId: randomUUID(), ...command })
  let detail = await load()
  assert.equal(detail.role, "responsible")
  assert.equal(handoverView(detail, operatorUser.sub), "start")

  // An operator who is the outgoing responsible cancels their own handover as its responsible: no reason, not "by
  // PoliNetwork".
  await send({ action: "handoverStart" })
  assert.equal(handoverView(await load(), operatorUser.sub), "outgoing")
  await send({ action: "handoverCancel", reason: "" })
  detail = await load()
  assert.equal(detail.handover, null)
  assert.equal(eventDetail("handover.cancelled", detail.events.at(-1).detail), "Annullato dal responsabile uscente")

  // Start, invite a successor, approve the accepted invitation as operator, fix the stale contact, confirm, complete.
  await send({ action: "handoverStart" })
  await send({ action: "invite", email: "nuova@example.org", role: "responsible", explanation: "Mi succede" })
  detail = await load()
  assert.equal(detail.handoverChecklist.successorReady, false)
  assert.deepEqual(
    detail.handoverChecklist.pendingSuccessors.map((p) => [p.kind, p.name, p.accepted]),
    [
      ["invitation", "Luca Ferri", true],
      ["invitation", "nuova@example.org", false],
    ]
  )
  const accepted = detail.handoverChecklist.pendingSuccessors[0]
  await send({ action: "review", requestId: accepted.requestId, decision: "approve", reason: "Ok" })
  detail = await load()
  assert.equal(detail.handoverChecklist.successorReady, true)
  const ids = handoverContactIds(detail.handoverChecklist)
  assert.equal(
    portalSubmissionError(await refusal(send({ action: "handoverConfirm", step: "contacts", contactIds: ids })), ""),
    "Alcuni contatti sono collegati a chi non è più referente: aggiornali o rimuovili, poi conferma."
  )
  await send({
    action: "contacts",
    contacts: detail.contacts.filter((c) => !c.stale).map(({ stale: _stale, ...c }) => c),
  })
  await send({
    action: "handoverConfirm",
    step: "contacts",
    contactIds: handoverContactIds((await load()).handoverChecklist),
  })
  await send({ action: "handoverConfirm", step: "openItems" })
  await send({ action: "handoverComplete", leave: false })
  assert.equal((await load()).role, "responsible")
  await send({ action: "handoverStart" })
  await send({
    action: "handoverConfirm",
    step: "contacts",
    contactIds: handoverContactIds((await load()).handoverChecklist),
  })
  await send({ action: "handoverConfirm", step: "openItems" })
  await send({ action: "handoverComplete", leave: true })
  detail = await load()
  assert.equal(detail.role, null)
  assert.equal(detail.members.find((m) => m.sub === "sample-eta-successor").role, "responsible")
})

void test("Home: the outgoing responsible's item opens Referenti; the counter opens the registry's handovers", async () => {
  const { send, fixture, me } = register()
  await send({ action: "handoverStart" })
  const items = (await fixture.home.home(me)).items.filter((i) => i.kind === "handover.ongoing")
  assert.equal(items.length, 1)
  assert.equal(items[0].urgency, "todo")
  assert.deepEqual(HOME_ITEMS["handover.ongoing"].destination(items[0]).search, { tab: "members" })
  // Only the outgoing responsible gets it.
  assert.equal((await fixture.home.home({ ...sara })).items.filter((i) => i.kind === "handover.ongoing").length, 0)
  assert.deepEqual(COUNTER_TILES.find((t) => t.key === "handovers").link, {
    to: "/dashboard/associations",
    search: { view: "registry", handover: true },
  })
})

void test("every refusal the handover adds is translated, and every command has an audit name", () => {
  for (const message of [
    "Only an active responsible can start a handover",
    "Reactivate the association before starting a handover",
    "A handover is already in progress",
    "No handover is in progress",
    "Only the outgoing responsible can continue the handover",
    "Update the stale contacts before confirming the handover",
    "The contacts changed. Review them again before confirming.",
    "Get a new responsible approved before completing the handover",
    "Confirm both steps before completing the handover",
    "Give a reason for closing the handover",
  ])
    assert.notEqual(portalSubmissionError(message, PORTAL_COMMAND_FALLBACK), PORTAL_COMMAND_FALLBACK, message)
  for (const action of ["handoverStart", "handoverConfirm", "handoverComplete", "handoverCancel"])
    assert.notEqual(
      eventActionLabel({ action: "associationPortal.command", input: { action } }),
      "Changed association",
      action
    )
  for (const action of ["handover.started", "handover.confirmed", "handover.completed", "handover.cancelled"])
    assert.notEqual(eventLabel(action), action)
  assert.equal(
    handoverHistoryText("handover.completed", JSON.stringify({ leave: true })),
    "Il responsabile uscente ha lasciato l’associazione"
  )
  assert.equal(
    handoverHistoryText("handover.cancelled", JSON.stringify({ byOperator: false })),
    "Annullato dal responsabile uscente"
  )
  assert.equal(handoverHistoryText("handover.cancelled", "testo libero"), "testo libero")
})
