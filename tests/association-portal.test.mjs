import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import { portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import { eventLabel } from "../src/features/association-portal/portal-events.ts"
import { cleanProfile, linkNumbers, parseForm } from "../src/features/association-portal/portal-form.ts"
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
