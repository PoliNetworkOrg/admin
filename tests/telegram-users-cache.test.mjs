import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { createTelegramUsersCache, USERS_CACHE_MS } = await import("../src/features/telegram/users-cache.server.ts")

const giulia = { id: 42, firstName: "Giulia", isBot: false }

/** A backend that counts how many times the whole list is read. */
function setup(answer = async () => ({ users: [giulia], error: null })) {
  const state = { time: 0, reads: 0, answer }
  const backend = {
    tg: {
      users: {
        getAll: {
          query: () => {
            state.reads++
            return state.answer()
          },
        },
      },
    },
  }
  const load = createTelegramUsersCache(() => state.time)
  return { state, load: (permissions = ["tg:users:read"]) => load({ backend, permissions }) }
}

void test("Telegram's users are read from the backend once every five minutes", async () => {
  const { state, load } = setup()
  assert.deepEqual(await load(), { users: [giulia], age: 0 })
  state.time = USERS_CACHE_MS - 1
  assert.deepEqual(await load(), { users: [giulia], age: USERS_CACHE_MS - 1 })
  assert.equal(state.reads, 1)
  state.time = USERS_CACHE_MS
  assert.equal((await load()).age, 0)
  assert.equal(state.reads, 2)
})

void test("requests arriving together share one read", async () => {
  const { state, load } = setup()
  await Promise.all([load(), load(), load()])
  assert.equal(state.reads, 1)
})

void test("kept users are refused without tg:users:read", async () => {
  const { state, load } = setup()
  await load()
  await assert.rejects(load(["admin:access"]), /UNAUTHORIZED/)
  assert.equal(state.reads, 1)
})

void test("a failed read is not kept", async () => {
  const { state, load } = setup(async () => ({ error: "INTERNAL_SERVER_ERROR" }))
  await assert.rejects(load(), /INTERNAL_SERVER_ERROR/)
  state.answer = async () => ({ users: [giulia], error: null })
  assert.equal((await load()).users.length, 1)
  assert.equal(state.reads, 2)
})
