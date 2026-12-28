import assert from "node:assert/strict"
import test from "node:test"
import { setImmediate as settled } from "node:timers/promises"

import { liveConnection } from "../src/features/live/live-connection.ts"
import { liveReload, RELOAD_GAP_MS, reloadPage } from "../src/features/live/live-reload.ts"
import { LIVE_PATH, PING_MS, readLiveMessage } from "../src/features/live/live.types.ts"
import { acceptUpgrade, onlyLiveUpgrades } from "../src/server/websocket-upgrades.ts"
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "./client-router.mjs"

function silenceConsole(t) {
  return t.mock.method(console, "error", () => {})
}

/** A connection over fake sockets and a fake clock, with what it reported. */
function connection(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 })
  // The longest of each random wait.
  t.mock.method(Math, "random", () => 1)
  const sockets = []
  const events = []
  const live = liveConnection({
    open: () => {
      const socket = { onmessage: null, onclose: null, closed: false, close: () => (socket.closed = true) }
      sockets.push(socket)
      return socket
    },
    onReady: () => events.push("ready"),
    onChanged: (topic) => events.push(topic),
    onLost: () => events.push("lost"),
  })
  const say = (message) => sockets.at(-1).onmessage({ data: JSON.stringify(message) })
  return { live, sockets, events, say, tick: (ms) => t.mock.timers.tick(ms) }
}

test("a message is read only when this version knows it", (t) => {
  silenceConsole(t)
  assert.deepEqual(readLiveMessage('{"type":"changed","topic":"tg.moderation"}'), {
    type: "changed",
    topic: "tg.moderation",
  })
  assert.equal(readLiveMessage('{"type":"changed","topic":"tg.newer"}'), null)
  assert.equal(readLiveMessage('{"type":"newer"}'), null)
  assert.equal(readLiveMessage("<html>"), null)
})

test("the connection tells when it is ready and what changed", (t) => {
  const { live, sockets, events, say } = connection(t)
  assert.equal(sockets.length, 0)
  live.want(true)
  live.want(true)
  assert.equal(sockets.length, 1)
  say({ type: "ready" })
  say({ type: "ping" })
  say({ type: "changed", topic: "web.reports" })
  say({ type: "changed", topic: "tg.newer" })
  assert.deepEqual(events, ["ready", "web.reports"])
})

test("a connection the server closes comes back after a second, and each failure waits longer", (t) => {
  const { live, sockets, events, say, tick } = connection(t)
  live.want(true)
  say({ type: "ready" })
  tick(15_000)
  sockets[0].onclose()
  assert.deepEqual(events, ["ready", "lost"])
  tick(999)
  assert.equal(sockets.length, 1)
  tick(1)
  assert.equal(sockets.length, 2)
  // Refused before it was ever ready: 1 s, 2 s, 4 s… up to a minute.
  for (const wait of [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000]) {
    const before = sockets.length
    sockets.at(-1).onclose()
    tick(wait - 1)
    assert.equal(sockets.length, before)
    tick(1)
    assert.equal(sockets.length, before + 1)
  }
  assert.deepEqual(events, ["ready", "lost"])
})

test("a server that accepts and closes at once is not asked every second", (t) => {
  const { live, sockets, say, tick } = connection(t)
  live.want(true)
  for (const wait of [1000, 2000, 4000]) {
    const before = sockets.length
    say({ type: "ready" })
    sockets.at(-1).onclose()
    tick(wait - 1)
    assert.equal(sockets.length, before)
    tick(1)
    assert.equal(sockets.length, before + 1)
  }
})

test("a connection without pings is lost, and an old socket says nothing more", (t) => {
  const { live, sockets, events, say, tick } = connection(t)
  live.want(true)
  say({ type: "ready" })
  tick(PING_MS)
  say({ type: "ping" })
  tick(2 * PING_MS)
  assert.equal(sockets[0].closed, false)
  tick(10_000)
  assert.equal(sockets[0].closed, true)
  assert.equal(sockets[0].onmessage, null)
  assert.deepEqual(events, ["ready", "lost"])
  tick(1000)
  assert.equal(sockets.length, 2)
})

test("nothing connects while no update is wanted", (t) => {
  const { live, sockets, events, say, tick } = connection(t)
  live.want(true)
  say({ type: "ready" })
  live.want(false)
  assert.equal(sockets[0].closed, true)
  assert.deepEqual(events, ["ready", "lost"])
  tick(600_000)
  assert.equal(sockets.length, 1)
  live.want(true)
  assert.equal(sockets.length, 2)
  // Hidden while it waits to try again.
  sockets[1].onclose()
  live.want(false)
  tick(600_000)
  assert.equal(sockets.length, 2)
})

/** A scheduler whose reloads finish when the test says. */
function reloads(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 })
  const started = []
  const reload = liveReload((reason) => new Promise((resolve, reject) => started.push({ reason, resolve, reject })))
  const tick = async (ms) => {
    t.mock.timers.tick(ms)
    await settled()
  }
  const finish = async () => {
    started.at(-1).resolve()
    await settled()
  }
  return { reload, started, tick, finish }
}

test("the first change reloads at once, a burst only once more", async (t) => {
  const { reload, started, tick, finish } = reloads(t)
  reload.ask("changed")
  assert.equal(started.length, 1)
  for (let i = 0; i < 50; i++) reload.ask("changed")
  assert.equal(started.length, 1)
  await finish()
  await tick(RELOAD_GAP_MS - 1)
  assert.equal(started.length, 1)
  await tick(1)
  assert.equal(started.length, 2)
  await finish()
  await tick(60_000)
  assert.equal(started.length, 2)
})

test("a change on hold reloads right after, and a failed reload doesn't stop the next", async (t) => {
  const logged = silenceConsole(t)
  const { reload, started, tick } = reloads(t)
  reload.hold(true)
  reload.ask("changed")
  await tick(60_000)
  assert.equal(started.length, 0)
  reload.hold(false)
  assert.equal(started.length, 1)
  started[0].reject(new Error("offline"))
  await settled()
  assert.equal(logged.mock.callCount(), 1)
  await tick(RELOAD_GAP_MS)
  assert.equal(started.length, 1)
  reload.ask("changed")
  assert.equal(started.length, 2)
})

test("a change is not forgotten when updates start again, and nothing runs once stopped", async (t) => {
  const { reload, started, tick, finish } = reloads(t)
  reload.hold(true)
  reload.ask("changed")
  reload.ask("ready")
  reload.hold(false)
  assert.deepEqual(
    started.map(({ reason }) => reason),
    ["changed"]
  )
  reload.ask("changed")
  reload.stop()
  await finish()
  await tick(60_000)
  assert.equal(started.length, 1)
})

test("a page reloads alone, and what is still fresh waits", async () => {
  const loads = { shell: 0, open: 0, overview: 0 }
  const root = createRootRoute()
  const shell = createRoute({
    getParentRoute: () => root,
    path: "/dashboard",
    loader: () => ++loads.shell,
    staleTime: 60_000,
  })
  const open = createRoute({ getParentRoute: () => shell, path: "/open", loader: () => ++loads.open })
  const overview = createRoute({
    getParentRoute: () => shell,
    path: "/overview",
    loader: () => ++loads.overview,
    staleTime: 60_000,
  })
  const router = createRouter({
    routeTree: root.addChildren([shell.addChildren([open, overview])]),
    history: createMemoryHistory({ initialEntries: ["/dashboard/open"] }),
    isServer: false,
  })
  await router.load()
  assert.deepEqual(loads, { shell: 1, open: 1, overview: 0 })
  await reloadPage(router, open.id, "changed")
  await reloadPage(router, open.id, "ready")
  assert.deepEqual(loads, { shell: 1, open: 3, overview: 0 })
  await router.navigate({ to: "/dashboard/overview" })
  await reloadPage(router, overview.id, "ready")
  assert.deepEqual(loads, { shell: 1, open: 3, overview: 1 })
  await reloadPage(router, overview.id, "changed")
  assert.deepEqual(loads, { shell: 1, open: 3, overview: 2 })
})

test("only the live updates' path accepts a WebSocket", async () => {
  const seen = []
  const accepted = { open: () => {}, close: () => {} }
  const fetch = onlyLiveUpgrades((request) => {
    seen.push(new URL(request.url).pathname)
    if (request.headers.get("cookie") === "signed-in") return acceptUpgrade(accepted)
    return new Response(null, { status: 401 })
  })
  const ask = (path, headers) => fetch(new Request(`https://admin.example.org${path}`, { headers }))
  /** The status an upgrade is refused with, if it is. */
  const refusal = async (response) => (await response).crossws.upgrade?.().status

  const upgrade = { upgrade: "websocket" }
  assert.equal((await ask(LIVE_PATH, { ...upgrade, cookie: "signed-in" })).crossws, accepted)
  assert.equal(await refusal(ask(LIVE_PATH, upgrade)), 401)
  assert.equal(await refusal(ask("/dashboard", { upgrade: "WebSocket", cookie: "signed-in" })), 404)
  assert.equal(await refusal(ask(`${LIVE_PATH}/other`, { ...upgrade, cookie: "signed-in" })), 404)
  assert.deepEqual(seen, [LIVE_PATH, LIVE_PATH])

  // Every other request goes through untouched.
  assert.equal("crossws" in (await ask("/dashboard", {})), false)
  assert.deepEqual(seen, [LIVE_PATH, LIVE_PATH, "/dashboard"])
})
