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

// The page's own refresh and settleReorder, with the router and the server function replaced by recorders.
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

  const view = { fail: false, result: { id: 7, resources: [] } }
  const invalidations = [],
    projects = [],
    shown = [],
    warnings = []
  const context = {
    PROJECT_ROUTE_ID: "/dashboard/web/projects/$projectId",
    project: { id: 7 },
    router: { invalidate: async (options) => void invalidations.push(options) },
    getFn: async ({ data }) => {
      assert.equal(data.id, 7)
      if (view.fail) throw new Error("offline")
      return view.result
    },
    reorderRequest: { current: 1 },
    settledRequest: { current: 0 },
    acceptedOrder: { current: null },
    setProject: (project) => projects.push(project),
    setOptimistic: (order) => shown.push(order),
    appToast: { warning: (message) => warnings.push(message), error() {} },
    projectResourceErrorMessage,
    console: { error() {} },
  }
  runInNewContext(code, context)
  return { ...context, view, invalidations, projects, shown, warnings }
}

void test("a refresh reloads the other loaders, never the project's route, and applies the project once loaded", async () => {
  const page = await projectPage()
  await page.refresh()
  assert.equal(page.invalidations.length, 1)
  const { filter } = page.invalidations[0]
  assert.equal(filter({ routeId: "/dashboard/web/projects/$projectId" }), false)
  assert.equal(filter({ routeId: "/dashboard" }), true)
  assert.deepEqual(page.projects, [page.view.result])
  assert.deepEqual(page.warnings, [])
})

void test("a failed refresh keeps the project and the saved order shown, with a warning", async () => {
  const page = await projectPage()
  page.view.fail = true
  await page.settleReorder(Promise.resolve(), 1, [3, 1, 2])
  assert.deepEqual(page.projects, [])
  assert.deepEqual(page.shown, [])
  assert.equal(page.warnings.length, 1)
  // The next refresh that loads brings the saved order, so the page lets go of its own.
  page.view.fail = false
  await page.refresh()
  assert.deepEqual(page.shown, [undefined])
})

void test("a failed reorder goes back to the last order the backend accepted", async () => {
  const page = await projectPage()
  page.reorderRequest.current = 2
  // The first reorder saves while a second one is waiting, then the second fails.
  await page.settleReorder(Promise.resolve(), 1, [3, 1, 2])
  assert.deepEqual(page.shown, [])
  page.view.fail = true
  await page.settleReorder(Promise.reject(new Error("INVALID_ORDER")), 2, [2, 3, 1])
  assert.deepEqual(page.shown, [[3, 1, 2]])
  // Kept while reloading fails, then the loaded project has it.
  page.view.fail = false
  await page.refresh(false)
  assert.deepEqual(page.shown, [[3, 1, 2], undefined])
})

void test("with no accepted reorder, a failed one goes back to the project's order", async () => {
  const page = await projectPage()
  await page.settleReorder(Promise.reject(new Error("boom")), 1, [2, 1])
  assert.equal(page.shown[0], undefined)
})

void test("a saved reorder clears only if it is still the latest", async () => {
  const page = await projectPage()
  page.reorderRequest.current = 2
  await page.settleReorder(Promise.resolve(), 1, [3, 1, 2])
  assert.deepEqual(page.shown, [])
  assert.deepEqual(page.invalidations, [])
})

void test("a project deleted meanwhile reloads its route, which shows not found", async () => {
  const page = await projectPage()
  page.view.result = null
  await page.refresh()
  assert.equal(page.invalidations.length, 2)
  assert.equal(page.invalidations[1].filter, undefined)
  assert.deepEqual(page.projects, [])
})

void test("the page's refresh doesn't rerun the project's loader, so a failure there can't replace the page", async () => {
  // The route's own shouldReload, on a real router, refreshed as the page does.
  const source = await readFile("src/routes/dashboard/web/projects/$projectId.tsx", "utf8")
  const ast = ts.createSourceFile("route.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let shouldReloadText = ""
  ast.forEachChild(function visit(node) {
    if (ts.isPropertyAssignment(node) && node.name.getText(ast) === "shouldReload")
      shouldReloadText = node.initializer.getText(ast)
    else node.forEachChild(visit)
  })
  assert.ok(shouldReloadText, "the project route declares shouldReload")
  const shouldReload = runInNewContext("(" + shouldReloadText + ")")

  const loads = { shell: 0, project: 0 }
  const root = createRootRoute()
  const shell = createRoute({ getParentRoute: () => root, id: "shell", loader: () => void loads.shell++ })
  const project = createRoute({
    getParentRoute: () => shell,
    path: "/projects/$projectId",
    shouldReload,
    loader: () => {
      loads.project++
      if (loads.project > 1) throw new Error("offline")
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([shell.addChildren([project])]),
    history: createMemoryHistory({ initialEntries: ["/projects/7"] }),
    isServer: false,
  })
  await router.load()
  assert.deepEqual(loads, { shell: 1, project: 1 })

  await router.invalidate({ sync: true, filter: (match) => match.routeId !== project.id })
  assert.deepEqual(loads, { shell: 2, project: 1 })
  assert.ok(router.state.matches.every((match) => match.status === "success"))

  // A full invalidation still reloads it, with the router's own error handling.
  await router.invalidate({ sync: true })
  assert.equal(loads.project, 2)
  assert.equal(router.state.matches.at(-1).status, "error")
})
