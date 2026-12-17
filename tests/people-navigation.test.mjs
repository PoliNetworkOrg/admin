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
    require: (name) =>
      name.endsWith("permissions")
        ? { hasPermission: (available, permission) => available.includes(permission) }
        : new Proxy({}, { get: (_, property) => String(property) }),
  })
  return exports
}

const roles = { capoScope: null, leads: [] }

void test("the People mockup and the remaining pages open with people:read", async () => {
  const { canOpenPage, matchPath, serviceFor } = await nav()
  for (const path of [
    "/dashboard/people",
    "/dashboard/people/admins",
    "/dashboard/people/linking",
    // The census is an unconnected mockup (Phase 3): gated by people:read.
    "/dashboard/people/census",
    "/dashboard/people/census/mock-2026",
  ]) {
    const match = matchPath(path)
    assert.equal(serviceFor(match).id, "people", path)
    assert.equal(canOpenPage(match, ["admin:access", "people:read"], roles), true, path)
    assert.equal(canOpenPage(match, ["admin:access"], roles), false, path)
    assert.equal(canOpenPage(match, ["people:self"], roles), false, path)
  }
  assert.equal(canOpenPage(matchPath("/dashboard/account/me"), ["people:self"], roles), true)
})

void test("People's Soci pages open with soci:read, under the Soci group", async () => {
  const { canOpenPage, isDeepPage, matchPath, sectionFor, serviceById, serviceFor } = await nav()
  for (const [path, section] of [
    ["/dashboard/people/soci", "soci"],
    ["/dashboard/people/soci/344", "soci"],
    ["/dashboard/people/fees", "fees"],
    ["/dashboard/people/deletion", "deletion"],
  ]) {
    const match = matchPath(path)
    assert.equal(serviceFor(match).id, "people", path)
    assert.equal(sectionFor(match).id, section, path)
    assert.equal(canOpenPage(match, ["admin:access", "soci:read"], roles), true, path)
    assert.equal(canOpenPage(match, ["admin:access", "people:read"], roles), false, path)
    assert.equal(canOpenPage(match, ["soci:read"], roles), false, path)
  }
  const socio = matchPath("/dashboard/people/soci/344")
  assert.equal(socio.kind, "people-socio")
  assert.equal(socio.number, 344)
  assert.equal(isDeepPage(matchPath("/dashboard/people/soci/344")), true)
  assert.equal(matchPath("/dashboard/people/soci/0344").kind, "not-found")
  assert.equal(matchPath("/dashboard/people/members").kind, "not-found")
  // The Receipts mockup is gone: Soci › Fees replaced it.
  assert.equal(matchPath("/dashboard/people/receipts").kind, "not-found")
  // Groups are contiguous: the panel draws each title once, above its first section.
  const groups = serviceById("people").sections.map((section) => section.group)
  assert.equal([...new Set(groups)].join(), "Volunteers,Soci")
  assert.equal(groups.join(), groups.toSorted((a, b) => groups.indexOf(a) - groups.indexOf(b)).join())
  assert.equal(
    serviceById("people")
      .sections.filter((section) => section.group === "Volunteers")
      .map((section) => section.id)
      .join(),
    "overview,admins,teams,census,linking"
  )
})

void test("Microsoft 365 › Members needs azure:members:read alone", async () => {
  const { canOpenPage, matchPath } = await nav()
  const members = matchPath("/dashboard/azure/members")
  assert.equal(canOpenPage(members, ["admin:access", "azure:members:read"], roles), true)
  assert.equal(canOpenPage(members, ["admin:access", "azure:members:create"], roles), false)
})

void test("eSign keeps its routes, permission gates and counts", async () => {
  const { canOpenPage, isRailService, matchPath, sectionPending, serviceById, serviceFor } = await nav()
  for (const path of ["/dashboard/esign/inbox", "/dashboard/esign/sign"]) {
    const match = matchPath(path)
    assert.equal(serviceFor(match).id, "esign")
    assert.equal(canOpenPage(match, ["admin:access", "esign:sign"], roles), true)
    assert.equal(canOpenPage(match, ["people:self"], roles), false)
  }
  const counts = {
    reports: Promise.resolve(1),
    signatures: Promise.resolve(2),
    fees: Promise.resolve(3),
    approvals: Promise.resolve(4),
  }
  assert.equal(sectionPending("reports", "open", counts), counts.reports)
  assert.equal(sectionPending("esign", "inbox", counts), counts.signatures)
  // Receipts to review: a count on Soci › Fees, like Reports › Open.
  assert.equal(sectionPending("people", "fees", counts), counts.fees)
  // Roles waiting for approval: a count on People › Linking.
  assert.equal(sectionPending("people", "linking", counts), counts.approvals)
  assert.equal(isRailService(serviceById("account")), false)
})

void test("Soci deletion pending has a read gate and an independent pending count", async () => {
  const { canOpenPage, matchPath, sectionPending, sectionFor } = await nav()
  const match = matchPath("/dashboard/people/deletion")
  assert.equal(sectionFor(match).id, "deletion")
  assert.equal(canOpenPage(match, ["admin:access", "soci:delete"], roles), false)
  assert.equal(canOpenPage(match, ["admin:access", "soci:read"], roles), true)
  assert.equal(
    await sectionPending("people", "deletion", {
      reports: Promise.resolve(0),
      signatures: Promise.resolve(0),
      fees: Promise.resolve(3),
      deletion: Promise.resolve(2),
      approvals: Promise.resolve(0),
    }),
    2
  )
})

void test("association applicants can open their portal without gaining internal dashboard access", async () => {
  const { canOpenPage, matchPath, serviceFor, sectionFor } = await nav()
  for (const path of [
    "/dashboard/associations",
    "/dashboard/associations/00000000-0000-4000-8000-000000000001",
    "/dashboard/web/associations",
  ]) {
    const match = matchPath(path)
    assert.equal(serviceFor(match).id, "associations")
    assert.equal(sectionFor(match).id, "portal")
    assert.equal(canOpenPage(match, [], roles), true)
  }
  for (const path of [
    "/dashboard",
    "/dashboard/people",
    "/dashboard/telegram/users",
    "/dashboard/azure/members",
    "/dashboard/web/projects",
    "/dashboard/regulations",
  ]) {
    assert.equal(canOpenPage(matchPath(path), [], roles), false, path)
  }
})
