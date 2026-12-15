import assert from "node:assert/strict"
import test from "node:test"

import { COUNT_PROCEDURES, countSchema, loadOverviewTotals } from "../src/features/dashboard/overview-counts.ts"

const ALL = new Set(Object.values(COUNT_PROCEDURES).map((procedure) => procedure.permission))
const notFound = Object.assign(new Error("No procedure"), { data: { code: "NOT_FOUND" } })
const dbError = Object.assign(new Error("db down"), { data: { code: "INTERNAL_SERVER_ERROR" } })

/** Sources that record every call; `answers` maps a count path to its answer, or to an error to throw. */
function sources({ permissions = ALL, answers = {}, lists = {} } = {}) {
  const calls = { count: [], list: [] }
  const list = (key, value) => async () => {
    calls.list.push(key)
    if (value instanceof Error) throw value
    return value
  }
  return {
    calls,
    can: (permission) => permissions.has(permission),
    count: async (path) => {
      calls.count.push(path)
      const answer = answers[path]
      if (answer instanceof Error) throw answer
      // As the server parses the untyped answer at the boundary.
      return countSchema.parse(answer).count
    },
    list: {
      telegramGroups: list("telegramGroups", lists.telegramGroups ?? 12),
      telegramUsers: list("telegramUsers", lists.telegramUsers ?? 9_999),
      openReports: list("openReports", lists.openReports ?? 3),
      activeGrants: list("activeGrants", lists.activeGrants ?? 2),
    },
  }
}

/** Runs `body` with console.error captured, and returns what it logged. */
async function quietly(body) {
  const logged = []
  const original = console.error
  console.error = (error) => logged.push(error)
  try {
    await body()
  } finally {
    console.error = original
  }
  return logged
}

const OFF = { totals: false, storedUsers: false }
const ON = { totals: true, storedUsers: true }
const COUNTS = {
  "tg.groups.count": { count: 12 },
  "tg.users.storedCount": { count: 10_000 },
  "web.reports.pendingCount": { count: 0 },
  "tg.grants.activeCount": { count: 2 },
}

test("with both switches off the totals count the lists, as before", async () => {
  const source = sources()
  const { totals, usersDefinition } = await loadOverviewTotals(OFF, source)
  assert.deepEqual(totals, { telegramGroups: 12, telegramUsers: 9_999, openReports: 3, activeGrants: 2 })
  assert.equal(usersDefinition, "readable")
  assert.deepEqual(source.calls.count, [])
})

test("with both switches on every total comes from its count procedure, an empty one as 0", async () => {
  const source = sources({ answers: COUNTS })
  const { totals, usersDefinition } = await loadOverviewTotals(ON, source)
  assert.deepEqual(totals, { telegramGroups: 12, telegramUsers: 10_000, openReports: 0, activeGrants: 2 })
  assert.equal(usersDefinition, "stored")
  assert.deepEqual(source.calls.list, [])
})

test("the stored users switch is independent of the other totals", async () => {
  const source = sources({ answers: COUNTS })
  const { totals, usersDefinition } = await loadOverviewTotals({ totals: true, storedUsers: false }, source)
  assert.equal(totals.telegramUsers, 9_999)
  assert.equal(usersDefinition, "readable")
  assert.deepEqual(source.calls.list, ["telegramUsers"])
  assert.ok(!source.calls.count.includes("tg.users.storedCount"))
})

test("each total checks its own permission: a missing one is absent and never requested", async () => {
  const source = sources({ permissions: new Set(["admin:access", "tg:grants:read"]), answers: COUNTS })
  const { totals } = await loadOverviewTotals(ON, source)
  assert.deepEqual(totals, { telegramGroups: 12, telegramUsers: undefined, openReports: undefined, activeGrants: 2 })
  assert.deepEqual(
    source.calls.count.sort((a, b) => a.localeCompare(b)),
    ["tg.grants.activeCount", "tg.groups.count"]
  )
})

test("a failed count is unavailable without loading its list, and the other totals still show", async () => {
  const source = sources({ answers: { ...COUNTS, "tg.groups.count": dbError } })
  const logged = await quietly(async () => {
    const { totals } = await loadOverviewTotals(ON, source)
    assert.equal(totals.telegramGroups, null)
    assert.equal(totals.activeGrants, 2)
  })
  assert.deepEqual(source.calls.list, [])
  assert.deepEqual(logged, [dbError])
})

test("a backend without the count procedures falls back to the lists and the readable users label", async () => {
  const missing = Object.fromEntries(Object.keys(COUNTS).map((path) => [path, notFound]))
  const source = sources({ answers: missing })
  const logged = await quietly(async () => {
    const { totals, usersDefinition } = await loadOverviewTotals(ON, source)
    assert.deepEqual(totals, { telegramGroups: 12, telegramUsers: 9_999, openReports: 3, activeGrants: 2 })
    assert.equal(usersDefinition, "readable")
  })
  assert.equal(logged.length, 4)
})

test("an answer that isn't a nonnegative integer count is unavailable", async () => {
  for (const answer of [{ count: -1 }, { count: 1.5 }, { count: "3" }, [], null]) {
    assert.equal(countSchema.safeParse(answer).success, false)
  }
  const source = sources({ answers: { ...COUNTS, "web.reports.pendingCount": { count: -1 } } })
  await quietly(async () => {
    const { totals } = await loadOverviewTotals(ON, source)
    assert.equal(totals.openReports, null)
  })
})

test("the allowed count calls start in the same tick, so the client batches them", () => {
  const source = sources({ answers: COUNTS })
  const pending = loadOverviewTotals(ON, source)
  assert.equal(source.calls.count.length, 4)
  return pending
})
