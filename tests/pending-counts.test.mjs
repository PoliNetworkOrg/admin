import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"

async function nav() {
  const source = await readFile("src/components/shell/nav.ts", "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  runInNewContext(compiled, {
    exports,
    Promise,
    require: (name) =>
      name.endsWith("permissions")
        ? { hasPermission: (available, permission) => available.includes(permission) }
        : new Proxy({}, { get: (_, property) => String(property) }),
  })
  return exports
}

test("every pending item leads to an existing section", async () => {
  const { pendingItems, serviceById } = await nav()
  for (const item of pendingItems) {
    assert.ok(
      serviceById(item.service).sections.some((section) => section.id === item.section),
      item.key
    )
  }
})

test("the pending list keeps what waits, sums it and says when a count failed", async () => {
  const { pendingList, sectionPending, servicePending } = await nav()
  const pending = { reports: Promise.resolve(3), fees: Promise.resolve(0), approvals: Promise.resolve(null) }
  const list = await pendingList(pending)
  assert.deepEqual(
    Array.from(list.items, ({ item, count }) => [item.key, count]),
    [["reports", 3]]
  )
  assert.deepEqual([list.total, list.incomplete], [3, true])
  assert.equal(pendingList(pending), pendingList(pending))
  assert.equal(await servicePending("people", pending), 0)
  // Counts the user may not load are missing, not zero.
  assert.equal(servicePending("esign", pending), undefined)
  assert.equal(sectionPending("esign", "inbox", pending), undefined)
})
