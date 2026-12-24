import { LIVE_PATH } from "../features/live/live.types.ts"

/** The browser's side of an accepted WebSocket. */
export type BrowserSocket = { send(text: string): void; close(code: number): void }

type SocketHooks = { open(browser: BrowserSocket): void; close(): void }

/** Whether the request asks for a WebSocket. */
export function isUpgrade(request: Request) {
  return request.headers.get("upgrade")?.toLowerCase() === "websocket"
}

/** Accepts the WebSocket: Nitro reads `crossws` from the response to an upgrade. A plain request reads the 426. */
export function acceptUpgrade(crossws: SocketHooks) {
  return Object.assign(new Response(null, { status: 426 }), { crossws })
}

/** Nitro accepts an upgrade whose response has no `crossws`: refusing takes a hook that answers it. */
function refuseUpgrade(status: number) {
  const response = new Response(null, { status, headers: { "cache-control": "no-store" } })
  return Object.assign(new Response(null, { status }), { crossws: { upgrade: () => response } })
}

/**
 * With WebSockets on, Nitro would accept one on every path, signed in or not. This refuses all but the live updates',
 * and that one too unless its route accepts it.
 */
export function onlyLiveUpgrades(fetch: (request: Request) => Response | Promise<Response>) {
  return async (request: Request) => {
    if (!isUpgrade(request)) return fetch(request)
    if (new URL(request.url).pathname !== LIVE_PATH) return refuseUpgrade(404)
    const response = await fetch(request)
    return "crossws" in response ? response : refuseUpgrade(response.status)
  }
}
