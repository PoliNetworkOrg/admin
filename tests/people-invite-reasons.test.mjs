import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { CLOSED_INVITE_REASONS, closedInviteCopy, isClosedInviteReason, linkedElsewhereText, peopleReasonOf } =
  await import("../src/features/people/people-reasons.ts")
const { PEOPLE_REASONS, invitePreviewSchema } = await import("../src/features/people/people.contract.ts")
const { loginNotice } = await import("../src/features/auth/login-errors.ts")

void test("the reason of a People error is read from error.data.reason, and only a known one", () => {
  assert.equal(peopleReasonOf({ data: { code: "NOT_FOUND", reason: "invite_expired" } }), "invite_expired")
  assert.equal(peopleReasonOf({ data: { code: "NOT_FOUND", reason: null } }), null)
  assert.equal(peopleReasonOf({ data: { reason: "something_new" } }), null)
  assert.equal(peopleReasonOf(new Error("plain")), null)
  assert.equal(peopleReasonOf(undefined), null)
})

void test("each dead-link reason has its own copy; set-up ones lead to the dashboard", () => {
  assert.ok(CLOSED_INVITE_REASONS.every((reason) => PEOPLE_REASONS.includes(reason)))
  const titles = CLOSED_INVITE_REASONS.map((reason) => closedInviteCopy(reason).title)
  // used and record_linked share "You're already set up"; every other reason reads differently
  assert.equal(new Set(titles).size, CLOSED_INVITE_REASONS.length - 1)
  assert.deepEqual(
    CLOSED_INVITE_REASONS.filter((reason) => closedInviteCopy(reason).setUp),
    ["invite_used", "record_linked"]
  )
  assert.match(closedInviteCopy("invite_expired").next, /HR/)
  assert.match(closedInviteCopy("invite_replaced").next, /most recent email/)
  assert.match(closedInviteCopy("invite_revoked").next, /Ask HR/)
  // An unknown or missing reason keeps the general advice
  assert.match(closedInviteCopy(null).next, /send a new invite/)
  assert.equal(isClosedInviteReason("account_linked"), false)
  assert.equal(isClosedInviteReason(null), false)
  assert.equal(isClosedInviteReason("invite_used"), true)
})

void test("an account linked elsewhere is named before the click; an older backend reads as not linked", () => {
  assert.equal(
    linkedElsewhereText("Luca Verdi"),
    "This account is already linked to Luca Verdi. Sign out and use another account, or tell HR if both are you."
  )
  const older = { personId: "P-0003", name: "Luca Verdi", expiresOn: "2026-11-01" }
  assert.deepEqual(invitePreviewSchema.parse(older).account, { linkedTo: null })
  const linked = { ...older, account: { linkedTo: { id: "P-0001", name: "Mario Rossi" } } }
  assert.deepEqual(invitePreviewSchema.parse(linked).account.linkedTo, { id: "P-0001", name: "Mario Rossi" })
})

void test("/login explains each sign-in failure, older codes included", () => {
  assert.match(loginNotice("cancelled"), /You cancelled signing in/)
  assert.match(loginNotice("expired"), /Your sign-in expired/)
  assert.match(loginNotice("exchange-failed"), /Couldn't reach PoliNetwork Auth/)
  assert.match(loginNotice("denied"), /couldn't sign you in/)
  for (const older of ["missing-state", "state-mismatch"]) assert.equal(loginNotice(older), loginNotice("expired"))
  assert.equal(loginNotice("anything-else"), "The sign-in failed. Try again.")
  assert.equal(loginNotice(undefined), null)
})
