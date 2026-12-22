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

const noRoles = { capoScope: null, leads: [] }

void test("an account without permissions or roles sees only Associazioni, Progetti and its own sign-in settings", async () => {
  const { services, sectionVisible } = await nav()
  const visible = services.flatMap((service) =>
    service.sections.filter((section) => sectionVisible(section, [], noRoles)).map((s) => `${service.id}/${s.id}`)
  )
  // Arrays built inside the VM context: compare a copy made in this one.
  assert.deepEqual(Array.from(visible), ["associations/portal", "projects/portal", "account/security"])
})

void test("an account without permissions or roles cannot open any other dashboard page", async () => {
  const { services, canOpenPage, matchPath } = await nav()
  const allowed = new Set(["/dashboard/associations", "/dashboard/projects", "/dashboard/account"])
  for (const path of services.flatMap((service) => service.sections.map((section) => section.path))) {
    assert.equal(canOpenPage(matchPath(path), [], noRoles), allowed.has(path), path)
  }
  assert.equal(canOpenPage(matchPath("/dashboard"), [], noRoles), false)
  // The association pages a representative reaches: their association and its events (invitations open
  // `/associations/invite`, outside the dashboard). A path the shell stopped recognising would read as open, so the
  // kind is checked first.
  for (const [path, kind] of [
    ["/dashboard/associations/00000000-0000-4000-8000-000000000001", "association-detail"],
    ["/dashboard/associations/events/00000000-0000-4000-8000-000000000002", "association-event"],
    ["/dashboard/associations/promotions/00000000-0000-4000-8000-000000000003", "association-promotion"],
    ["/dashboard/projects/12", "projects-project"],
    // Anyone may propose a new project; editing one is for its owners, which the backend decides.
    ["/dashboard/projects/new", "projects-new"],
    ["/dashboard/projects/12/edit", "projects-edit"],
  ]) {
    assert.equal(matchPath(path).kind, kind, path)
    assert.equal(canOpenPage(matchPath(path), [], noRoles), true, path)
  }
  // The approvers' queues stay closed.
  assert.equal(canOpenPage(matchPath("/dashboard/associations/events"), [], noRoles), false)
  assert.equal(matchPath("/dashboard/associations/promotions").kind, "association-promotions")
  assert.equal(canOpenPage(matchPath("/dashboard/associations/promotions"), [], noRoles), false)
  // The promotions queue is the reviewers' own: `associations:review` alone does not open it.
  const approver = ["admin:access", "associations:review"]
  assert.equal(canOpenPage(matchPath("/dashboard/associations/promotions"), approver, noRoles), false)
  assert.equal(
    canOpenPage(
      matchPath("/dashboard/associations/promotions"),
      ["admin:access", "associations:promotions:review"],
      noRoles
    ),
    true
  )
  assert.equal(canOpenPage(matchPath("/dashboard/projects/requests"), [], noRoles), false)
  assert.equal(
    canOpenPage(matchPath("/dashboard/projects/requests/00000000-0000-4000-8000-000000000003"), [], noRoles),
    false
  )
})

void test("only the IT Lead sees Progetti › Richieste: web:content:write decides no request", async () => {
  const { services, sectionVisible, canOpenPage, matchPath } = await nav()
  const projects = services.find((service) => service.id === "projects")
  const sections = (permissions) =>
    Array.from(projects.sections.filter((section) => sectionVisible(section, permissions, noRoles)).map((s) => s.id))
  assert.deepEqual(sections(["admin:access", "web:content:write"]), ["portal"])
  assert.deepEqual(sections(["projects:review"]), ["portal"])
  assert.deepEqual(sections(["admin:access", "projects:review"]), ["portal", "requests"])
  const request = "/dashboard/projects/requests/00000000-0000-4000-8000-000000000003"
  assert.equal(matchPath(request).kind, "projects-request")
  assert.equal(canOpenPage(matchPath(request), ["admin:access", "web:content:write"], noRoles), false)
  assert.equal(canOpenPage(matchPath(request), ["admin:access", "projects:review"], noRoles), true)
  // A project's ID is a number; anything else under Progetti is not a page.
  assert.equal(matchPath("/dashboard/projects/new-thing").kind, "not-found")
  assert.equal(matchPath("/dashboard/projects/12/extra").kind, "not-found")
})

void test("Associazioni › Crediti opens only for the credit managers", async () => {
  const { canOpenPage, matchPath } = await nav()
  const page = matchPath("/dashboard/associations/credits")
  // Not an association id: the page has its own kind, and its own permission.
  assert.equal(page.kind, "association-credits")
  assert.equal(canOpenPage(page, [], noRoles), false)
  assert.equal(canOpenPage(page, ["admin:access", "associations:review"], noRoles), false)
  assert.equal(canOpenPage(page, ["admin:access", "associations:promotions:review"], noRoles), false)
  assert.equal(canOpenPage(page, ["admin:access", "associations:credits:manage"], noRoles), true)
})
