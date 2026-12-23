import { type LiveTopic, PING_MS, readLiveMessage } from "./live.types.ts"

/** The parts of a browser's `WebSocket` used here. */
export type LiveSocket = Pick<WebSocket, "onmessage" | "onclose" | "close">

/** Two pings missed: the connection is lost, even if nobody closed it. */
const SILENCE_MS = 2 * PING_MS + 10_000
const RETRY_MIN_MS = 1000
const RETRY_MAX_MS = 60_000
/** A connection that lasted this long worked: the next failure starts from a short wait again. */
const STEADY_MS = 10_000

type LiveConnectionOptions = {
  open: () => LiveSocket
  /** Connected, for the first time or again: what changed meanwhile was not told. */
  onReady: () => void
  onChanged: (topic: LiveTopic) => void
  onLost: () => void
}

/**
 * Keeps one WebSocket open while it is wanted. The server closes it every few minutes, when the access token expires, so
 * losing it is normal: it connects again after about a second, and waits longer each time it fails.
 */
export function liveConnection({ open, onReady, onChanged, onLost }: LiveConnectionOptions) {
  let wanted = false
  let socket: LiveSocket | null = null
  let readyAt: number | null = null
  let failures = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let silence: ReturnType<typeof setTimeout> | undefined

  function connect() {
    clearTimeout(retry)
    const current = open()
    socket = current
    heard()
    current.onmessage = (event: MessageEvent<string>) => {
      heard()
      const message = readLiveMessage(event.data)
      if (message?.type === "ready") {
        readyAt = Date.now()
        onReady()
      } else if (message?.type === "changed") onChanged(message.topic)
    }
    current.onclose = lost
  }

  function heard() {
    clearTimeout(silence)
    silence = setTimeout(lost, SILENCE_MS)
  }

  /** Lets go of the socket without waiting for it to close, which takes long when the network is gone. */
  function drop() {
    clearTimeout(retry)
    clearTimeout(silence)
    if (!socket) return
    socket.onmessage = null
    socket.onclose = null
    socket.close()
    socket = null
    if (readyAt !== null) onLost()
  }

  function lost() {
    drop()
    failures = readyAt !== null && Date.now() - readyAt >= STEADY_MS ? 0 : failures + 1
    readyAt = null
    // Spread out, so every dashboard doesn't come back at the same instant after a deploy.
    const wait = Math.min(RETRY_MIN_MS * 2 ** Math.max(0, failures - 1), RETRY_MAX_MS)
    retry = setTimeout(connect, wait * (0.5 + Math.random() / 2))
  }

  return {
    /** Connects, or disconnects: a hidden tab needs no updates. */
    want(next: boolean) {
      if (next === wanted) return
      wanted = next
      if (wanted) {
        failures = 0
        connect()
      } else {
        drop()
        readyAt = null
      }
    },
  }
}
