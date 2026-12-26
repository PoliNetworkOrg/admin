import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { registerHooks } from "node:module"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"

import * as permissions from "../src/server/permissions.ts"

// Run the agent-mode API under Node, resolving the same extensionless source imports as Vite.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { deletionWarning, savedOrConflict, setSwitchInput } =
  await import("../src/features/switches/switches.validation.ts")
const { fakeSwitchesApi } = await import("../src/features/switches/switches.fake.server.ts")

/** The navigation, without the logos only Vite can import. */
async function nav() {
  const source = await readFile("src/components/shell/nav.ts", "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  runInNewContext(compiled, {
    exports,
    require: (name) =>
      name.endsWith("permissions") ? permissions : new Proxy({}, { get: (_, property) => String(property) }),
  })
  return exports
}

const api = fakeSwitchesApi({ sub: "viewer", name: "Vera Viewer" })
const reason = "Checked with the Direttivo."
const find = async (name) => (await api.list()).find((item) => item.name === name)

void test("a change needs a reason of 3 to 500 characters, without the spaces around it", () => {
  const input = { name: "a", on: true, expected: false }
  assert.equal(setSwitchInput.safeParse({ ...input, reason: "  ab  " }).success, false)
  assert.equal(setSwitchInput.safeParse({ ...input, reason: "a".repeat(501) }).success, false)
  assert.equal(setSwitchInput.parse({ ...input, reason: "  abc " }).reason, "abc")
})

void test("the warning says how many records would go, and what they are", () => {
  assert.equal(
    deletionWarning({ count: 1234, unit: "Telegram profiles" }),
    "1,234 Telegram profiles would be deleted at the next nightly run. This can't be undone."
  )
  assert.match(deletionWarning({ count: 1, unit: "Telegram profiles" }), /^1 Telegram profile would/)
  assert.match(deletionWarning({ count: 0, unit: "Telegram profiles" }), /^No Telegram profiles would .* later runs/)
})

void test("the samples cover every state the page shows", async () => {
  const switches = await api.list()
  for (const [what, matches] of Object.entries({
    on: (item) => item.on,
    off: (item) => !item.on,
    "deletes data": (item) => item.deletes,
    "past its review date": (item) => item.reviewDue && !item.permanent,
    "never changed": (item) => item.changed === null,
  }))
    assert.ok(switches.some(matches), what)
  assert.ok(switches.every((item) => !item.permanent || !item.reviewDue))
})

void test("a switch that deletes data turns on only with its count and its name", async () => {
  const change = { name: "tg-users-cleanup", on: true, expected: false, reason }
  assert.deepEqual(await api.preview({ name: change.name }), { count: 1234, unit: "Telegram profiles" })
  await assert.rejects(api.set(change), { data: { code: "BAD_REQUEST" } })
  await assert.rejects(api.set({ ...change, confirm: "tg-users" }), { data: { code: "BAD_REQUEST" } })
  assert.equal((await find(change.name)).on, false)
  const saved = await api.set({ ...change, confirm: change.name })
  assert.equal(saved.on, true)
  assert.deepEqual([saved.changed.byName, saved.changed.reason], ["Vera Viewer", reason])
  // Turning it off asks only for the reason.
  assert.equal((await api.set({ ...change, on: false, expected: true })).on, false)

  const uncounted = { name: "regulations-compile-cleanup", on: true, expected: false, reason }
  await assert.rejects(api.preview({ name: uncounted.name }))
  await assert.rejects(api.set({ ...uncounted, confirm: uncounted.name }), { data: { code: "SERVICE_UNAVAILABLE" } })
})

void test("a change made meanwhile is a conflict, and changes nothing", async () => {
  const change = { name: "groups-click-signals", on: true, expected: false, reason }
  assert.deepEqual(await savedOrConflict(api.set(change)), { status: "saved" })
  assert.deepEqual(await savedOrConflict(api.set({ ...change, reason: "Too late." })), { status: "conflict" })
  assert.equal((await find(change.name)).changed.reason, reason)
  // Any other refusal stays an error.
  await assert.rejects(savedOrConflict(api.set({ ...change, name: "no-such-switch" })), /does not exist/)
})

void test("audit:read shows Switches in the navigation, and without it the page doesn't open", async () => {
  const { canOpenPage, matchPath, NO_PEOPLE_ROLES, visibleServices } = await nav()
  const match = matchPath("/dashboard/switches")
  assert.equal(match.kind, "switches")
  const shown = (permissions) =>
    visibleServices(permissions, NO_PEOPLE_ROLES).some((service) => service.id === "switches")
  assert.equal(shown(["admin:access", "audit:read"]), true)
  assert.equal(canOpenPage(match, ["admin:access", "audit:read"], NO_PEOPLE_ROLES), true)
  assert.equal(shown(["admin:access", "switches:manage"]), false)
  assert.equal(canOpenPage(match, ["admin:access", "switches:manage"], NO_PEOPLE_ROLES), false)
})
