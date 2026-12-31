import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"

import { coursesDiscountHint } from "../src/features/association-portal/portal-courses.ts"
import {
  affordability,
  breakdownNotes,
  bucketTotals,
  costPerGroup,
  costProvisional,
  CREDIT_UNCERTAIN,
  creditsText,
  currentPeriod,
  DEFAULT_CREDIT_RULES,
  formatCredits,
  followingPeriod,
  formatSignedCredits,
  isPeriodStart,
  isSamePrice,
  loadCreditContext,
  nextPeriod,
  openedText,
  openSummary,
  parseCredits,
  periodLabel,
  periodOf,
  periodsFrom,
  previousPeriod,
  pricedPerGroup,
  promotionCost,
  refundable,
  rulesChanges,
  runningPeriod,
} from "../src/features/association-portal/portal-credits.ts"
import { portalSubmissionError } from "../src/features/association-portal/portal-errors.ts"
import {
  CREDIT_REASON_MAX,
  creditAdjustSchema,
  creditRulesSchema,
  creditSanctionInputSchema,
  promotionCommandSchema,
} from "../src/features/association-portal/portal.contract.ts"
import { createCreditService } from "../src/features/association-portal/portal.fake-credits.server.ts"
import {
  createPortalFixture,
  fakePortalCreditsApi,
  SAMPLE_CATALOGUE,
  SAMPLE_GROUPS,
} from "../src/features/association-portal/portal.fake.server.ts"
import { fakeSwitchesApi } from "../src/features/switches/switches.fake.server.ts"

const DAY = 86_400_000
const ALFA = "ad324998-e174-40f9-bf42-a8edb86a5b31"
const PRICED = "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e09"
const FONDINF = -1001234554322
const operatorUser = { sub: "local-operator", name: "Laura Neri", email: "laura@example.org" }
const giulia = { sub: "sample-responsible", name: "Giulia Bianchi" }
const marco = { sub: "sample-beta", name: "Marco Rossi" }

/** Agent mode's samples with credits on: Alfa has a bonus course (531), Beta is sanctioned. */
function fixture({ credits = () => true } = {}) {
  const f = createPortalFixture(operatorUser, "operator", { samples: true, credits })
  return {
    ...f,
    manager: f.viewer(operatorUser, ["admin:access", "associations:credits:manage"]),
    reviewer: f.viewer(operatorUser, ["admin:access", "associations:promotions:review"]),
    approver: f.viewer(operatorUser, ["admin:access", "associations:review"]),
    responsible: f.viewer(giulia, []),
    outsider: f.viewer(marco, []),
  }
}
const refusal = (promise) =>
  promise.then(
    () => assert.fail("expected a refusal"),
    (error) => error.message
  )
const at = (days) => new Date(Date.now() + days * DAY).toISOString()
const content = (targets) => ({
  title: "Serata di giochi",
  text: "Vi aspettiamo in aula studio.",
  link: null,
  poster: null,
  targets,
  desiredAt: at(10),
  deadlineAt: null,
  noteForReviewers: "",
})
const byText = (a, b) => String(a).localeCompare(String(b))
/** A copy made in this context, for deepEqual against objects built elsewhere. */
const plain = (value) => JSON.parse(JSON.stringify(value))

// Shared fixtures: the rules agent mode seeds (bonus for 531), Alfa's published courses, and the exams' tracks.
const RULES = { ...DEFAULT_CREDIT_RULES, enabled: true, bonus: { amount: 100, courseCodes: [531] } }
const COURSES = [531, 481]
const EXAMS = { "054322": [531], "052500": [514, 507] }
const examCourses = (code) => EXAMS[code] ?? []
const costOf = (targets, extra = {}) =>
  promotionCost(targets, { rules: RULES, courses: COURSES, examCourses, bonusBalance: 100, ...extra })

/** One target alone: amount, multiplied, bucket. */
const COST_CASES = [
  ["PoliAssociazioni is free", { kind: "poliassociazioni" }, [0, false, "general"]],
  [
    "a level's general groups, one in the estimate",
    { kind: "levelGeneral", level: "bachelor" },
    [200, false, "general"],
  ],
  ["all of another course's groups", { kind: "courseAll", courseCode: 542 }, [300, false, "general"]],
  [
    "all of its own bonus course's groups: half price, more than the bonus",
    { kind: "courseAll", courseCode: 531 },
    [150, true, "general"],
  ],
  [
    "its own bonus course's channel: half price, from the bonus",
    { kind: "courseBroadcast", courseCode: 531 },
    [50, true, "bonus"],
  ],
  ["another course's channel", { kind: "courseBroadcast", courseCode: 1021 }, [100, false, "general"]],
  [
    "an exam in its course's tracks, no course named",
    { kind: "examGroup", examCode: "054322", courseCode: null },
    [25, true, "bonus"],
  ],
  ["an exam outside its courses", { kind: "examGroup", examCode: "052500", courseCode: null }, [50, false, "general"]],
  [
    "an exam narrowed to its own course without the bonus",
    { kind: "examGroup", examCode: "052500", courseCode: 481 },
    [25, true, "general"],
  ],
  ["anything else is unpriced", { kind: "other", description: "Bacheca del DEIB" }, [null, false, "general"]],
]

void test("amounts are hundredths that read and parse the Italian way", () => {
  assert.equal(formatCredits(150), "1,5")
  assert.equal(formatCredits(300), "3")
  assert.equal(formatCredits(25), "0,25")
  assert.equal(formatCredits(-50), "−0,5")
  assert.equal(formatSignedCredits(300), "+3")
  assert.equal(formatSignedCredits(-50), "−0,5")
  assert.equal(creditsText(100), "1 credito")
  assert.equal(creditsText(150), "1,5 crediti")
  assert.equal(creditsText(0), "0 crediti")
  for (const [text, value] of [
    ["1,5", 150],
    ["1.5", 150],
    ["+2", 200],
    ["-0,25", -25],
    ["−0,5", -50],
    [" 3 ", 300],
    ["1,555", null],
    ["uno", null],
    ["", null],
  ])
    assert.equal(parseCredits(text), value, text)
})

void test("semesters are named by their first day in Rome, from the rules' starts", () => {
  const rules = DEFAULT_CREDIT_RULES
  assert.equal(periodOf(rules, "2027-01-31"), "2026-09-01")
  assert.equal(periodOf(rules, "2027-02-01"), "2027-02-01")
  assert.equal(periodOf(rules, "2027-08-31"), "2027-02-01")
  assert.equal(periodOf(rules, "2027-09-01"), "2027-09-01")
  assert.equal(nextPeriod(rules, "2026-09-01"), "2027-02-01")
  assert.equal(nextPeriod(rules, "2027-02-01"), "2027-09-01")
  assert.equal(previousPeriod(rules, "2027-02-01"), "2026-09-01")
  assert.equal(previousPeriod(rules, "2026-09-01"), "2026-02-01")
  assert.deepEqual(periodsFrom(rules, "2026-09-01", 3), ["2026-09-01", "2027-02-01", "2027-09-01"])
  assert.equal(isPeriodStart(rules, "2027-02-01"), true)
  assert.equal(isPeriodStart(rules, "2027-02-02"), false)
  // 31 January, 23:30 UTC is already 1 February in Rome.
  assert.equal(currentPeriod(rules, Date.UTC(2027, 0, 31, 23, 30)), "2027-02-01")
  assert.equal(currentPeriod(rules, Date.UTC(2027, 0, 31, 22, 30)), "2026-09-01")
  assert.equal(periodLabel("2027-02-01"), "Semestre dal 1 febbraio 2027")
})

void test("each target kind costs as the rules say, with the own-course discount and the bonus", () => {
  for (const [name, target, [amount, multiplied, bucket]] of COST_CASES) {
    const cost = costOf([target])
    assert.deepEqual(cost.breakdown, [{ targetIndex: 0, amount, multiplied, bucket }], name)
    assert.equal(cost.estimate, amount ?? 0, name)
    assert.equal(cost.unpriced, amount === null, name)
  }
  // The bonus goes to the targets in order, each whole or not at all.
  const channel = { kind: "courseBroadcast", courseCode: 531 }
  const exam = { kind: "examGroup", examCode: "054322", courseCode: null }
  assert.deepEqual(
    costOf([channel, channel, exam]).breakdown.map((b) => b.bucket),
    ["bonus", "bonus", "general"]
  )
  assert.deepEqual(
    costOf([channel, exam], { bonusBalance: 60 }).breakdown.map((b) => b.bucket),
    ["bonus", "general"]
  )
  // A course with the bonus that the association doesn't list: no discount, no bonus.
  assert.deepEqual(costOf([channel], { courses: [] }).breakdown[0], {
    targetIndex: 0,
    amount: 100,
    multiplied: false,
    bucket: "general",
  })
  // At approval: the confirmed groups and the reviewer's price.
  const final = costOf([{ kind: "levelGeneral", level: "bachelor" }, exam, { kind: "other", description: "Bacheca" }], {
    groupCount: (index) => [2, 3, 1][index],
    otherPrices: new Map([[2, 120]]),
    bonusBalance: 0,
  })
  assert.deepEqual(
    final.breakdown.map((b) => b.amount),
    [400, 75, 120]
  )
  assert.deepEqual([final.estimate, final.unpriced], [595, false])
  assert.deepEqual(bucketTotals(final.breakdown), { general: 595, bonus: 0 })
})

void test("a degree's other code gets the same discount and bonus, in the form and in the fake", async () => {
  // Alfa lists 531, which has the bonus; 358 is the same degree under the older regulation.
  const target = { kind: "courseBroadcast", courseCode: 358 }
  const expected = { targetIndex: 0, amount: 50, multiplied: true, bucket: "bonus" }
  const cost = (extra) => costOf([target], { catalogue: SAMPLE_CATALOGUE, ...extra }).breakdown[0]
  assert.deepEqual(cost(), expected)
  // The other way round: the profile and the rules name 358, the target 531.
  const older = { courses: [358], rules: { ...RULES, bonus: { amount: 100, courseCodes: [358] } } }
  assert.deepEqual(
    costOf([{ ...target, courseCode: 531 }], { catalogue: SAMPLE_CATALOGUE, ...older }).breakdown[0],
    expected
  )
  assert.deepEqual(cost({ courses: [542] }), { targetIndex: 0, amount: 100, multiplied: false, bucket: "general" })
  const f = fixture()
  const id = randomUUID()
  await f.promotions.create(f.responsible, { id, associationId: ALFA, content: content([target]) })
  assert.deepEqual(plain((await f.promotions.get(f.responsible, id)).cost.breakdown), [expected])
})

void test("the fake charges what the form estimates, for every target kind", async () => {
  const f = fixture()
  for (const [name, target] of COST_CASES) {
    // 481 is no longer offered: a new request can't name it.
    if (target.courseCode === 481) continue
    const id = randomUUID()
    await f.promotions.create(f.responsible, { id, associationId: ALFA, content: content([target]) })
    const p = await f.promotions.get(f.responsible, id)
    assert.deepEqual(plain(p.cost), plain({ ...costOf([target]), final: null }), name)
  }
})

void test("a request that costs nothing is never over the balance, whatever the others are expected to use", () => {
  const account = { balance: { general: 100, bonus: 0 }, expected: { general: 250, bonus: 0 } }
  assert.equal(affordability(costOf([{ kind: "poliassociazioni" }]).breakdown, account).over, false)
  assert.equal(affordability(costOf([{ kind: "courseBroadcast", courseCode: 1021 }]).breakdown, account).over, true)
})

void test("a cost is provisional while an exam that may be of the association's courses isn't resolved", () => {
  const exam = { kind: "examGroup", examCode: "052500", courseCode: null }
  const unknown = () => false
  const input = { rules: RULES, courses: COURSES, catalogue: SAMPLE_CATALOGUE, bonusBalance: 100 }
  assert.equal(costProvisional([exam], input, unknown), true)
  assert.equal(
    costProvisional([exam], input, () => true),
    false
  )
  // The course is given, or there is no course to match: the price can't change.
  assert.equal(costProvisional([{ ...exam, courseCode: 531 }], input, unknown), false)
  assert.equal(costProvisional([exam], { ...input, courses: [] }, unknown), false)
})

void test("without the course list, a course that may be the other code of a listed degree is provisional", () => {
  const input = { rules: RULES, courses: [531], catalogue: undefined, bonusBalance: 100 }
  const provisional = (target, more) => costProvisional([target], { ...input, ...more }, () => true)
  // 358 is the same degree as 531, which only the catalogue says.
  assert.equal(provisional({ kind: "courseAll", courseCode: 358 }), true)
  assert.equal(provisional({ kind: "courseAll", courseCode: 358 }, { catalogue: SAMPLE_CATALOGUE }), false)
  assert.equal(provisional({ kind: "courseAll", courseCode: 531 }), false)
  assert.equal(provisional({ kind: "poliassociazioni" }), false)
  // Listed itself, but whether the bonus pays it isn't known.
  const listed = { kind: "courseAll", courseCode: 481 }
  assert.equal(provisional(listed, { courses: [481] }), true)
  assert.equal(provisional(listed, { courses: [481], bonusBalance: 0 }), false)
})

void test("the estimate says when more groups cost more, and a price is the same only from the same buckets", () => {
  assert.equal(pricedPerGroup([null, { kind: "courseAll", courseCode: 531 }, { kind: "poliassociazioni" }]), false)
  assert.equal(pricedPerGroup([{ kind: "examGroup", examCode: "052500", courseCode: null }]), true)
  const price = (general, bonus) => ({ needs: { general, bonus } })
  assert.equal(isSamePrice(price(100, 0), price(100, 0)), true)
  assert.equal(isSamePrice(price(100, 0), price(0, 100)), false)
  assert.equal(isSamePrice(null, price(0, 0)), false)
  assert.equal(isSamePrice(null, null), true)
})

void test("an opened semester runs until another one starts, also when the rules move its start", () => {
  const starts = (...days) => ({ semesterStarts: days.map(([month, day]) => ({ month, day })) })
  const noon = (day) => Date.parse(`${day}T12:00:00Z`)
  for (const [first, second, next] of [
    [[9, 1], [2, 1], "2028-02-01"],
    [[9, 15], [2, 1], "2028-02-01"],
    [[8, 25], [2, 1], "2028-02-01"],
    [[9, 15], [1, 20], "2028-01-20"],
  ]) {
    const rules = starts(second, first)
    for (const day of ["2027-09-02", "2027-09-20", "2027-12-31"])
      assert.equal(runningPeriod(rules, "2027-09-01", noon(day)), "2027-09-01")
    assert.equal(followingPeriod(rules, "2027-09-01"), next)
    assert.equal(runningPeriod(rules, "2027-09-01", noon(next)), next)
  }
  assert.equal(followingPeriod(starts([1, 1]), "2027-09-01"), "2028-01-01")
  assert.equal(followingPeriod(starts([2, 1], [9, 1], [10, 1]), "2027-09-01"), "2027-10-01")
  assert.equal(runningPeriod(starts([2, 1]), null, noon("2027-09-02")), "2027-02-01")
})

void test("opening a semester says what was assigned, also when only the bonus was missing", () => {
  const result = { alreadyOpen: true, granted: 0, bonus: 0, sanctioned: 0 }
  assert.equal(openedText(result), "Il semestre era già aperto: niente da assegnare.")
  assert.equal(openedText({ ...result, bonus: 2 }), "Il semestre era già aperto: bonus assegnato a 2 associazioni.")
  assert.equal(
    openedText({ ...result, alreadyOpen: false, granted: 3, bonus: 1 }),
    "Semestre aperto: crediti assegnati a 3 associazioni, bonus assegnato a 1 associazione."
  )
  assert.equal(openSummary({ ...result, bonus: 1 }, RULES), "1 associazione riceverà il bonus, 0 escluse (sanzione)")
})

void test("the profile's course hint follows the rules' percentage, and an uncertain adjustment says to check", () => {
  assert.match(coursesDiscountHint(50), /metà prezzo/)
  assert.match(coursesDiscountHint(30), /30%/)
  assert.match(coursesDiscountHint(0), /non costano crediti/)
  assert.equal(coursesDiscountHint(100), "")
  for (const text of Object.values(CREDIT_UNCERTAIN)) {
    assert.match(text, /controlla i movimenti/)
    assert.equal(portalSubmissionError("fetch failed", text), text)
  }
})

void test("sending is refused over the balance, less what the submitted requests expect to use", async () => {
  const f = fixture()
  const account = await f.credits.account(f.responsible, ALFA)
  // 3 granted, 1,5 for the Torneo di Go, 1 back by hand; 1,5 + 2 × 0,25 expected by the two submitted requests.
  assert.deepEqual(plain(account.balance), { general: 250, bonus: 100 })
  assert.deepEqual(plain(account.expected), { general: 150, bonus: 50 })
  assert.deepEqual(plain(account.courses), [531, 481])
  assert.equal(account.period, previousPeriod(RULES, currentPeriod(RULES)))
  assert.deepEqual(account.entries.map((e) => e.kind).sort(byText), ["adjustment", "bonus", "debit", "grant"])
  assert.equal(affordability(costOf([{ kind: "courseAll", courseCode: 1021 }]).breakdown, account).over, true)
  assert.deepEqual(
    plain(affordability(costOf([{ kind: "examGroup", examCode: "052500", courseCode: null }]).breakdown, account)),
    {
      over: false,
      available: 100,
      after: { general: 50, bonus: 50 },
    }
  )

  const send = async (targets) => {
    const id = randomUUID()
    await f.promotions.create(f.responsible, { id, associationId: ALFA, content: content(targets) })
    const p = await f.promotions.get(f.responsible, id)
    return f.promotions.command(f.responsible, { action: "submit", id, revision: p.revision })
  }
  assert.equal(await refusal(send([{ kind: "courseAll", courseCode: 1021 }])), "Not enough credits for this request")
  await send([{ kind: "examGroup", examCode: "052500", courseCode: null }])
  // The bonus pays for its own course's channel, whatever the general credits.
  await send([{ kind: "courseBroadcast", courseCode: 531 }])
  assert.deepEqual(plain((await f.credits.account(f.responsible, ALFA)).expected), { general: 200, bonus: 100 })
})

void test("a request still to send is priced with the bonus the submitted ones leave, as when it is sent", async () => {
  const f = fixture()
  const targets = [{ kind: "courseBroadcast", courseCode: 531 }]
  const draft = async () => {
    const id = randomUUID()
    await f.promotions.create(f.responsible, { id, associationId: ALFA, content: content(targets) })
    return f.promotions.get(f.responsible, id)
  }
  const buckets = (p) => p.cost.breakdown.map((line) => line.bucket)
  // 1 of bonus, 0,5 expected by the submitted requests: the first 0,5 fits, a second one doesn't.
  const first = await draft()
  assert.deepEqual(buckets(first), ["bonus"])
  await f.promotions.command(f.responsible, { action: "submit", id: first.id, revision: first.revision })
  assert.deepEqual(buckets(await f.promotions.get(f.responsible, first.id)), ["bonus"])
  const second = await draft()
  assert.deepEqual(buckets(second), ["general"])
  await f.promotions.command(f.responsible, { action: "submit", id: second.id, revision: second.revision })
  assert.equal((await f.credits.account(f.responsible, ALFA)).expected.general, 200)
})

void test("approval prices every other target, debits both buckets, and a rejection gives them back", async () => {
  const f = fixture()
  let p = await f.promotions.get(f.reviewer, PRICED)
  assert.deepEqual(plain(p.cost), {
    estimate: 50,
    unpriced: true,
    breakdown: [
      { targetIndex: 0, amount: 50, multiplied: true, bucket: "bonus" },
      { targetIndex: 1, amount: null, multiplied: false, bucket: "general" },
    ],
    final: null,
  })
  // Only one of the two groups the association chose: the exam costs half the estimate.
  const groups = [
    { targetIndex: 0, telegramId: FONDINF, title: "Fondamenti di Informatica" },
    { targetIndex: 1, telegramId: null, title: "Bacheca degli annunci del DEIB" },
  ]
  assert.ok(SAMPLE_GROUPS.some((g) => g.telegramId === FONDINF))
  const approve = (otherPrices) =>
    f.promotions.command(f.reviewer, { action: "approve", id: PRICED, revision: p.revision, groups, otherPrices })
  assert.equal(await refusal(approve([])), 'Give a price for every "other" target')
  assert.equal(await refusal(approve([{ targetIndex: 0, amount: 50 }])), 'Only "other" targets take a price')
  assert.equal(await refusal(approve([{ targetIndex: 1, amount: 300 }])), "Not enough credits")
  // Refused approvals changed nothing.
  assert.deepEqual(plain((await f.credits.account(f.responsible, ALFA)).balance), { general: 250, bonus: 100 })
  await approve([{ targetIndex: 1, amount: 100 }])

  p = await f.promotions.get(f.responsible, PRICED)
  assert.equal(p.status, "approved")
  assert.equal(p.cost.final.amount, 125)
  let account = await f.credits.account(f.responsible, ALFA)
  assert.deepEqual(plain(account.balance), { general: 150, bonus: 75 })
  assert.equal(refundable(PRICED, account), true)
  const debits = account.entries.filter((e) => e.promotionId === PRICED)
  assert.deepEqual(debits.map((e) => [e.kind, e.bucket, e.amount, e.promotionTitle]).sort(byText), [
    ["debit", "bonus", -25, "Ripetizioni di Fondamenti di Informatica"],
    ["debit", "general", -100, "Ripetizioni di Fondamenti di Informatica"],
  ])

  await f.promotions.command(f.reviewer, { action: "reject", id: PRICED, revision: p.revision, reason: "Fuori tema" })
  p = await f.promotions.get(f.reviewer, PRICED)
  assert.equal(p.transitions.at(-1).data.credits, "returned")
  account = await f.credits.account(f.responsible, ALFA)
  assert.deepEqual(plain(account.balance), { general: 250, bonus: 100 })
  const reversals = account.entries.filter((e) => e.kind === "reversal")
  assert.equal(reversals.length, 2)
  assert.ok(reversals.every((r) => debits.some((d) => d.id === r.reversesId && d.amount === -r.amount)))
})

void test("the estimate is what the reviewer pays by confirming every chosen group, and one fewer costs less", async () => {
  const f = fixture()
  const p = await f.promotions.get(f.reviewer, PRICED)
  const chosen = p.content.targets[0].groups
  assert.deepEqual(
    chosen.map((group) => group.platform),
    ["tg", "wa"]
  )
  // The form (one count per target's chosen groups) and the approval dialog use the same function.
  const priced = (count) =>
    costOf([p.content.targets[0]], { courses: p.associationCourses, ...count }).breakdown[0].amount
  assert.equal(priced({}), priced({ groupCount: () => chosen.length }))
  assert.equal(priced({ groupCount: () => 1 }) * 2, priced({ groupCount: () => 2 }))
  // Each group's share adds up to the target's cost, whatever the rounding; a flat target has none.
  assert.deepEqual(costPerGroup(p.content.targets[0], 25, 2), [13, 12])
  assert.equal(costPerGroup({ kind: "courseAll", courseCode: 531, groups: [] }, 300, 2), null)

  await f.promotions.command(f.reviewer, {
    action: "approve",
    id: PRICED,
    revision: p.revision,
    groups: [
      { targetIndex: 0, telegramId: chosen[0].id, title: chosen[0].title },
      { targetIndex: 0, telegramId: null, whatsappId: chosen[1].id, title: chosen[1].title },
      { targetIndex: 1, telegramId: null, title: "Bacheca" },
    ],
    otherPrices: [{ targetIndex: 1, amount: 0 }],
  })
  const approved = await f.promotions.get(f.responsible, PRICED)
  assert.equal(approved.cost.final.amount, p.cost.estimate)
})

void test("after the next semester opens, rejecting an approved request returns nothing", async () => {
  const f = fixture()
  const p = await f.promotions.get(f.reviewer, PRICED)
  await f.promotions.command(f.reviewer, {
    action: "approve",
    id: PRICED,
    revision: p.revision,
    groups: [
      { targetIndex: 0, telegramId: FONDINF, title: "Fondamenti di Informatica" },
      { targetIndex: 1, telegramId: null, title: "Bacheca" },
    ],
    otherPrices: [{ targetIndex: 1, amount: 0 }],
  })
  await f.credits.openPeriod(f.manager, { period: currentPeriod(RULES), dryRun: false })
  const approved = await f.promotions.get(f.responsible, PRICED)
  assert.equal(refundable(PRICED, await f.credits.account(f.responsible, ALFA)), false)
  await f.promotions.command(f.responsible, { action: "withdraw", id: PRICED, revision: approved.revision })
  const withdrawn = await f.promotions.get(f.responsible, PRICED)
  assert.equal(withdrawn.transitions.at(-1).data.credits, "notReturned")
  const account = await f.credits.account(f.responsible, ALFA)
  assert.equal(account.entries.filter((e) => e.kind === "reversal").length, 0)
  // This semester's grant and bonus, the old leftovers expired.
  assert.deepEqual(plain(account.balance), { general: 300, bonus: 100 })
})

void test("after a sanction, rejecting an approved request returns nothing; a group is confirmed once per target", async () => {
  const f = fixture()
  const p = await f.promotions.get(f.reviewer, PRICED)
  const exam = { targetIndex: 0, telegramId: FONDINF, title: "Fondamenti di Informatica" }
  const approve = (exams) =>
    f.promotions.command(f.reviewer, {
      action: "approve",
      id: PRICED,
      revision: p.revision,
      groups: [...exams, { targetIndex: 1, telegramId: null, title: "Bacheca" }],
      otherPrices: [{ targetIndex: 1, amount: 100 }],
    })
  assert.equal(await refusal(approve([exam, exam])), "Choose each group once for a target")
  await approve([exam])
  await f.credits.sanction(f.manager, { id: randomUUID(), associationId: ALFA, reason: "Spam" })
  assert.equal(refundable(PRICED, await f.credits.account(f.responsible, ALFA)), false)
  const { revision } = await f.promotions.get(f.reviewer, PRICED)
  await f.promotions.command(f.reviewer, { action: "reject", id: PRICED, revision, reason: "Fuori tema" })
  assert.equal((await f.promotions.get(f.reviewer, PRICED)).transitions.at(-1).data.credits, "notReturned")
  assert.deepEqual(plain((await f.credits.account(f.responsible, ALFA)).balance), { general: 0, bonus: 0 })
})

/** The credits alone, over one association, before any semester was opened. */
function alone() {
  const f = fixture()
  const record = {
    id: ALFA,
    registered: true,
    status: "active",
    deletedAt: null,
    members: [],
    profile: { name: "Alfa" },
    /** The switch. */
    creditsOn: true,
  }
  const registry = { get: async () => structuredClone(record), list: async () => [structuredClone(record)] }
  const deps = { registry, catalogue: SAMPLE_CATALOGUE, exams: [], promotions: async () => [] }
  const credits = createCreditService({ ...deps, enabled: () => record.creditsOn }, { rules: RULES })
  return { record, manager: f.manager, credits }
}

void test("a sanction before any semester was opened skips the current one; credits off expect nothing", async () => {
  const { record, manager, credits } = alone()
  const current = currentPeriod(RULES)
  await credits.sanction(manager, { id: randomUUID(), associationId: ALFA, reason: "Spam" })
  assert.equal((await credits.account(manager, ALFA)).sanction.fromPeriod, current)
  assert.equal((await credits.overview(manager)).associations[0].sanctionedUntil, nextPeriod(RULES, current))
  const opened = await credits.openPeriod(manager, { period: current, dryRun: false })
  assert.deepEqual([opened.granted, opened.sanctioned], [0, 1])
  // Publishing a bonus course gives nothing in the semesters it skips.
  record.published = { courses: [531] }
  await credits.settle(ALFA, null, manager.sub)
  assert.deepEqual((await credits.account(manager, ALFA)).entries, [])
  record.creditsOn = false
  assert.deepEqual(plain((await credits.account(manager, ALFA)).expected), { general: 0, bonus: 0 })
})

void test("an association registered or publishing a bonus course gets what it lacks of the open semester, once", async () => {
  const { record, manager, credits } = alone()
  record.registered = false
  await credits.openPeriod(manager, { period: currentPeriod(RULES), dryRun: false })
  let before = structuredClone(record)
  record.registered = true
  await credits.settle(ALFA, before, manager.sub)
  assert.deepEqual(plain((await credits.account(manager, ALFA)).balance), { general: 300, bonus: 0 })
  before = structuredClone(record)
  record.published = { courses: [531] }
  await credits.settle(ALFA, before, manager.sub)
  await credits.settle(ALFA, null, manager.sub)
  assert.deepEqual(plain((await credits.account(manager, ALFA)).balance), { general: 300, bonus: 100 })
})

void test("opening a semester: a dry run counts, the run expires and grants, and a second run has nothing to do", async () => {
  const f = fixture()
  const current = currentPeriod(RULES)
  let overview = await f.credits.overview(f.manager)
  assert.deepEqual([overview.current, overview.open], [current, false])
  const registered = overview.associations.length
  assert.ok(registered >= 2)
  const beta = overview.associations.find((a) => a.sanctionedUntil)
  assert.ok(beta, "Beta is sanctioned")
  assert.equal(beta.general, 0)

  const dry = await f.credits.openPeriod(f.manager, { period: current, dryRun: true })
  assert.deepEqual(plain(dry), {
    period: current,
    dryRun: true,
    alreadyOpen: false,
    granted: registered - 1,
    bonus: 1,
    sanctioned: 1,
  })
  assert.equal((await f.credits.overview(f.manager)).open, false)
  await f.credits.openPeriod(f.manager, { period: current, dryRun: false })
  overview = await f.credits.overview(f.manager)
  assert.equal(overview.open, true)
  assert.equal(overview.periods[0].openedByName, "Laura Neri")
  const alfa = overview.associations.find((a) => a.associationId === ALFA)
  assert.deepEqual([alfa.general, alfa.bonus, alfa.lastGrant], [300, 100, current])
  assert.equal(overview.associations.find((a) => a.associationId === beta.associationId).general, 0)
  const entries = (await f.credits.account(f.manager, ALFA)).entries.filter((e) => e.period === current)
  assert.deepEqual(entries.map((e) => [e.kind, e.bucket, e.amount]).sort(byText), [
    ["bonus", "bonus", 100],
    ["expiry", "bonus", -100],
    ["expiry", "general", -250],
    ["grant", "general", 300],
  ])

  const again = await f.credits.openPeriod(f.manager, { period: current, dryRun: true })
  assert.deepEqual([again.alreadyOpen, again.granted, again.bonus, again.sanctioned], [true, 0, 0, 1])
  await f.credits.openPeriod(f.manager, { period: current, dryRun: false })
  assert.equal((await f.credits.account(f.manager, ALFA)).entries.length, entries.length + 4)

  for (const [period, message] of [
    [previousPeriod(RULES, current), "A later semester is already open"],
    [nextPeriod(RULES, current), "This semester has not started yet"],
    [`${current.slice(0, 4)}-03-15`, "Choose the first day of a semester in the rules"],
  ])
    assert.equal(await refusal(f.credits.openPeriod(f.manager, { period, dryRun: true })), message)
  const off = fixture({ credits: () => false })
  assert.equal(
    await refusal(off.credits.openPeriod(off.manager, { period: current, dryRun: true })),
    "Turn credits on before opening a semester"
  )
})

void test("only credit managers see the overview, save the rules, adjust and sanction; reasons stay on the ledger", async () => {
  const f = fixture()
  for (const viewer of [f.reviewer, f.approver, f.responsible])
    for (const call of [
      () => f.credits.overview(viewer),
      () => f.credits.saveRules(viewer, { rules: RULES, from: RULES }),
      () => f.credits.openPeriod(viewer, { period: currentPeriod(RULES), dryRun: true }),
      () =>
        f.credits.adjust(viewer, {
          id: randomUUID(),
          associationId: ALFA,
          bucket: "general",
          amount: 100,
          reason: "Regalo",
        }),
      () => f.credits.sanction(viewer, { id: randomUUID(), associationId: ALFA, reason: "Spam" }),
    ])
      assert.equal(await refusal(call()), "Credit management permission is required")
  // The balance: Alfa's representatives and PoliNetwork's roles, never another association's.
  assert.equal(await refusal(f.credits.account(f.outsider, ALFA)), "Association not found")
  for (const viewer of [f.reviewer, f.approver, f.manager]) await f.credits.account(viewer, ALFA)

  assert.equal(
    await refusal(
      f.credits.saveRules(f.manager, {
        rules: { ...RULES, bonus: { amount: 100, courseCodes: [999999] } },
        from: RULES,
      })
    ),
    "Unknown course 999999"
  )
  await f.credits.saveRules(f.manager, { rules: { ...RULES, semesterGrant: 400 }, from: RULES })
  assert.equal((await f.credits.rules()).semesterGrant, 400)

  assert.equal(
    await refusal(
      f.credits.adjust(f.manager, {
        id: randomUUID(),
        associationId: ALFA,
        bucket: "bonus",
        amount: -200,
        reason: "Errore",
      })
    ),
    "A balance cannot go below zero"
  )
  await f.credits.adjust(f.manager, {
    id: randomUUID(),
    associationId: ALFA,
    bucket: "bonus",
    amount: -50,
    reason: "Bonus in eccesso",
  })
  let account = await f.credits.account(f.responsible, ALFA)
  assert.equal(account.balance.bonus, 50)
  assert.equal(account.entries[0].reason, "Bonus in eccesso")

  await f.credits.sanction(f.manager, { id: randomUUID(), associationId: ALFA, reason: "Promozione fuori dal portale" })
  account = await f.credits.account(f.responsible, ALFA)
  assert.deepEqual(plain(account.balance), { general: 0, bonus: 0 })
  assert.deepEqual(
    [account.sanction.fromPeriod, account.sanction.periods, account.sanction.reason],
    [nextPeriod(RULES, account.period), 2, "Promozione fuori dal portale"]
  )
  const overview = await f.credits.overview(f.manager)
  assert.equal(
    overview.associations.find((a) => a.associationId === ALFA).sanctionedUntil,
    periodsFrom(RULES, account.sanction.fromPeriod, 2).at(-1)
  )
})

void test("rules saved from an old copy are refused, so nobody's change is undone in silence", async () => {
  const f = fixture()
  const mine = { ...RULES, sanctionSemesters: 1 }
  const theirs = { ...RULES, semesterGrant: 400 }
  await f.credits.saveRules(f.manager, { rules: theirs, from: RULES })
  const message = await refusal(f.credits.saveRules(f.manager, { rules: mine, from: RULES }))
  assert.equal(message, "The credit rules changed in the meantime")
  assert.match(portalSubmissionError(message), /ha cambiato le regole/)
  // The same rules again (a retry) change nothing and pass.
  await f.credits.saveRules(f.manager, { rules: theirs, from: RULES })
  assert.deepEqual(plain(await f.credits.rules()), plain(theirs))
})

void test("only the switch turns credits on and off: saving the rules keeps it as it is", async () => {
  let on = true
  const f = fixture({ credits: () => on })
  const message = await refusal(f.credits.saveRules(f.manager, { rules: { ...RULES, enabled: false }, from: RULES }))
  assert.equal(message, "Turn credits on and off in Switches")
  assert.match(portalSubmissionError(message), /in Switches/)
  // The switch moved while the page was open: the prices are saved, and credits stay off.
  on = false
  const next = { ...RULES, semesterGrant: 400 }
  const saved = await f.credits.saveRules(f.manager, { rules: next, from: RULES })
  assert.deepEqual(plain(saved), plain({ ...next, enabled: false }))
  assert.equal((await f.promotions.get(f.reviewer, PRICED)).cost, null)
  on = true
  assert.deepEqual(plain(await f.credits.rules()), plain(next))
  assert.notEqual((await f.promotions.get(f.reviewer, PRICED)).cost, null)
})

void test("agent mode's samples follow the Switches page", async () => {
  const switches = fakeSwitchesApi({ sub: "sample-admin", name: "Ada Admin" })
  const credits = fakePortalCreditsApi(operatorUser, ["admin:access"], "operator")
  const flip = (on) =>
    switches.set({ name: "association-credits", on, expected: !on, reason: "Approvato dal Direttivo." })
  // From whatever `AGENT_CREDITS` starts it at, and back.
  const { on } = (await switches.list()).find((s) => s.name === "association-credits")
  await flip(!on)
  assert.equal((await credits.rules()).enabled, !on)
  await flip(on)
  assert.equal((await credits.rules()).enabled, on)
})

void test("an adjustment or a sanction sent again with its id counts once", async () => {
  const f = fixture()
  const adjustment = { id: randomUUID(), associationId: ALFA, bucket: "general", amount: 100, reason: "Regalo" }
  const { balance } = await f.credits.account(f.manager, ALFA)
  await f.credits.adjust(f.manager, adjustment)
  await f.credits.adjust(f.manager, adjustment)
  assert.equal((await f.credits.account(f.manager, ALFA)).balance.general, balance.general + 100)
  const message = await refusal(f.credits.adjust(f.manager, { ...adjustment, amount: 200 }))
  assert.equal(message, "This adjustment was already recorded with other values")
  assert.match(portalSubmissionError(message), /già stata registrata, con altri valori/)
  const sanction = { id: randomUUID(), associationId: ALFA, reason: "Spam" }
  await f.credits.sanction(f.manager, sanction)
  const before = await f.credits.account(f.manager, ALFA)
  await f.credits.sanction(f.manager, sanction)
  assert.deepEqual(plain(await f.credits.account(f.manager, ALFA)), plain(before))
  const other = await refusal(f.credits.sanction(f.manager, { ...sanction, reason: "Altro" }))
  assert.equal(other, "This sanction was already recorded with another reason")
  assert.match(portalSubmissionError(other), /già stata registrata, con un altro motivo/)
})

void test("with credits off nothing costs, nothing is checked and nothing is debited", async () => {
  const f = fixture({ credits: () => false })
  const id = randomUUID()
  await f.promotions.create(f.responsible, {
    id,
    associationId: ALFA,
    content: content([
      { kind: "courseAll", courseCode: 542 },
      { kind: "levelGeneral", level: "master" },
    ]),
  })
  let p = await f.promotions.get(f.responsible, id)
  assert.equal(p.cost, null)
  await f.promotions.command(f.responsible, { action: "submit", id, revision: p.revision })
  p = await f.promotions.get(f.reviewer, PRICED)
  assert.equal(p.cost, null)
  const before = (await f.credits.account(f.responsible, ALFA)).entries.length
  await f.promotions.command(f.reviewer, {
    action: "approve",
    id: PRICED,
    revision: p.revision,
    groups: [
      { targetIndex: 0, telegramId: FONDINF, title: "Fondamenti di Informatica" },
      { targetIndex: 1, telegramId: null, title: "Bacheca" },
    ],
    otherPrices: [],
  })
  assert.equal((await f.credits.account(f.responsible, ALFA)).entries.length, before)
})

void test("the form's notes, the rules' diff and the contract's checks", () => {
  assert.deepEqual(breakdownNotes({ targetIndex: 0, amount: 25, multiplied: true, bucket: "bonus" }, 50), [
    "metà prezzo: corso dell’associazione",
    "dai crediti bonus",
  ])
  assert.deepEqual(breakdownNotes({ targetIndex: 0, amount: 70, multiplied: true, bucket: "general" }, 70), [
    "70%: corso dell’associazione",
  ])
  const catalogue = {
    courses: [
      { code: 531, name: "Ingegneria Informatica", level: "bachelor", school: "3I", campuses: [], active: true },
    ],
    campuses: [],
  }
  assert.deepEqual(
    rulesChanges(
      DEFAULT_CREDIT_RULES,
      { ...DEFAULT_CREDIT_RULES, bonus: { amount: 100, courseCodes: [531] } },
      catalogue
    ),
    [{ label: "Corsi con il bonus", before: "nessuno", after: "Ingegneria Informatica (531)" }]
  )
  assert.deepEqual(rulesChanges(DEFAULT_CREDIT_RULES, DEFAULT_CREDIT_RULES, catalogue), [])
  assert.equal(creditRulesSchema.safeParse(DEFAULT_CREDIT_RULES).success, true)
  const sameStarts = {
    ...DEFAULT_CREDIT_RULES,
    semesterStarts: [
      { month: 9, day: 1 },
      { month: 9, day: 1 },
    ],
  }
  assert.equal(creditRulesSchema.safeParse(sameStarts).error.issues[0].message, "Semester starts must be different")
  const leapDay = {
    ...DEFAULT_CREDIT_RULES,
    semesterStarts: [
      { month: 2, day: 29 },
      { month: 9, day: 1 },
    ],
  }
  assert.equal(creditRulesSchema.safeParse(leapDay).error.issues[0].message, "Choose a day every year has")
  const adjustment = { id: randomUUID(), associationId: ALFA, bucket: "general", amount: 0, reason: "Errore" }
  assert.equal(creditAdjustSchema.safeParse(adjustment).error.issues[0].message, "Give an amount")
  assert.equal(creditAdjustSchema.safeParse({ ...adjustment, amount: 50, reason: "" }).success, false)
  // Approving without credits sends no prices.
  const approve = promotionCommandSchema.parse({
    action: "approve",
    id: ALFA,
    revision: 1,
    groups: [{ targetIndex: 0, telegramId: null, title: "PoliAssociazioni" }],
  })
  assert.deepEqual(plain(approve.otherPrices), [])
})

void test("every credits refusal reads in Italian", () => {
  for (const message of [
    "Not enough credits for this request",
    "Not enough credits",
    'Give a price for every "other" target',
    'Only "other" targets take a price',
    "Credit management permission is required",
    "Only registered associations have credits",
    "A balance cannot go below zero",
    "Turn credits on before opening a semester",
    "Choose the first day of a semester in the rules",
    "This semester has not started yet",
    "A later semester is already open",
    "Semester starts must be different",
    "Give an amount",
    "Choose a day every year has",
  ])
    assert.notEqual(portalSubmissionError(message, "fallback"), "fallback", message)
})

void test("the request form says nothing about credits unless the rules say they are on", async (t) => {
  t.mock.method(console, "error", () => {})
  const on = { ...DEFAULT_CREDIT_RULES, enabled: true }
  const account = { balance: { general: 300, bonus: 0 } }
  const fails = () => Promise.reject(new Error("No procedure found on path associationCredits.rules"))
  // A backend without associationCredits yet: credits off, as the pages' loaders read it.
  assert.deepEqual(await loadCreditContext(fails, () => Promise.resolve(account)), { state: "off" })
  assert.deepEqual(
    await loadCreditContext(
      () => Promise.resolve(DEFAULT_CREDIT_RULES),
      () => assert.fail("the account is not read while credits are off")
    ),
    { state: "off" }
  )
  // Only an account that can't be read while credits are on is "unavailable".
  assert.deepEqual(await loadCreditContext(() => Promise.resolve(on), fails), { state: "unavailable" })
  assert.deepEqual(
    await loadCreditContext(
      () => Promise.resolve(on),
      () => Promise.resolve(account)
    ),
    {
      state: "ready",
      rules: on,
      account,
    }
  )
})

void test("a sanction's reason has the adjustment's limit", () => {
  const sanction = (reason) =>
    creditSanctionInputSchema.safeParse({ id: randomUUID(), associationId: ALFA, reason }).success
  assert.equal(sanction("x".repeat(CREDIT_REASON_MAX)), true)
  assert.equal(sanction("x".repeat(CREDIT_REASON_MAX + 1)), false)
})
