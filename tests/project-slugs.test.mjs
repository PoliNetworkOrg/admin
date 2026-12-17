import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { slugFromTitle } from "../src/features/documents/documents.validation.ts"
import {
  editProjectFormFields,
  parseEditProjectForm,
  parseProjectForm,
  projectFormData,
  projectFormFields,
  projectSaveErrorMessage,
  projectSlug,
  projectSlugError,
  projectSlugFromTitle,
  projectWebsiteUrl,
  suggestedSlug,
} from "../src/features/projects/projects.validation.ts"
import { slugify } from "../src/lib/slug.ts"

function projectForm(slug) {
  const data = new FormData()
  data.set("title", "WeBeepSync")
  data.set("descriptionIt", "Descrizione")
  data.set("descriptionEn", "Description")
  data.set("category", "general")
  if (slug !== undefined) data.set("slug", slug)
  return data
}

const fields = { title: "WeBeepSync", descriptionIt: "Descrizione", descriptionEn: "Description", category: "general" }

void test("a title suggests the slug the backend would generate", () => {
  assert.equal(projectSlugFromTitle("WeBeepSync"), "webeepsync")
  assert.equal(projectSlugFromTitle("PoliMi Webex Enhancer"), "polimi-webex-enhancer")
  assert.equal(projectSlugFromTitle("@alpolimibot"), "alpolimibot")
  assert.equal(projectSlugFromTitle("The TOL Project"), "the-tol-project")
  assert.equal(projectSlugFromTitle("  Più Attività — 2024!  "), "piu-attivita-2024")
})

void test("a suggested slug always has a letter, so it never reads as an old numeric id", () => {
  assert.equal(projectSlugFromTitle("2048"), "project-2048")
  assert.equal(projectSlugFromTitle("17 / 18"), "project-17-18")
  assert.equal(projectSlugFromTitle("!!!"), "project")
  assert.equal(projectSlugFromTitle(""), "project")
  for (const title of [`${"a".repeat(99)} b`, "9".repeat(150), `${"1".repeat(91)} 2`]) {
    const slug = projectSlugFromTitle(title)
    assert.ok(slug.length <= 100 && !slug.endsWith("-"), slug)
    assert.equal(projectSlug.safeParse(slug).success, true, slug)
  }
})

void test("the slug field follows the title only once there is one", () => {
  assert.equal(suggestedSlug(""), "")
  assert.equal(suggestedSlug("   "), "")
  assert.equal(suggestedSlug("WeBeepSync"), "webeepsync")
})

void test("project slugs are lowercase kebab-case with at least one letter", () => {
  for (const slug of ["webeepsync", "polimi-webex-enhancer", "app2", "2048-game", "a", "x".repeat(100)])
    assert.equal(projectSlug.safeParse(slug).success, true, slug)
  for (const slug of [
    "",
    "17",
    "2024-25",
    "WeBeepSync",
    "we_beep",
    "-webeep",
    "webeep-",
    "we--beep",
    "we beep",
    "progetti/webeep",
    "x".repeat(101),
  ])
    assert.equal(projectSlug.safeParse(slug).success, false, slug)
  assert.equal(projectSlug.parse(" webeepsync "), "webeepsync")
  assert.match(projectSlugError("17"), /at least one letter/)
  assert.match(projectSlugError("We Beep"), /lowercase letters/)
  assert.match(projectSlugError(""), /Enter a slug/)
  assert.equal(projectSlugError("webeepsync"), null)
})

void test("the project form leaves the slug to the backend when empty, and refuses an invalid one", () => {
  assert.equal(parseProjectForm(projectForm()).slug, null)
  assert.equal(parseProjectForm(projectForm("  ")).slug, null)
  assert.equal(parseProjectForm(projectForm(" webeepsync ")).slug, "webeepsync")
  for (const slug of ["17", "WeBeep", "we beep", "x".repeat(101)])
    assert.throws(() => parseProjectForm(projectForm(slug)), /INVALID_SLUG/, slug)

  const edit = projectForm("polimi-webex-enhancer")
  edit.set("id", "17")
  assert.deepEqual([parseEditProjectForm(edit).id, parseEditProjectForm(edit).slug], [17, "polimi-webex-enhancer"])
})

void test("MCP project fields take an optional valid slug", () => {
  assert.equal(projectFormFields.parse(fields).slug, undefined)
  assert.equal(projectFormFields.parse({ ...fields, slug: "webeepsync" }).slug, "webeepsync")
  assert.equal(editProjectFormFields.parse({ ...fields, id: 17 }).slug, undefined)
  for (const slug of ["", "17", "We-Beep"]) {
    assert.equal(projectFormFields.safeParse({ ...fields, slug }).success, false, slug)
    assert.equal(editProjectFormFields.safeParse({ ...fields, id: 17, slug }).success, false, slug)
  }
})

void test("slug errors have their own messages", () => {
  assert.match(projectSaveErrorMessage(new Error("DUPLICATE_SLUG")), /Another project already uses this slug/)
  assert.match(projectSaveErrorMessage({ error: { message: "INVALID_SLUG" } }), /at least one letter/)
  assert.match(projectSaveErrorMessage(new Error("NOT_FOUND")), /no longer exists/)
})

void test("a project's page on the website is /progetti/<slug>", () => {
  assert.equal(projectWebsiteUrl("webeepsync"), "https://polinetwork.org/progetti/webeepsync")
})

void test("documents and projects share one slugify, documents without the letter rule", () => {
  assert.equal(slugify("Statuto dell'Associazione 2024", 100), "statuto-dell-associazione-2024")
  assert.equal(slugify(`${"a".repeat(9)} b`, 10), "aaaaaaaaa")
  assert.equal(slugFromTitle("2024"), "2024")
  assert.equal(projectSlugFromTitle("2024"), "project-2024")
})

void test("the backend's DUPLICATE_SLUG from add and edit reaches the page as an error", async () => {
  const source = await readFile("src/features/projects/projects.functions.ts", "utf8")
  for (const procedure of ["addProject", "editProject"]) {
    const call = source.indexOf(`projects.${procedure}.mutate(formData)`)
    assert.ok(call > 0, procedure)
    assert.match(source.slice(call, call + 160), /if \("error" in result\) throw new Error\(result\.error\)/, procedure)
  }
  assert.match(source, /formData\.set\("slug", data\.slug\)/)
  assert.match(source, /slug: project\.slug/)
})

void test("an edit sends the slug only when it was changed, so an older copy can't put back a slug changed since", () => {
  const values = {
    title: " Aule ",
    slug: "aule",
    descriptionIt: "Aule libere",
    descriptionEn: "Free classrooms",
    logo: null,
    link: "",
    logoFile: null,
  }
  const saved = { id: 8, slug: "aule" }

  // A new project sends what is typed; empty, the backend generates it
  assert.equal(projectFormData(values, "news").get("slug"), "aule")
  assert.equal(projectFormData({ ...values, slug: "" }, "news").get("slug"), "")
  assert.equal(projectFormData(values, "news").has("id"), false)

  // Unchanged (or changed and typed back): left out, and the backend keeps whatever slug the project has now
  const unchanged = projectFormData({ ...values, slug: " aule " }, "general", saved)
  assert.equal(unchanged.has("slug"), false)
  assert.equal(unchanged.get("id"), "8")
  assert.equal(unchanged.get("title"), "Aule")
  assert.equal(parseEditProjectForm(unchanged).slug, null)

  // Changed by hand: sent
  const changed = projectFormData({ ...values, slug: "poliaule" }, "news", saved)
  assert.equal(changed.get("slug"), "poliaule")
  assert.equal(parseEditProjectForm(changed).slug, "poliaule")
})
