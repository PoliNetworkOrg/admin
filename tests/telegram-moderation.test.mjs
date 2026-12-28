import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { runInNewContext } from "node:vm"

import ts from "@typescript/typescript6"

import {
  actionCopy,
  actOutcome,
  botSteps,
  kindName,
  logActor,
  newestFirst,
  openTotal,
  orderedActions,
  outcomeOf,
  personParts,
} from "../src/features/telegram/moderation/moderation-copy.ts"
import { ITEM_ACTIONS } from "../src/features/telegram/moderation/moderation.types.ts"
import * as permissions from "../src/server/permissions.ts"

async function nav() {
  const source = await readFile("src/components/shell/nav.ts", "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS },
  }).outputText
  const exports = {}
  runInNewContext(compiled, {
    exports,
    Promise,
    require: (name) =>
      name.endsWith("permissions") ? permissions : new Proxy({}, { get: (_, property) => String(property) }),
  })
  return exports
}

const PAGE = "/dashboard/telegram/moderation"
const noRoles = { capoScope: null, leads: [] }

const report = {
  id: "report:1",
  kind: "report",
  target: { id: 7100000001, name: "Marco Esempio", username: null },
  reporter: { id: 7100000002, name: "Giulia Prova", username: null },
  chat: { id: -1001, title: "Analisi 1" },
  actions: ["ban_all", "ban", "kick", "delete", "ignore"],
  done: [],
  resolution: null,
  openedAt: new Date("2026-12-01T10:00:00Z"),
  expiresAt: new Date("2026-12-31T10:00:00Z"),
}
const ended = { actions: [] }
const answer = (error, change = {}, message = null) => ({ error, message, item: { ...report, ...change } })
const handledBy = (by, outcome = "kicked") => ({ resolution: { outcome, at: new Date(), via: "telegram", by } })

void test("each permission behind a card's button opens Moderation, the log's own does too, others don't", async () => {
  const { canOpenPage, matchPath, sectionFor, serviceFor } = await nav()
  const match = matchPath(PAGE)
  assert.equal(match.kind, "telegram-moderation")
  assert.equal(serviceFor(match).id, "telegram")
  assert.equal(sectionFor(match).id, "moderation")
  for (const permission of ["tg:moderate", "tg:moderate:global", "tg:messages:delete", "tg:grants:manage"]) {
    assert.equal(permissions.canModerateTelegram([permission]), true, permission)
    assert.equal(canOpenPage(match, ["admin:access", permission], noRoles), true, permission)
    assert.equal(canOpenPage(match, [permission], noRoles), false, `${permission} without admin:access`)
  }
  assert.equal(permissions.canModerateTelegram(["tg:audit:read"]), false)
  assert.equal(canOpenPage(match, ["admin:access", "tg:audit:read"], noRoles), true)
  assert.equal(canOpenPage(match, ["admin:access", "tg:users:read", "tg:grants:read"], noRoles), false)
  assert.equal(matchPath(`${PAGE}/other`).kind, "not-found")
})

void test("the count of cards to handle marks Telegram and its Moderation section only", async () => {
  const { sectionPending, servicePending } = await nav()
  const counts = { reports: Promise.resolve(2), moderation: Promise.resolve(4) }
  assert.equal(await servicePending("telegram", counts), 4)
  assert.equal(await sectionPending("telegram", "moderation", counts), 4)
  assert.equal(sectionPending("telegram", "users", counts), undefined)
})

void test("a card's buttons run from the mildest to the strongest, and every action has a place", () => {
  assert.deepEqual(orderedActions(report), ["ignore", "delete", "kick", "ban", "ban_all"])
  assert.deepEqual(orderedActions({ actions: ["confirm", "release"] }), ["release", "confirm"])
  assert.deepEqual(orderedActions({ actions: [...ITEM_ACTIONS] }).toSorted(), [...ITEM_ACTIONS].toSorted())
})

void test("only Ignore and Release run without asking", () => {
  const unasked = ITEM_ACTIONS.filter((action) => !actionCopy(report, action).confirm)
  assert.deepEqual(unasked.toSorted(), ["ignore", "release"])
})

void test("a pressed button settles the card only when it no longer waits", () => {
  const pressed = { item: report, action: "kick" }
  const act = (result) => actOutcome(pressed, result)

  assert.deepEqual(act(answer(null, handledBy(null))), {
    settled: true,
    tone: "success",
    message: "Marco Esempio kicked.",
    quoted: false,
  })
  // The bot's own words win over the dashboard's.
  assert.equal(act(answer(null, handledBy(null, "already_banned"), "Already banned")).message, "Already banned.")
  assert.equal(act(answer(null, handledBy(null, "already_banned"))).tone, "info")

  const anna = { id: 7100000003, name: "Anna Moderatrice" }
  assert.deepEqual(act(answer("ended", handledBy(anna))), {
    settled: true,
    tone: "info",
    message: "Anna Moderatrice already handled this.",
    quoted: false,
  })
  assert.equal(act(answer("gone")).settled, true)
  // The dashboard was behind: the bot refuses because someone decided in Telegram.
  const late = act(answer("refused", { ...handledBy(anna, "banned"), ...ended }, "This report was already handled"))
  assert.deepEqual(late, {
    settled: true,
    tone: "info",
    message: "Anna Moderatrice already handled this.",
    quoted: false,
  })
  const again = actOutcome(
    { item: { ...report, kind: "granted_message", actions: ["delete", "interrupt"] }, action: "delete" },
    answer("refused", { kind: "granted_message", actions: ["interrupt"], done: ["delete"] }, "Message already deleted")
  )
  assert.deepEqual(again, { settled: true, tone: "info", message: "Message already deleted.", quoted: true })

  for (const error of ["refused", "unavailable", "offline", "timeout"]) {
    const outcome = act(answer(error))
    assert.equal(outcome.settled, false, error)
    assert.equal(outcome.tone, "error", error)
  }
  assert.equal(act(answer("refused", {}, "Message older than 48h")).message, "Message older than 48h.")
  // Only the bot's words may name someone: privacy mode keeps the dashboard's own readable, whatever the bot added.
  assert.equal(act(answer("refused", {}, "Message older than 48h")).quoted, true)
  for (const error of ["unavailable", "offline", "timeout"])
    assert.equal(act(answer(error, {}, "Something of the bot's")).quoted, false, error)
  const unknown = act(answer("newer_than_the_dashboard"))
  assert.equal(unknown.settled, false)
  assert.match(unknown.message, /may have done it/)
  // The bot may still act after a timeout, so the message must not say that nothing happened.
  assert.match(act(answer("timeout")).message, /may still do it/)
})

void test("an ended card without a decision expired, and the log names the bot when it acted by itself", () => {
  assert.equal(outcomeOf(report).label, "Expired")
  assert.equal(outcomeOf({ ...report, ...handledBy(null, "ban_all") }).label, "Banned from all groups")
  assert.equal(outcomeOf({ ...report, ...handledBy(null, "newer_than_the_dashboard") }).label, "Handled")
  assert.equal(kindName("newer_than_the_dashboard"), "Other card")
  assert.equal(logActor({ actor: null, basis: "automatic" }), "Moderation bot")
  assert.equal(logActor({ actor: null, basis: "permission" }), "Unknown")
  assert.equal(logActor({ actor: { id: 5, name: "" }, basis: "permission" }), "User 5")
})

void test("a person's name and username are told apart when they come as one text", () => {
  const parts = (name, username) => personParts({ id: 5, name, username })
  assert.deepEqual(parts("Mario Rossi (@mario_1)"), { name: "Mario Rossi", username: "mario_1" })
  assert.deepEqual(parts("(@mario_1)"), { name: "User 5", username: "mario_1" })
  assert.deepEqual(parts("Mario (Milano)"), { name: "Mario (Milano)", username: null })
  assert.deepEqual(parts("Mario (@other)", "mario_1"), { name: "Mario (@other)", username: "mario_1" })
  assert.deepEqual(parts(null, null), { name: "User 5", username: null })
})

test("All shows every kind's open cards together, newest first", () => {
  const card = (id, day) => ({ id, openedAt: new Date(`2026-12-${day}T10:00:00Z`) })
  const items = {
    report: [card("r2", 22), card("r1", 19)],
    campaign_review: [card("s1", 21)],
    granted_message: [card("g2", 23), card("g1", 20)],
  }
  assert.deepEqual(
    newestFirst(items).map(({ id }) => id),
    ["g2", "r2", "s1", "g1", "r1"]
  )
  assert.equal(openTotal({ report: 2, campaign_review: 1, granted_message: 2 }), 5)
})

test("a review says what the bot already did and for how long, and what it couldn't do", () => {
  const openedAt = new Date("2026-12-21T10:00:00Z")
  const after = (minutes) => new Date(openedAt.getTime() + minutes * 60_000)
  const steps = (review, { now = after(5), ...rest } = {}) =>
    botSteps(
      {
        openedAt,
        expiresAt: after(30 * 1440),
        resolution: null,
        review: { source: "message", messageDeleted: true, mutedUntil: null, ...review },
        ...rest,
      },
      now
    ).map(({ step, text, note }) => [step, text, note].filter(Boolean).join(" | "))

  assert.deepEqual(steps({ mutedUntil: after(10) }), ["muted | Muted for 10 minutes | until 21 Dec 2026, 11:10"])
  // Cards often outlast the first short mute: the person can write again.
  assert.match(steps({ mutedUntil: after(10) }, { now: after(60) })[0], /10 minutes \| over since 21 Dec 2026, 11:10$/)
  assert.match(steps({ mutedUntil: after(1439) })[0], /^muted \| Muted for 1 day \|/)
  assert.match(steps({ mutedUntil: after(90) })[0], /^muted \| Muted for 1 hour 30 minutes \|/)
  assert.match(steps({ messageDeleted: false })[0], /^not_deleted \| Message not deleted/)
  assert.deepEqual(steps({ messageDeleted: null }), [])

  const resolution = { outcome: "released", at: after(20), via: "telegram", by: null }
  assert.equal(steps({ mutedUntil: after(1440) }, { resolution })[0], "muted | Muted for 1 day")

  const joined = { source: "member_join", messageDeleted: null }
  assert.deepEqual(steps(joined), ["held | Writing blocked | until someone decides"])
  for (const over of [{ resolution }, { now: after(31 * 1440) }])
    assert.deepEqual(steps(joined, over), ["held | Writing blocked while the card waited"])
  assert.deepEqual(botSteps({ ...report, review: null }, openedAt), [])
})
