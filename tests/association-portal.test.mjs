import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { PORTAL_COMMAND_FALLBACK, portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import { eventLabel } from "../src/features/association-portal/portal-events.ts"
import {
  cleanProfile,
  linkNumbers,
  parseForm,
  readAssociationEmail,
  sameTypedName,
  submitProfile,
  withAssociationEmail,
} from "../src/features/association-portal/portal-form.ts"
import { compareProfiles } from "../src/features/association-portal/portal-profile-changes.ts"
import {
  applicantActions,
  assertLogoBytes,
  createSchema,
  isApplicantAction,
  isOperatorAction,
  logoFormSchema,
  operatorActions,
} from "../src/features/association-portal/portal.contract.ts"
import { openInvitationState, sealInvitationState } from "../src/server/oidc-login.ts"
import { withinRequestSize } from "../src/server/request-size.ts"

void test("operator and applicant actions never overlap", () => {
  for (const action of operatorActions) {
    assert.equal(isOperatorAction(action), true)
    assert.equal(isApplicantAction(action), false)
  }
  for (const action of applicantActions) assert.equal(isApplicantAction(action), true)
  assert.equal(isApplicantAction("something-new"), false)
})

void test("logo uploads are PNG or JPEG of at most 1 MiB for a known association", () => {
  const form = (file, id = "00000000-0000-4000-8000-000000000001") => {
    const data = new FormData()
    data.set("id", id)
    if (file) data.set("file", file)
    return data
  }
  const png = new File([new Uint8Array(8)], "logo.png", { type: "image/png" })
  assert.equal(logoFormSchema.safeParse(form(png)).success, true)
  assert.equal(logoFormSchema.safeParse(form(new File(["<svg/>"], "l.svg", { type: "image/svg+xml" }))).success, false)
  assert.equal(
    logoFormSchema.safeParse(form(new File([new Uint8Array(1024 * 1024 + 1)], "l.png", { type: "image/png" }))).success,
    false
  )
  assert.equal(logoFormSchema.safeParse(form(png, "nope")).success, false)
  assert.equal(logoFormSchema.safeParse(form(null)).success, false)
})

void test("the upload checks that bytes match the logo type before forwarding", async () => {
  const form = (data, type) => {
    const form = new FormData()
    form.set("file", new File([data], "logo", { type }))
    return form
  }
  await assertLogoBytes(form(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), "image/png"))
  await assertLogoBytes(form(Uint8Array.from([255, 216, 255]), "image/jpeg"))
  await assert.rejects(assertLogoBytes(form("<svg/>", "image/png")), /PNG o un JPEG/)
  await assert.rejects(assertLogoBytes(form(Uint8Array.from([255, 216, 255]), "image/png")), /PNG o un JPEG/)
})

void test("history events are shown in Italian, unknown ones as recorded", () => {
  assert.equal(eventLabel("Draft saved"), "Bozza salvata")
  assert.equal(eventLabel("Request approved"), "Richiesta approvata")
  assert.equal(eventLabel("Association suspended"), "Associazione sospesa")
  assert.equal(eventLabel("Something new"), "Something new")
})

void test("a link error names the row the form shows, not its place once empty rows are dropped", () => {
  const profile = {
    name: "Associazione",
    acronym: "",
    descriptionIt: "",
    descriptionEn: "",
    email: "",
    logo: null,
    links: [
      { platform: "website", label: "", url: "" },
      { platform: "telegram", label: "Canale", url: "not a url" },
    ],
  }
  const value = { profile: cleanProfile(profile), explanation: "Rappresento l’associazione", submit: false }
  const data = { ...value, commandId: "00000000-0000-4000-8000-000000000001" }
  assert.deepEqual(linkNumbers(profile), [2])
  assert.throws(() => parseForm(createSchema, data, linkNumbers(profile)), /^Error: Collegamento 2 · Indirizzo/)
})

void test("the portal fixture lets a new applicant apply, act as soon as approved and lose access on revocation", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicant = { sub: "local-applicant", name: "Applicant", email: "applicant@example.org" }
  const operator = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(applicant, "operator")
  const { service } = fixture
  const approver = fixture.viewer(operator, ["admin:access", "associations:review"])
  const directory = await service.directory()
  const id = directory[0].id
  assert.deepEqual((await service.list(fixture.viewer(applicant, []))).associations, [])
  await service.command(fixture.viewer(applicant, []), {
    action: "access",
    id,
    revision: directory[0].revision,
    commandId: randomUUID(),
    explanation: "I represent Alfa",
  })
  const pending = await service.get(approver, id)
  const request = pending.requests.find((item) => item.targetSub === applicant.sub)
  assert.ok(request)
  assert.equal(request.role, "collaborator")
  assert.equal((await service.get(fixture.viewer(applicant, []), id)).canEdit, false)
  await service.command(approver, {
    action: "review",
    id,
    requestId: request.id,
    revision: pending.revision,
    commandId: randomUUID(),
    decision: "approve",
    role: "responsible",
    reason: "Verified",
  })
  const approved = await service.get(fixture.viewer(applicant, []), id)
  assert.equal(approved.canEdit, true)
  assert.equal((await service.list(fixture.viewer(applicant, []))).associations[0].role, "responsible")
  await service.command(approver, {
    action: "revoke",
    id,
    revision: approved.revision,
    commandId: randomUUID(),
    sub: applicant.sub,
    reason: "Left",
  })
  assert.equal((await service.get(fixture.viewer(applicant, []), id)).canEdit, false)
})

void test("sending a new profile can retry after losing the submit response", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicant = { sub: "member", name: "Member", email: "member@example.org" }
  const fixture = createPortalFixture(applicant, "responsible")
  const viewer = fixture.viewer(applicant, [])
  const { service } = fixture
  const [{ id }] = (await service.list(viewer)).associations
  const load = (id) => service.get(viewer, id)
  const association = await load(id)
  const attempt = {
    save: {
      action: "save",
      id,
      revision: association.revision,
      commandId: randomUUID(),
      requestId: null,
      profile: { ...association.profile, descriptionIt: "Descrizione aggiornata" },
      explanation: "Aggiorna le attività",
    },
    submitId: randomUUID(),
    saved: false,
  }
  await assert.rejects(
    submitProfile(
      attempt,
      async (command) => {
        await service.command(viewer, command)
        if (command.action === "submit") throw new Error("Response lost")
      },
      load
    ),
    /Response lost/
  )

  const retriedCommands = []
  await submitProfile(
    attempt,
    (command) => {
      retriedCommands.push(command.action)
      return service.command(viewer, command)
    },
    load
  )

  const result = await load(id)
  assert.deepEqual(retriedCommands, ["submit"])
  assert.equal(result.requests.length, 1)
  assert.equal(result.requests[0].status, "submitted")
  assert.equal(result.requests[0].profile.descriptionIt, "Descrizione aggiornata")
  assert.deepEqual(result.publishedProfile, association.publishedProfile)
})

void test("sending a new profile leaves a draft if the association changes after saving", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operator = { sub: "operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operator, "operator")
  const viewer = fixture.viewer(operator, ["admin:access", "associations:review"])
  const { service } = fixture
  const [{ id }] = (await service.list(viewer)).associations
  const load = (id) => service.get(viewer, id)
  const association = await load(id)
  const attempt = {
    save: {
      action: "save",
      id,
      revision: association.revision,
      commandId: randomUUID(),
      requestId: null,
      profile: association.profile,
      explanation: "Proposta",
    },
    submitId: randomUUID(),
    saved: false,
  }
  await assert.rejects(
    submitProfile(
      attempt,
      async (command) => {
        await service.command(viewer, command)
        if (command.action === "save") {
          const current = await load(id)
          await service.command(viewer, {
            action: "note",
            id,
            revision: current.revision,
            commandId: randomUUID(),
            note: "Concurrent change",
          })
        }
      },
      load
    ),
    /The association changed/
  )

  const result = await load(id)
  assert.equal(result.requests.length, 1)
  assert.equal(result.requests[0].status, "draft")
  assert.equal(result.notes, "Concurrent change")
})

const comparisonProfile = {
  name: "Associazione Alfa",
  acronym: "ALFA",
  descriptionIt: "Attività per gli studenti.",
  descriptionEn: "Activities for students.",
  logo: null,
  email: "segreteria@example.org",
  links: [],
  courses: [],
  crossProgramme: false,
  campuses: [],
}

void test("the profile comparison identifies visible changes, additions and removals", () => {
  const proposed = {
    ...comparisonProfile,
    acronym: "AA",
    descriptionIt: "Laboratori per gli studenti.",
    logo: "https://example.org/logo.png",
    email: "",
  }
  assert.deepEqual(compareProfiles(comparisonProfile, proposed), {
    fields: [
      {
        field: "descriptionIt",
        label: "Descrizione in italiano",
        before: "Attività per gli studenti.",
        after: "Laboratori per gli studenti.",
      },
      { field: "email", label: "Email pubblica", before: "segreteria@example.org", after: "" },
      { field: "logo", label: "Logo", before: null, after: "https://example.org/logo.png" },
    ],
    links: null,
    courses: null,
  })
})

void test("the profile comparison reads courses and campuses as sets", () => {
  const published = { ...comparisonProfile, courses: [358, 366], campuses: ["Milano Leonardo"] }
  // Order alone is no change.
  assert.equal(compareProfiles(published, { ...published, courses: [366, 358] }).courses, null)
  assert.deepEqual(
    compareProfiles(published, { ...published, courses: [366, 481], campuses: ["Milano Leonardo", "Cremona"] }).courses,
    {
      crossProgramme: null,
      courses: { added: [481], removed: [358] },
      campuses: { added: ["Cremona"], removed: [] },
    }
  )
  assert.deepEqual(compareProfiles(published, { ...published, courses: [], crossProgramme: true }).courses, {
    crossProgramme: { before: false, after: true },
    courses: { added: [], removed: [358, 366] },
    campuses: null,
  })
})

void test("the profile comparison preserves duplicate links and recognises order-only changes", () => {
  const instagram = { platform: "instagram", label: "Instagram", url: "https://www.instagram.com/" }
  const telegram = { platform: "telegram", label: "Telegram", url: "https://t.me/" }
  const published = { ...comparisonProfile, links: [instagram, instagram, telegram] }
  const edited = { ...comparisonProfile, links: [{ ...instagram, label: "Profilo Instagram" }, instagram, telegram] }
  const reordered = { ...comparisonProfile, links: [telegram, instagram, instagram] }
  assert.deepEqual(compareProfiles(published, edited).links, {
    before: [instagram],
    after: [edited.links[0]],
    reordered: false,
    removed: 1,
    added: 1,
  })
  assert.deepEqual(compareProfiles(published, reordered).links, {
    before: published.links,
    after: reordered.links,
    reordered: true,
    removed: 0,
    added: 0,
  })
  // A move alongside an addition is still reported.
  const website = { platform: "website", label: "Sito", url: "https://example.org/" }
  const movedAndAdded = { ...comparisonProfile, links: [instagram, telegram, instagram, website] }
  assert.deepEqual(compareProfiles(published, movedAndAdded).links, {
    before: published.links,
    after: movedAndAdded.links,
    reordered: true,
    removed: 0,
    added: 1,
  })
  // Removing one of two equal links is not a move.
  const repeated = { ...comparisonProfile, links: [instagram, telegram, instagram] }
  assert.deepEqual(compareProfiles(repeated, { ...comparisonProfile, links: [instagram, telegram] }).links, {
    before: [instagram],
    after: [],
    reordered: false,
    removed: 1,
    added: 0,
  })
  assert.deepEqual(compareProfiles(published, published), { fields: [], links: null, courses: null })
})

void test("association email stays optional and separate from the public profile", () => {
  const reason = "Sono referente dell’associazione."
  assert.equal(withAssociationEmail(reason, ""), reason)
  assert.deepEqual(readAssociationEmail(reason), { email: "", explanation: reason })
  const evidence = withAssociationEmail(reason, "  nome@cres.it  ")
  assert.deepEqual(readAssociationEmail(evidence), { email: "nome@cres.it", explanation: reason })
  assert.throws(() => withAssociationEmail(reason, "@cres.it"), /indirizzo email valido/)
  assert.throws(() => withAssociationEmail("a".repeat(4000), "nome@cres.it"), /Accorcia la motivazione/)
  const publicEmail = "info@associazione.it"
  const registration = createSchema.parse({
    profile: {
      name: "Associazione",
      acronym: "",
      descriptionIt: "",
      descriptionEn: "",
      email: publicEmail,
      logo: null,
      links: [],
    },
    explanation: evidence,
    submit: true,
    commandId: randomUUID(),
  })
  assert.equal(registration.profile.email, publicEmail)
  assert.equal(readAssociationEmail(registration.explanation).email, "nome@cres.it")
})

void test("an access applicant’s association email is visible to the reviewer and stays private from other representatives", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicant = { sub: "applicant", name: "Applicant", email: "applicant@example.org" }
  const operator = { sub: "operator", name: "Operator", email: "operator@example.org" }
  const representative = { sub: "sample-responsible", name: "Representative", email: "member@example.org" }
  const fixture = createPortalFixture(applicant, "operator")
  const { service } = fixture
  const [{ id, revision }] = await service.directory()
  const email = "nome@cres.it"
  await service.command(fixture.viewer(applicant, []), {
    action: "access",
    id,
    revision,
    commandId: randomUUID(),
    explanation: withAssociationEmail("Sono referente.", email),
  })

  const reviewerView = await service.get(fixture.viewer(operator, ["admin:access", "associations:review"]), id)
  assert.equal(readAssociationEmail(reviewerView.requests[0].explanation).email, email)
  assert.notEqual(reviewerView.publishedProfile.email, email)
  const representativeView = await service.get(fixture.viewer(representative, []), id)
  assert.deepEqual(representativeView.requests, [])
})

void test("registration normalizes names, preserves valid links, and rejects NULs", () => {
  const value = {
    profile: {
      name: " Associazione ",
      acronym: "",
      descriptionIt: "Descrizione",
      descriptionEn: "Description",
      logo: null,
      email: "",
      links: [{ platform: "website", label: "Sito", url: "https://example.org" }],
    },
    explanation: "Rappresento l’associazione",
    submit: false,
    commandId: randomUUID(),
  }
  const parsed = createSchema.parse(value)
  assert.equal(parsed.profile.name, "Associazione")
  assert.deepEqual(parsed.profile.links, value.profile.links)
  assert.equal(createSchema.safeParse({ ...value, profile: { ...value.profile, name: "A\u0000B" } }).success, false)
  assert.throws(
    () => parseForm(createSchema, { ...value, profile: { ...value.profile, descriptionEn: "a".repeat(20001) } }),
    /Descrizione inglese.*troppo lungo/
  )
})

void test("server save messages explain common failures without echoing unexpected details", () => {
  assert.match(
    portalSubmissionError("You already have ten registration drafts or requests. Contact PoliNetwork.", "Riprova"),
    /limite/
  )
  assert.equal(portalSubmissionError("Unexpected database error", "Riprova"), "Riprova")
})

void test("invitation state expires and cannot be exchanged under another handle", async () => {
  const first = randomUUID()
  const second = randomUUID()
  const secret = randomUUID()
  const state = { token: "A".repeat(43), expiresAt: 2000 }
  const sealed = await sealInvitationState(state, first, secret)
  assert.equal(sealed.includes(state.token), false)
  assert.deepEqual(await openInvitationState(sealed, first, secret, 1000), state)
  assert.equal(await openInvitationState(sealed, first, secret, 2000), null)
  assert.equal(await openInvitationState(sealed, second, secret, 1000), null)
})

void test("body limit checks a lengthless request before parsing and preserves an accepted body", async () => {
  const streamRequest = (...chunks) =>
    new Request("https://example.org", {
      method: "POST",
      body: new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
          controller.close()
        },
      }),
      duplex: "half",
    })
  const allowed = streamRequest("abc", "def")
  assert.equal(await withinRequestSize(allowed, 6), true)
  assert.equal(await allowed.text(), "abcdef")
  assert.equal(await withinRequestSize(streamRequest("abc", "defg"), 6), false)
})

void test("archiving ends representations and pending invitations through reactivation", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operator = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operator, "operator")
  const { service } = fixture
  const approver = fixture.viewer(operator, ["admin:access", "associations:review"])
  const [{ id, revision }] = await service.directory()
  await service.command(approver, {
    action: "invite",
    id,
    revision,
    email: "invitee@example.org",
    role: "collaborator",
    explanation: "Verified",
    commandId: randomUUID(),
  })
  const before = await service.get(approver, id)
  assert.ok(before.members.some((member) => member.active))
  await service.command(approver, {
    action: "status",
    id,
    revision: before.revision,
    status: "archived",
    hide: true,
    reason: "Archive",
    commandId: randomUUID(),
  })
  const archived = await service.get(approver, id)
  assert.ok(archived.members.every((member) => !member.active))
  assert.equal(archived.requests[0].status, "withdrawn")
  await service.command(approver, {
    action: "status",
    id,
    revision: archived.revision,
    status: "active",
    hide: false,
    reason: "Reactivate",
    commandId: randomUUID(),
  })
  assert.ok((await service.get(approver, id)).members.every((member) => !member.active))
  assert.deepEqual(await service.directory(), [])
})

void test("event times are entered and shown in Rome time, whatever the server's timezone", async () => {
  const { romeMoment, romeParts, romeTimeExists } = await import("../src/features/association-portal/portal-dates.ts")
  // The hour skipped when clocks go forward does not exist; the repeated one, when they go back, does.
  assert.equal(romeTimeExists("2027-03-28", "02:30"), false)
  assert.equal(romeTimeExists("2027-03-28", "03:30"), true)
  assert.equal(romeTimeExists("2027-10-31", "02:30"), true)
  assert.equal(romeMoment("2026-07-10", "18:30"), "2026-07-10T16:30:00.000Z")
  assert.equal(romeMoment("2026-12-10", "18:30"), "2026-12-10T17:30:00.000Z")
  assert.equal(romeMoment("2026-12-10", ""), "2026-12-09T23:00:00.000Z")
  assert.equal(romeMoment("", "18:30"), null)
  assert.deepEqual(romeParts("2026-07-10T16:30:00.000Z"), { day: "2026-07-10", time: "18:30" })
  assert.deepEqual(romeParts("2026-03-29T00:30:00Z"), { day: "2026-03-29", time: "01:30" })
  assert.deepEqual(romeParts(null), { day: "", time: "" })
  // Across the change to summer time, a round trip gives back the same wall time.
  for (const time of ["01:00", "03:00", "12:00", "23:59"])
    assert.deepEqual(romeParts(romeMoment("2026-03-29", time)), { day: "2026-03-29", time })
})

void test("representatives never send an event decision or an internal note", async () => {
  const { eventOperatorActions, isEventOperatorAction, isEventRepresentativeCommand } =
    await import("../src/features/association-portal/portal.contract.ts")
  for (const action of eventOperatorActions) {
    assert.equal(isEventOperatorAction(action), true)
    assert.equal(isEventRepresentativeCommand({ action }), false)
  }
  for (const action of ["save", "submit", "withdraw", "respondCollaboration", "cancel", "delete"])
    assert.equal(isEventRepresentativeCommand({ action }), true)
  assert.equal(isEventRepresentativeCommand({ action: "comment", internal: false }), true)
  assert.equal(isEventRepresentativeCommand({ action: "comment", internal: true }), false)
  assert.equal(isEventRepresentativeCommand({ action: "something-new" }), false)
})

void test("event refusals are shown in Italian, unknown ones as the fallback", () => {
  assert.equal(
    portalSubmissionError("The event changed. Reload before continuing.", "Riprova"),
    "L’evento è cambiato. Ricarica la pagina prima di continuare."
  )
  assert.equal(
    portalSubmissionError("Add the venue, or mark the event as online", "Riprova"),
    "Indica il luogo, oppure segna l’evento come online."
  )
})

void test("the event fixture follows the backend: draft, review, edits after approval, cancel and delete", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const { service, events } = createPortalFixture(operatorUser, "operator", { samples: true })
  const operator = { ...operatorUser, operator: true }
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const beta = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const stranger = { sub: "stranger", name: "Stranger", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const starts = new Date(Date.now() + 7 * 86_400_000).toISOString()
  const content = {
    title: "Torneo",
    descriptionIt: "Descrizione",
    descriptionEn: "Description",
    startsAt: starts,
    endsAt: null,
    online: false,
    venue: "",
    link: "",
    poster: null,
    coOrganizerIds: [partner.id],
  }
  const id = randomUUID()
  assert.deepEqual(await events.create(responsible, { id, associationId: alfa.id, content }), { id, replayed: false })
  // A retry with the same ID finds the event the first attempt made.
  assert.deepEqual(await events.create(responsible, { id, associationId: alfa.id, content }), { id, replayed: true })
  await assert.rejects(
    events.create(stranger, { id: randomUUID(), associationId: alfa.id, content }),
    /active association/
  )
  await assert.rejects(
    events.create(responsible, {
      id: randomUUID(),
      associationId: alfa.id,
      content: { ...content, coOrganizerIds: [alfa.id] },
    }),
    /co-organizers among the other active associations/
  )

  let event = await events.get(responsible, id)
  assert.equal(event.status, "draft")
  assert.equal(event.canSubmit, true)
  await assert.rejects(events.command(responsible, { id, revision: event.revision, action: "submit" }), /venue/)
  await events.command(responsible, {
    id,
    revision: event.revision,
    action: "save",
    content: { ...content, venue: "Aula 1" },
  })
  await assert.rejects(events.command(responsible, { id, revision: event.revision, action: "submit" }), /changed/)
  event = await events.get(responsible, id)
  await events.command(responsible, { id, revision: event.revision, action: "submit" })

  // A responsible of the invited association can reply, while editing stays with the owner.
  const shared = await events.get(beta, id)
  assert.equal(shared.coOrganizer, true)
  assert.equal(shared.coOrganizers[0].canRespond, true)
  assert.equal(shared.canEdit || shared.canComment || shared.canDelete, false)
  assert.ok((await events.list(beta, partner.id)).some((e) => e.id === id))
  await assert.rejects(events.command(beta, { id, revision: shared.revision, action: "withdraw" }), /owner association/)
  await assert.rejects(events.get(stranger, id), /Event not found/)

  event = await events.get(operator, id)
  assert.ok((await events.queue(operator, "submitted")).some((e) => e.id === id))
  await assert.rejects(events.queue(responsible), /approval is required/)
  await assert.rejects(
    events.command(responsible, { id, revision: event.revision, action: "approve", note: "" }),
    /approval/
  )
  await events.command(operator, {
    id,
    revision: event.revision,
    action: "comment",
    note: "Solo per noi",
    internal: true,
  })
  event = await events.get(operator, id)
  await assert.rejects(
    events.command(operator, { id, revision: event.revision, action: "approve", note: "" }),
    /must confirm/
  )
  await events.command(beta, {
    id,
    revision: event.revision,
    action: "respondCollaboration",
    associationId: partner.id,
    accept: true,
  })
  event = await events.get(operator, id)
  await events.command(operator, { id, revision: event.revision, action: "approve", note: "" })
  assert.equal(
    (await events.get(responsible, id)).transitions.some((t) => t.internal),
    false
  )
  assert.equal(
    (await events.get(operator, id)).transitions.some((t) => t.internal),
    true
  )

  // A responsible's edit to an approved event sends it back to PoliNetwork.
  event = await events.get(responsible, id)
  assert.equal(event.canEdit, true)
  await events.command(responsible, {
    id,
    revision: event.revision,
    action: "save",
    content: { ...content, venue: "Aula 2" },
  })
  event = await events.get(operator, id)
  assert.equal(event.status, "submitted")
  assert.equal(event.coOrganizers[0].decision, null)
  await events.command(beta, {
    id,
    revision: event.revision,
    action: "respondCollaboration",
    associationId: partner.id,
    accept: true,
  })
  event = await events.get(operator, id)
  await events.command(operator, { id, revision: event.revision, action: "approve", note: "" })
  event = await events.get(responsible, id)
  assert.equal(event.canCancel, true)
  await events.command(responsible, { id, revision: event.revision, action: "cancel", note: "Pioggia" })
  event = await events.get(operator, id)
  assert.equal(event.status, "cancelled")
  assert.equal(event.canCancel, false)
  await events.command(operator, { id, revision: event.revision, action: "delete", note: "" })
  await assert.rejects(events.get(responsible, id), /Event not found/)
  assert.equal(
    (await events.list(responsible, alfa.id)).some((e) => e.id === id),
    false
  )
})

void test("the event fixture follows the backend's review fixes", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const { service, events } = createPortalFixture(operatorUser, "operator", { samples: true })
  const operator = { ...operatorUser, operator: true }
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const content = {
    title: "Torneo",
    descriptionIt: "Descrizione",
    descriptionEn: "Description",
    startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    endsAt: null,
    online: false,
    venue: "Aula 1",
    link: "",
    poster: null,
    coOrganizerIds: [partner.id],
  }
  const submitted = async () => {
    const id = randomUUID()
    await events.create(responsible, { id, associationId: alfa.id, content })
    await events.command(responsible, { id, revision: 0, action: "submit" })
    return id
  }

  // Posters only from the fake's own upload; a retry with other content is refused instead of dropping it.
  await assert.rejects(
    events.create(responsible, {
      id: randomUUID(),
      associationId: alfa.id,
      content: { ...content, poster: "https://elsewhere.example/poster.png" },
    }),
    /Upload the poster through the portal/
  )
  const retried = randomUUID()
  await events.create(responsible, { id: retried, associationId: alfa.id, content })
  await assert.rejects(
    events.create(responsible, { id: retried, associationId: alfa.id, content: { ...content, title: "Altro" } }),
    /already saved/
  )

  // Two commands on the same revision: the second is refused, not written over the first.
  const comment = (note) => events.command(responsible, { id: retried, revision: 0, action: "comment", note })
  const results = await Promise.allSettled([comment("Primo"), comment("Secondo")])
  assert.deepEqual(
    results.map((r) => r.status),
    ["fulfilled", "rejected"]
  )
  assert.equal((await events.get(responsible, retried)).transitions.filter((t) => t.kind === "comment").length, 1)

  // An operator who is also a responsible of the co-organizer (Associazione Beta) still decides as PoliNetwork, once
  // Beta has confirmed the collaboration as a representative.
  const partnerResponsible = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const operatorPartner = { ...partnerResponsible, operator: true }
  const id = await submitted()
  await events.command(partnerResponsible, {
    id,
    revision: (await events.get(partnerResponsible, id)).revision,
    action: "respondCollaboration",
    associationId: partner.id,
    accept: true,
  })
  const view = await events.get(operatorPartner, id)
  assert.equal(view.coOrganizer, false)
  await events.command(operatorPartner, { id, revision: view.revision, action: "approve", note: "" })
  assert.equal((await events.get(operator, id)).status, "approved")

  // A responsible can still delete it; no one sees it afterwards (the backend's tests check the history entry).
  await events.command(responsible, { id, revision: view.revision + 1, action: "delete", note: "Doppione" })
  await assert.rejects(events.get(operator, id), /Event not found/)
})

void test("the event fixture keeps the approved version online and lets PoliNetwork override consent", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const { service, events } = createPortalFixture(operatorUser, "operator", { samples: true })
  const operator = { ...operatorUser, operator: true }
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const beta = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const content = {
    title: "Torneo",
    descriptionIt: "Descrizione",
    descriptionEn: "Description",
    startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    endsAt: null,
    online: false,
    venue: "Aula 1",
    link: "",
    poster: null,
    coOrganizerIds: [partner.id],
  }
  const id = randomUUID()
  const revision = async () => (await events.get(operator, id)).revision

  // Co-organizers see the event only from its first submission.
  await events.create(responsible, { id, associationId: alfa.id, content })
  await assert.rejects(events.get(beta, id), /Event not found/)
  await events.command(responsible, { id, revision: 0, action: "submit" })
  assert.equal((await events.get(beta, id)).coOrganizer, true)

  // Without every confirmation, approval needs the override and a reason; the website credits nobody unconfirmed.
  await assert.rejects(
    events.command(operator, { id, revision: await revision(), action: "approve", note: "" }),
    /must confirm/
  )
  await assert.rejects(
    events.command(operator, { id, revision: await revision(), action: "approve", note: "", overrideConsent: true }),
    /Explain why/
  )
  await events.command(operator, {
    id,
    revision: await revision(),
    action: "approve",
    note: "Beta non risponde da due settimane",
    overrideConsent: true,
  })
  let event = await events.get(responsible, id)
  assert.equal(event.status, "approved")
  assert.deepEqual(event.published.coOrganizers, [])

  // A change goes back to review while the approved version stays online; co-organizers keep read-only access.
  await events.command(responsible, {
    id,
    revision: event.revision,
    action: "save",
    content: { ...content, venue: "Aula 2" },
  })
  event = await events.get(operator, id)
  assert.equal(event.status, "submitted")
  assert.equal(event.content.venue, "Aula 2")
  assert.equal(event.published.content.venue, "Aula 1")
  const shared = await events.get(beta, id)
  assert.equal(shared.canEdit || shared.canDelete, false)

  // Rejecting the change restores the approved version.
  await events.command(operator, { id, revision: event.revision, action: "reject", note: "Aula non disponibile" })
  event = await events.get(responsible, id)
  assert.equal(event.status, "approved")
  assert.equal(event.content.venue, "Aula 1")
  assert.equal(event.transitions.at(-1).kind, "restored")
})

void test("representatives see the new refusals in Italian", () => {
  for (const message of [
    "The event is already over",
    "Upload the poster through the portal",
    "Upload the logo through the portal",
    "The event was already saved. Reload it before changing it.",
    "Poster upload is temporarily unavailable",
    "Explain why the event is published without every co-organizer's confirmation",
  ])
    assert.notEqual(portalSubmissionError(message, "fallback"), "fallback", message)
})

void test("the poster upload is size-limited before its body is read, like the logo", async () => {
  const source = await readFile(new URL("../src/start.ts", import.meta.url), "utf8")
  assert.match(source, /uploadPortalPoster\.url/)
  assert.match(source, /withinRequestSize\(request, POSTER_MAX_BYTES \+ 16 \* 1024\)/)
})

void test("the event fixture lets the Direttivo create its own events, asking the associations involved", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const { service, events } = createPortalFixture(operatorUser, "operator", { samples: true })
  const operator = { ...operatorUser, operator: true }
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const beta = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const content = {
    title: "Festa",
    descriptionIt: "Descrizione",
    descriptionEn: "Description",
    startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    endsAt: null,
    online: true,
    venue: "",
    link: "",
    poster: null,
    coOrganizerIds: [],
  }
  // PoliNetwork's own: published as soon as it is sent.
  const own = randomUUID()
  await assert.rejects(
    events.createAsPoliNetwork(responsible, { id: own, associationId: null, content }),
    /PoliNetwork approval/
  )
  await events.createAsPoliNetwork(operator, { id: own, associationId: null, content })
  let event = await events.get(operator, own)
  assert.deepEqual([event.associationId, event.associationName, event.managedBy], [null, "PoliNetwork", "polinetwork"])
  await events.command(operator, { id: own, revision: event.revision, action: "submit" })
  assert.equal((await events.get(operator, own)).status, "approved")

  // Organized by Alfa with Beta: both must confirm, and the last confirmation publishes it.
  const shared = randomUUID()
  await events.createAsPoliNetwork(operator, {
    id: shared,
    associationId: alfa.id,
    content: { ...content, coOrganizerIds: [partner.id] },
  })
  await assert.rejects(events.get(responsible, shared), /not found/i)
  event = await events.get(operator, shared)
  await events.command(operator, { id: shared, revision: event.revision, action: "submit" })
  event = await events.get(responsible, shared)
  assert.deepEqual(
    [event.coOrganizer, event.canEdit, event.organizerConsent],
    [true, false, { decision: null, canRespond: true }]
  )
  await assert.rejects(
    events.command(operator, { id: shared, revision: event.revision, action: "changes", note: "No" }),
    /not reviewed/
  )
  await events.command(responsible, {
    id: shared,
    revision: event.revision,
    action: "respondCollaboration",
    associationId: alfa.id,
    accept: true,
  })
  event = await events.get(beta, shared)
  assert.equal(event.status, "submitted")
  await events.command(beta, {
    id: shared,
    revision: event.revision,
    action: "respondCollaboration",
    associationId: partner.id,
    accept: true,
  })
  event = await events.get(operator, shared)
  assert.equal(event.status, "approved")
  assert.equal(event.transitions.at(-1)?.actorName, "PoliNetwork")

  // The Direttivo cannot publish before every association answered: only the Master Admin's bypass does, crediting them.
  const direct = randomUUID()
  await events.createAsPoliNetwork(operator, {
    id: direct,
    associationId: alfa.id,
    content: { ...content, coOrganizerIds: [partner.id] },
  })
  event = await events.get(operator, direct)
  assert.equal(event.canPublish, false)
  await assert.rejects(
    events.command(operator, { id: direct, revision: event.revision, action: "publish" }),
    /Every association must answer before the event is published/
  )
  const masterAdmin = { ...operator, override: true }
  event = await events.get(masterAdmin, direct)
  assert.equal(event.canPublish, true)
  await assert.rejects(
    events.command(responsible, { id: direct, revision: event.revision, action: "publish" }),
    /not found/i
  )
  await events.command(masterAdmin, { id: direct, revision: event.revision, action: "publish" })
  event = await events.get(operator, direct)
  assert.deepEqual(
    [event.status, event.canPublish, event.organizerConsent?.decision, event.published?.coOrganizers.map((c) => c.id)],
    ["approved", false, "polinetwork", [partner.id]]
  )
  assert.equal(event.transitions.at(-1)?.note, "Pubblicato senza attendere la risposta di tutte le associazioni.")
})

void test("the portal fixture follows the backend for the Direttivo's direct changes, merges and deletions", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const [alfa, beta] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const send = async (id, command) =>
    service.command(approver, {
      ...command,
      id,
      revision: (await service.get(approver, id)).revision,
      commandId: randomUUID(),
    })

  // The profile, a role and a new representative change at once.
  const current = await service.get(approver, alfa.id)
  await send(alfa.id, { action: "publish", profile: { ...current.profile, acronym: "AL" }, note: "" })
  assert.equal((await service.get(approver, alfa.id)).publishedProfile?.acronym, "AL")
  await assert.rejects(
    send(alfa.id, { action: "role", sub: "sample-responsible", role: "collaborator", reason: "Passaggio" }),
    /Name another responsible first/
  )
  await assert.rejects(
    send(alfa.id, { action: "add", email: "nobody@example.org", role: "collaborator", reason: "Nuovo" }),
    /No account uses this address/
  )
  await send(alfa.id, { action: "add", email: "luca@example.org", role: "responsible", reason: "Nuovo" })
  await send(alfa.id, { action: "role", sub: "sample-responsible", role: "collaborator", reason: "Passaggio" })
  const members = (await service.get(approver, alfa.id)).members.filter((m) => m.active)
  assert.deepEqual(
    members.map((m) => [m.name, m.role]),
    [
      ["Giulia Bianchi", "collaborator"],
      ["Sara Conti", "collaborator"],
      ["Luca Ferri", "responsible"],
    ]
  )

  // Merging Beta into Alfa moves its representative and events; Beta is deleted for good.
  const betaEvents = (await events.list(approver, beta.id)).filter((e) => e.associationId === beta.id)
  assert.ok(betaEvents.length > 0)
  await send(beta.id, { action: "merge", destinationId: alfa.id, reason: "Doppione" })
  const merged = await service.get(approver, beta.id)
  assert.deepEqual([merged.mergedInto, merged.status, merged.published], [alfa.id, "archived", false])
  assert.ok((await service.get(approver, alfa.id)).members.some((m) => m.name === "Marco Rossi" && m.active))
  for (const e of betaEvents) assert.equal((await events.get(approver, e.id)).associationId, alfa.id)
  await assert.rejects(send(beta.id, { action: "restore", reason: "No" }), /cannot be restored/)

  // Deleting Alfa hides it and its events from everyone but the approvers; restoring brings it back archived.
  await send(alfa.id, { action: "delete", reason: "Chiusa" })
  await assert.rejects(service.get(responsible, alfa.id), /not found/i)
  assert.deepEqual(await service.directory(), [])
  assert.equal((await events.get(approver, betaEvents[0].id).catch(() => null)) ?? null, null)
  await send(alfa.id, { action: "restore", reason: "Errore" })
  const restored = await service.get(approver, alfa.id)
  assert.deepEqual([restored.deletedAt, restored.status], [null, "archived"])
  assert.equal((await events.get(approver, betaEvents[0].id)).id, betaEvents[0].id)
})

void test("every refusal the portal fixture shares with the backend has an Italian translation", async () => {
  // The fixture throws the backend's own messages, so a refusal added to both without a translation fails here.
  const messages = new Set()
  for (const file of ["portal.fake-service.server.ts", "portal.fake-events.server.ts", "portal.fake.server.ts"]) {
    const source = (
      await readFile(new URL(`../src/features/association-portal/${file}`, import.meta.url), "utf8")
    ).replaceAll("${MAX_REPRESENTATIVES}", "10")
    const calls = [...source.matchAll(/(?<!function )\bfail\(|new TRPCError\(/g)].map((m) =>
      argumentsOf(source, m.index + m[0].length - 1)
    )
    for (const call of calls) {
      const literals = [...call.matchAll(/(["`])((?:(?!\1).)+)\1/g)].map((m) => m[2])
      // A refusal without a message of its own reads as its code.
      const named = literals.filter((text) => text.includes(" "))
      if (named.length) for (const text of named) messages.add(text)
      else if (call.includes("code:")) messages.add(literals[0])
    }
  }
  assert.ok(messages.size > 90, `only ${messages.size} messages found`)
  for (const message of messages)
    assert.notEqual(portalSubmissionError(message, "fallback"), "fallback", `untranslated: ${message}`)
})

void test("the Direttivo's association commands reach the dashboard in Italian", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const [alfa] = await fixture.service.directory()
  const refused = await fixture.service
    .command(approver, {
      action: "merge",
      id: alfa.id,
      revision: alfa.revision,
      destinationId: alfa.id,
      reason: "Doppione",
      commandId: randomUUID(),
    })
    .then(
      () => null,
      (error) => error
    )
  assert.equal(refused?.message, "Choose a different association")
  assert.equal(portalSubmissionError(refused.message, PORTAL_COMMAND_FALLBACK), "Scegli un’altra associazione.")
  // Translated once on the server, the browser's second pass keeps it; the generic sentence gives way to the caller's.
  assert.equal(portalSubmissionError("Scegli un’altra associazione.", "Riprova."), "Scegli un’altra associazione.")
  assert.equal(portalSubmissionError(PORTAL_COMMAND_FALLBACK, "Riprova."), "Riprova.")
  assert.equal(portalSubmissionError('relation "x" does not exist', PORTAL_COMMAND_FALLBACK), PORTAL_COMMAND_FALLBACK)
  assert.doesNotMatch(PORTAL_COMMAND_FALLBACK, /stessa operazione/)

  // Every server function that changes something passes the backend's refusal through the translation.
  for (const file of ["portal.functions.ts", "event.functions.ts", "portal-review.functions.ts"]) {
    const source = await readFile(new URL(`../src/features/association-portal/${file}`, import.meta.url), "utf8")
    for (const fn of source.split(/^export const /m).slice(1)) {
      if (!fn.includes('method: "POST"')) continue
      assert.match(fn, /portalSubmissionError\(/, `${file}: ${fn.slice(0, fn.indexOf(" "))} shows untranslated errors`)
    }
  }
})

void test("a typed name confirms however the keyboard wrote quotes, spaces and capitals", () => {
  assert.equal(sameTypedName("  l'associazione  \u00a0 alfa ", "L’Associazione Alfa"), true)
  assert.equal(sameTypedName("L`Aula «Magna»", 'l\u2019aula "magna"'), true)
  assert.equal(sameTypedName("Cafe\u0301", "Café"), true)
  assert.equal(sameTypedName("ＡＬＦＡ", "Alfa"), true)
  assert.equal(sameTypedName("Alfa Beta", "AlfaBeta"), false)
  assert.equal(sameTypedName("", "Alfa"), false)
})

void test("the Direttivo's sample event went online without a review, and a retried creation skips the checks", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const festa = (await events.queue(approver)).find((e) => e.content.title === "Festa di inizio anno")
  assert.deepEqual(
    festa.transitions.map((t) => [t.from, t.to]),
    [
      [null, "draft"],
      ["draft", "approved"],
    ]
  )

  // A retry finds the event it made even though its organizer was suspended in between, as in the backend.
  const [alfa] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const content = { ...EMPTY_CONTENT, title: "Festa" }
  const id = randomUUID()
  assert.deepEqual(await events.createAsPoliNetwork(approver, { id, associationId: alfa.id, content }), {
    id,
    replayed: false,
  })
  await service.command(approver, {
    action: "status",
    id: alfa.id,
    revision: (await service.get(approver, alfa.id)).revision,
    status: "suspended",
    hide: false,
    reason: "Verifica",
    commandId: randomUUID(),
  })
  assert.deepEqual(await events.createAsPoliNetwork(approver, { id, associationId: alfa.id, content }), {
    id,
    replayed: true,
  })
  await assert.rejects(
    events.createAsPoliNetwork(approver, { id: randomUUID(), associationId: alfa.id, content }),
    /Choose an active association as the organizer/
  )
})

/** The text between the parenthesis at `open` and the one closing it, skipping those inside string literals. */
function argumentsOf(source, open) {
  let depth = 0
  let quote = null
  for (let i = open; i < source.length; i++) {
    const c = source[i]
    if (quote) {
      if (c === "\\") i++
      else if (c === quote) quote = null
    } else if (c === '"' || c === "`") quote = c
    else if (c === "(") depth++
    else if (c === ")" && --depth === 0) return source.slice(open + 1, i)
  }
  throw new Error(`Unclosed call at ${open}`)
}

const EMPTY_CONTENT = {
  title: "",
  descriptionIt: "",
  descriptionEn: "",
  startsAt: null,
  endsAt: null,
  online: true,
  venue: "",
  link: "",
  poster: null,
  coOrganizerIds: [],
}

void test("a change that names a new association asks only it, and the published version stays", async (t) => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const { service, events } = createPortalFixture(operatorUser, "operator", { samples: true })
  const operator = { ...operatorUser, operator: true }
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const beta = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const content = { ...EMPTY_CONTENT, ...COMPLETE_CONTENT }
  const id = randomUUID()
  await events.createAsPoliNetwork(operator, { id, associationId: alfa.id, content })
  let event = await events.get(operator, id)
  await events.command(operator, { id, revision: event.revision, action: "submit" })
  event = await events.get(responsible, id)
  await events.command(responsible, {
    id,
    revision: event.revision,
    action: "respondCollaboration",
    associationId: alfa.id,
    accept: true,
  })
  event = await events.get(operator, id)
  assert.equal(event.status, "approved")

  // Changing the venue only: online at once.
  await events.command(operator, {
    id,
    revision: event.revision,
    action: "save",
    content: { ...event.content, venue: "Aula 2" },
  })
  event = await events.get(operator, id)
  assert.deepEqual([event.status, event.published?.content.venue], ["approved", "Aula 2"])

  // Naming Beta: only Beta is asked, Alfa's answer stands and the website keeps the version without Beta.
  const info = t.mock.method(console, "info", () => {})
  await events.command(operator, {
    id,
    revision: event.revision,
    action: "save",
    content: { ...event.content, venue: "Aula 3", coOrganizerIds: [partner.id] },
  })
  const invitations = info.mock.calls.filter(({ arguments: [label] }) => label === "[agent] Mail eventi:")
  assert.deepEqual(
    invitations.map(({ arguments: [, outcome] }) => outcome),
    ["collaboration-invite"]
  )
  info.mock.restore()
  event = await events.get(operator, id)
  assert.deepEqual(
    [event.status, event.organizerConsent?.decision, event.coOrganizers.map((c) => c.decision)],
    ["submitted", "confirmed", [null]]
  )
  assert.deepEqual([event.published?.content.venue, event.published?.content.coOrganizerIds], ["Aula 2", []])
  event = await events.get(beta, id)
  await events.command(beta, {
    id,
    revision: event.revision,
    action: "respondCollaboration",
    associationId: partner.id,
    accept: true,
  })
  event = await events.get(operator, id)
  assert.deepEqual(
    [event.status, event.published?.content.venue, event.published?.coOrganizers.map((c) => c.id)],
    ["approved", "Aula 3", [partner.id]]
  )
})

void test("withdrawing a Direttivo's event keeps the refusals, and sending it again asks everyone", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const { service, events } = createPortalFixture(operatorUser, "operator", { samples: true })
  const operator = { ...operatorUser, operator: true }
  const beta = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const id = randomUUID()
  const content = { ...EMPTY_CONTENT, ...COMPLETE_CONTENT, coOrganizerIds: [partner.id] }
  await events.createAsPoliNetwork(operator, { id, associationId: alfa.id, content })
  let event = await events.get(operator, id)
  await events.command(operator, { id, revision: event.revision, action: "submit" })
  event = await events.get(beta, id)
  await events.command(beta, {
    id,
    revision: event.revision,
    action: "respondCollaboration",
    associationId: partner.id,
    accept: false,
  })
  event = await events.get(operator, id)
  await events.command(operator, { id, revision: event.revision, action: "withdraw" })
  event = await events.get(operator, id)
  assert.deepEqual(
    [event.status, event.organizerConsent?.decision, event.coOrganizers.map((c) => c.decision), event.canPublish],
    ["draft", null, ["declined"], false]
  )
  await events.command(operator, { id, revision: event.revision, action: "submit" })
  event = await events.get(operator, id)
  assert.deepEqual(
    [event.status, event.organizerConsent?.decision, event.coOrganizers.map((c) => c.decision)],
    ["submitted", null, [null]]
  )
})

void test("a deleted co-organizer leaves the Direttivo's event", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const [, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const id = randomUUID()
  const content = { ...EMPTY_CONTENT, ...COMPLETE_CONTENT, coOrganizerIds: [partner.id] }
  await events.createAsPoliNetwork(approver, { id, associationId: null, content })
  await service.command(approver, {
    action: "delete",
    id: partner.id,
    revision: (await service.get(approver, partner.id)).revision,
    reason: "Doppione",
    commandId: randomUUID(),
  })
  let event = await events.get(approver, id)
  assert.deepEqual([event.content.coOrganizerIds, event.coOrganizers], [[], []])
  // A save that still names it, from a page loaded before the deletion, drops it; with no one to ask, sending publishes.
  await events.command(approver, { id, revision: event.revision, action: "save", content })
  event = await events.get(approver, id)
  assert.equal(event.canPublish, true)
  await events.command(approver, { id, revision: event.revision, action: "submit" })
  event = await events.get(approver, id)
  assert.deepEqual([event.status, event.published?.content.coOrganizerIds], ["approved", []])
})

void test("two overlapping registrations with one command ID make a single association", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicantUser = { sub: "local-applicant", name: "Applicant", email: "applicant@example.org" }
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator")
  const { service } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const applicant = fixture.viewer(applicantUser, [])
  const named = async () =>
    (await service.list(approver)).associations.filter((a) => a.name === "Associazione Epsilon").length
  const input = {
    profile: { ...PROFILE, name: "Associazione Epsilon" },
    explanation: "Sono il presidente",
    submit: true,
    commandId: randomUUID(),
  }
  const [first, second] = await Promise.all([service.create(applicant, input), service.create(applicant, input)])
  assert.equal(first.id, second.id)
  assert.equal(await named(), 1)
  assert.equal((await service.create(applicant, input)).id, first.id)
})

void test("an applicant sends the public profile as a second request, approved after the registration", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicantUser = { sub: "local-applicant", name: "Applicant", email: "applicant@example.org" }
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator")
  const { service } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const applicant = fixture.viewer(applicantUser, [])
  const registrationProfile = { ...PROFILE, name: "Associazione Delta", descriptionIt: "", descriptionEn: "" }
  const { id } = await service.create(applicant, {
    profile: registrationProfile,
    explanation: "Sono il presidente",
    submit: true,
    commandId: randomUUID(),
  })
  const send = async (viewer, command) =>
    service.command(viewer, {
      ...command,
      id,
      revision: (await service.get(approver, id)).revision,
      commandId: randomUUID(),
    })
  assert.deepEqual(
    [(await service.get(applicant, id)).canEdit, (await service.get(applicant, id)).canSubmit],
    [true, true]
  )
  const publicProfile = { ...registrationProfile, descriptionIt: "Attività", descriptionEn: "Activities" }
  await send(applicant, { action: "save", requestId: null, profile: publicProfile, explanation: "Prima pubblicazione" })
  let detail = await service.get(applicant, id)
  const [registration, content] = detail.requests
  assert.deepEqual([registration.kind, content.kind, detail.profile.descriptionIt], ["registration", "content", ""])
  await send(applicant, { action: "submit", requestId: content.id })
  await assert.rejects(
    send(approver, { action: "review", requestId: content.id, decision: "approve", reason: "Ok" }),
    /Register the association first/
  )
  await send(approver, { action: "review", requestId: registration.id, decision: "approve", reason: "Verificata" })
  assert.equal((await service.get(applicant, id)).published, false)
  await send(approver, { action: "review", requestId: content.id, decision: "approve", reason: "Ok" })
  detail = await service.get(applicant, id)
  assert.deepEqual([detail.publishedProfile?.descriptionEn, detail.role], ["Activities", "responsible"])
})

void test("an applicant still reads the profile closed with a rejected registration, and why", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicantUser = { sub: "local-applicant", name: "Applicant", email: "applicant@example.org" }
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator")
  const { service } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const applicant = fixture.viewer(applicantUser, [])
  const { id } = await service.create(applicant, {
    profile: { ...PROFILE, name: "Associazione Epsilon" },
    explanation: "Sono il presidente",
    submit: true,
    commandId: randomUUID(),
  })
  const send = async (viewer, command) =>
    service.command(viewer, {
      ...command,
      id,
      revision: (await service.get(approver, id)).revision,
      commandId: randomUUID(),
    })
  const publicProfile = {
    ...PROFILE,
    name: "Associazione Epsilon",
    descriptionIt: "Attività",
    descriptionEn: "Activities",
  }
  await send(applicant, { action: "save", requestId: null, profile: publicProfile, explanation: "Prima pubblicazione" })
  const [registration, content] = (await service.get(applicant, id)).requests
  await send(applicant, { action: "submit", requestId: content.id })
  await send(approver, { action: "review", requestId: registration.id, decision: "reject", reason: "Non verificata" })
  const detail = await service.get(applicant, id)
  const closed = detail.requests.find((q) => q.id === content.id)
  assert.deepEqual(
    [closed?.status, closed?.response, detail.canEdit],
    ["withdrawn", "Registrazione chiusa senza approvazione", false]
  )
})

void test("restoring a deleted application reopens its request; only approvers learn it was deleted", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicantUser = { sub: "local-applicant", name: "Applicant", email: "applicant@example.org" }
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator")
  const { service } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const applicant = fixture.viewer(applicantUser, [])
  const { id } = await service.create(applicant, {
    profile: { ...PROFILE, name: "Associazione Gamma" },
    explanation: "Sono il presidente",
    submit: true,
    commandId: randomUUID(),
  })
  const send = async (viewer, command) =>
    service.command(viewer, {
      ...command,
      id,
      revision: (await service.get(approver, id)).revision,
      commandId: randomUUID(),
    })
  const [registration] = (await service.get(approver, id)).requests
  await send(approver, { action: "delete", reason: "Spam?" })
  assert.equal((await service.get(approver, id)).requests[0].status, "withdrawn")
  await assert.rejects(send(applicant, { action: "submit", requestId: registration.id }), /Association not found/)
  await send(approver, { action: "restore", reason: "Non era spam" })
  const restored = await service.get(approver, id)
  assert.deepEqual(
    [restored.deletedAt, restored.status, restored.requests[0].status, restored.requests[0].response],
    [null, "pending", "submitted", ""]
  )

  // The Direttivo's profile publication waits for a suspended association to be reactivated.
  const [alfa] = await service.directory()
  const current = await service.get(approver, alfa.id)
  await service.command(approver, {
    action: "status",
    id: alfa.id,
    revision: current.revision,
    status: "suspended",
    hide: false,
    reason: "Verifica",
    commandId: randomUUID(),
  })
  await assert.rejects(
    service.command(approver, {
      action: "publish",
      id: alfa.id,
      revision: current.revision + 1,
      profile: current.profile,
      note: "",
      commandId: randomUUID(),
    }),
    /Reactivate the association before approving changes/
  )
})

void test("adding a representative frees the place of their pending request, and keeps the address out", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator")
  const { service } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const [{ id }] = await service.directory()
  const revision = async () => (await service.get(approver, id)).revision
  // One responsible and eight invitations: nine places taken. Luca's access request takes the tenth.
  for (let n = 1; n <= 8; n++)
    await service.command(approver, {
      action: "invite",
      id,
      revision: await revision(),
      email: `invitato${n}@example.org`,
      role: "collaborator",
      explanation: "Verificato",
      commandId: randomUUID(),
    })
  const luca = fixture.viewer({ sub: "sample-luca", name: "Luca Ferri", email: "luca@example.org" }, [])
  await service.command(luca, {
    action: "access",
    id,
    revision: await revision(),
    explanation: "Sono il tesoriere",
    commandId: randomUUID(),
  })
  const add = { action: "add", id, email: "luca@example.org", role: "collaborator", reason: "Tesoriere" }
  const commandId = randomUUID()
  await service.command(approver, { ...add, revision: await revision(), commandId })
  const added = await service.get(approver, id)
  assert.ok(added.members.some((m) => m.sub === "sample-luca" && m.active))
  assert.equal(added.requests.find((q) => q.kind === "access").status, "withdrawn")
  const history = added.events.at(-1)
  assert.match(history.detail ?? JSON.stringify(history), /Luca Ferri: collaboratore\. Tesoriere/)
  assert.doesNotMatch(JSON.stringify(added.events), /luca@example\.org/)
  // A retry answers as the first call did.
  assert.deepEqual(await service.command(approver, { ...add, revision: added.revision - 1, commandId }), {
    id,
    replayed: true,
  })

  // An address several accounts use is refused.
  fixture.addAccount({ sub: "sample-luca-2", name: "Luca Ferri", email: "luca@example.org" })
  await assert.rejects(
    service.command(approver, { ...add, revision: await revision(), commandId: randomUUID() }),
    /More than one account uses this address/
  )
})

void test("a merge invites the destination to the events still waiting for the merged association", async (t) => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const id = randomUUID()
  await events.createAsPoliNetwork(approver, {
    id,
    associationId: partner.id,
    content: { ...EMPTY_CONTENT, ...COMPLETE_CONTENT },
  })
  await events.command(approver, { id, revision: (await events.get(approver, id)).revision, action: "submit" })
  const info = t.mock.method(console, "info", () => {})
  await service.command(approver, {
    action: "merge",
    id: partner.id,
    destinationId: alfa.id,
    revision: (await service.get(approver, partner.id)).revision,
    reason: "Doppione",
    commandId: randomUUID(),
  })
  const invited = info.mock.calls.filter(({ arguments: [label] }) => label === "[agent] Mail eventi:")
  info.mock.restore()
  // Alfa's responsibles, Beta's own among them now that it moved there.
  assert.deepEqual(
    invited.map(({ arguments: [, outcome] }) => outcome),
    ["organizer-invite", "organizer-invite"]
  )
  const event = await events.get(approver, id)
  assert.deepEqual([event.associationId, event.status, event.organizerConsent?.decision], [alfa.id, "submitted", null])
})

void test("a deleted co-organizer is no longer waited for, nor brought back with the published version", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const beta = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const answer = async (viewer, id, associationId) =>
    events.command(viewer, {
      id,
      revision: (await events.get(viewer, id)).revision,
      action: "respondCollaboration",
      associationId,
      accept: true,
    })
  const content = { ...EMPTY_CONTENT, ...COMPLETE_CONTENT, coOrganizerIds: [alfa.id, partner.id] }
  const waiting = randomUUID()
  const published = randomUUID()
  for (const id of [waiting, published]) {
    await events.createAsPoliNetwork(approver, { id, associationId: null, content })
    await events.command(approver, { id, revision: (await events.get(approver, id)).revision, action: "submit" })
    await answer(responsible, id, alfa.id)
  }
  await answer(beta, published, partner.id)
  assert.equal((await events.get(approver, waiting)).canPublish, false)
  const remove = async (action) =>
    service.command(approver, {
      action,
      id: partner.id,
      revision: (await service.get(approver, partner.id)).revision,
      reason: "Prova",
      commandId: randomUUID(),
    })
  await remove("delete")
  assert.equal((await events.get(approver, waiting)).canPublish, true)
  await events.command(approver, {
    id: published,
    revision: (await events.get(approver, published)).revision,
    action: "cancel",
    note: "Rinviato",
  })
  await remove("restore")
  const cancelled = await events.get(approver, published)
  assert.deepEqual(
    [cancelled.content.coOrganizerIds, cancelled.published?.content.coOrganizerIds],
    [[alfa.id], [alfa.id]]
  )
})

void test("a merge that leaves a Direttivo's event with every answer a confirmation publishes it", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const id = randomUUID()
  const content = { ...EMPTY_CONTENT, ...COMPLETE_CONTENT, coOrganizerIds: [alfa.id, partner.id] }
  await events.createAsPoliNetwork(approver, { id, associationId: null, content })
  await events.command(approver, { id, revision: (await events.get(approver, id)).revision, action: "submit" })
  await events.command(responsible, {
    id,
    revision: (await events.get(responsible, id)).revision,
    action: "respondCollaboration",
    associationId: alfa.id,
    accept: true,
  })
  const before = await events.get(approver, id)
  await service.command(approver, {
    action: "merge",
    id: partner.id,
    destinationId: alfa.id,
    revision: (await service.get(approver, partner.id)).revision,
    reason: "Doppione",
    commandId: randomUUID(),
  })
  const event = await events.get(approver, id)
  assert.deepEqual([event.status, event.content.coOrganizerIds], ["approved", [alfa.id]])
  assert.equal(event.transitions.at(-1)?.actorName, "PoliNetwork")
  // A change read before the merge is refused as stale instead of writing the old associations back.
  await assert.rejects(
    events.command(approver, { id, revision: before.revision, action: "comment", note: "Nota", internal: true }),
    /changed/
  )
})

void test("the fixtures follow the backend's latest fixes for Direttivo events, merges and additions", async (t) => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const revision = async (viewer, id) => (await events.get(viewer, id)).revision
  const run = async (id, command, viewer = approver) =>
    events.command(viewer, { ...command, id, revision: await revision(viewer, id) })
  const answer = (viewer, id, associationId, accept = true) =>
    run(id, { action: "respondCollaboration", associationId, accept }, viewer)
  const created = async (content, associationId = null) => {
    const id = randomUUID()
    await events.createAsPoliNetwork(approver, { id, associationId, content: { ...EMPTY_CONTENT, ...content } })
    return id
  }

  // Named again after a published change dropped it, an association is asked again.
  const renamed = await created({ ...COMPLETE_CONTENT, coOrganizerIds: [alfa.id] })
  await run(renamed, { action: "submit" })
  await answer(responsible, renamed, alfa.id)
  await run(renamed, { action: "save", content: { ...EMPTY_CONTENT, ...COMPLETE_CONTENT } })
  await run(renamed, { action: "save", content: { ...EMPTY_CONTENT, ...COMPLETE_CONTENT, coOrganizerIds: [alfa.id] } })
  assert.deepEqual(
    [(await events.get(approver, renamed)).status, (await events.get(approver, renamed)).coOrganizers[0].decision],
    ["submitted", null]
  )

  // An answer from a page opened before a merge changed the event is refused.
  const moved = await created({ ...COMPLETE_CONTENT, coOrganizerIds: [alfa.id] }, partner.id)
  await run(moved, { action: "submit" })
  const seen = await revision(responsible, moved)
  t.mock.method(console, "info", () => {})
  await service.command(approver, {
    action: "merge",
    id: partner.id,
    destinationId: alfa.id,
    revision: (await service.get(approver, partner.id)).revision,
    reason: "Doppione",
    commandId: randomUUID(),
  })
  await assert.rejects(
    events.command(responsible, {
      id: moved,
      revision: seen,
      action: "respondCollaboration",
      associationId: alfa.id,
      accept: true,
    }),
    /changed/
  )

  // Adding an account closes an invitation to its address not yet accepted.
  await service.command(approver, {
    action: "invite",
    id: alfa.id,
    revision: (await service.get(approver, alfa.id)).revision,
    email: "Luca@Example.org",
    role: "collaborator",
    explanation: "Verificato",
    commandId: randomUUID(),
  })
  await service.command(approver, {
    action: "add",
    id: alfa.id,
    revision: (await service.get(approver, alfa.id)).revision,
    email: "luca@example.org",
    role: "collaborator",
    reason: "Tesoriere",
    commandId: randomUUID(),
  })
  const invitation = (await service.get(approver, alfa.id)).requests.find((q) => q.membershipSource === "invite")
  assert.equal(invitation?.status, "withdrawn")

  // An outsider learns nothing of a deleted association, even with a revision from before the deletion.
  const before = (await service.get(approver, alfa.id)).revision
  await service.command(approver, {
    action: "delete",
    id: alfa.id,
    revision: before,
    reason: "Chiusa",
    commandId: randomUUID(),
  })
  const elena = fixture.viewer({ sub: "sample-applicant", name: "Elena Verdi", email: "elena@example.org" }, [])
  await assert.rejects(
    service.command(elena, {
      action: "access",
      id: alfa.id,
      revision: before,
      explanation: "Vorrei entrare",
      commandId: randomUUID(),
    }),
    /Association not found/
  )
})

void test("Pubblica puts a sent Direttivo's event online until it is over, and a merge skips a deleted co-organizer", async (t) => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service, events } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const responsible = { sub: "sample-responsible", name: "Giulia Bianchi", operator: false }
  const beta = { sub: "sample-beta", name: "Marco Rossi", operator: false }
  const [alfa, partner] = (await service.directory()).sort((a, b) => a.name.localeCompare(b.name))
  const run = async (id, command, viewer = approver) =>
    events.command(viewer, { ...command, id, revision: (await events.get(viewer, id)).revision })

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() })
  const id = randomUUID()
  await events.createAsPoliNetwork(approver, {
    id,
    associationId: null,
    content: {
      ...EMPTY_CONTENT,
      ...COMPLETE_CONTENT,
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
      coOrganizerIds: [partner.id],
    },
  })
  await run(id, { action: "submit" })
  await run(id, { action: "respondCollaboration", associationId: partner.id, accept: false }, beta)
  t.mock.timers.tick(2 * 3_600_000)
  await run(id, { action: "publish" })
  assert.equal((await events.get(approver, id)).status, "approved")
  t.mock.timers.reset()

  // Gamma, a third association, is deleted while the event waits for it and for Beta; merging Beta into Alfa, which
  // confirmed, leaves nothing to wait for.
  const applicant = fixture.viewer({ sub: "sample-applicant", name: "Elena Verdi", email: "elena@example.org" }, [])
  const { id: gamma } = await service.create(applicant, {
    profile: { ...PROFILE, name: "Associazione Gamma", descriptionIt: "Descrizione", descriptionEn: "Description" },
    explanation: "Sono la presidente",
    submit: true,
    commandId: randomUUID(),
  })
  const send = async (target, command) =>
    service.command(approver, {
      ...command,
      id: target,
      revision: (await service.get(approver, target)).revision,
      commandId: randomUUID(),
    })
  await send(gamma, {
    action: "review",
    requestId: (await service.get(approver, gamma)).requests[0].id,
    decision: "approve",
    reason: "Verificata",
  })
  const waiting = randomUUID()
  await events.createAsPoliNetwork(approver, {
    id: waiting,
    associationId: null,
    content: { ...EMPTY_CONTENT, ...COMPLETE_CONTENT, coOrganizerIds: [alfa.id, partner.id, gamma] },
  })
  await run(waiting, { action: "submit" })
  await run(waiting, { action: "respondCollaboration", associationId: alfa.id, accept: true }, responsible)
  await send(gamma, { action: "delete", reason: "Chiusa" })
  t.mock.method(console, "info", () => {})
  await send(partner.id, { action: "merge", destinationId: alfa.id, reason: "Doppione" })
  const event = await events.get(approver, waiting)
  assert.deepEqual([event.status, event.content.coOrganizerIds], ["approved", [alfa.id]])
})

const COMPLETE_CONTENT = {
  title: "Festa",
  descriptionIt: "Descrizione",
  descriptionEn: "Description",
  startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  online: true,
}

const PROFILE = {
  name: "",
  acronym: "",
  descriptionIt: "",
  descriptionEn: "",
  logo: null,
  email: "",
  links: [],
  courses: [],
  crossProgramme: false,
  campuses: [],
}

void test("an older backend's profile and directory parse without courses or campuses", async () => {
  const { directorySchema, profileSchema } = await import("../src/features/association-portal/portal.contract.ts")
  const { courses: _, crossProgramme: __, campuses: ___, ...older } = comparisonProfile
  assert.deepEqual(profileSchema.parse(older), comparisonProfile)
  const entry = { id: randomUUID(), name: "Alfa", logo: null, revision: 1 }
  assert.deepEqual(directorySchema.parse([entry]), [{ ...entry, courses: [], crossProgramme: false, campuses: [] }])
})

void test("courses and campuses follow the backend's rules in agent mode, with its messages in Italian", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const user = { sub: "local-responsible", name: "Responsible", email: "responsible@example.org" }
  const fixture = createPortalFixture(user, "responsible", { samples: true })
  const viewer = fixture.viewer(user, [])
  const { service } = fixture
  const alfa = (await service.list(viewer)).associations.find((a) => a.name === "Associazione Alfa")
  const save = async (patch) => {
    const current = await service.get(viewer, alfa.id)
    const working = current.requests.find((q) => q.kind === "content" && ["draft", "changes"].includes(q.status))
    return service.command(viewer, {
      action: "save",
      id: alfa.id,
      revision: current.revision,
      commandId: randomUUID(),
      requestId: working?.id ?? null,
      profile: { ...current.profile, ...patch },
      explanation: "Aggiorna i corsi",
    })
  }
  const refusal = (patch) =>
    save(patch).then(
      () => null,
      (error) => portalSubmissionError(error.message, "fallback")
    )
  assert.equal(await refusal({ courses: [99999] }), "Il corso 99999 non è nell’elenco del Politecnico.")
  assert.equal(await refusal({ courses: [358, 359, 1162], crossProgramme: false }), null)
  // 359 is no longer offered: kept while the published profile lists it, never added back once removed.
  assert.equal(await refusal({ courses: [358] }), null)
  assert.equal(await refusal({ courses: [358, 359] }), null)
  assert.equal(await refusal({ campuses: ["Bergamo"] }), "La sede «Bergamo» non è tra quelle del Politecnico.")
  assert.equal(await refusal({ crossProgramme: true, courses: [358] }), "Un’associazione trasversale non indica corsi.")
  const catalogue = await service.courses(viewer)
  assert.deepEqual(catalogue.campuses, ["Cremona", "Lecco", "Mantova", "Milano Bovisa", "Milano Leonardo", "Piacenza"])
  // The course no longer offered is listed because Alfa's profile names it, after those still offered of its school.
  assert.ok(catalogue.courses.some((c) => c.code === 359 && !c.active))
  assert.deepEqual([...new Set(catalogue.courses.map((c) => c.school))], ["auic", "icat", "3i", "design"])
  // The directory carries the published courses, for the filters.
  const directory = await service.directory()
  assert.deepEqual(
    directory.map((d) => [d.name, d.courses, d.crossProgramme, d.campuses]),
    [
      ["Associazione Alfa", [358, 359], false, ["Milano Leonardo"]],
      ["Associazione Beta", [], true, ["Milano Bovisa"]],
    ]
  )
})

void test("approving a proposed profile in agent mode rechecks its courses against the published one", async () => {
  const { createPortalFixture } = await import("../src/features/association-portal/portal.fake.server.ts")
  const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const { service } = fixture
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const giulia = fixture.viewer({ sub: "sample-responsible", name: "Giulia Bianchi", email: "giulia@example.org" }, [])
  const alfa = (await service.list(approver)).associations.find((a) => a.name === "Associazione Alfa")
  const send = async (viewer, command) =>
    service.command(viewer, {
      ...command,
      id: alfa.id,
      revision: (await service.get(approver, alfa.id)).revision,
      commandId: randomUUID(),
    })
  const pending = (await service.get(giulia, alfa.id)).requests.find(
    (q) => q.kind === "content" && q.status === "submitted"
  )
  await send(giulia, { action: "withdraw", requestId: pending.id })
  // 359 is no longer offered: the proposal keeps it while the published profile lists it.
  const published = (await service.get(approver, alfa.id)).profile
  await send(giulia, {
    action: "save",
    requestId: null,
    profile: { ...published, courses: [359] },
    explanation: "Solo Automazione",
  })
  const proposal = (await service.get(giulia, alfa.id)).requests.find(
    (q) => q.kind === "content" && q.status === "draft"
  )
  await send(giulia, { action: "submit", requestId: proposal.id })
  // The Direttivo drops it from the published profile before deciding.
  await send(approver, { action: "publish", profile: { ...published, courses: [358] }, note: "" })
  await assert.rejects(
    send(approver, { action: "review", requestId: proposal.id, decision: "approve", reason: "Ok" }),
    /Course 359 is no longer offered/
  )
})

void test("the course filter offers every course still offered, and those no longer offered a profile names", async () => {
  const { courseFilterChoices } = await import("../src/features/association-portal/portal-courses.ts")
  const course = (code, active) => ({
    code,
    name: `Corso ${code}`,
    level: "bachelor",
    school: "3i",
    campuses: [],
    active,
  })
  const catalogue = {
    courses: [course(358, true), course(366, true), course(900, false), course(901, false)],
    campuses: [],
  }
  // 366 is named by no profile, yet a cross-programme association matches it.
  assert.deepEqual(
    courseFilterChoices(catalogue, new Set([358, 900])).map((c) => c.code),
    [358, 366, 900]
  )
})

void test("the directory filters by course and campus, a cross-programme association matching every course", async () => {
  const { matchesCourseFilters, courseMatches, courseGroups, courseName } =
    await import("../src/features/association-portal/portal-courses.ts")
  const alfa = { courses: [358], crossProgramme: false, campuses: ["Milano Leonardo"] }
  const beta = { courses: [], crossProgramme: true, campuses: ["Milano Bovisa"] }
  assert.deepEqual(
    [alfa, beta].map((p) => matchesCourseFilters(p, 358, null)),
    [true, true]
  )
  assert.deepEqual(
    [alfa, beta].map((p) => matchesCourseFilters(p, 358, "Milano Bovisa")),
    [false, true]
  )
  assert.deepEqual(
    [alfa, beta].map((p) => matchesCourseFilters(p, null, null)),
    [true, true]
  )
  const informatica = {
    code: 358,
    name: "Ingegneria Informatica",
    level: "bachelor",
    school: "3i",
    campuses: [],
    active: true,
  }
  assert.equal(courseMatches(informatica, "informatica"), true)
  assert.equal(courseMatches(informatica, "358"), true)
  assert.equal(courseMatches({ ...informatica, name: "Ingegneria dell’Automazione" }, "automazione"), true)
  assert.equal(courseMatches(informatica, "civile"), false)
  // Two versions of a degree can share a name: the label keeps the code.
  const catalogue = { courses: [informatica, { ...informatica, code: 999 }], campuses: [] }
  assert.deepEqual(
    [courseName(catalogue, 358), courseName(catalogue, 999), courseName(null, 358)],
    ["Ingegneria Informatica (358)", "Ingegneria Informatica (999)", "Corso 358"]
  )
  const architettura = { ...informatica, code: 1, name: "Architettura", school: "auic", level: "master" }
  assert.deepEqual(
    courseGroups([informatica, architettura]).map((g) => g.value),
    ["AUIC · Magistrale", "3I · Triennale"]
  )
})
