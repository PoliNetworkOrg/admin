import assert from "node:assert/strict"
import test from "node:test"

import {
  associationsSummary,
  auditSummary,
  esignSummary,
  formatHours,
  groupsSummary,
  messagesSummary,
  peopleSummary,
  projectsSummary,
  reportsSummary,
  sociSummary,
  telegramUsersSummary,
  totalsSummary,
} from "../src/features/dashboard/overview-areas.ts"
import { addDays, addMonths, dayOf, lastMonths, monthOf } from "../src/lib/calendar.ts"

const now = new Date("2026-12-22T10:00:00Z")

test("days and months follow Europe/Rome and cross the year", () => {
  assert.equal(monthOf(new Date("2026-11-30T23:30:00Z")), "2026-12")
  assert.equal(dayOf(new Date("2026-12-31T23:30:00Z")), "2027-01-01")
  assert.equal(addDays("2026-12-31", 1), "2027-01-01")
  assert.equal(addMonths("2026-12", 1), "2027-01")
  assert.equal(addMonths("2026-01", -1), "2025-12")
  assert.deepEqual(lastMonths(now, 3, 1), ["2026-11", "2026-12", "2027-01"])
})

test("teams go from the largest, without the empty ones", () => {
  const trend = [{ month: "2026-12", count: 3 }]
  const summary = peopleSummary(
    {
      volunteers: 3,
      inTeams: 2,
      teams: [
        { team: "it", people: 1 },
        { team: "hr", people: 2 },
        { team: "design", people: 0 },
      ],
    },
    (team) => team.toUpperCase(),
    trend
  )
  assert.equal(summary.figure.value, 2)
  assert.equal(summary.key, 3)
  assert.equal(summary.trend, trend)
  assert.deepEqual(summary.chart.rows, [
    { label: "HR", value: 2 },
    { label: "IT", value: 1 },
  ])
})

test("settled fees are the paid and the exempt, and an empty year is 0%", () => {
  const summary = sociSummary(1, { label: "2026/27", totals: { paid: 2, uploaded: 1, due: 4, exempt: 1 } })
  assert.equal(summary.figure.value, 38)
  assert.equal(summary.key, 1)
  const none = sociSummary(0, { label: "2026/27", totals: { paid: 0, uploaded: 0, due: 0, exempt: 0 } })
  assert.equal(none.figure.value, 0)
})

test("events mark the months to come; without them the associations lead", () => {
  const events = [
    { month: "2026-11", count: 2 },
    { month: "2026-12", count: 1 },
    { month: "2027-01", count: 4 },
  ]
  const summary = associationsSummary(34, events, now)
  assert.equal(summary.figure.value, 7)
  assert.equal(summary.key, 34)
  assert.deepEqual(summary.chart.months, [events[0], events[1], { ...events[2], ahead: true }])
  const plain = associationsSummary(34, null, now)
  assert.equal(plain.figure.value, 34)
  assert.equal(plain.key, undefined)
})

test("projects split by whether they have an owner", () => {
  const summary = projectsSummary({ total: 8, withOwners: 2 })
  assert.equal(summary.figure.value, 25)
  assert.deepEqual(
    summary.chart.parts.map(({ value }) => value),
    [2, 6]
  )
  assert.equal(projectsSummary({ total: 0, withOwners: 0 }).figure.value, 0)
})

test("new Telegram users lead with this month's", () => {
  const summary = telegramUsersSummary(
    [
      { date: "2026-11-30", count: 4 },
      { date: "2026-12-01", count: 2 },
      { date: "2026-12-22", count: 3 },
    ],
    lastMonths(now, 12)
  )
  assert.deepEqual(summary.figure, { value: 5, unit: "+" })
  assert.equal(summary.chart.months.length, 12)
  assert.equal(summary.chart.months.at(-2).count, 4)
})

test("messages cover only the days the backend counted", () => {
  assert.equal(messagesSummary([]), null)
  const young = messagesSummary([
    { date: "2026-12-18", count: 5 },
    { date: "2026-12-20", count: 7 },
  ])
  // The 19th had none; before the 18th and after the 20th nobody counted.
  assert.deepEqual(young.chart.days, [
    { date: "2026-12-18", count: 5 },
    { date: "2026-12-19", count: 0 },
    { date: "2026-12-20", count: 7 },
  ])
  assert.deepEqual([young.figure.value, young.caption], [12, "messages in 3 days"])
  const full = messagesSummary(Array.from({ length: 40 }, (_, day) => ({ date: addDays("2026-11-01", day), count: 1 })))
  assert.deepEqual([full.figure.value, full.chart.days[0].date], [30, "2026-11-11"])
})

test("changes add up by day and name the busiest area", () => {
  const summary = auditSummary(
    [
      { date: "2026-12-20", area: "tg", count: 2 },
      { date: "2026-12-20", area: "web", count: 3 },
      { date: "2026-12-22", area: "tg", count: 4 },
    ],
    (area) => ({ tg: "Telegram", web: "Web" })[area],
    now
  )
  assert.deepEqual([summary.figure.value, summary.caption], [9, "changes in 30 days, most in Telegram"])
  assert.equal(summary.chart.days.length, 30)
  assert.deepEqual(summary.chart.days.slice(-3), [
    { date: "2026-12-20", count: 5 },
    { date: "2026-12-21", count: 0 },
    { date: "2026-12-22", count: 4 },
  ])
  assert.equal(auditSummary([], String, now).caption, "changes in 30 days")
})

test("signed documents add up over the months given", () => {
  const summary = esignSummary([
    { month: "2026-11", count: 250 },
    { month: "2026-12", count: 3 },
  ])
  assert.deepEqual([summary.figure.value, summary.caption], [253, "signed, sent in the last 2 months"])
})

test("reports say how long the latest resolved ones waited", () => {
  const month = (name, opened, resolved, medianHours) => ({ month: name, opened, resolved, dismissed: 0, medianHours })
  const summary = reportsSummary(
    [month("2026-10", 4, 1, 200), month("2026-11", 6, 5, 9.4), month("2026-12", 2, 0, null)],
    (name) => name.slice(5)
  )
  assert.deepEqual([summary.figure.value, summary.caption], [12, "in 3 months, resolved in 9 h (11 median)"])
  assert.equal(summary.chart.months[1].detail, "5 resolved, median 9 h")
  assert.equal(summary.chart.months[2].detail, undefined)
  assert.equal(
    reportsSummary([month("2026-11", 0, 0, null), month("2026-12", 2, 0, null)], String).caption,
    "in 2 months"
  )
})

test("waiting times read in hours, then days", () => {
  assert.deepEqual([0.4, 1.2, 47, 72].map(formatHours), ["under 1 h", "1 h", "47 h", "3 days"])
})

test("groups split between visible and hidden", () => {
  const summary = groupsSummary({ visible: 3, hidden: 1 })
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
