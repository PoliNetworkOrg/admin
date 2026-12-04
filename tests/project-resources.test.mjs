import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"

import {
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

void test("a reorder lists each resource once, and a changed list says to reload", () => {
  assert.equal(reorderProjectResourcesInput.safeParse({ projectId: 1, resourceIds: [3, 1, 2] }).success, true)
  assert.equal(reorderProjectResourcesInput.safeParse({ projectId: 1, resourceIds: [3, 3] }).success, false)
  assert.equal(reorderProjectResourcesInput.safeParse({ projectId: 1, resourceIds: [] }).success, false)
  assert.match(projectResourceErrorMessage(new Error("INVALID_ORDER"), "fallback"), /Reload/)
  assert.equal(projectResourceErrorMessage(new Error("boom"), "fallback"), "fallback")
})
