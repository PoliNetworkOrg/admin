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
  assert.equal(url.searchParams.get("return_to"), "https://admin.example/dashboard/account/me")
  // A path can't move the return to another origin.
  assert.throws(() => linkMethodUrl(links, "pn-entra", "//evil.example/x"), /Not a dashboard path/)
})

void test("the return keeps only what PoliNetwork Auth adds", () => {
  const parse = (search) => {
    const { linked, link_error } = linkReturnSearchSchema.parse(search)
    return { linked, link_error }
  }
  assert.deepEqual(parse({ linked: "telegram" }), { linked: "telegram", link_error: undefined })
  assert.deepEqual(parse({ linked: "facebook", link_error: "<b>" }), { linked: undefined, link_error: undefined })
  assert.deepEqual(parse({ link_error: "account_in_use", other: "x" }), {
    linked: undefined,
    link_error: "account_in_use",
  })
  assert.equal("other" in linkReturnSearchSchema.parse({ other: "x" }), false)
})

void test("each link error has its message, and a cancel none", () => {
  assert.equal(linkErrorMessage("cancelled"), null)
  assert.match(linkErrorMessage("account_in_use") ?? "", /another PoliNetwork account/)
  assert.match(linkErrorMessage("unavailable") ?? "", /right now/)
  assert.equal(linkErrorMessage("failed"), linkErrorMessage("something_new"))
})
