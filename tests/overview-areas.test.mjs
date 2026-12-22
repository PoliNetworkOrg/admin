import assert from "node:assert/strict"
import test from "node:test"

import {
  addMonths,
  associationsSummary,
  countByMonth,
  ESIGN_LIST_LIMIT,
  esignSummary,
  groupsSummary,
  monthOf,
  peopleSummary,
  sociSummary,
  telegramUsersSummary,
  totalsSummary,
} from "../src/features/dashboard/overview-areas.ts"

const now = new Date("2026-12-22T10:00:00Z")

test("months follow Europe/Rome and cross the year", () => {
  assert.equal(monthOf(new Date("2026-11-30T23:30:00Z")), "2026-12")
  assert.equal(addMonths("2026-12", 1), "2027-01")
  assert.equal(addMonths("2026-01", -1), "2025-12")
})

test("counts by month cover 12 months and mark the ones to come", () => {
  const months = countByMonth([new Date("2026-12-01T12:00:00Z"), new Date("2027-01-10T12:00:00Z")], now, 2)
  assert.equal(months.length, 12)
  assert.deepEqual([months[0].month, months.at(-1).month], ["2026-03", "2027-02"])
  assert.deepEqual(months.slice(-3), [
    { month: "2026-12", count: 1 },
    { month: "2027-01", count: 1, ahead: true },
    { month: "2027-02", count: 0, ahead: true },
  ])
})

test("people count once per team and only with a current role", () => {
  const assignment = (team, endedOn = null) => ({ team, endedOn })
  const summary = peopleSummary(
    [
      { assignments: [assignment("it"), assignment("it"), assignment("hr")] },
      { assignments: [assignment("it")] },
      { assignments: [assignment(null)] },
      { assignments: [assignment("hr", "2026-01-01")] },
    ],
    (team) => team.toUpperCase()
  )
  assert.equal(summary.figure.value, 2)
  assert.equal(summary.key, 3)
  assert.deepEqual(summary.chart.rows, [
    { label: "IT", value: 2 },
    { label: "HR", value: 1 },
  ])
})

test("settled fees are the paid and the exempt, and an empty year is 0%", () => {
  const members = [{ endedOn: null }, { endedOn: "2026-01-01" }]
  const summary = sociSummary({ members }, { label: "2026/27", totals: { paid: 2, uploaded: 1, due: 4, exempt: 1 } })
  assert.equal(summary.figure.value, 38)
  assert.equal(summary.key, 1)
  const none = sociSummary({ members: [] }, { label: "2026/27", totals: { paid: 0, uploaded: 0, due: 0, exempt: 0 } })
  assert.equal(none.figure.value, 0)
})

test("only approved events with a date count; without the queue the associations lead", () => {
  const event = (status, startsAt) => ({ status, content: { startsAt } })
  const summary = associationsSummary(
    34,
    [event("approved", "2026-11-05T10:00:00Z"), event("draft", "2026-11-06T10:00:00Z"), event("approved", null)],
    now
  )
  assert.equal(summary.figure.value, 1)
  assert.equal(summary.key, 34)
  const plain = associationsSummary(34, null, now)
  assert.equal(plain.figure.value, 34)
  assert.equal(plain.key, undefined)
})

test("new Telegram users lead with this month's", () => {
  const summary = telegramUsersSummary(
    [
      { date: "2026-11-30", count: 4 },
      { date: "2026-12-01", count: 2 },
      { date: "2026-12-22", count: 3 },
    ],
    now
  )
  assert.deepEqual(summary.figure, { value: 5, unit: "+" })
  assert.equal(summary.chart.months.at(-2).count, 4)
})

test("a full signature list counts only the months it surely covers", () => {
  const some = esignSummary([{ createdAt: new Date("2026-02-03T10:00:00Z") }], now)
  assert.equal(some.chart.months.length, 12)
  // One a day: the 200th is in early June, so June may be incomplete.
  const full = Array.from({ length: ESIGN_LIST_LIMIT }, (_, day) => ({ createdAt: new Date(now - day * 86_400_000) }))
  const capped = esignSummary(full, now)
  assert.equal(capped.chart.months[0].month, "2026-07")
  assert.match(capped.caption, /last 6 months/)
})

test("groups split between visible and hidden", () => {
  const summary = groupsSummary([{ hide: false }, { hide: false }, { hide: false }, { hide: true }])
  assert.deepEqual(summary.figure, { value: 75, unit: "%" })
  assert.equal(summary.key, 4)
})

test("totals lead with the first one the user may read", () => {
  const groups = { label: "Groups", value: 19 }
  const both = totalsSummary([{ label: "Accounts", value: 236 }, groups], "accounts")
  assert.deepEqual([both.figure.value, both.caption, both.chart.rows], [236, "accounts", [groups]])
  const one = totalsSummary([null, groups], "accounts")
  assert.deepEqual([one.figure.value, one.caption, one.chart.rows], [19, "groups", []])
})
