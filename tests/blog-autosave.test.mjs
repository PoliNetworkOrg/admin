import assert from "node:assert/strict"
import test from "node:test"

import { createAutosave } from "../src/features/blog/autosave.ts"

/** Everything already on its way gets done; the timers are the test's own. */
const settled = () => new Promise((resolve) => setImmediate(resolve))

/** A post on a server whose answers the test gives one by one. */
function setup(t, { server = { revision: 1, draft: "" }, refusal } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  t.mock.method(console, "error", () => {})
  const calls = []
  let open = 0
  const autosave = createAutosave({
    initial: server.draft,
    revision: server.revision,
    keyOf: (draft) => draft,
    refusal,
    save: (input) => {
      open++
      assert.equal(open, 1, "one save at a time")
      const { promise, resolve, reject } = Promise.withResolvers()
      const end = (how) => (value) => {
        open--
        how(value)
        return settled()
      }
      const store = () => Object.assign(server, { draft: input.draft, revision: server.revision + 1 })
      calls.push({
        ...input,
        accept: () => end(resolve)({ status: "saved", revision: store().revision }),
        answer: (value) => end(resolve)(value),
        lose: ({ saved } = {}) => {
          if (saved) store()
          return end(reject)(new Error("fetch failed"))
        },
      })
      return promise
    },
    reload: async () => ({ ...server }),
  })
  t.after(autosave.start())
  const tick = (ms) => {
    t.mock.timers.tick(ms)
    return settled()
  }
  return { autosave, calls, server, tick, status: () => autosave.getSnapshot().status }
}

void test("a save waits for typing to pause, and what is typed meanwhile goes in the next one", async (t) => {
  const { autosave, calls, tick, status } = setup(t)
  autosave.update("a")
  await tick(1_000)
  autosave.update("ab")
  await tick(1_000)
  assert.equal(calls.length, 0)
  await tick(500)
  assert.deepEqual([calls.length, calls[0].draft, calls[0].revision], [1, "ab", 1])

  autosave.update("abc")
  await tick(10_000)
  assert.equal(calls.length, 1)
  await calls[0].accept()
  assert.equal(status(), "pending")
  await tick(1_500)
  assert.deepEqual([calls[1].draft, calls[1].revision], ["abc", 2])
  await calls[1].accept()
  assert.deepEqual(autosave.getSnapshot(), { status: "saved", problem: null, revision: 3, dirty: false })
})

void test("several requests at once still make one save", async (t) => {
  const { autosave, calls } = setup(t)
  autosave.update("a")
  const first = autosave.flush()
  await settled()
  autosave.update("ab")
  // Both wait for the first save, and wake up together.
  const waiting = [autosave.retry(), autosave.retry(), autosave.flush()]
  await settled()
  await calls[0].accept()
  assert.equal(calls.length, 2)
  await calls[1].accept()
  assert.equal(await first, true)
  await Promise.all(waiting)
  assert.equal(calls.length, 2)
})

void test("a failed save keeps the text and is tried again, later each time", async (t) => {
  const { autosave, calls, tick, status } = setup(t)
  autosave.update("a")
  await tick(1_500)
  await calls[0].lose()
  assert.deepEqual([status(), autosave.getSnapshot().dirty], ["retrying", true])
  assert.deepEqual(autosave.getSnapshot().problem, { status: "failed" })
  autosave.update("ab")
  await tick(2_000)
  assert.equal(calls[1].draft, "ab")
  await calls[1].lose()
  await tick(4_999)
  assert.equal(calls.length, 2)
  await tick(1)
  await calls[2].accept()
  assert.equal(status(), "saved")
})

void test("a post changed elsewhere stops the saves and is never overwritten", async (t) => {
  const { autosave, calls, server, tick, status } = setup(t)
  Object.assign(server, { revision: 2, draft: "someone else's" })
  autosave.update("mine")
  await tick(1_500)
  await calls[0].answer({ status: "stale" })
  assert.equal(status(), "stale")
  autosave.update("mine again")
  await tick(60_000)
  assert.equal(await autosave.flush(), false)
  await autosave.retry()
  assert.equal(await autosave.withSaved(() => assert.fail("nothing runs on a stale post")), null)
  assert.equal(calls.length, 1)
  assert.equal(server.draft, "someone else's")
  assert.equal(autosave.getSnapshot().dirty, true)
})

void test("a save whose answer was lost isn't taken for someone else's change", async (t) => {
  const { autosave, calls, server, tick, status } = setup(t)
  autosave.update("a")
  await tick(1_500)
  await calls[0].lose({ saved: true })
  autosave.update("ab")
  await tick(2_000)
  assert.equal(calls[1].revision, 1)
  await calls[1].answer({ status: "stale" })
  assert.deepEqual([calls[2].draft, calls[2].revision], ["ab", 2])
  await calls[2].accept()
  assert.deepEqual([status(), server.draft], ["saved", "ab"])
})

void test("nor when more is typed while the same text is sent again", async (t) => {
  const { autosave, calls, server, tick, status } = setup(t)
  autosave.update("a")
  await tick(1_500)
  await calls[0].lose({ saved: true })
  await tick(2_000)
  assert.deepEqual([calls[1].draft, calls[1].revision], ["a", 1])
  autosave.update("ab")
  await calls[1].answer({ status: "stale" })
  assert.deepEqual([calls[2].draft, calls[2].revision], ["ab", 2])
  await calls[2].accept()
  assert.deepEqual([status(), server.draft], ["saved", "ab"])
})

void test("a refused text waits for a correction, with its problem shown until then", async (t) => {
  const { autosave, calls, tick, status } = setup(t)
  const invalid = { status: "invalid", issues: [{ field: "bodyIt", problem: "RAW_HTML", line: 1 }] }
  autosave.update("<b>")
  await tick(1_500)
  await calls[0].answer(invalid)
  assert.equal(status(), "rejected")
  await tick(60_000)
  assert.equal(calls.length, 1)
  autosave.update("b")
  assert.deepEqual(autosave.getSnapshot().problem, invalid)
  await tick(1_500)
  await calls[1].accept()
  assert.deepEqual([status(), autosave.getSnapshot().problem], ["saved", null])
})

void test("a text that can't be sent isn't", async (t) => {
  const { autosave, calls, status } = setup(t, { refusal: (draft) => (draft.length > 2 ? "BODY_TOO_LONG" : null) })
  autosave.update("abc")
  assert.equal(await autosave.flush(), false)
  assert.deepEqual([calls.length, status()], [0, "rejected"])
  assert.deepEqual(autosave.getSnapshot().problem, { status: "refused", reason: "BODY_TOO_LONG" })
})

void test("going back to the saved text needs no save", async (t) => {
  const { autosave, calls, tick, status } = setup(t)
  autosave.update("a")
  autosave.update("")
  await tick(5_000)
  assert.deepEqual([calls.length, status()], [0, "saved"])
})

void test("an action runs on the saved post, holds the next saves and gives its revision to them", async (t) => {
  const { autosave, calls, tick } = setup(t)
  autosave.update("a")
  const action = Promise.withResolvers()
  const revisions = []
  const result = autosave.withSaved((revision) => {
    revisions.push(revision)
    return action.promise
  })
  await settled()
  assert.deepEqual([calls.length, revisions.length], [1, 0])
  await calls[0].accept()
  assert.deepEqual(revisions, [2])
  autosave.update("ab")
  await tick(10_000)
  assert.equal(calls.length, 1)
  action.resolve({ status: "saved", revision: 3 })
  assert.deepEqual(await result, { status: "saved", revision: 3 })
  await tick(1_500)
  assert.deepEqual([calls[1].draft, calls[1].revision], ["ab", 3])
  await calls[1].accept()
})

void test("an action that fails is heard by who asked for it, and the saves go on", async (t) => {
  const { autosave, calls, tick } = setup(t)
  await assert.rejects(
    autosave.withSaved(() => Promise.reject(new Error("fetch failed"))),
    /fetch failed/
  )
  autosave.update("a")
  await tick(1_500)
  assert.equal(calls.length, 1)
  await calls[0].accept()
})

void test("a text typed during an action shows as not saved yet, and the action has a limit", async (t) => {
  const { autosave, status } = setup(t)
  const action = Promise.withResolvers()
  let signal
  const result = autosave.withSaved((_revision, given) => {
    signal = given
    return action.promise
  })
  await settled()
  assert.ok(signal instanceof AbortSignal)
  autosave.update("a")
  assert.deepEqual([status(), autosave.getSnapshot().dirty], ["pending", true])
  autosave.update("")
  assert.deepEqual([status(), autosave.getSnapshot().dirty], ["saved", false])
  action.resolve({ status: "saved", revision: 2 })
  await result
  assert.equal(status(), "saved")
})
