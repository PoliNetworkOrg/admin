import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"

// Exercise the page's actual async handlers, with only the router and UI side effects replaced.
const source = readFileSync(new URL("../src/features/faqs/faqs-page.tsx", import.meta.url), "utf8")
const ast = ts.createSourceFile("faqs-page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
const page = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "FAQsPage")
const handlers = page.body.statements.filter(
  (node) => ts.isFunctionDeclaration(node) && ["refresh", "settleReorder"].includes(node.name?.text)
)
const code = ts.transpileModule(handlers.map((node) => node.getText(ast)).join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText

function mount(invalidate) {
  const cleared = [],
    warnings = []
  const requests = new Map([["categories", 1]])
  const context = {
    router: { invalidate },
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
  const view = mount(async () => {
    throw new Error("offline")
  })
  await view.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(view.cleared, [])
  assert.equal(view.warnings.length, 1)
})

void test("a successful refresh releases only the latest optimistic order", async () => {
  const view = mount(async () => {})
  await view.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(view.cleared, ["categories"])

  const newer = mount(async () => {
    newer.requests.set("categories", 2)
  })
  await newer.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(newer.cleared, [])
})

void test("a later reload retires saved fallback orders from every scope", async () => {
  let offline = true
  const view = mount(async () => {
    if (offline) throw new Error("offline")
  })
  await view.settleReorder("categories", Promise.resolve(), 1)
  assert.deepEqual(view.cleared, [])
  offline = false
  view.requests.set(42, 2)
  await view.settleReorder(42, Promise.resolve(), 2)
  assert.deepEqual(view.cleared, ["categories", 42])
})

void test("a reload preserves a newer pending reorder in another scope", async () => {
  let offline = true
  const view = mount(async () => {
    if (offline) throw new Error("offline")
  })
  await view.settleReorder("categories", Promise.resolve(), 1)
  offline = false
  view.requests.set("categories", 3)
  view.requests.set(42, 2)
  await view.settleReorder(42, Promise.resolve(), 2)
  assert.deepEqual(view.cleared, [42])
})
