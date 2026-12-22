import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { TRPCClientError } from "@trpc/client"

import { claimMessage, verificationDeleted } from "../src/features/project-portal/project-message.ts"
import {
  CLAIM_ERRORS,
  PROJECT_PORTAL_ERRORS,
  projectPortalError,
  projectPortalFailure,
  projectPortalReasonOf,
} from "../src/features/project-portal/project-portal-errors.ts"
import { PROJECT_PORTAL_REASONS } from "../src/features/project-portal/project-portal.contract.ts"
import { failureMessage } from "../src/mcp/failure.ts"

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

void test("a claim on a full project never tells its requester to remove an owner", () => {
  const full = { data: { code: "CONFLICT", reason: "OWNER_LIMIT" } }
  assert.equal(projectPortalError(full, "Riprova.", CLAIM_ERRORS), CLAIM_ERRORS.OWNER_LIMIT)
  assert.doesNotMatch(CLAIM_ERRORS.OWNER_LIMIT, /[Rr]imuov/)
  assert.equal(projectPortalError(full, "Riprova."), PROJECT_PORTAL_ERRORS.OWNER_LIMIT)
})

void test("a translated failure keeps its kind for the MCP, and nothing of the original for the browser", () => {
  const lost = projectPortalFailure(new TRPCClientError("fetch failed: http://backend.internal"), "Riprova.")
  assert.equal(lost.message, "Riprova.")
  assert.deepEqual(new Set(Reflect.ownKeys(lost)), new Set(["message", "stack"]))
  assert.match(failureMessage("write", lost), /^Riprova\. The change may have been applied anyway/)
  assert.match(failureMessage("destructive", lost), /may have been applied anyway/)
  assert.equal(failureMessage("read", lost), "Riprova.")
  const refused = (data) =>
    projectPortalFailure(TRPCClientError.from({ error: { code: 0, message: "x", data } }), "No.")
  assert.match(failureMessage("write", refused({ code: "FORBIDDEN" })), /refresh_permissions.*\(No\.\)/)
  assert.equal(
    failureMessage("write", refused({ code: "CONFLICT", reason: "CLAIM_OPEN" })),
    `CONFLICT: ${PROJECT_PORTAL_ERRORS.CLAIM_OPEN}`
  )
  // Not an owner any more: no permission is missing, so nothing to refresh.
  assert.equal(
    failureMessage("destructive", refused({ code: "FORBIDDEN", reason: "NOT_OWNER" })),
    `FORBIDDEN: ${PROJECT_PORTAL_ERRORS.NOT_OWNER}`
  )
  // An ordinary refusal has no reason (the backend sends null) and keeps the hint.
  assert.match(failureMessage("write", refused({ code: "FORBIDDEN", reason: null })), /refresh_permissions/)
  // So does People's refusal whose reason is the missing permission itself.
  assert.match(
    failureMessage("write", refused({ code: "FORBIDDEN", reason: "missing_permission" })),
    /refresh_permissions/
  )
})

void test("the prepared message names the account that asked", () => {
  assert.match(claimMessage("Polimappe", "elena@example.org").text, /Polimappe .*con l’account elena@example\.org\.$/)
  assert.match(claimMessage("Polimappe", "").text, /nel portale Progetti\.$/)
})

void test("a verification missing from a finished request was deleted; a change never had one", () => {
  const request = (kind, status, verification = null) => ({ kind, status, verification })
  assert.equal(verificationDeleted(request("claim", "approved")), true)
  assert.equal(verificationDeleted(request("creation", "withdrawn")), true)
  assert.equal(verificationDeleted(request("claim", "submitted")), false)
  assert.equal(verificationDeleted(request("change", "approved")), false)
  assert.equal(verificationDeleted(request("claim", "approved", { method: "phone", phone: "+39 02 0000000" })), false)
})

void test("every Progetti mutation shows the backend's refusal in Italian", async () => {
  for (const file of ["project-portal.functions.ts", "project-review.functions.ts"]) {
    const source = await readFile(new URL(`../src/features/project-portal/${file}`, import.meta.url), "utf8")
    for (const fn of source.split(/^export const /m).slice(1)) {
      if (!fn.includes('method: "POST"')) continue
      assert.match(
        fn,
        /throw projectPortalFailure\(\s*error,\s*"/,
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
  const [claim] = waiting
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
