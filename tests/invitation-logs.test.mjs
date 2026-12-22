import assert from "node:assert/strict"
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
