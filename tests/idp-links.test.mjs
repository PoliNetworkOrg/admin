import assert from "node:assert/strict"
import test from "node:test"

const { linkErrorMessage, linkMethodUrl, linkReturnSearchSchema } = await import("../src/lib/idp-links.ts")

const links = {
  accountUrl: "https://auth.example/",
  linkUrl: "https://auth.example/link",
  clientId: "admin-dashboard",
  appOrigin: "https://admin.example",
}

void test("the /link URL names the method, the client and a return on the dashboard's origin", () => {
  const url = new URL(linkMethodUrl(links, "telegram", "/dashboard/account/me"))
  assert.equal(url.origin + url.pathname, "https://auth.example/link")
  assert.equal(url.searchParams.get("method"), "telegram")
  assert.equal(url.searchParams.get("client_id"), "admin-dashboard")
  // `link` names the method in an error: Auth replaces only `linked` and `link_error`.
  assert.equal(url.searchParams.get("return_to"), "https://admin.example/dashboard/account/me?link=telegram")
  // A path can't move the return to another origin.
  assert.throws(() => linkMethodUrl(links, "pn-entra", "//evil.example/x"), /Not a dashboard path/)
  assert.throws(() => linkMethodUrl(links, "pn-entra", "/\\evil.example/x"), /Not a dashboard path/)
})

void test("the return keeps only what PoliNetwork Auth adds", () => {
  const parse = (search) => {
    const { link, linked, link_error } = linkReturnSearchSchema.parse(search)
    return { link, linked, link_error }
  }
  assert.deepEqual(parse({ link: "telegram", linked: "telegram" }), {
    link: "telegram",
    linked: "telegram",
    link_error: undefined,
  })
  assert.deepEqual(parse({ linked: "facebook", link_error: "<b>" }), {
    link: undefined,
    linked: undefined,
    link_error: undefined,
  })
  assert.deepEqual(parse({ link: "pn-entra", link_error: "account_in_use", other: "x" }), {
    link: "pn-entra",
    linked: undefined,
    link_error: "account_in_use",
  })
  assert.equal("other" in linkReturnSearchSchema.parse({ other: "x" }), false)
})

void test("each link error has its message, and a cancel none", () => {
  assert.equal(linkErrorMessage("cancelled"), null)
  assert.match(linkErrorMessage("account_in_use") ?? "", /another PoliNetwork account/)
  assert.match(linkErrorMessage("account_in_use", "telegram") ?? "", /^Couldn't link Telegram: /)
  assert.equal(linkErrorMessage("failed", "pn-entra"), "Couldn't link PoliNetwork APS. Try again.")
  assert.match(linkErrorMessage("unavailable") ?? "", /right now/)
  assert.equal(linkErrorMessage("failed"), linkErrorMessage("something_new"))
})

const { checklistState, DONE_VISIBLE_MS } = await import("../src/features/people/setup-checklist-state.ts")

void test("the setup checklist is done once Telegram, PoliNetwork APS (or Not a socio) and the passkey are settled", () => {
  const now = Date.parse("2026-12-06T12:00:00Z")
  const unset = { notSocio: false, passkeyDismissed: false, doneSince: null }
  const linked = { microsoft365Linked: true }
  const google = { microsoft365Linked: false }

  const fresh = checklistState(google, unset, null, now)
  assert.deepEqual(fresh, {
    telegramDone: false,
    apsDone: false,
    apsShown: true,
    passkeyShown: true,
    allDone: false,
    hidden: false,
  })
  // Not a socio hides an unlinked PoliNetwork APS, never a linked one.
  assert.equal(checklistState(google, { ...unset, notSocio: true }, null, now).apsShown, false)
  assert.equal(checklistState(linked, { ...unset, notSocio: true }, null, now).apsShown, true)
  // The passkey has no status: only its dismissal settles it.
  assert.equal(checklistState(linked, unset, "1", now).allDone, false)
  assert.equal(checklistState(linked, { ...unset, passkeyDismissed: true }, "1", now).allDone, true)
  assert.equal(checklistState(google, { ...unset, notSocio: true, passkeyDismissed: true }, "1", now).allDone, true)
  assert.equal(checklistState(google, { ...unset, passkeyDismissed: true }, "1", now).allDone, false)
  assert.equal(checklistState(linked, { ...unset, passkeyDismissed: true }, null, now).allDone, false)

  // "Account set up" stays three days, then goes.
  const done = (ms) => ({ notSocio: false, passkeyDismissed: true, doneSince: new Date(now - ms).toISOString() })
  assert.equal(checklistState(linked, done(DONE_VISIBLE_MS - 1000), "1", now).hidden, false)
  assert.equal(checklistState(linked, done(DONE_VISIBLE_MS + 1000), "1", now).hidden, true)
  // Undone since (Telegram unlinked): the list is back, whatever `doneSince` says.
  assert.equal(checklistState(linked, done(DONE_VISIBLE_MS + 1000), null, now).hidden, false)
})
