import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import { eventLabel } from "../src/features/association-portal/portal-events.ts"
import { cleanProfile, linkNumbers, parseForm } from "../src/features/association-portal/portal-form.ts"
import {
  applicantActions,
  assertLogoBytes,
  createSchema,
  dashboardSchema,
  isApplicantAction,
  isOperatorAction,
  logoFormSchema,
  operatorActions,
  roleIssueActionSchema,
} from "../src/features/association-portal/portal.contract.ts"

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

void test("role issues carry the person's name, their state and attempts, and take retry or dismiss", () => {
  const issue = {
    id: "00000000-0000-4000-8000-000000000002",
    sub: "sub",
    name: "Maria Rossi",
    intent: "give",
    state: "stuck",
    message: "503 Unavailable",
    attempts: 4,
    at: "2026-12-04T10:00:00.000Z",
  }
  const dashboard = { operator: true, roleIssues: [issue], associations: [], requests: [] }
  assert.deepEqual(dashboardSchema.parse(dashboard).roleIssues, [issue])
  assert.equal(dashboardSchema.safeParse({ ...dashboard, roleIssues: [{ ...issue, state: "lost" }] }).success, false)
  assert.equal(roleIssueActionSchema.safeParse({ id: issue.id, action: "retry" }).success, true)
  assert.equal(roleIssueActionSchema.safeParse({ id: issue.id, action: "approve" }).success, false)
})

void test("the portal fixture lets a new applicant apply, be approved and lose access on revocation", async () => {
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
  assert.equal((await service.get(fixture.viewer(applicant, []), id)).canEdit, false)
  await service.command(approver, {
    action: "review",
    id,
    requestId: request.id,
    revision: pending.revision,
    commandId: randomUUID(),
    decision: "approve",
    reason: "Verified",
  })
  const approved = await service.get(fixture.viewer(applicant, []), id)
  assert.equal(approved.canEdit, true)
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
