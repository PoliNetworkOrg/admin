import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"

import { favoritesStore } from "../src/features/favorites/favorites-store.ts"
import { setFavoriteInputSchema, setMyFavoriteInputSchema } from "../src/features/favorites/favorites.validation.ts"
import * as permissions from "../src/server/permissions.ts"

async function load(file, modules) {
  const compiled = ts.transpileModule(await readFile(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  runInNewContext(compiled, {
    exports,
    require: (name) =>
      Object.entries(modules).find(([suffix]) => name.endsWith(suffix))?.[1] ??
      new Proxy({}, { get: (_, property) => String(property) }),
  })
  return exports
}

const nav = await load("src/components/shell/nav.ts", { permissions })
const favorites = await load("src/features/favorites/favorites.ts", { "shell/nav": nav })

const roles = { capoScope: null, leads: [] }
const services = (granted, home = "/dashboard") => favorites.favoriteServices(nav.visibleServices(granted, roles), home)
const labels = (keys, granted) =>
  Array.from(favorites.visibleFavorites(keys, services(granted)), favorites.favoriteLabel)

void test("every section can be saved: its key is valid, and no two share one", () => {
  const keys = nav.services.flatMap((service) =>
    service.sections.map((section) => favorites.favoriteKey(service.id, section.id))
  )
  assert.ok(keys.length > 0)
  for (const key of keys) {
    assert.ok(setFavoriteInputSchema.safeParse({ section: key, favorite: true }).success, key)
  }
  // The backend's own rule, which it doesn't publish.
  for (const key of ["telegram", "telegram/", "Telegram/users", "telegram/users/1", `telegram/${"a".repeat(72)}`]) {
    assert.ok(!setFavoriteInputSchema.safeParse({ section: key, favorite: true }).success, key)
  }
  assert.equal(new Set(keys).size, keys.length)
})

void test("a change names the account that made it, and is refused once the session is another's", async () => {
  const saved = []
  const chain = { middleware: () => chain, validator: () => chain, handler: (run) => run }
  const { setFavorite } = await load("src/features/favorites/favorites.functions.ts", {
    "react-start": { createServerFn: () => chain },
    "favorites.api.server": { favoritesApi: async () => ({ set: async (change) => saved.push(change) }) },
  })
  const data = { section: "telegram/users", favorite: true, account: "a" }
  assert.ok(setMyFavoriteInputSchema.safeParse(data).success)
  assert.ok(!setMyFavoriteInputSchema.safeParse({ section: "telegram/users", favorite: true }).success)
  await assert.rejects(setFavorite({ data, context: { user: { sub: "b" } } }), /another account/)
  assert.equal(saved.length, 0)
  await setFavorite({ data, context: { user: { sub: "a" } } })
  assert.deepEqual({ ...saved[0] }, { section: "telegram/users", favorite: true })
})

void test("a favorite is named after its area and page, or the area alone when that is one page", () => {
  const granted = ["admin:access", "tg:users:read", "audit:read"]
  assert.deepEqual(labels(["telegram/users", "whatsapp/groups", "audit/audit-log", "telegram/groups"], granted), [
    "Telegram / Users",
    "WhatsApp",
    "Audit log",
    "Telegram / Groups",
  ])
  // The only Telegram page this account opens is still Telegram's Groups, not Telegram.
  assert.deepEqual(labels(["telegram/groups"], ["admin:access"]), ["Telegram / Groups"])
})

void test("favorites keep their order and leave out areas, unknown pages and pages the account can't open", () => {
  const saved = ["whatsapp/groups", "telegram", "telegram/users", "people/gone", "people/admins", "telegram/groups"]
  assert.deepEqual(labels(saved, ["admin:access"]), ["WhatsApp", "Telegram / Groups"])
  assert.deepEqual(labels(saved, ["admin:access", "tg:users:read"]), [
    "WhatsApp",
    "Telegram / Users",
    "Telegram / Groups",
  ])
})

void test("the page Home opens can't be a favorite too", () => {
  const paths = (home) =>
    Array.from(services(["people:self"], home)).flatMap((service) => service.sections.map((section) => section.path))
  assert.ok(paths("/dashboard").includes("/dashboard/account/me"))
  assert.ok(!paths("/dashboard/account/me").includes("/dashboard/account/me"))
  assert.ok(paths("/dashboard/account/me").includes("/dashboard/account"))
})

/** A backend that answers each save when told to. */
function setUp(sections, startedAt = 0) {
  let saved = [...(sections ?? [])]
  const saves = []
  const failed = []
  const store = favoritesStore(
    { sections, startedAt },
    {
      save: ({ section, favorite }) =>
        new Promise((resolve, reject) => {
          saves.push({
            section,
            favorite,
            succeed: async () => {
              saved = saved.filter((key) => key !== section)
              if (favorite) saved.push(section)
              resolve({ sections: [...saved] })
              await settle()
            },
            fail: async () => {
              reject(new Error("offline"))
              await settle()
            },
          })
        }),
      onFailed: (change) => failed.push(change),
    }
  )
  return { store, saves, failed }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))
const quietly = async (t, run) => {
  t.mock.method(console, "error", () => {})
  await run()
}

void test("changes show at once and are saved one at a time, in order", async () => {
  const { store, saves } = setUp(["web/faqs"])
  store.set("telegram/users", true)
  store.set("web/faqs", false)
  assert.deepEqual(store.getSnapshot(), ["telegram/users"])
  assert.equal(saves.length, 1)
  await saves[0].succeed()
  assert.deepEqual(store.getSnapshot(), ["telegram/users"])
  assert.equal(saves.length, 2)
  await saves[1].succeed()
  assert.deepEqual(store.getSnapshot(), ["telegram/users"])
})

void test("a star pressed again while it is being saved ends where it was left", async () => {
  const { store, saves } = setUp([])
  store.set("telegram/users", true)
  store.set("telegram/users", false)
  assert.deepEqual(store.getSnapshot(), [])
  await saves[0].succeed()
  assert.deepEqual(store.getSnapshot(), [])
  assert.deepEqual(
    saves.map(({ favorite }) => favorite),
    [true, false]
  )
  await saves[1].succeed()
  assert.deepEqual(store.getSnapshot(), [])
  assert.equal(saves.length, 2)
})

void test("a failed save undoes its own change, says so and lets the next one through", (t) =>
  quietly(t, async () => {
    const { store, saves, failed } = setUp(["web/faqs"])
    store.set("telegram/users", true)
    store.set("telegram/groups", true)
    await saves[0].fail()
    assert.deepEqual(failed, [{ section: "telegram/users", favorite: true }])
    assert.deepEqual(store.getSnapshot(), ["web/faqs", "telegram/groups"])
    await saves[1].succeed()
    assert.deepEqual(store.getSnapshot(), ["web/faqs", "telegram/groups"])
    // A new press works again.
    store.set("telegram/users", true)
    assert.equal(saves.length, 3)
  }))

void test("a reload replaces the list, unless it failed or started before the last save", async () => {
  const { store, saves } = setUp([])
  store.set("telegram/users", true)
  const before = Date.now() - 1
  await saves[0].succeed()
  store.load({ sections: [], startedAt: before })
  assert.deepEqual(store.getSnapshot(), ["telegram/users"])
  store.load({ sections: null, startedAt: Date.now() })
  assert.deepEqual(store.getSnapshot(), ["telegram/users"])
  // Starred on another device.
  store.load({ sections: ["telegram/users", "web/faqs"], startedAt: Date.now() })
  assert.deepEqual(store.getSnapshot(), ["telegram/users", "web/faqs"])
})

void test("a reload that lands during a save keeps the change on screen", async () => {
  const { store, saves } = setUp([])
  store.set("telegram/users", true)
  store.load({ sections: ["web/faqs"], startedAt: Date.now() })
  assert.deepEqual(store.getSnapshot(), ["web/faqs", "telegram/users"])
  await saves[0].succeed()
  assert.deepEqual(store.getSnapshot(), ["telegram/users"])
})

void test("favorites that couldn't be loaded can't be changed until a reload brings them", () => {
  const { store, saves } = setUp(null)
  store.set("telegram/users", true)
  assert.equal(store.getSnapshot(), null)
  assert.equal(saves.length, 0)
  store.load({ sections: ["web/faqs"], startedAt: Date.now() })
  assert.deepEqual(store.getSnapshot(), ["web/faqs"])
})
