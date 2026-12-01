import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { runInNewContext } from "node:vm"

import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router"
import ts from "@typescript/typescript6"

// Exercise the page's actual async handlers, with a real TanStack router and only the UI side effects replaced.
const source = readFileSync(new URL("../src/features/faqs/faqs-page.tsx", import.meta.url), "utf8")
const ast = ts.createSourceFile("faqs-page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
const page = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "FAQsPage")
const handlers = page.body.statements.filter(
  (node) => ts.isFunctionDeclaration(node) && ["refresh", "settleReorder"].includes(node.name?.text)
)
const code = ts.transpileModule(handlers.map((node) => node.getText(ast)).join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText

/** A real router: invalidate() resolves even when a loader throws, leaving the match in error status. */
function testRouter() {
  let fail = false
  const root = createRootRoute()
  const route = createRoute({
    getParentRoute: () => root,
    path: "/",
    loader: () => {
      if (fail) throw new Error("offline")
      return ["old"]
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    isServer: false,
  })
  return {
    router,
    async load() {
      await router.load()
    },
    async invalidate() {
      await router.invalidate({ sync: true })
    },
    fail() {
      fail = true
    },
    succeed() {
      fail = false
    },
  }
}

function mount(view) {
  const { router, invalidate } = view
  const cleared = [],
    warnings = []
  const requests = new Map([["categories", 1]])
  const context = {
    // A live getter, like the router instance a React component holds: state changes on invalidate.
    router: {
      get state() {
        return router.state
      },
      invalidate,
    },
    reorderRequest: { current: requests },
    savedOrders: { current: new Map() },
    clearOptimistic: (scope) => cleared.push(scope),
    appToast: { warning: (message) => warnings.push(message), error() {} },
    errorHasCode: () => false,
    console: { error() {} },
  }
  runInNewContext(code, context)
  return { ...context, cleared, warnings, requests }
}

void test("a saved reorder stays visible if reloading the FAQs fails", async () => {
  const view = testRouter()
  await view.load()
  view.fail()
  const page = mount(view)
  await page.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(page.cleared, [])
  assert.equal(page.warnings.length, 1)
})

void test("a successful refresh releases only the latest optimistic order", async () => {
  const view = testRouter()
  await view.load()
  const page = mount(view)
  await page.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(page.cleared, ["categories"])

  const newer = testRouter()
  await newer.load()
  const otherPage = mount(newer)
  otherPage.requests.set("categories", 2)
  await otherPage.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(otherPage.cleared, [])
})

void test("a reload after a real router error retires saved fallback orders from every scope", async () => {
  const view = testRouter()
  await view.load()
  view.fail()
  const page = mount(view)
  await page.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(page.cleared, [])
  view.succeed()
  page.requests.set(42, 2)
  await page.settleReorder(42, Promise.resolve(), 2)
  assert.deepEqual(page.cleared, ["categories", 42])
})

void test("a reload after a real router error preserves a newer pending reorder in another scope", async () => {
  const view = testRouter()
  await view.load()
  view.fail()
  const page = mount(view)
  await page.settleReorder("categories", Promise.resolve(), 1)
  view.succeed()
  page.requests.set("categories", 3)
  page.requests.set(42, 2)
  await page.settleReorder(42, Promise.resolve(), 2)
  assert.deepEqual(page.cleared, [42])
})
