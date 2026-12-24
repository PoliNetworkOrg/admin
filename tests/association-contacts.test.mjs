import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import {
  approvedContacts,
  associationContacts,
  compareContacts,
  contactHistoryText,
  contactLimit,
  contactRemovalText,
  contactRemovedMessage,
  contactSavedMessage,
  describeContactChanges,
  openToCollaborations,
  PUBLIC_RELINKED,
  PUBLIC_RESTORED,
  REMOVAL_INCLUDED,
  relinkText,
  uniqueContacts,
  withContact,
  proposesContacts,
  withoutStale,
} from "../src/features/association-portal/portal-association-contacts.ts"
import { PORTAL_COMMAND_FALLBACK, portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import { eventDetail, eventLabel } from "../src/features/association-portal/portal-events.ts"
import {
  commandSchema,
  isApplicantAction,
  isOperatorAction,
} from "../src/features/association-portal/portal.contract.ts"
import { createPortalFixture } from "../src/features/association-portal/portal.fake.server.ts"
import { eventActionLabel } from "../src/features/audit-log/audit-labels.ts"

const responsibleUser = { sub: "local-responsible", name: "Responsabile", email: "responsible@example.org" }
const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
const OPERATOR = ["admin:access", "associations:review"]
const refusal = (promise) =>
  promise.then(
    () => null,
    (error) => error.message
  )
const contact = (fields) => ({
  id: randomUUID(),
  function: "other",
  label: "Contatto",
  email: "contatto@example.org",
  name: "",
  phone: "",
  visibility: "associations",
  linkedSub: null,
  ...fields,
})
const labels = (contacts) => contacts.map((c) => c.label).sort()

/** Alfa and Beta as the agent-mode samples have them, with helpers to read and change Alfa as `viewer`. */
async function samples(user, scenario, permissions = []) {
  const fixture = createPortalFixture(user, scenario, { samples: true })
  const viewer = fixture.viewer(user, permissions)
  const { service } = fixture
  const all = await service.directory(fixture.viewer(operatorUser, OPERATOR))
  const alfa = all.find((a) => a.name === "Associazione Alfa").id
  const beta = all.find((a) => a.name === "Associazione Beta").id
  const load = (as = viewer, id = alfa) => service.get(as, id)
  const send = async (command, as = viewer, id = alfa) =>
    service.command(as, { id, revision: (await load(as, id)).revision, commandId: randomUUID(), ...command })
  return { fixture, viewer, service, alfa, beta, load, send }
}

void test("contacts and collaboration are applicant commands, which operators send through the same function", () => {
  for (const action of ["contacts", "collaboration"]) {
    assert.equal(isApplicantAction(action), true)
    assert.equal(isOperatorAction(action), false)
  }
  const base = { id: randomUUID(), revision: 1, commandId: randomUUID() }
  assert.equal(commandSchema.safeParse({ ...base, action: "contacts", contacts: [contact({})] }).success, true)
  assert.equal(
    commandSchema.safeParse({ ...base, action: "contacts", contacts: [contact({ label: "x".repeat(81) })] }).success,
    false
  )
  assert.equal(commandSchema.safeParse({ ...base, action: "collaboration", open: true, contactId: null }).success, true)
})

void test("the directory shows each viewer exactly the contacts its visibility allows", async () => {
  const applicant = { sub: "applicant", name: "Applicant", email: "applicant@example.org" }
  const views = {
    none: await samples(applicant, "none"),
    collaborator: await samples(responsibleUser, "collaborator"),
    responsible: await samples(responsibleUser, "responsible"),
    operator: await samples(operatorUser, "operator", OPERATOR),
  }
  const seen = {}
  for (const [scenario, { service, viewer }] of Object.entries(views)) {
    const directory = await service.directory(viewer)
    seen[scenario] = Object.fromEntries(directory.map((a) => [a.name, a]))
  }
  // Signed in, representing nothing: only the published public contacts.
  assert.deepEqual(labels(seen.none["Associazione Alfa"].contacts), ["Presidenza"])
  assert.deepEqual(labels(seen.none["Associazione Beta"].contacts), ["Presidenza"])
  // A representative of Alfa: everything of Alfa, Beta's public and "Altre associazioni" ones, never "Solo PoliNetwork".
  for (const scenario of ["collaborator", "responsible"]) {
    assert.deepEqual(labels(seen[scenario]["Associazione Alfa"].contacts), [
      "Comunicazione",
      "Presidenza",
      "Ufficio eventi",
    ])
    assert.deepEqual(labels(seen[scenario]["Associazione Beta"].contacts), ["Collaborazioni", "Presidenza"])
  }
  // The Direttivo: everything.
  assert.deepEqual(labels(seen.operator["Associazione Beta"].contacts), ["Collaborazioni", "Presidenza", "Tesoreria"])
  // Beta is open to collaborations for everyone; its contact only for those who may see it.
  assert.equal(seen.none["Associazione Beta"].collaboration.open, true)
  assert.equal(seen.none["Associazione Beta"].collaboration.contactId, null)
  const betaContact = seen.collaborator["Associazione Beta"].collaboration.contactId
  assert.equal(
    seen.collaborator["Associazione Beta"].contacts.find((c) => c.id === betaContact)?.label,
    "Collaborazioni"
  )
  // The directory never names the representative a contact is linked to.
  assert.equal(
    seen.operator["Associazione Alfa"].contacts.some((c) => c.linkedSub),
    false
  )
  assert.equal(Object.values(seen.collaborator).filter(openToCollaborations).length, 1)
})

void test("a representative of a suspended association sees only public contacts of the others", async () => {
  const { service, viewer, send, beta } = await samples(responsibleUser, "responsible")
  // Suspending Alfa takes the "Altre associazioni" contacts of Beta away from its representatives.
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  await send({ action: "status", status: "suspended", hide: false, reason: "Verifica" }, approver)
  const directory = await service.directory(viewer)
  assert.deepEqual(labels(directory.find((a) => a.id === beta).contacts), ["Presidenza"])
})

void test("public contacts go into the profile proposal, the others are saved at once", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const before = await load()
  assert.equal(before.requests.filter((q) => q.kind === "content").length, 0)
  const current = withoutStale(associationContacts(before))
  // A non-public contact: saved at once, no proposal.
  const office = contact({ label: "Segreteria", visibility: "polinetwork", name: "Mario", phone: "+39 02 1234" })
  await send({ action: "contacts", contacts: withContact(current, office) })
  let detail = await load()
  assert.equal(detail.requests.filter((q) => q.kind === "content").length, 0)
  assert.equal(
    detail.contacts.some((c) => c.label === "Segreteria"),
    true
  )
  // A public one: into a new profile draft; the website keeps the published contacts until approval.
  const events = contact({ label: "Eventi", visibility: "public" })
  await send({ action: "contacts", contacts: withContact(withoutStale(associationContacts(detail)), events) })
  detail = await load()
  const draft = detail.requests.find((q) => q.kind === "content" && q.status === "draft")
  assert.deepEqual(labels(draft.profile.contacts), ["Eventi", "Presidenza"])
  assert.deepEqual(labels(detail.publishedProfile.contacts), ["Presidenza"])
  assert.deepEqual(labels(associationContacts(detail)), [
    "Comunicazione",
    "Eventi",
    "Presidenza",
    "Segreteria",
    "Ufficio eventi",
  ])
  // The history names labels and visibility, never names, phones or addresses.
  const saved = detail.events.filter((e) => e.action === "contacts.saved")
  assert.equal(saved.length, 2)
  for (const e of saved) assert.doesNotMatch(e.detail, /Mario|1234|@/)
  assert.equal(eventDetail("contacts.saved", saved[0].detail), "Aggiunti: Segreteria (Solo PoliNetwork)")
  assert.equal(eventLabel("contacts.saved"), "Contatti aggiornati")
  // Sent and approved, the proposal publishes it.
  await send({ action: "submit", requestId: draft.id })
  // While it is under review, public contacts can't change.
  assert.equal(
    await refusal(
      send({
        action: "contacts",
        contacts: withoutStale(associationContacts(await load())).filter((c) => c.label !== "Eventi"),
      })
    ),
    "Withdraw the submitted request before editing"
  )
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  await send({ action: "review", requestId: draft.id, decision: "approve", reason: "Ok" }, approver)
  assert.deepEqual(labels((await load()).publishedProfile.contacts), ["Eventi", "Presidenza"])
})

void test("a contact linked to a representative who stops representing is flagged until it is relinked", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  let detail = await load()
  assert.equal(detail.contacts.find((c) => c.label === "Comunicazione").stale, false)
  // Linking to someone who doesn't represent the association is refused.
  const outsider = withContact(
    withoutStale(associationContacts(detail)),
    contact({ label: "Esterno", linkedSub: "sample-beta", visibility: "polinetwork" })
  )
  const refused = await refusal(send({ action: "contacts", contacts: outsider }))
  assert.equal(refused, "Contact linked to someone who doesn't represent the association")
  assert.notEqual(portalSubmissionError(refused, PORTAL_COMMAND_FALLBACK), PORTAL_COMMAND_FALLBACK)
  // The Direttivo revokes Sara Conti: the responsible sees her contact "Da aggiornare".
  await send({ action: "revoke", sub: "sample-collaborator", reason: "Non fa più parte del direttivo" }, approver)
  detail = await load()
  assert.equal(detail.contacts.find((c) => c.label === "Comunicazione").stale, true)
  // Saving the list as it is keeps the stale link, and the flag.
  await send({ action: "contacts", contacts: withoutStale(associationContacts(detail)) })
  detail = await load()
  assert.equal(detail.contacts.find((c) => c.label === "Comunicazione").stale, true)
  // Relinking it to an active representative clears the flag.
  const relinked = withoutStale(associationContacts(detail)).map((c) =>
    c.label === "Comunicazione" ? { ...c, linkedSub: responsibleUser.sub } : c
  )
  await send({ action: "contacts", contacts: relinked })
  assert.equal((await load()).contacts.find((c) => c.label === "Comunicazione").stale, false)
})

void test("contacts are read-only once the association is suspended, and only its people may change them", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const outsider = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  assert.equal(await refusal(send({ action: "contacts", contacts: [] }, outsider)), "Association not found")
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  await send({ action: "status", status: "suspended", hide: false, reason: "Verifica" }, approver)
  assert.equal(
    await refusal(send({ action: "contacts", contacts: withoutStale(associationContacts(await load())) })),
    "You cannot edit this association"
  )
})

void test("the collaboration flag names one of the association's contacts, and only representatives change it", async () => {
  const { send, load, service, viewer, alfa } = await samples(responsibleUser, "responsible")
  assert.equal(
    await refusal(send({ action: "collaboration", open: true, contactId: randomUUID() })),
    "Choose one of the association's contacts"
  )
  const office = (await load()).contacts.find((c) => c.label === "Ufficio eventi")
  await send({ action: "collaboration", open: true, contactId: office.id })
  assert.deepEqual([(await load()).collaboration.open, (await load()).collaboration.contactId], [true, office.id])
  const entry = (await service.directory(viewer)).find((a) => a.id === alfa)
  assert.deepEqual(entry.collaboration, { open: true, contactId: office.id })
  // The Direttivo reads it, but only representatives change it.
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  assert.equal(
    await refusal(send({ action: "collaboration", open: false, contactId: null }, approver)),
    "You cannot edit this association"
  )
  // Deleting the contact for collaborations leaves the association open, without one.
  await send({
    action: "contacts",
    contacts: withoutStale(associationContacts(await load())).filter((c) => c.id !== office.id),
  })
  assert.deepEqual([(await load()).collaboration.open, (await load()).collaboration.contactId], [true, null])
})

void test("an unpublished profile's contact stays the contact for collaborations while its removal is proposed", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  await send({ action: "unpublish", reason: "Verifica" }, approver)
  const presidency = associationContacts(await load()).find((c) => c.label === "Presidenza")
  await send({ action: "collaboration", open: true, contactId: presidency.id })
  await send({
    action: "contacts",
    contacts: withoutStale(associationContacts(await load())).filter((c) => c.id !== presidency.id),
  })
  let detail = await load()
  assert.equal(detail.publishedProfile, null)
  assert.equal(detail.collaboration.contactId, presidency.id)
  assert.ok(approvedContacts(detail).some((c) => c.id === presidency.id))
  // Withdrawn, the proposal leaves it where it was.
  const { id } = detail.requests.find((q) => q.kind === "content" && q.status === "draft")
  await send({ action: "withdraw", requestId: id })
  detail = await load()
  assert.equal(detail.collaboration.contactId, presidency.id)
  assert.ok(associationContacts(detail).some((c) => c.id === presidency.id))
})

void test("a published public contact stays the contact for collaborations until the proposal removing it is approved", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  const presidency = (await load()).publishedProfile.contacts.find((c) => c.label === "Presidenza")
  await send({ action: "collaboration", open: true, contactId: presidency.id })
  // Removed from the proposal, it is still on the website: still theirs, though no longer among the working contacts.
  await send({
    action: "contacts",
    contacts: withoutStale(associationContacts(await load())).filter((c) => c.id !== presidency.id),
  })
  let detail = await load()
  assert.equal(detail.collaboration.contactId, presidency.id)
  assert.equal(
    associationContacts(detail).some((c) => c.id === presidency.id),
    false
  )
  // Rejected, the proposal leaves it where it was.
  const first = detail.requests.find((q) => q.kind === "content" && q.status === "draft")
  await send({ action: "submit", requestId: first.id })
  await send({ action: "review", requestId: first.id, decision: "reject", reason: "No" }, approver)
  detail = await load()
  assert.equal(detail.collaboration.contactId, presidency.id)
  assert.equal(
    associationContacts(detail).some((c) => c.id === presidency.id),
    true
  )
  // Approved, it leaves the website and the collaborations with it; the association stays open.
  await send({
    action: "contacts",
    contacts: withoutStale(associationContacts(detail)).filter((c) => c.id !== presidency.id),
  })
  const second = (await load()).requests.find((q) => q.kind === "content" && q.status === "draft")
  await send({ action: "submit", requestId: second.id })
  await send({ action: "review", requestId: second.id, decision: "approve", reason: "Ok" }, approver)
  detail = await load()
  assert.deepEqual([detail.collaboration.open, detail.collaboration.contactId], [true, null])
})

void test("a contact made non-public stays so when its proposal is rejected or withdrawn, and says it is still online", async () => {
  const { send, load, service } = await samples(responsibleUser, "responsible")
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  const rows = async () => withoutStale(associationContacts(await load()))
  const presidency = (await rows()).find((c) => c.label === "Presidenza")
  const copies = (contacts) => contacts.filter((c) => c.id === presidency.id).map((c) => c.visibility)
  const draft = async () => (await load()).requests.find((q) => q.kind === "content" && q.status === "draft")
  const listed = async () => {
    const all = await service.directory(approver)
    return copies(all.find((a) => a.name === "Associazione Alfa").contacts)
  }
  await send({ action: "contacts", contacts: withContact(await rows(), { ...presidency, visibility: "polinetwork" }) })
  await send({ action: "submit", requestId: (await draft()).id })
  const submitted = (await load()).requests.find((q) => q.kind === "content" && q.status === "submitted")
  await send({ action: "review", requestId: submitted.id, decision: "reject", reason: "No" }, approver)
  // The choice stands, while the website keeps its copy.
  let detail = await load()
  assert.deepEqual(copies(detail.contacts), ["polinetwork"])
  assert.deepEqual(copies(associationContacts(detail)), ["polinetwork"])
  assert.deepEqual(copies(detail.publishedProfile.contacts), ["public"])
  assert.deepEqual(await listed(), ["public"])
  // A new proposal leaves it out, even when a page that still lists it sends the whole profile.
  await send({ action: "save", profile: detail.profile, explanation: "Descrizione", requestId: null })
  assert.deepEqual(copies((await draft()).profile.contacts), [])
  await send({ action: "withdraw", requestId: (await draft()).id })
  // The same list again ("Proponi la rimozione") proposes to take it off the website.
  await send({ action: "contacts", contacts: await rows() })
  assert.deepEqual(copies((await draft()).profile.contacts), [])
  // Deleted, only the portal's copy is gone: the texts say so.
  detail = await load()
  const row = associationContacts(detail).find((c) => c.id === presidency.id)
  const left = withoutStale(associationContacts(detail)).filter((c) => c.id !== row.id)
  assert.match(contactRemovedMessage(detail, row, left), /resta sul sito fino all’approvazione/)
  const collaborating = { ...detail, collaboration: { ...detail.collaboration, contactId: row.id } }
  assert.match(contactRemovalText(collaborating, row), /resta sul sito finché.*torna pubblico.*lo resta finché/)
  // With the profile off the website, the registered one still has it.
  const unpublished = { ...detail, publishedProfile: null }
  assert.match(contactRemovedMessage(unpublished, row, left), /resta nella scheda registrata fino/)
  assert.match(contactRemovalText(unpublished, row), /ha ancora la versione pubblica.*non è sul sito.*torna pubblico/)
  // Still public, its removal opens a proposal: the texts and the tab's notice say so with nothing on the website.
  const shown = detail.profile.contacts.find((c) => c.id === presidency.id)
  const registeredOnly = { ...unpublished, requests: [] }
  assert.match(contactRemovedMessage(registeredOnly, shown, left), /^Rimozione aggiunta.*nella scheda registrata fino/)
  assert.match(
    contactRemovalText(registeredOnly, shown),
    /resta nella scheda registrata.*non è sul sito.*torna pubblico/
  )
  const madeHidden = contactSavedMessage(registeredOnly, shown, { ...shown, visibility: "polinetwork" }, left)
  assert.match(madeHidden, /^Rimozione aggiunta.*nella scheda registrata fino/)
  assert.equal(proposesContacts(registeredOnly, []), true)
  assert.equal(proposesContacts({ profile: { contacts: [] }, publishedProfile: null }, []), false)
  await send({ action: "contacts", contacts: (await rows()).filter((c) => c.id !== presidency.id) })
  detail = await load()
  assert.deepEqual([copies(detail.contacts), copies(associationContacts(detail))], [[], []])
  assert.deepEqual(await listed(), ["public"])
  // Approved, it leaves the website too.
  const { id } = await draft()
  await send({ action: "submit", requestId: id })
  await send({ action: "review", requestId: id, decision: "approve", reason: "Ok" }, approver)
  detail = await load()
  assert.deepEqual([copies(detail.contacts), copies(detail.publishedProfile.contacts)], [[], []])
  assert.deepEqual(await listed(), [])
})

void test("deleting a contact seen only in the portal says it is gone", () => {
  const hidden = contact({ label: "Eventi" })
  const a = { profile: { contacts: [] }, publishedProfile: null, requests: [], collaboration: { contactId: null } }
  assert.equal(contactRemovedMessage(a, hidden, []), "Contatto eliminato.")
  assert.match(contactRemovalText(a, hidden), /non sarà più visibile/)
  assert.match(contactRemovalText({ ...a, collaboration: { contactId: hidden.id } }, hidden), /non lo sarà più/)
})

void test("a save says when it also proposes the removal of contacts made non-public, or proposes nothing", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const rows = (detail) => withoutStale(associationContacts(detail))
  const presidency = rows(await load()).find((c) => c.label === "Presidenza")
  const draft = (detail) => detail.requests.find((q) => q.kind === "content" && q.status === "draft")
  const save = async (contact) => {
    const detail = await load()
    const contacts = withContact(rows(detail), contact)
    const previous = rows(detail).find((c) => c.id === contact.id)
    const message = contactSavedMessage(detail, previous, contact, contacts)
    await send({ action: "contacts", contacts })
    return { message, proposal: draft(await load()) }
  }
  const withdraw = async () => send({ action: "withdraw", requestId: draft(await load()).id })
  const hidden = { ...presidency, visibility: "polinetwork" }
  assert.match((await save(hidden)).message, /^Rimozione aggiunta alla proposta/)
  await withdraw()
  // Another contact saved: the removal is proposed again, and the message says so.
  const other = contact({ label: "Sala" })
  const added = await save(other)
  assert.equal(added.message, `Contatto aggiunto. ${REMOVAL_INCLUDED}`)
  assert.equal(
    added.proposal.profile.contacts.some((c) => c.id === presidency.id),
    false
  )
  // With the proposal open, nothing more is proposed.
  assert.equal((await save({ ...other, label: "Sala grande" })).message, "Contatto salvato.")
  await withdraw()
  // Itself edited while non-public, the removal is proposed too.
  const edited = await save({ ...hidden, phone: "02 0000" })
  assert.deepEqual([edited.message, !!edited.proposal], [`Contatto salvato. ${REMOVAL_INCLUDED}`, true])
  const left = rows(await load()).filter((c) => c.id !== other.id)
  await withdraw()
  assert.equal(contactRemovedMessage(await load(), other, left), `Contatto eliminato. ${REMOVAL_INCLUDED}`)
  // Public again exactly as it is registered: nothing to approve.
  const restored = await save(presidency)
  assert.deepEqual([restored.message, restored.proposal], [PUBLIC_RESTORED, undefined])
})

void test("a contact made non-public comes back with the contacts only, and keeps its copy until then", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  const rows = async () => withoutStale(associationContacts(await load()))
  const presidency = (await rows()).find((c) => c.label === "Presidenza")
  const hidden = { ...presidency, visibility: "polinetwork", email: "nuova@example.org" }
  const old = (await load()).profile
  const open = async () => (await load()).requests.find((q) => q.kind === "content" && q.status === "draft")
  const has = (contacts) => contacts.some((c) => c.id === presidency.id)
  const settle = async (decision) => {
    const { id } = await open()
    await send({ action: "submit", requestId: id })
    await send({ action: "review", requestId: id, decision, reason: "Ok" }, approver)
  }
  await send({ action: "contacts", contacts: withContact(await rows(), hidden) })
  // The profile as it was before, sent to the proposal that removes it, then once it is gone.
  await send({ action: "save", profile: old, explanation: "Testi", requestId: (await open()).id })
  assert.equal(has((await open()).profile.contacts), false)
  await settle("reject")
  // Its new version, rejected, leaves the non-public one.
  await send({ action: "contacts", contacts: withContact(await rows(), { ...hidden, visibility: "public" }) })
  await settle("reject")
  assert.deepEqual(
    (await rows()).find((c) => c.id === presidency.id),
    hidden
  )
  // So it does when the Direttivo publishes something else before deciding.
  await send({ action: "contacts", contacts: withContact(await rows(), { ...hidden, visibility: "public" }) })
  const { publishedProfile } = await load()
  await send({ action: "publish", profile: { ...publishedProfile, acronym: "NEW" }, note: "" }, approver)
  await settle("reject")
  assert.equal((await load()).publishedProfile.acronym, "NEW")
  assert.deepEqual(
    (await rows()).find((c) => c.id === presidency.id),
    hidden
  )
  await send({ action: "contacts", contacts: await rows() })
  await settle("approve")
  await send({ action: "publish", profile: old, note: "" }, approver)
  assert.equal(has((await load()).publishedProfile.contacts), false)
})

void test("relinking a public contact alone goes into the proposal, which says so", async () => {
  const { send, load } = await samples(responsibleUser, "responsible")
  const detail = await load()
  const presidency = withoutStale(associationContacts(detail)).find((c) => c.label === "Presidenza")
  const relinked = { ...presidency, linkedSub: responsibleUser.sub }
  const message = (next) =>
    contactSavedMessage(detail, presidency, next, withContact(withoutStale(associationContacts(detail)), next))
  assert.equal(message(relinked), PUBLIC_RELINKED)
  assert.match(message({ ...relinked, email: "nuova@example.org" }), /^Modifica/)
  assert.equal(message(presidency), "Contatto salvato.")
  await send({ action: "contacts", contacts: withContact(withoutStale(associationContacts(detail)), relinked) })
  const draft = (await load()).requests.find((q) => q.kind === "content" && q.status === "draft")
  // The proposal differs from the website only by the link: the comparison and the Contatti tab show it.
  const change = compareContacts(detail.publishedProfile.contacts, draft.profile.contacts)
  assert.deepEqual([change.added, change.removed, change.changed], [[], [], []])
  assert.deepEqual(change.relinked, [{ before: presidency, after: relinked }])
  assert.equal(relinkText(presidency, relinked), "ora collegato a un referente")
  assert.equal(relinkText(relinked, presidency), "non più collegato a un referente")
  assert.equal(relinkText(relinked, { linkedSub: "other" }), "collegato a un altro referente")
})

void test("a non-public contact made public stays as it was, for who saw it, until the approval", async () => {
  const { send, load, service } = await samples(responsibleUser, "responsible")
  const before = await load()
  const office = before.contacts.find((c) => c.visibility === "associations")
  const shown = { ...withoutStale([office])[0], visibility: "public" }
  const sent = withContact(withoutStale(associationContacts(before)), shown)
  assert.match(contactSavedMessage(before, office, shown, sent), /^Contatto aggiunto alla proposta/)
  await send({ action: "contacts", contacts: withContact(withoutStale(associationContacts(before)), shown) })
  let detail = await load()
  // Listed once, as proposed; the others still find it as it was.
  assert.deepEqual(
    associationContacts(detail)
      .filter((c) => c.id === office.id)
      .map((c) => c.visibility),
    ["public"]
  )
  const listed = async () =>
    (await service.directory({ sub: "local-operator", name: "Operator", operator: true }))
      .find((a) => a.id === detail.id)
      .contacts.filter((c) => c.id === office.id)
      .map((c) => c.visibility)
  assert.deepEqual(await listed(), ["associations"])
  // Saving the same list again changes nothing.
  await send({ action: "contacts", contacts: withoutStale(associationContacts(detail)) })
  assert.equal((await load()).revision, detail.revision)
  // It still holds its place among the 20 others, which it takes back if withdrawn.
  const extra = Array.from({ length: 20 }, () => contact({ visibility: "polinetwork" }))
  await assert.rejects(send({ action: "contacts", contacts: [shown, ...extra] }), /at most 20 non-public contacts/)
  // Withdrawn, it is what it was; approved, only the public copy is left.
  const draft = () => detail.requests.find((q) => q.kind === "content" && q.status === "draft")
  await send({ action: "withdraw", requestId: draft().id })
  detail = await load()
  assert.equal(associationContacts(detail).find((c) => c.id === office.id).visibility, "associations")
  await send({ action: "contacts", contacts: withContact(withoutStale(associationContacts(detail)), shown) })
  detail = await load()
  const { id } = draft()
  await send({ action: "submit", requestId: id })
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  await send({ action: "review", requestId: id, decision: "approve", reason: "Ok" }, approver)
  detail = await load()
  assert.deepEqual(
    detail.contacts.filter((c) => c.id === office.id).map((c) => c.visibility),
    ["public"]
  )
  assert.deepEqual(await listed(), ["public"])
})

void test("a contact that comes both published and non-public is listed once", async () => {
  const published = contact({ label: "Presidenza", visibility: "public" })
  const hidden = { ...published, visibility: "associations" }
  const other = contact({ label: "Eventi" })
  assert.deepEqual(uniqueContacts([published, hidden, other]), [published, other])
  const listed = (requests) =>
    associationContacts({ profile: { contacts: [published] }, contacts: [{ ...hidden, stale: false }], requests })
  // Proposed as public, it is listed as proposed; without a proposal, as made non-public.
  const open = { kind: "content", status: "draft", profile: { contacts: [published] } }
  assert.deepEqual(listed([open]), [{ ...published, stale: false }])
  assert.deepEqual(listed([]), [{ ...hidden, stale: false }])
})

void test("public contacts are compared by id: added, removed, the fields that changed and the links", () => {
  const presidency = contact({ label: "Presidenza", visibility: "public", function: "presidency" })
  const events = contact({ label: "Eventi", visibility: "public", function: "events" })
  const old = contact({ label: "Vecchio", visibility: "public" })
  const changed = { ...presidency, email: "nuova@example.org", phone: "+39 1", linkedSub: "someone" }
  const result = compareContacts([presidency, old], [changed, events])
  assert.deepEqual(result.added, [events])
  assert.deepEqual(result.removed, [old])
  assert.deepEqual(result.changed, [{ before: presidency, after: changed, fields: ["email", "phone"] }])
  assert.deepEqual(result.relinked, [{ before: presidency, after: changed }])
  // The linked representative is not published, but it is in the proposal: changing only it still counts.
  const relinked = { ...presidency, linkedSub: "someone" }
  assert.deepEqual(compareContacts([presidency], [relinked]), {
    added: [],
    removed: [],
    changed: [],
    relinked: [{ before: presidency, after: relinked }],
  })
  assert.equal(compareContacts([presidency], [presidency]), null)
})

void test("the history records labels and visibility only, and reads in Italian", () => {
  const a = contact({ label: "A", name: "Mario Rossi", phone: "+39 333", email: "mario@example.org" })
  const b = contact({ label: "B", visibility: "public" })
  const history = describeContactChanges([a], [{ ...a, phone: "+39 444" }, b])
  assert.deepEqual(history, {
    added: [{ label: "B", visibility: "public" }],
    removed: [],
    changed: [{ label: "A", visibility: "associations" }],
  })
  assert.doesNotMatch(JSON.stringify(history), /Mario|333|444|@/)
  assert.equal(
    contactHistoryText(JSON.stringify(history)),
    "Aggiunti: B (Pubblico). Modificati: A (Altre associazioni)"
  )
  assert.equal(contactHistoryText("Testo libero"), "Testo libero")
  assert.equal(contactHistoryText("{not json"), "{not json")
})

void test("at most 10 public contacts and 20 others", () => {
  const publics = Array.from({ length: 10 }, () => contact({ visibility: "public" }))
  assert.match(contactLimit(publics, "public"), /10 contatti pubblici/)
  assert.equal(contactLimit(publics, "public", publics[0].id), null)
  assert.equal(contactLimit(publics, "associations"), null)
  const others = Array.from({ length: 20 }, () => contact({ visibility: "polinetwork" }))
  assert.match(contactLimit(others, "associations"), /20 contatti non pubblici/)
  for (const message of [
    "An association can have at most 10 public contacts",
    "An association can have at most 20 non-public contacts",
    "List each contact once",
  ])
    assert.notEqual(portalSubmissionError(message, "fallback"), "fallback", message)
})

void test("agent mode: merging erases the contacts of the association merged", async () => {
  const { viewer: approver, service, alfa, beta, send } = await samples(operatorUser, "operator", OPERATOR)
  assert.ok(associationContacts(await service.get(approver, alfa)).length)
  const kept = associationContacts(await service.get(approver, beta))
  await send({ action: "merge", destinationId: beta, reason: "Doppione" })
  const merged = await service.get(approver, alfa)
  assert.deepEqual(associationContacts(merged), [])
  assert.ok(merged.requests.every((q) => !q.profile?.contacts.length))
  assert.deepEqual([merged.collaboration.open, merged.collaboration.contactId], [false, null])
  const destination = await service.get(approver, beta)
  assert.deepEqual(associationContacts(destination), kept)
  assert.match(destination.events.at(-1).detail, /contatti eliminati: \d+/)
})

void test("agent mode: the contacts a merge erases are counted in closed proposals too", async () => {
  const { beta, service, load, send } = await samples(responsibleUser, "responsible")
  const approver = { sub: "local-operator", name: "Operator", operator: true }
  const current = withoutStale(associationContacts(await load()))
  await send({ action: "contacts", contacts: [...current, contact({ label: "Eventi", visibility: "public" })] })
  const draft = (await load()).requests.find((q) => q.kind === "content" && q.status === "draft")
  await send({ action: "withdraw", requestId: draft.id })
  // Only the withdrawn proposal has it now.
  assert.equal(associationContacts(await load()).length, current.length)
  await send({ action: "merge", destinationId: beta, reason: "Doppione" }, approver)
  const { detail } = (await service.get(approver, beta)).events.at(-1)
  assert.equal(Number(detail.match(/contatti eliminati: (\d+)/)[1]), current.length + 1)
})

void test("the audit log names the contacts and collaboration commands", () => {
  const event = (action, input) => ({ action, input })
  assert.equal(
    eventActionLabel(event("associationPortal.command", { action: "contacts" })),
    "Changed association contacts"
  )
  assert.equal(
    eventActionLabel(event("associationPortal.command", { action: "collaboration" })),
    "Changed association collaborations"
  )
  assert.equal(eventActionLabel(event("associationPortal.command", { action: "save" })), "Changed association")
  assert.equal(eventActionLabel(event("associationPortal.command", null)), "Changed association")
  assert.equal(eventActionLabel(event("tg.grants.create", { action: "contacts" })), "Created grant")
})
