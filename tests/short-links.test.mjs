import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import test from "node:test"

// Run the agent-mode groups API under Node, resolving the same extensionless source imports as Vite.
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

const links = await import("../src/features/groups/short-links.ts")
const { createFakeGroupsApi } = await import("../src/features/groups/groups.fake.server.ts")

const status = (values) => ({ enabled: true, pending: 0, lastSyncedAt: null, ...values })

void test("a join code is found typed in either case or inside its short link", () => {
  assert.equal(links.joinCodeOf("https://polinet.cc/g/K7MX3P"), "K7MX3P")
  for (const query of ["K7MX3P", " k7mx3p ", "https://polinet.cc/g/K7MX3P", "polinet.cc/g/k7mx3p/?src=web"])
    assert.equal(links.joinCodeFrom(query), "K7MX3P", query)
  // Too short, too long, or with a look-alike that no code has.
  for (const query of ["", "K7MX3", "K7MX3PP", "K7MX30", "FISICA", "analisi 1"])
    assert.equal(links.joinCodeFrom(query), null, query)

  const group = { joinUrl: "https://polinet.cc/g/K7MX3P" }
  assert.equal(links.hasJoinCode(group, "K7MX3P"), true)
  assert.equal(links.hasJoinCode(group, "K7MX3Q"), false)
  assert.equal(links.hasJoinCode({ joinUrl: null }, "K7MX3P"), false)
  assert.equal(links.hasJoinCode(group, null), false)
})

void test("only a group with an invite link and no short link is pending, and only while short links are on", () => {
  const pending = { link: "https://t.me/+abc", joinUrl: null }
  assert.equal(links.isLinkPending(pending, status()), true)
  assert.equal(links.isLinkPending(pending, status({ enabled: false })), false)
  assert.equal(links.isLinkPending(pending, null), false)
  assert.equal(links.isLinkPending({ ...pending, joinUrl: "https://polinet.cc/g/K7MX3P" }, status()), false)
  assert.equal(links.isLinkPending({ link: null, joinUrl: null }, status()), false)
})

void test("the sync is stale when links wait and the shortener has taken none for an hour", () => {
  const now = Date.parse("2026-12-29T12:00:00Z")
  const minutesAgo = (minutes) => new Date(now - minutes * 60_000)
  assert.equal(links.isSyncStale(status({ pending: 2, lastSyncedAt: minutesAgo(61) }), now), true)
  assert.equal(links.isSyncStale(status({ pending: 2 }), now), true)
  assert.equal(links.isSyncStale(status({ pending: 2, lastSyncedAt: minutesAgo(5) }), now), false)
  assert.equal(links.isSyncStale(status({ lastSyncedAt: minutesAgo(600) }), now), false)
  assert.equal(links.isSyncStale(status({ enabled: false, pending: 2 }), now), false)
})

void test("agent mode: a new invite link gets its short link a moment later, and keeps the code when it changes", async () => {
  let now = Date.parse("2026-12-29T12:00:00Z")
  const api = createFakeGroupsApi("on", () => now)
  const { id } = await api.addWhatsapp({ title: "Nuovo gruppo", link: "https://chat.whatsapp.com/First" })
  assert.equal((await api.whatsappById({ id })).joinUrl, null)
  now += 5_000
  const { joinUrl } = await api.whatsappById({ id })
  assert.match(joinUrl, /^https:\/\/polinet\.cc\/g\/[2-9A-HJKMNP-Z]{6}$/)

  await api.editWhatsapp({ id, title: "Nuovo gruppo", link: "https://chat.whatsapp.com/Second" })
  const pending = await api.whatsappById({ id })
  assert.equal(pending.joinUrl, null)
  // The code finds the group while its link is pending too.
  assert.equal((await api.byJoinCode({ code: links.joinCodeOf(joinUrl).toLowerCase() })).id, id)
  now += 5_000
  assert.equal((await api.whatsappById({ id })).joinUrl, joinUrl)
})

void test("agent mode: off has no short links and nothing pending, stuck never syncs", async () => {
  const off = createFakeGroupsApi("off")
  assert.ok((await off.telegram()).every((group) => group.joinUrl === null))
  assert.deepEqual(await off.shortLinks(), { enabled: false, pending: 0, lastSyncedAt: null })

  let now = Date.parse("2026-12-29T12:00:00Z")
  const stuck = createFakeGroupsApi("stuck", () => now)
  await stuck.addWhatsapp({ title: "Nuovo gruppo", link: "https://chat.whatsapp.com/First" })
  now += 60_000
  assert.equal(links.isSyncStale(await stuck.shortLinks(), now), true)
})

void test("agent mode: a new invite closes the reports of the one their short link led to", async () => {
  const api = createFakeGroupsApi("on")
  const [report] = (await api.reports({})).filter(({ type, groupId }) => type === "wa" && groupId === 41)
  assert.notEqual(report.reportedLink, report.inviteLink)
  await api.editWhatsapp({ id: 41, title: report.groupTitle, link: "https://chat.whatsapp.com/Replaced" })
  assert.ok((await api.reports({ statuses: ["resolved"] })).some(({ id }) => id === report.id))
})
