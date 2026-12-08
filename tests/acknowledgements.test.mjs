import assert from "node:assert/strict"
import test from "node:test"

import { pageSchema } from "../src/features/acknowledgements/acknowledgements.contract.ts"
import {
  acknowledgementCreditIdentity,
  acknowledgementCreditInput,
  acknowledgementProjectInput,
  acknowledgementSectionInput,
  acknowledgementsErrorMessage,
  isAcknowledgementUrl,
  changedAcknowledgementFields,
  reorderAcknowledgementCreditsInput,
  reorderAcknowledgementProjectsInput,
  updateAcknowledgementCreditInput,
  updateAcknowledgementProjectInput,
  updateAcknowledgementSectionInput,
} from "../src/features/acknowledgements/acknowledgements.validation.ts"

void test("projects need a name, and take an optional English name and link", () => {
  assert.deepEqual(acknowledgementProjectInput.parse({ name: "  Redesign Sito Web ", url: "" }), {
    name: "Redesign Sito Web",
    url: "",
  })
  assert.equal(
    acknowledgementProjectInput.parse({ name: "Auth", nameEn: " Auth ", url: "/progetti/auth" }).nameEn,
    "Auth"
  )
  for (const input of [
    { name: " ", url: "" },
    { name: "x".repeat(81), url: "" },
    { name: "Auth", url: "javascript:alert(1)" },
    { name: "Auth", url: "//evil.example" },
    { name: "Auth", url: "polinetwork.org" },
    { name: "Auth", url: "", position: 1 },
  ])
    assert.equal(acknowledgementProjectInput.safeParse(input).success, false, JSON.stringify(input))
})

void test("links are a page of the site or an http(s) address, as the backend accepts them", () => {
  for (const url of ["", "/progetti", "/progetti/poliaule", "https://github.com/PoliNetworkOrg", "http://example.org"])
    assert.equal(isAcknowledgementUrl(url), true, url)
  for (const url of ["//evil.example", "ftp://example.org", "mailto:a@b.c", "progetti"])
    assert.equal(isAcknowledgementUrl(url), false, url)
})

void test("sections need a name and one of the backend's icons", () => {
  assert.deepEqual(acknowledgementSectionInput.parse({ projectId: 1, name: " Design ", icon: "palette" }), {
    projectId: 1,
    name: "Design",
    icon: "palette",
  })
  assert.equal(updateAcknowledgementSectionInput.parse({ id: 2, name: "IT", icon: "server" }).icon, "server")
  for (const input of [
    { projectId: 1, name: " ", icon: "palette" },
    { projectId: 1, name: "Design", icon: "rocket" },
    { name: "Design", icon: "palette" },
  ])
    assert.equal(acknowledgementSectionInput.safeParse(input).success, false, JSON.stringify(input))
})

void test("editing a project or section only sends fields changed since opening the form", () => {
  const project = { name: "Original", nameEn: "Original", url: "/progetti/original" }
  const rename = changedAcknowledgementFields(project, { ...project, name: " Nuovo " })
  assert.deepEqual(updateAcknowledgementProjectInput.parse({ id: 1, ...rename }), { id: 1, name: "Nuovo" })
  const clear = changedAcknowledgementFields(project, { ...project, url: "" })
  assert.deepEqual(updateAcknowledgementProjectInput.parse({ id: 1, ...clear }), { id: 1, url: "" })
  const section = { name: "Design", nameEn: "Design", icon: "palette" }
  const reicon = changedAcknowledgementFields(section, { ...section, icon: "star" })
  assert.deepEqual(updateAcknowledgementSectionInput.parse({ id: 2, ...reicon }), { id: 2, icon: "star" })
})

void test("people are a People record or a name typed in, in a section or directly under the project", () => {
  const manual = { projectId: 1, sectionId: null, personId: null, name: " Mario Rossi ", tag: " Main dev " }
  assert.deepEqual(acknowledgementCreditInput.parse(manual), {
    ...manual,
    name: "Mario Rossi",
    tag: "Main dev",
  })
  const linked = { projectId: 1, sectionId: 4, personId: "P-0003", tag: "", tagEn: " Lead " }
  assert.equal(acknowledgementCreditInput.parse(linked).tagEn, "Lead")
  assert.equal(acknowledgementCreditInput.parse(linked).name, undefined)
  assert.equal(acknowledgementCreditInput.safeParse({ ...manual, name: undefined }).success, false)
  assert.deepEqual(updateAcknowledgementCreditInput.parse({ id: 2, tag: "New tag" }), { id: 2, tag: "New tag" })
  assert.equal(updateAcknowledgementCreditInput.safeParse({ id: 2, personId: null }).success, false)
  assert.equal(updateAcknowledgementCreditInput.safeParse({ id: 2, personId: "P-0003" }).success, true)
  assert.equal(acknowledgementCreditInput.safeParse({ ...manual, tag: "x".repeat(75) }).success, true)
  assert.equal("tagEn" in acknowledgementCreditInput.parse(manual), false)
  for (const input of [
    { ...manual, name: " " },
    { ...manual, name: "x".repeat(121) },
    { ...manual, tag: "x".repeat(81) },
    { ...manual, sectionId: undefined },
    { ...manual, personId: "" },
    { ...manual, position: 1 },
  ])
    assert.equal(acknowledgementCreditInput.safeParse(input).success, false, JSON.stringify(input))
  assert.equal(updateAcknowledgementCreditInput.safeParse({ ...manual, id: 2 }).success, true)
  assert.equal(updateAcknowledgementCreditInput.safeParse(manual).success, false)
})

void test("reorders need unique ids", () => {
  assert.equal(reorderAcknowledgementProjectsInput.safeParse({ ids: [3, 1, 2] }).success, true)
  assert.equal(reorderAcknowledgementProjectsInput.safeParse({ ids: [] }).success, false)
  assert.equal(reorderAcknowledgementProjectsInput.safeParse({ ids: [1, 1] }).success, false)
  assert.equal(reorderAcknowledgementCreditsInput.safeParse({ projectId: 1, sectionId: null, ids: [2] }).success, true)
  assert.equal(reorderAcknowledgementCreditsInput.safeParse({ projectId: 1, ids: [2] }).success, false)
})

void test("the contract reads the backend's page and refuses unknown icons", () => {
  const credit = { id: 1, name: "Sara Colombo", tag: null, tagEn: null, personId: "P-0003", typedName: "Sara" }
  const page = {
    projects: [
      {
        id: 1,
        name: "Redesign Sito Web",
        nameEn: "Website redesign",
        url: null,
        credits: [],
        sections: [{ id: 2, name: "Design", nameEn: "", icon: "palette", credits: [credit] }],
      },
    ],
  }
  assert.deepEqual(pageSchema.parse(page), page)
  const rocket = structuredClone(page)
  rocket.projects[0].sections[0].icon = "rocket"
  assert.equal(pageSchema.safeParse(rocket).success, false)
})

void test("acknowledgement errors read in Italian", () => {
  for (const [code, expected] of [
    ["PROJECT_NOT_FOUND", /progetto non esiste più/],
    ["SECTION_NOT_FOUND", /sezione non esiste più/],
    ["PERSON_NOT_FOUND", /non è più in People/],
    ["NOT_FOUND", /non esiste più/i],
    ["INVALID_ORDER", /elenco è cambiato/],
    ["UNAUTHORIZED", /ringraziamenti del sito/],
  ])
    assert.match(acknowledgementsErrorMessage(new Error(code), "fallback"), expected, code)
  assert.equal(acknowledgementsErrorMessage(new Error("boom"), "fallback"), "fallback")
})

void test("credit identity follows the active source even after picking a hidden People record", () => {
  const initial = acknowledgementCreditIdentity("manual", null, "Mario")
  assert.deepEqual(acknowledgementCreditIdentity("manual", "P-0003", "Mario"), initial)
  assert.deepEqual(acknowledgementCreditIdentity("manual", "P-0003", "Luigi"), { personId: null, name: "Luigi" })

  const linked = acknowledgementCreditIdentity("people", "P-0003", "x".repeat(161))
  assert.deepEqual(linked, { personId: "P-0003", name: undefined })
  assert.equal(acknowledgementCreditInput.safeParse({ ...linked, projectId: 1, sectionId: null }).success, true)
})
