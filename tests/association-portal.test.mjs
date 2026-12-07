import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { registerHooks } from "node:module"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"

import { portalErrorMessage } from "../src/features/association-portal/portal-errors.ts"
import { eventLabel } from "../src/features/association-portal/portal-events.ts"
import { cleanProfile, linkNumbers, parseForm } from "../src/features/association-portal/portal-form.ts"
import { formatCredits, parseCredits } from "../src/features/association-portal/portal-format.ts"
import {
  applicantActions,
  assertLogoBytes,
  contactSchema,
  createSchema,
  dashboardSchema,
  directorySchema,
  eventApplicantActions,
  eventOperatorActions,
  isEventOperatorAction,
  isPromotionOperatorAction,
  posterFormSchema,
  promotionApplicantActions,
  promotionOperatorActions,
  profileSchema,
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

void test("contacts are an applicant action, saved by representatives without review rights", () => {
  assert.equal(isApplicantAction("contacts"), true)
  assert.equal(isOperatorAction("contacts"), false)
})

void test("contacts keep personal fields optional and refuse malformed phone numbers", () => {
  const base = {
    id: "00000000-0000-4000-8000-000000000001",
    function: "events",
    label: "Eventi",
    email: "eventi@example.org",
    visibility: "associations",
  }
  assert.deepEqual(contactSchema.parse(base).name, "")
  assert.equal(contactSchema.safeParse({ ...base, phone: "+39 333 123 4567" }).success, true)
  assert.equal(contactSchema.safeParse({ ...base, phone: "call me" }).success, false)
  assert.equal(contactSchema.safeParse({ ...base, visibility: "everyone" }).success, false)
})

void test("responses from a backend without programmes, campuses or contacts still parse", () => {
  const legacy = { name: "A", acronym: "", descriptionIt: "", descriptionEn: "", logo: null, email: "", links: [] }
  assert.deepEqual(profileSchema.parse(legacy), {
    ...legacy,
    programmes: [],
    campuses: [],
    crossProgramme: false,
    contacts: [],
  })
  assert.deepEqual(
    directorySchema.parse([{ id: "00000000-0000-4000-8000-000000000001", name: "A", revision: 1 }])[0].contacts,
    []
  )
})

void test("promotion decisions are operator actions, drafting and submitting are not", () => {
  for (const action of promotionOperatorActions) assert.equal(isPromotionOperatorAction(action), true)
  for (const action of promotionApplicantActions) assert.equal(isPromotionOperatorAction(action), false)
})

void test("event decisions are operator actions, drafting and submitting are not", () => {
  for (const action of eventOperatorActions) assert.equal(isEventOperatorAction(action), true)
  for (const action of eventApplicantActions) assert.equal(isEventOperatorAction(action), false)
  assert.equal(isApplicantAction("collaboration"), true)
})

void test("posters are PNG or JPEG of at most 5 MiB", () => {
  const form = (file) => {
    const data = new FormData()
    data.set("id", "00000000-0000-4000-8000-000000000001")
    data.set("file", file)
    return data
  }
  assert.equal(
    posterFormSchema.safeParse(form(new File([new Uint8Array(8)], "p.jpg", { type: "image/jpeg" }))).success,
    true
  )
  assert.equal(
    posterFormSchema.safeParse(form(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "p.png", { type: "image/png" })))
      .success,
    false
  )
})

void test("backend errors are shown in Italian, unknown ones as sent", () => {
  assert.equal(portalErrorMessage("Choose the desired date"), "Scegli la data desiderata.")
  assert.equal(portalErrorMessage("Something new"), "Something new")
})

void test("credits are shown and typed in hundredths", () => {
  assert.equal(formatCredits(250), "2,5 crediti")
  assert.equal(formatCredits(100), "1 credito")
  assert.equal(formatCredits(-25), "-0,25 crediti")
  assert.equal(parseCredits("1,5"), 150)
  assert.equal(parseCredits("0.25"), 25)
  assert.equal(parseCredits(""), null)
  assert.equal(parseCredits("tre"), null)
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
  assert.equal(eventLabel("Contacts updated"), "Contatti aggiornati")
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

async function navModule() {
  const source = await readFile("src/components/shell/nav.ts", "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  runInNewContext(compiled, {
    exports,
    require: (name) =>
      name.endsWith("permissions")
        ? { hasPermission: (available, permission) => available.includes(permission) }
        : new Proxy({}, { get: (_, property) => String(property) }),
  })
  return exports
}

void test("promotion review and credit management require separate permissions", async () => {
  const { canOpenPage, matchPath } = await navModule()
  const roles = { capoScope: null, leads: [] }
  for (const path of [
    "/dashboard/associations/promotions",
    "/dashboard/associations/events",
    "/dashboard/associations/catalogue",
  ]) {
    const match = matchPath(path)
    assert.equal(canOpenPage(match, ["admin:access", "web:content:write"], roles), false, path)
    assert.equal(canOpenPage(match, ["associations:review"], roles), false, path)
    assert.equal(canOpenPage(match, ["admin:access", "associations:review"], roles), true, path)
  }
  const creditsPage = matchPath("/dashboard/associations/credits")
  assert.equal(canOpenPage(creditsPage, ["admin:access", "associations:review"], roles), false)
  assert.equal(canOpenPage(creditsPage, ["associations:credits:manage"], roles), false)
  assert.equal(canOpenPage(creditsPage, ["admin:access", "associations:credits:manage"], roles), true)
  assert.equal(
    canOpenPage(
      matchPath("/dashboard/associations/promotions"),
      ["admin:access", "associations:credits:manage"],
      roles
    ),
    false
  )
  const creditActions = new Set(["getCreditConfig", "saveCreditConfig", "operateCredits", "grantSemesterCredits"])
  const review = await readFile("src/features/association-portal/portal-review.functions.ts", "utf8")
  const functions = review.split("export const ").slice(1)
  assert.ok(functions.length >= 11)
  for (const fn of functions) {
    const name = fn.split(" ")[0]
    const scope = creditActions.has(name) ? "associationCreditsManageMiddleware" : "associationReviewMiddleware"
    assert.ok(fn.includes(`.middleware([${scope}])`), name)
  }
  assert.doesNotMatch(review, /webContentWrite/)
  const middleware = await readFile("src/server/auth.middleware.ts", "utf8")
  const definition = middleware.slice(middleware.indexOf("export const associationReviewMiddleware"))
  assert.match(definition.slice(0, 300), /\.middleware\(\[adminMiddleware\]\)[\s\S]*"associations:review"/)
  const creditDefinition = middleware.slice(middleware.indexOf("export const associationCreditsManageMiddleware"))
  assert.match(
    creditDefinition.slice(0, 350),
    /\.middleware\(\[adminMiddleware\]\)[\s\S]*"associations:credits:manage"/
  )
})

// The agent-mode portal imports its siblings without an extension, as the bundler resolves them.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (error) {
      if (specifier.startsWith(".")) return next(`${specifier}.ts`, context)
      throw error
    }
  },
})

test("a representative whose associations:manage Auth took back can no longer act for the association", async () => {
  const { fakePortalApi } = await import("../src/features/association-portal/portal.fake.server.ts")
  const api = fakePortalApi(
    { sub: `revoked-${randomUUID()}`, name: "Referente", email: "r@example.org" },
    "responsible"
  )
  assert.equal(api.viewer.manage, true)
  const [{ id }] = (await api.service.list(api.viewer)).associations
  const promotion = {
    associationId: id,
    content: {
      title: "Evento",
      text: "Testo",
      link: "",
      poster: null,
      channels: [{ channel: "poliassociazioni", programme: null, note: "" }],
      audience: { everyone: true, programmes: [], campuses: [] },
      desiredDate: null,
      deadline: null,
      eventId: null,
    },
  }
  const event = {
    associationId: id,
    content: {
      title: "Serata",
      descriptionIt: "IT",
      descriptionEn: "EN",
      startsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      endsAt: null,
      online: true,
      venue: "",
      campus: null,
      link: "",
      poster: null,
    },
  }
  assert.ok((await api.promotions.create(api.viewer, { ...promotion, commandId: randomUUID() })).id)
  assert.equal((await api.service.get(api.viewer, id)).canEdit, true)

  const revoked = { ...api.viewer, manage: false }
  const forbidden = { code: "FORBIDDEN" }
  await assert.rejects(api.promotions.create(revoked, { ...promotion, commandId: randomUUID() }), forbidden)
  await assert.rejects(api.events.create(revoked, { ...event, commandId: randomUUID() }), forbidden)
  const { revision } = await api.service.get(revoked, id)
  await assert.rejects(
    api.service.command(revoked, { id, revision, commandId: randomUUID(), action: "handoverStart" }),
    forbidden
  )
  assert.equal((await api.service.get(revoked, id)).canEdit, false)
})

test("the portal fixture lets a new applicant apply, be approved and lose access on revocation", async () => {
  const { fakePortalApi } = await import("../src/features/association-portal/portal.fake.server.ts")
  const applicant = { sub: "local-applicant", name: "Applicant", email: "applicant@example.org" }
  const operator = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
  const { service } = fakePortalApi(applicant, "none")
  const viewer = () => fakePortalApi(applicant, "none").viewer
  const approver = { ...operator, operator: true, manage: false }
  const directory = await service.directory(viewer())
  const id = directory[0].id
  assert.deepEqual((await service.list(viewer())).associations, [])
  await service.command(viewer(), {
    action: "access",
    id,
    revision: directory[0].revision,
    commandId: randomUUID(),
    explanation: "I represent Alfa",
  })
  const pending = await service.get(approver, id)
  const request = pending.requests.find((item) => item.targetSub === applicant.sub)
  assert.ok(request)
  assert.equal((await service.get(viewer(), id)).canEdit, false)
  await service.command(approver, {
    action: "review",
    id,
    requestId: request.id,
    revision: pending.revision,
    commandId: randomUUID(),
    decision: "approve",
    reason: "Verified",
  })
  const approved = await service.get(viewer(), id)
  assert.equal(approved.canEdit, true)
  await service.command(approver, {
    action: "revoke",
    id,
    revision: approved.revision,
    commandId: randomUUID(),
    sub: applicant.sub,
    reason: "Left",
  })
  assert.equal((await service.get(viewer(), id)).canEdit, false)
})
