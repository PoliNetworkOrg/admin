import { DASHBOARD_NAMESPACE, type DashboardSocket, WS_PATH } from "@polinetwork/backend"
import * as parser from "@socket.io/devalue-parser"
import { io } from "socket.io-client"

import { env } from "@/env"
import { resolveAppOrigin } from "@/server/auth-config"
import { readRequestSession } from "@/server/auth.server"
import { acceptUpgrade, type BrowserSocket, isUpgrade } from "@/server/websocket-upgrades"

import { type LiveMessage, PING_MS } from "./live.types"

/** "Try again later": the browser connects again by itself, whatever the code. */
const CLOSED = 1013

const browsers = new Set<BrowserSocket>()

// A deploy: open WebSockets would keep the old server running until it is killed.
if (import.meta.env.PROD)
  process.once("SIGTERM", () => {
    for (const browser of browsers) browser.close(CLOSED)
  })

/** How long the backend may take to accept the connection. */
const CONNECT_TIMEOUT_MS = 10_000

/**
 * `GET /api/live`: the browser's WebSocket, on which the server only says what changed (`LiveMessage`). The backend is
 * not reachable from outside, so each browser's connection gets one to the backend, as its user.
 */
export async function openLive(request: Request) {
  if (!isUpgrade(request)) return refused(426)
  // The browser sends the session cookie from any page that opens a WebSocket here, and an upgrade is a GET, which the
  // CSRF check lets through: the page's origin is checked here.
  if (request.headers.get("origin") !== resolveAppOrigin(process.env, process.env.NODE_ENV)) return refused(403)
  const session = await readRequestSession()
  if (!session) return refused(401)
  let leave = () => {}
  return acceptUpgrade({
    open: (browser) => {
      browsers.add(browser)
      const stop = relay(browser, session.accessToken)
      leave = () => {
        browsers.delete(browser)
        stop()
      }
    },
    close: () => leave(),
  })
}

function refused(status: number) {
  return new Response(null, { status, headers: { "cache-control": "no-store" } })
}

/**
 * Tells the browser what the backend says has changed, until either side closes. The backend closes when the access
 * token expires, a few minutes at most: closing the browser's side too makes it connect again, which reads the session
 * and refreshes the token. Returns what to run when the browser leaves.
 */
function relay(browser: BrowserSocket, accessToken: string | null) {
  const tell = (message: LiveMessage) => browser.send(JSON.stringify(message))
  let ping: NodeJS.Timeout | undefined
  // Without pings until then, a backend that never answers looks lost to the browser, which tries again.
  function ready() {
    tell({ type: "ready" })
    ping = setInterval(() => tell({ type: "ping" }), PING_MS)
  }
  // Agent mode with sample data: there is no backend to hear from.
  if (!accessToken) {
    ready()
    return () => clearInterval(ping)
  }
  const backend: DashboardSocket = io(`${env.BACKEND_URL}${DASHBOARD_NAMESPACE}`, {
    path: WS_PATH,
    parser,
    transports: ["websocket"],
    auth: { token: accessToken },
    // One connection each, or two users would share the first one's; the browser is the one that tries again.
    forceNew: true,
    reconnection: false,
    timeout: CONNECT_TIMEOUT_MS,
  })
  backend.on("connect", ready)
  backend.on("changed", (topic) => tell({ type: "changed", topic }))
  backend.on("connect_error", (error) => {
    console.error(error)
    browser.close(CLOSED)
  })
  backend.on("disconnect", () => browser.close(CLOSED))
  return () => {
    clearInterval(ping)
    backend.disconnect()
  }
}
