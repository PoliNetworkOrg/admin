import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test, { beforeEach } from "node:test"

import { canReviewSuggestions } from "../src/server/permissions.ts"

// Run the agent-mode API under Node, resolving the same extensionless source imports as Vite.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context)
    }
    return nextResolve(specifier, context)
  },
})

const { fakeGroupSuggestionsApi, resetFakeSuggestions } =
  await import("../src/features/group-suggestions/group-suggestions.fake.server.ts")
const { decisionInput, linkExamInput, suggestionListInput } =
  await import("../src/features/group-suggestions/group-suggestions.validation.ts")
const { CONFIDENCES, SOURCES, SUGGESTION_KINDS } = await import("../src/features/group-suggestions/types.ts")
const {
  acceptedAny,
  decideInChunks,
  examFactsText,
  examPlaceText,
  filterSuggestions,
  groupSuggestions,
  outcomeSummary,
  SECTIONS,
  sectionOf,
  suggestionsByGroup,
} = await import("../src/features/group-suggestions/suggestion-format.ts")
const { chosenTrack, examSections, examTotals, filterSections, placementText } =
  await import("../src/features/group-suggestions/exam-format.ts")

const ALL = ["admin:access", "groups:labels:write", "tg:groups:manage", "wa:groups:manage"]
const api = fakeGroupSuggestionsApi(ALL)
const everything = { query: "", section: null, confidence: null, source: null }
const pending = async (who = api) => (await who.list({ limit: 500 })).items
const find = async (group, kind) => (await pending()).find((item) => item.group?.title === group && item.kind === kind)

beforeEach(() => resetFakeSuggestions())

void test("the sample queue has every kind, section, confidence and source", async () => {
  const items = await pending()
  for (const [list, valueOf] of [
    [SUGGESTION_KINDS, (item) => item.kind],
    [SECTIONS, sectionOf],
    [CONFIDENCES, (item) => item.confidence],
    [SOURCES, (item) => item.source],
  ])
    for (const value of list)
      assert.ok(
        items.some((item) => valueOf(item) === value),
        value
      )
})

void test("the queue pages like the backend's, without losing or repeating a row", async () => {
  const seen = []
  let cursor
  do {
    const page = await api.list({ cursor, limit: 7 })
    seen.push(...page.items.map((item) => item.id))
    assert.equal(page.total, (await pending()).length)
    cursor = page.nextCursor ?? undefined
  } while (cursor !== undefined)
  assert.deepEqual(
    seen,
    (await pending()).map((item) => item.id)
  )
})

void test("everyone sees only the suggestions they could accept", async () => {
  const labels = await pending(fakeGroupSuggestionsApi(["admin:access", "groups:labels:write"]))
  assert.ok(labels.length > 0 && labels.every((item) => item.kind !== "hide"))
  const whatsapp = await pending(fakeGroupSuggestionsApi(["admin:access", "wa:groups:manage"]))
  assert.ok(whatsapp.length > 0 && whatsapp.every((item) => item.kind === "hide" && item.group.platform === "wa"))
  assert.deepEqual(await pending(fakeGroupSuggestionsApi(["admin:access"])), [])

  for (const permission of ALL.slice(1)) assert.equal(canReviewSuggestions([permission]), true, permission)
  assert.equal(canReviewSuggestions(["admin:access", "web:content:write"]), false)
})

void test("a bulk decision answers every row, and says which failed and why", async () => {
  const exam = await find("Reti Logiche", "exam")
  const deleted = await find("test bot poli", "label")
  const rows = await api.accept({ ids: [exam.id, deleted.id, 9999] })
  assert.deepEqual(rows, [
    { id: exam.id, status: "done", reason: null },
    { id: deleted.id, status: "failed", reason: "label_not_found" },
    { id: 9999, status: "failed", reason: "not_found" },
  ])
  assert.deepEqual(await api.accept({ ids: [exam.id] }), [{ id: exam.id, status: "unchanged", reason: null }])
  assert.deepEqual(await api.reject({ ids: [exam.id] }), [{ id: exam.id, status: "failed", reason: "already_decided" }])
  const left = (await pending()).map((item) => item.id)
  assert.ok(!left.includes(exam.id) && left.includes(deleted.id))
})

void test("decided suggestions can be read by status, to learn how a call with no answer ended", async () => {
  const [first, second] = (await pending()).filter(({ kind }) => kind === "exam")
  await api.accept({ ids: [first.id] })
  await api.reject({ ids: [second.id] })
  const ids = async (filters) => (await api.list({ ...filters, limit: 500 })).items.map(({ id }) => id)
  assert.deepEqual(await ids({ status: "accepted", group: first.group }), [first.id])
  assert.ok((await ids({ status: "rejected" })).includes(second.id))
  assert.ok(!(await ids({})).some((id) => id === first.id || id === second.id))
  assert.ok(!suggestionListInput.safeParse({ status: "unchanged" }).success)
})

void test("linking by hand settles the suggestion, unlinking turns it down", async () => {
  const { id, group, exam } = await find("Reti Logiche", "exam")
  const ref = { platform: group.platform, groupId: group.groupId, examCode: exam.examCode }
  await api.link({ ...ref, courseCode: null })
  assert.ok(!(await pending()).some((item) => item.id === id))
  assert.deepEqual(
    (await api.groupExams(ref)).map((link) => link.nameIt),
    ["Reti Logiche"]
  )
  assert.deepEqual(await api.unlink(ref), { removed: true })
  assert.deepEqual(await api.unlink(ref), { removed: false })
  assert.deepEqual(await api.reject({ ids: [id] }), [{ id, status: "failed", reason: "already_decided" }])
})

void test("suggestions are grouped by what they change, the surest first", async () => {
  const label = (value) => sectionOf({ kind: "label", label: value })
  assert.equal(label("didattica.3i.triennale.ingegneria-informatica"), "course")
  assert.equal(label("didattica.3i.triennale.ingegneria-informatica.26-27"), "cohort")
  assert.equal(label("eng"), "tag")

  const sections = groupSuggestions(await pending())
  assert.deepEqual(
    sections.map((section) => section.id),
    SECTIONS
  )
  for (const { id, suggestions } of sections) {
    const order = suggestions.map((item) => CONFIDENCES.indexOf(item.confidence))
    assert.deepEqual(
      order,
      order.toSorted((a, b) => a - b),
      id
    )
  }
})

void test("an exam says which courses list it, and how", async () => {
  const { exam } = await find("Analisi Matematica 1 (nuovo gruppo)", "exam")
  assert.deepEqual(
    exam.courses.map(({ courseCode, studyYears }) => [courseCode, studyYears]),
    [
      [531, [1]],
      [514, [1]],
      [507, [1]],
    ]
  )
  assert.equal(examFactsText(exam), "10 CFU · BV or MI · In Italian")
  assert.equal(examPlaceText({ level: "bachelor", studyYears: [1] }), "Bachelor’s, year 1")
  assert.equal(examPlaceText({ level: "master", studyYears: [] }), "Master’s, elective")
  assert.equal(examPlaceText({ level: null, studyYears: [1, 2, 3] }), "year 1, 2 or 3")
  const course = { cfu: [5, 10], campuses: [], languages: ["en", "xx"] }
  assert.equal(examFactsText({ courses: [course, { ...course, cfu: [10] }] }), "5 or 10 CFU · In English or xx")
  assert.equal(examFactsText({ courses: [] }), "")

  const items = await pending()
  const aerospace = filterSuggestions(items, { ...everything, query: "ingegneria aerospaziale", section: "exam" })
  assert.ok(aerospace.some((item) => item.exam.examCode === "054321"))
  assert.ok(aerospace.every((item) => item.exam.courses.some(({ courseCode }) => courseCode === 514)))
})

void test("agent mode says the same about an exam in the queue and in Course exams", async () => {
  const exams = (await pending()).flatMap(({ exam }) => exam ?? [])
  assert.ok(exams.length > 0)
  for (const { examCode, courses } of exams) {
    for (const { courseCode, cfu, campuses, languages } of courses) {
      const { tracks, electiveGroups } = await api.courseExams({ courseCode })
      const placements = [...tracks.flatMap(({ years }) => years), ...electiveGroups]
        .flatMap((section) => section.exams)
        .filter((placement) => placement.examCode === examCode)
      assert.ok(placements.length > 0, `${examCode} in ${courseCode}`)
      for (const placement of placements)
        assert.deepEqual([[placement.cfu], [placement.campus], placement.languages], [cfu, campuses, languages])
    }
  }
})

void test("the search finds a suggestion by group, exam name, exam code and label", async () => {
  const items = await pending()
  const search = (query) => filterSuggestions(items, { ...everything, query }).length
  for (const query of ["reti log", "085887", "digital logic", "bovisa", "didattica.3i.magistrale"])
    assert.ok(search(query) > 0, query)
  assert.equal(search("no such group"), 0)
  assert.ok(
    filterSuggestions(items, { ...everything, section: "exam", source: "llm" }).every(
      (item) => item.kind === "exam" && item.source === "llm"
    )
  )
})

void test("a long selection goes in several calls, and a lost answer stops without sending anything twice", async (t) => {
  t.mock.method(console, "error", () => {})
  const ids = Array.from({ length: 25 }, (_, index) => index + 1)
  const calls = []
  const progress = []
  const done = (chunk) => chunk.map((id) => ({ id, status: "done", reason: null }))
  const all = await decideInChunks(
    ids,
    async (chunk) => {
      calls.push(chunk.length)
      return done(chunk)
    },
    (count) => progress.push(count),
    10
  )
  assert.deepEqual(
    [calls, progress],
    [
      [10, 10, 5],
      [10, 20, 25],
    ]
  )
  assert.equal(outcomeSummary("accept", all), "25 suggestions accepted.")

  const sent = []
  const lost = await decideInChunks(
    ids,
    async (chunk) => {
      sent.push(...chunk)
      if (chunk[0] === 11) throw new Error("connection lost")
      return chunk.map((id) => ({ id, status: id === 3 ? "failed" : "done", reason: id === 3 ? "failed" : null }))
    },
    undefined,
    10
  )
  assert.deepEqual(sent, ids.slice(0, 20))
  assert.deepEqual(lost.unknown, ids.slice(10, 20))
  assert.deepEqual(lost.unsent, ids.slice(20))
  assert.equal(outcomeSummary("reject", lost), "9 suggestions rejected. 1 failed. No answer for 10. 5 not sent.")
})

void test("a group with two suggestions for the same label gets it once, and both are settled", () => {
  const group = { platform: "tg", groupId: 1 }
  const rows = [
    { id: 1, group },
    { id: 2, group },
    { id: 3, group: { platform: "wa", groupId: 1 } },
    { id: 4, group: null },
  ]
  const byGroup = suggestionsByGroup(rows)
  assert.deepEqual(
    [...byGroup].map(([key, items]) => [key, items.map(({ id }) => id)]),
    [
      ["tg:1", [1, 2]],
      ["wa:1", [3]],
    ]
  )
  const done = { id: 1, status: "done", reason: null }
  const refused = { id: 2, status: "failed", reason: "already_decided" }
  const outcome = (...answers) => ({ rows: answers, unknown: [], unsent: [] })
  assert.deepEqual(acceptedAny([1, 2], outcome(done, refused)), { done: true, reason: null })
  assert.deepEqual(acceptedAny([2], outcome(done, refused)), { done: false, reason: "already_decided" })
  // One refused and one without an answer: it may have gone through.
  assert.deepEqual(acceptedAny([1, 2], outcome(refused)), { done: false, reason: null })
})

void test("inputs refuse an empty, repeated or oversized selection, and a malformed exam code", () => {
  const parses = (ids) => decisionInput.safeParse({ ids }).success
  assert.equal(parses([1, 2]), true)
  assert.equal(parses([]), false)
  assert.equal(parses([1, 1]), false)
  assert.equal(parses(Array.from({ length: 101 }, (_, index) => index + 1)), false)
  const link = { platform: "tg", groupId: -1, examCode: "054321" }
  assert.equal(linkExamInput.parse(link).courseCode, null)
  assert.equal(linkExamInput.safeParse({ ...link, examCode: "54321" }).success, false)
})

void test("a course lists its exams by year and electives, those without a group included", async () => {
  const course = await api.courseExams({ courseCode: 531 })
  const track = chosenTrack(course, undefined)
  const sections = examSections(course, track)
  assert.deepEqual(
    sections.map((section) => section.title),
    ["Year 1", "Year 2", "Year 3", "Electives TABINF", "Electives ALTRI"]
  )
  // A pool shared across programmes can be long: it starts closed.
  assert.deepEqual(
    sections.map((section) => section.collapsed),
    [false, false, false, false, true]
  )
  const { total, without } = examTotals(sections, 531)
  assert.ok(without > 0 && without < total)
  const missing = filterSections(sections, { query: "", withoutGroup: true, courseCode: 531 })
  assert.equal(examTotals(missing, 531).total, without)

  // A track the same as another has no rows of its own and shows the other's.
  assert.deepEqual(examSections(course, chosenTrack(course, "IT2")), sections)
  assert.equal(await api.courseExams({ courseCode: 1021 }), null)
})

void test("another course's edition doesn't count as this course's group", async () => {
  const group = (await api.groups()).find(({ title }) => title === "Reti Logiche")
  const link = { platform: group.type, groupId: group.id, examCode: "082740" }
  const withoutIn = async (courseCode) => {
    const course = await api.courseExams({ courseCode })
    return examTotals(examSections(course, chosenTrack(course, undefined)), courseCode).without
  }
  const [before531, before514] = [await withoutIn(531), await withoutIn(514)]
  await api.link({ ...link, courseCode: 514 })
  assert.deepEqual([await withoutIn(531), await withoutIn(514)], [before531, before514 - 1])
})

void test("an exam held in both semesters is one row", () => {
  const placed = (period) => ({ examCode: "054446", cfu: 5, period, campus: "MI", languages: ["en"], type: "M" })
  const course = {
    academicYear: 2026,
    courseCode: 542,
    tracks: [{ trackCode: "***", name: "", sameAs: null, years: [], electives: [{ groupId: 1, studyYears: [2, 1] }] }],
    electiveGroups: [
      {
        groupId: 1,
        groupCode: "TABA",
        crossProgramme: false,
        externalProvider: false,
        exams: [placed("S1"), placed("S2")],
      },
    ],
    exams: [{ examCode: "054446", nameIt: "X", nameEn: "X", groups: [] }],
  }
  const [section] = examSections(course, course.tracks[0])
  assert.equal(section.rows.length, 1)
  assert.equal(section.description, "Year 1, 2")
  assert.equal(placementText(section.rows[0]), "5 CFU · Semester 1 or 2 · In English")
  assert.equal(placementText({ placements: [{ ...placed(null), languages: ["it"] }] }), "5 CFU")
})
