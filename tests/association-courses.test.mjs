import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import {
  campusOptions,
  courseFilterChoices,
  courseFilterOptions,
  courseGroups,
  courseMatches,
  courseName,
  courseOptionLabel,
  matchesCourseFilter,
  offeredCourseFilter,
  searchByNameAndPlace,
  withKeptCourses,
} from "../src/features/association-portal/portal-courses.ts"
import { PORTAL_COMMAND_FALLBACK, portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import { parseForm } from "../src/features/association-portal/portal-form.ts"
import { compareProfiles } from "../src/features/association-portal/portal-profile-changes.ts"
import {
  commandSchema,
  courseCatalogueSchema,
  createSchema,
  detailSchema,
  directorySchema,
  profileSchema,
} from "../src/features/association-portal/portal.contract.ts"
import { createPortalFixture, SAMPLE_CATALOGUE } from "../src/features/association-portal/portal.fake.server.ts"

const catalogue = { courses: SAMPLE_CATALOGUE, campuses: [] }
const PROFILE = {
  name: "Associazione",
  acronym: "",
  descriptionIt: "Attività",
  descriptionEn: "Activities",
  logo: null,
  email: "",
  links: [],
}

void test("a backend that predates courses and campuses still parses, with none", () => {
  assert.deepEqual(profileSchema.parse(PROFILE), {
    ...PROFILE,
    courses: [],
    crossProgramme: false,
    campuses: [],
    contacts: [],
  })
  const [entry] = directorySchema.parse([
    { id: "ad324998-e174-40f9-bf42-a8edb86a5b31", name: "Alfa", logo: null, revision: 1 },
  ])
  assert.deepEqual([entry.courses, entry.crossProgramme, entry.campuses], [[], false, []])
  const detail = detailSchema.shape.publishedProfile.parse(PROFILE)
  assert.deepEqual(detail?.courses, [])
  assert.deepEqual(
    courseCatalogueSchema.parse({ courses: [{ ...SAMPLE_CATALOGUE[0] }], campuses: ["Milano Leonardo"] }).courses[0],
    SAMPLE_CATALOGUE[0]
  )
})

void test("the profile lists at most 20 courses and 6 campuses, each once", () => {
  const ok = (profile) => profileSchema.safeParse({ ...PROFILE, ...profile }).success
  assert.equal(ok({ courses: Array.from({ length: 20 }, (_, i) => i + 1) }), true)
  assert.equal(ok({ courses: Array.from({ length: 21 }, (_, i) => i + 1) }), false)
  assert.equal(ok({ courses: [531, 531] }), false)
  assert.equal(ok({ courses: [0] }), false)
  assert.equal(ok({ campuses: ["Lecco", "Lecco"] }), false)
  assert.equal(ok({ campuses: ["A", "B", "C", "D", "E", "F", "G"] }), false)
  const value = (profile) => ({
    profile: { ...PROFILE, ...profile },
    explanation: "Ruolo",
    submit: false,
    commandId: randomUUID(),
  })
  assert.throws(
    () => parseForm(createSchema, value({ courses: Array.from({ length: 21 }, (_, i) => i + 1) })),
    /^Error: Scegli al massimo 20 corsi di studio\.$/
  )
  assert.throws(() => parseForm(createSchema, value({ campuses: ["Lecco", "Lecco"] })), /una volta sola/)
})

void test("the picker offers the courses still offered, by school then level, matching name or code", () => {
  const groups = courseGroups(SAMPLE_CATALOGUE)
  assert.deepEqual(
    groups.map((group) => group.value),
    [
      "Scuola AUIC · Triennale",
      "Scuola AUIC · Ciclo unico",
      "Scuola ICAT · Triennale",
      "Scuola ICAT · Magistrale",
      "Scuola 3I · Triennale",
      "Scuola 3I · Magistrale",
      "Scuola Design · Triennale",
    ]
  )
  const offered = groups.flatMap((group) => group.items.map((course) => course.code))
  assert.equal(offered.includes(481), false, "a course no longer offered is never offered")
  const informatica = SAMPLE_CATALOGUE.find((course) => course.code === 531)
  assert.equal(
    courseOptionLabel(informatica),
    "Ingegneria Informatica (531) · Triennale · DM 96/23 · Milano Leonardo, Cremona"
  )
  assert.equal(courseMatches(informatica, "informatica"), true)
  assert.equal(courseMatches(informatica, "531"), true)
  assert.equal(courseMatches(informatica, "civile"), false)
  const architettura = SAMPLE_CATALOGUE.find((course) => course.code === 1031)
  assert.equal(courseMatches(architettura, "progettazione dell'architettura"), true)
  // One degree under two regulations: the current code first, and the labels tell them apart.
  assert.equal(SAMPLE_CATALOGUE.findIndex((c) => c.code === 358) < SAMPLE_CATALOGUE.indexOf(informatica), true)
  assert.deepEqual(
    offered.filter((code) => code === 358 || code === 531),
    [531, 358]
  )
  const older = SAMPLE_CATALOGUE.find((course) => course.code === 358)
  assert.equal(
    courseOptionLabel(older),
    "Ingegneria Informatica (358) · Triennale · DM 270, in esaurimento · Milano Leonardo, Cremona"
  )
  assert.deepEqual(
    [courseName(catalogue, 531), courseName(catalogue, 358)],
    ["Ingegneria Informatica (531)", "Ingegneria Informatica (358)"]
  )
  // From a backend that does not send the regulation yet, no claim about it.
  const { regulation: _, ...bare } = older
  const [parsed] = courseCatalogueSchema.parse({ courses: [bare], campuses: [] }).courses
  assert.equal(courseOptionLabel(parsed), "Ingegneria Informatica (358) · Triennale · Milano Leonardo, Cremona")
  assert.equal(courseName(null, 531), "Corso 531")
})

void test("a course no longer offered stays on the profile until removed, never chosen again", () => {
  // The picker returns only the courses it offers: the profile keeps 481 alongside them.
  assert.deepEqual(withKeptCourses([481, 531], [531, 542], catalogue), [481, 531, 542])
  assert.deepEqual(withKeptCourses([481, 531], [], catalogue), [481])
  assert.deepEqual(withKeptCourses([531, 481], [542, 531], catalogue), [531, 481, 542])
  assert.deepEqual(
    campusOptions({ courses: [], campuses: ["Lecco", "Milano Leonardo"] }, ["Milano Leonardo", "Como"]),
    [
      { name: "Lecco", offered: true },
      { name: "Milano Leonardo", offered: true },
      { name: "Como", offered: false },
    ]
  )
})

void test("the comparison reads courses, cross-programme and campuses as sets", () => {
  const published = { ...profileSchema.parse(PROFILE), courses: [531, 481], campuses: ["Milano Leonardo"] }
  const proposed = { ...published, courses: [542, 531], campuses: ["Cremona", "Milano Leonardo"] }
  const changes = compareProfiles(published, proposed)
  assert.deepEqual(changes.courses, { added: [542], removed: [481] })
  assert.deepEqual(changes.campuses, { added: ["Cremona"], removed: [] })
  assert.equal(changes.crossProgramme, null)
  // Order alone is no change.
  const reordered = compareProfiles(published, { ...published, courses: [481, 531] })
  assert.deepEqual([reordered.courses, reordered.campuses], [null, null])
  const cross = compareProfiles(published, { ...published, courses: [], crossProgramme: true })
  assert.deepEqual(cross.courses, { added: [], removed: [531, 481] })
  assert.deepEqual(cross.crossProgramme, { before: false, after: true })
})

void test("the index filters by course and campus; cross-programme associations match every course", () => {
  const alfa = { courses: [531, 481], crossProgramme: false, campuses: ["Milano Leonardo"] }
  const beta = { courses: [], crossProgramme: true, campuses: ["Milano Bovisa"] }
  const gamma = { courses: [], crossProgramme: false, campuses: [] }
  const keep = (filter) =>
    Object.entries({ alfa, beta, gamma })
      .filter(([, entry]) => matchesCourseFilter(entry, filter))
      .map(([name]) => name)
  assert.deepEqual(keep({ course: null, campus: null }), ["alfa", "beta", "gamma"])
  assert.deepEqual(keep({ course: 531, campus: null }), ["alfa", "beta"])
  assert.deepEqual(keep({ course: "cross", campus: null }), ["beta"])
  assert.deepEqual(keep({ course: null, campus: "Milano Leonardo" }), ["alfa"])
  assert.deepEqual(keep({ course: 531, campus: "Milano Bovisa" }), ["beta"])
  // A registry entry without a published profile matches no filter.
  assert.equal(matchesCourseFilter(undefined, { course: null, campus: "Lecco" }), false)
  assert.equal(matchesCourseFilter(undefined, { course: null, campus: null }), true)
})

void test("the course filter offers every course still offered, and those no longer offered a profile names", () => {
  const offered = SAMPLE_CATALOGUE.filter((course) => course.active).map((course) => course.code)
  const codes = (named) => courseFilterChoices(catalogue, new Set(named)).map((course) => course.code)
  // 358 is Ingegneria Informatica's older code: the degree is offered once, as 531.
  const degrees = offered.filter((code) => code !== 358)
  assert.deepEqual(codes([]), degrees)
  assert.deepEqual(new Set(codes([481])), new Set([...degrees, 481]))
  // Its list groups the inactive ones too, unlike the profile editor's.
  const inactive = SAMPLE_CATALOGUE.filter((course) => course.code === 481)
  assert.deepEqual([courseGroups(inactive).length, courseGroups(inactive, { inactive: true }).length], [0, 1])

  const alfa = { courses: [531, 481], crossProgramme: false, campuses: ["Milano Leonardo"] }
  const beta = { courses: [], crossProgramme: true, campuses: ["Como"] }
  const options = courseFilterOptions([alfa, beta], { ...catalogue, campuses: ["Lecco", "Milano Leonardo"] })
  // 542 is named by no profile, yet Beta matches it as every course.
  assert.equal(
    options.courses.some((course) => course.code === 542) && matchesCourseFilter(beta, { course: 542, campus: null }),
    true
  )
  assert.equal(options.cross, true)
  assert.deepEqual(options.campuses, ["Lecco", "Milano Leonardo", "Como"])
  // Without the catalogue, only the codes the profiles name.
  const bare = courseFilterOptions([alfa, beta], null)
  assert.deepEqual([bare.courses, bare.codes, bare.campuses], [null, [481, 531], ["Milano Leonardo", "Como"]])
})

void test("the course filter shows a degree under two codes once, and finds the associations that name either", () => {
  const entries = [
    { name: "Nuovo", courses: [531], crossProgramme: false, campuses: [] },
    { name: "Vecchio", courses: [358], crossProgramme: false, campuses: [] },
    { name: "Altro", courses: [542], crossProgramme: false, campuses: [] },
  ]
  const { courses } = courseFilterOptions(entries, catalogue)
  const [degree, ...others] = courses.filter((course) => course.name === "Ingegneria Informatica")
  assert.deepEqual([degree.code, degree.codes, others], [531, [531, 358], []])
  assert.equal(courseOptionLabel(degree), "Ingegneria Informatica (531, 358) · Triennale · Milano Leonardo, Cremona")
  assert.equal(courseMatches(degree, "358"), true)
  const { results } = searchByNameAndPlace(
    entries,
    () => true,
    (entry) => entry,
    { course: 531, campus: null },
    courses
  )
  assert.deepEqual(
    results.map((entry) => entry.name),
    ["Nuovo", "Vecchio"]
  )
})

void test("a course chosen by its other code without the catalogue stays chosen when the catalogue is back", () => {
  const vecchio = { courses: [358], crossProgramme: false, campuses: [] }
  const chosen = { course: 358, campus: null }
  assert.deepEqual(offeredCourseFilter(chosen, courseFilterOptions([vecchio], null)), chosen)
  assert.deepEqual(offeredCourseFilter(chosen, courseFilterOptions([vecchio], catalogue)), {
    course: 531,
    campus: null,
  })
})

void test("a filter choice no longer offered filters nothing", () => {
  const alfa = { courses: [481], crossProgramme: false, campuses: ["Como"] }
  const chosen = { course: 481, campus: "Como" }
  const none = { course: null, campus: null }
  for (const list of [catalogue, null]) {
    assert.deepEqual(offeredCourseFilter(chosen, courseFilterOptions([alfa], list)), chosen)
    // Another operator took both off the profile.
    assert.deepEqual(offeredCourseFilter(chosen, courseFilterOptions([], list)), none)
    assert.deepEqual(offeredCourseFilter({ course: "cross", campus: null }, courseFilterOptions([alfa], list)), none)
  }
})

void test("a name search keeps apart what the name matches from what the course and campus filters keep", () => {
  const entries = [
    { name: "Associazione Alfa", courses: [531], crossProgramme: false, campuses: ["Milano Leonardo", "Cremona"] },
    { name: "Associazione Beta", courses: [], crossProgramme: true, campuses: ["Milano Bovisa"] },
  ]
  const search = (query, filter) => {
    const { byName, results } = searchByNameAndPlace(
      entries,
      (entry) => entry.name.toLowerCase().includes(query),
      (entry) => entry,
      filter
    )
    return { byName: byName.map((entry) => entry.name), results: results.map((entry) => entry.name) }
  }
  // Beta exists: the campus filter hides it, so the index must not offer to register it again.
  assert.deepEqual(search("beta", { course: null, campus: "Cremona" }), { byName: ["Associazione Beta"], results: [] })
  assert.deepEqual(search("beta", { course: 1021, campus: null }), {
    byName: ["Associazione Beta"],
    results: ["Associazione Beta"],
  })
  assert.deepEqual(search("gamma", { course: null, campus: "Cremona" }), { byName: [], results: [] })
  assert.deepEqual(search("", { course: null, campus: null }).results, ["Associazione Alfa", "Associazione Beta"])
})

const responsibleUser = { sub: "local-responsible", name: "Responsabile", email: "responsible@example.org" }
const operatorUser = { sub: "local-operator", name: "Operator", email: "operator@example.org" }
const refusal = (promise) =>
  promise.then(
    () => null,
    (error) => error.message
  )

void test("agent mode refuses courses and campuses as the backend does, in Italian", async () => {
  const fixture = createPortalFixture(responsibleUser, "responsible", { samples: true })
  const viewer = fixture.viewer(responsibleUser, [])
  const { service } = fixture
  const alfa = (await service.list(viewer)).associations.find((a) => a.name === "Associazione Alfa")
  const current = await service.get(viewer, alfa.id)
  assert.deepEqual([current.profile.courses, current.profile.campuses], [[531, 481], ["Milano Leonardo"]])
  const save = (profile) =>
    service.command(viewer, {
      action: "save",
      id: alfa.id,
      revision: current.revision,
      commandId: randomUUID(),
      requestId: null,
      profile: { ...current.profile, ...profile },
      explanation: "Corsi",
    })
  const refusals = [
    [{ courses: [9999] }, "Unknown course 9999"],
    [{ campuses: ["Como"] }, "Unknown campus Como"],
    [{ crossProgramme: true }, "A cross-programme association lists no courses"],
  ]
  for (const [profile, message] of refusals) {
    const refused = await refusal(save(profile))
    assert.equal(refused, message)
    const italian = portalSubmissionError(refused, PORTAL_COMMAND_FALLBACK)
    assert.notEqual(italian, PORTAL_COMMAND_FALLBACK, message)
    // Translated on the server, it stays the same in the browser's second pass.
    assert.equal(portalSubmissionError(italian, "Riprova."), italian)
  }
  // 481 is no longer offered: Alfa keeps it, since its published profile lists it, and saves round-trip.
  await save({ courses: [531, 481, 542], campuses: ["Milano Leonardo", "Cremona"] })
  const saved = (await service.get(viewer, alfa.id)).requests.find((q) => q.kind === "content")
  assert.deepEqual(
    [saved.profile.courses, saved.profile.campuses],
    [
      [531, 481, 542],
      ["Milano Leonardo", "Cremona"],
    ]
  )
})

void test("a course no longer offered can't be chosen again, nor approved once a publication dropped it", async () => {
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const { service } = fixture
  const directory = await service.directory()
  const beta = directory.find((a) => a.name === "Associazione Beta")
  const alfa = directory.find((a) => a.name === "Associazione Alfa")
  assert.deepEqual([beta.crossProgramme, beta.courses, alfa.courses], [true, [], [531, 481]])
  const betaDetail = await service.get(approver, beta.id)
  const publish = (detail, profile) =>
    service.command(approver, {
      action: "publish",
      id: detail.id,
      revision: detail.revision,
      commandId: randomUUID(),
      profile: { ...detail.publishedProfile, ...profile },
      note: "",
    })
  assert.equal(
    await refusal(publish(betaDetail, { crossProgramme: false, courses: [481] })),
    "Course 481 is no longer offered"
  )
  assert.match(portalSubmissionError("Course 481 is no longer offered", "x"), /non è più attivo/)

  // Alfa's responsible proposes keeping 481; the Direttivo then publishes Alfa without it, and the proposal can no
  // longer be approved.
  const giulia = fixture.viewer({ sub: "sample-responsible", name: "Giulia Bianchi", email: "giulia@example.org" }, [])
  const load = () => service.get(approver, alfa.id)
  const send = async (viewer, command) =>
    service.command(viewer, { id: alfa.id, revision: (await load()).revision, commandId: randomUUID(), ...command })
  const sample = (await load()).requests.find((q) => q.kind === "content" && q.status === "submitted")
  await send(giulia, { action: "withdraw", requestId: sample.id })
  const published = (await load()).publishedProfile
  await send(giulia, {
    action: "save",
    requestId: null,
    profile: { ...published, courses: [531, 481] },
    explanation: "Aggiorniamo i corsi",
  })
  const draft = (await load()).requests.find((q) => q.kind === "content" && q.status === "draft")
  await send(giulia, { action: "submit", requestId: draft.id })
  await publish(await load(), { courses: [531] })
  assert.equal(
    await refusal(send(approver, { action: "review", requestId: draft.id, decision: "approve", reason: "Ok" })),
    "Course 481 is no longer offered"
  )
})

void test("a tab opened before courses existed leaves them out, and they stay as they are", async () => {
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const { service } = fixture
  const alfa = (await service.directory()).find((a) => a.name === "Associazione Alfa")
  const load = () => service.get(approver, alfa.id)
  // Through the server functions' own schema: it must pass the omission on, not turn it into empty lists.
  const publish = async (profile) =>
    service.command(
      approver,
      commandSchema.parse({
        action: "publish",
        id: alfa.id,
        revision: (await load()).revision,
        commandId: randomUUID(),
        profile,
        note: "",
      })
    )
  const { courses, crossProgramme, campuses, ...oldFormat } = (await load()).publishedProfile
  assert.deepEqual([courses, crossProgramme, campuses], [[531, 481], false, ["Milano Leonardo"]])
  await publish({ ...oldFormat, descriptionIt: "Nuova descrizione" })
  const kept = (await load()).publishedProfile
  assert.equal(kept.descriptionIt, "Nuova descrizione")
  assert.deepEqual([kept.courses, kept.crossProgramme, kept.campuses], [courses, crossProgramme, campuses])
  await publish({ ...oldFormat, courses: [], campuses: [] })
  const cleared = (await load()).publishedProfile
  assert.deepEqual([cleared.courses, cleared.campuses], [[], []])

  // A draft keeps its own, not the published ones.
  const giulia = fixture.viewer({ sub: "sample-responsible", name: "Giulia Bianchi", email: "giulia@example.org" }, [])
  const send = async (command) =>
    service.command(
      giulia,
      commandSchema.parse({ id: alfa.id, revision: (await load()).revision, commandId: randomUUID(), ...command })
    )
  const proposal = (await load()).requests.find((q) => q.kind === "content" && q.status === "submitted")
  await send({ action: "withdraw", requestId: proposal.id })
  const save = async (profile) => {
    const draft = (await load()).requests.find((q) => q.kind === "content" && q.status === "draft")
    await send({ action: "save", requestId: draft?.id ?? null, profile, explanation: "Aggiornamento" })
    return (await load()).requests.find((q) => q.kind === "content" && q.status === "draft").profile
  }
  await save({ ...oldFormat, courses: [542], campuses: ["Cremona"] })
  const draft = await save({ ...oldFormat, descriptionIt: "Bozza" })
  assert.deepEqual([draft.descriptionIt, draft.courses, draft.campuses], ["Bozza", [542], ["Cremona"]])
})

void test("the directory carries an association not on the website yet, with no courses", async () => {
  const fixture = createPortalFixture(operatorUser, "operator", { samples: true })
  const approver = fixture.viewer(operatorUser, ["admin:access", "associations:review"])
  const { id } = await fixture.service.create(
    approver,
    createSchema.parse({
      profile: { ...PROFILE, name: "Gamma" },
      explanation: "Registro",
      submit: true,
      commandId: randomUUID(),
    })
  )
  const entry = directorySchema.parse(await fixture.service.directory()).find((a) => a.id === id)
  assert.deepEqual([entry.name, entry.courses, entry.crossProgramme, entry.campuses], ["Gamma", [], false, []])
})

void test("the catalogue lists a course no longer offered only where a visible profile names it", async () => {
  const applicant = { sub: "applicant", name: "Applicant", email: "applicant@example.org" }
  const plain = createPortalFixture(applicant, "none")
  const listed = await plain.service.courses(plain.viewer(applicant, []))
  assert.equal(
    listed.courses.some((course) => course.code === 481),
    false
  )
  assert.deepEqual(listed.campuses, ["Cremona", "Lecco", "Mantova", "Milano Bovisa", "Milano Leonardo", "Piacenza"])
  // Alfa's published profile lists 481: everyone can read its name.
  const samples = createPortalFixture(applicant, "none", { samples: true })
  const withAlfa = await samples.service.courses(samples.viewer(applicant, []))
  assert.equal(
    withAlfa.courses.some((course) => course.code === 481 && !course.active),
    true
  )
  // School, level, name: People's order.
  assert.deepEqual(
    withAlfa.courses.slice(0, 3).map((course) => course.code),
    [1031, 1033, 507]
  )
})
