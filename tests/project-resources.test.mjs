import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { runInNewContext } from "node:vm"

import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router"
import ts from "@typescript/typescript6"

import {
  editProjectResourceInput,
  projectIdInput,
  projectResourceErrorMessage,
  projectResourceInput,
  reorderProjectResourcesInput,
} from "../src/features/projects/projects.validation.ts"

async function nav() {
  const source = await readFile("src/components/shell/nav.ts", "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  runInNewContext(compiled, {
    exports,
    require: (name) =>
      name.endsWith("permissions")
        ? { hasPermission: (available, permission) => available.includes(permission) }
        : new Proxy({}, { get: (_, property) => String(property) }),
  })
  return exports
}

void test("a project's page is a deep page of Website › Projects, for any admin", async () => {
  const { matchPath, sectionFor, serviceFor, isDeepPage, canOpenPage } = await nav()
  const match = matchPath("/dashboard/web/projects/12")
  assert.deepEqual({ ...match }, { kind: "web-project", projectId: 12 })
  assert.equal(serviceFor(match).id, "web")
  assert.equal(sectionFor(match).id, "projects")
  assert.equal(isDeepPage(match), true)
  assert.equal(canOpenPage(match, ["admin:access"], { capoScope: null, leads: [] }), true)
  assert.equal(canOpenPage(match, [], { capoScope: null, leads: [] }), false)
  for (const path of ["/dashboard/web/projects/0", "/dashboard/web/projects/abc", "/dashboard/web/projects/12/x"]) {
    assert.equal(matchPath(path).kind, "not-found", path)
  }
})

void test("a resource is one of the backend's kinds with an http(s) link", () => {
  const valid = { projectId: 1, kind: "telegram", url: " https://t.me/polinetwork ", labelIt: "", labelEn: "" }
  assert.deepEqual(projectResourceInput.parse(valid), {
    ...valid,
    url: "https://t.me/polinetwork",
    labelIt: null,
    labelEn: null,
  })
  assert.equal(projectResourceInput.parse({ ...valid, labelIt: "  ARM64 " }).labelIt, "ARM64")
  assert.equal(
    projectResourceInput.parse({ ...valid, labelEn: " ARM64, newer laptops " }).labelEn,
    "ARM64, newer laptops"
  )
  // Written out in full: the website must not resolve "https:host/path" against its own page.
  assert.equal(
    projectResourceInput.parse({ ...valid, url: "https:downloads.example.org/app" }).url,
    "https://downloads.example.org/app"
  )
  assert.equal(projectResourceInput.parse({ ...valid, url: "HTTPS://Example.org" }).url, "https://example.org/")
  for (const invalid of [
    { ...valid, kind: "chrome" },
    { ...valid, url: "javascript:alert(1)" },
    { ...valid, url: "ftp://example.com/app" },
    { ...valid, url: "" },
    { ...valid, url: `https://example.com/${"a".repeat(2048)}` },
    // Short as typed, but over the cap once written out in full.
    { ...valid, url: `https://example.com/${"é".repeat(400)}` },
    { ...valid, labelIt: "a".repeat(61) },
    { ...valid, labelEn: "a".repeat(61) },
  ]) {
    assert.equal(projectResourceInput.safeParse(invalid).success, false, JSON.stringify(invalid).slice(0, 80))
  }
})

void test("an edit that leaves the labels out keeps them, and an empty one clears it", () => {
  const edit = { id: 5, kind: "windows", url: "https://example.org/app.exe" }
  const kept = editProjectResourceInput.parse(edit)
  assert.equal(kept.labelIt, undefined)
  assert.equal(kept.labelEn, undefined)
  const cleared = editProjectResourceInput.parse({ ...edit, labelIt: "", labelEn: null })
  assert.equal(cleared.labelIt, null)
  assert.equal(cleared.labelEn, null)
})

void test("ids stay within the backend's integer column", () => {
  assert.equal(projectIdInput.safeParse({ id: 2_147_483_647 }).success, true)
  assert.equal(projectIdInput.safeParse({ id: 2_147_483_648 }).success, false)
  assert.equal(reorderProjectResourcesInput.safeParse({ projectId: 1, resourceIds: [2_147_483_648] }).success, false)
})

void test("a reorder lists each resource once, and each error has its message", () => {
  assert.equal(reorderProjectResourcesInput.safeParse({ projectId: 1, resourceIds: [3, 1, 2] }).success, true)
  assert.equal(reorderProjectResourcesInput.safeParse({ projectId: 1, resourceIds: [3, 3] }).success, false)
  assert.equal(reorderProjectResourcesInput.safeParse({ projectId: 1, resourceIds: [] }).success, false)
  // The page has already reloaded the links: the user only needs to try again.
  assert.match(projectResourceErrorMessage(new Error("INVALID_ORDER"), "fallback"), /Try again/)
  assert.match(projectResourceErrorMessage(new Error("NOT_FOUND"), "fallback"), /no longer exists/)
  assert.match(projectResourceErrorMessage(new Error("UNAUTHORIZED"), "fallback"), /permission/)
  assert.equal(projectResourceErrorMessage(new Error("boom"), "fallback"), "fallback")
})

// The page's own refresh and settleReorder, with a real TanStack router and only the UI side effects replaced.
async function projectPage() {
  const source = await readFile("src/features/projects/project-page.tsx", "utf8")
  const ast = ts.createSourceFile("project-page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const page = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "ProjectPage")
  const handlers = page.body.statements.filter(
    (node) => ts.isFunctionDeclaration(node) && ["refresh", "settleReorder"].includes(node.name?.text)
  )
  const code = ts.transpileModule(handlers.map((node) => node.getText(ast)).join("\n"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText

  let fail = false
  const root = createRootRoute()
  const route = createRoute({
    getParentRoute: () => root,
    path: "/",
    loader: () => {
      if (fail) throw new Error("offline")
      return []
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
    isServer: false,
  })
  await router.load()

  const shown = [],
    warnings = []
  const context = {
    router,
    reorderRequest: { current: 1 },
    savedOrder: { current: null },
    setOptimistic: (order) => shown.push(order),
    appToast: { warning: (message) => warnings.push(message), error() {} },
    projectResourceErrorMessage,
    console: { error() {} },
  }
  runInNewContext(code, context)
  return {
    ...context,
    shown,
    warnings,
    fail: (value) => {
      fail = value
    },
  }
}

void test("a saved reorder stays shown, with a warning, while reloading the links fails", async () => {
  const page = await projectPage()
  page.fail(true)
  await page.settleReorder(Promise.resolve(), 1)
  assert.deepEqual(page.shown, [])
  assert.equal(page.warnings.length, 1)
  // The next successful reload brings the saved order, so the page lets go of its own.
  page.fail(false)
  await page.refresh()
  assert.deepEqual(page.shown, [undefined])
})

void test("a saved reorder clears only if it is still the latest", async () => {
  const page = await projectPage()
  await page.settleReorder(Promise.resolve(), 1)
  assert.deepEqual(page.shown, [undefined])
  assert.deepEqual(page.warnings, [])

  const newer = await projectPage()
  newer.reorderRequest.current = 2
  await newer.settleReorder(Promise.resolve(), 1)
  assert.deepEqual(newer.shown, [])
})
