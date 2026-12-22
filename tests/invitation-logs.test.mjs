import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { inspect } from "node:util"

import { createTRPCUntypedClient, httpBatchLink, TRPCClientError } from "@trpc/client"

import { withoutResponse } from "../src/lib/errors.ts"

void test("a failed read of an invitation never logs its token", async () => {
  const client = createTRPCUntypedClient({
    links: [
      httpBatchLink({
        url: "http://backend.test/trpc",
        fetch: async (url) => {
          const response = Response.json(
            [{ error: { message: "Down", code: -32603, data: { code: "INTERNAL_SERVER_ERROR" } } }],
            { status: 500 }
          )
          Object.defineProperty(response, "url", { value: new Request(url).url })
          return response
        },
      }),
    ],
  })
  const error = await client.query("associationPortal.invitation", { token: "live-token" }).then(
    () => assert.fail("expected the call to fail"),
    (failure) => failure
  )
  assert.match(inspect(error, { depth: null }), /live-token/)

  const safe = withoutResponse(error)
  assert.doesNotMatch(inspect(safe, { depth: null, showHidden: true }), /live-token/)
  assert.ok(safe instanceof TRPCClientError)
  assert.equal(safe.message, "Down")
  assert.equal(safe.data.code, "INTERNAL_SERVER_ERROR")
})

void test("the server functions that read an invitation log its failure without the address", async () => {
  // Each reads the backend with a token as the query's input. Accepting is a POST, with the token in the body.
  const reads = {
    "src/features/association-portal/portal.functions.ts": "getPortalInvitation",
    "src/features/people/people-invite-landing.functions.ts": "checkPeopleInvite",
  }
  for (const [path, name] of Object.entries(reads)) {
    const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")
    const handler = source.split(/^export const /m).find((part) => part.startsWith(`${name} =`))
    assert.ok(handler, `${path} has no ${name}`)
    assert.match(handler, /console\.error\(withoutResponse\(error\)\)/, `${name} must log withoutResponse(error)`)
    assert.doesNotMatch(handler, /console\.error\(error\)/, `${name} would log the invitation's token`)
  }
})
