import { useMatch, useRouter } from "@tanstack/react-router"
import { createContext, type ReactNode, use, useEffect, useEffectEvent, useMemo, useRef, useState } from "react"

import { liveConnection } from "./live-connection"
import { type LiveReason, liveReload, reloadPage } from "./live-reload"
import { LIVE_PATH, type LiveTopic } from "./live.types"

/** A tab hidden for less than this stays connected: switching tabs back and forth doesn't reconnect every time. */
const HIDDEN_GRACE_MS = 30_000

type Listener = { topics: readonly LiveTopic[]; ask: (reason: LiveReason) => void }

type Live = { connected: boolean; listen: (listener: Listener) => () => void }

const LiveContext = createContext<Live>({ connected: false, listen: () => () => {} })

type LiveProviderProps = {
  /** Whether the user may hear about changes: the backend refuses anyone without `admin:access`. */
  enabled: boolean
  children: ReactNode
}

/** Keeps the dashboard's WebSocket open while the tab is visible, and tells the components below what changed. */
export function LiveProvider({ enabled, children }: LiveProviderProps) {
  const [connected, setConnected] = useState(false)
  const [listeners] = useState(() => new Set<Listener>())

  useEffect(() => {
    if (!enabled) return
    const connection = liveConnection({
      open: () => new WebSocket(`${window.location.origin.replace(/^http/, "ws")}${LIVE_PATH}`),
      onReady: () => {
        setConnected(true)
        for (const { ask } of listeners) ask("ready")
      },
      onChanged: (topic) => {
        for (const { topics, ask } of listeners) if (topics.includes(topic)) ask("changed")
      },
      onLost: () => setConnected(false),
    })
    let hiding: number | undefined
    function follow() {
      window.clearTimeout(hiding)
      if (document.visibilityState === "visible") connection.want(true)
      else hiding = window.setTimeout(() => connection.want(false), HIDDEN_GRACE_MS)
    }
    follow()
    document.addEventListener("visibilitychange", follow)
    return () => {
      document.removeEventListener("visibilitychange", follow)
      window.clearTimeout(hiding)
      connection.want(false)
    }
  }, [enabled, listeners])

  const live = useMemo(
    (): Live => ({
      connected,
      listen: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }),
    [connected, listeners]
  )
  return <LiveContext value={live}>{children}</LiveContext>
}

/** Whether changes arrive by themselves now. */
export function useLiveConnected() {
  return use(LiveContext).connected
}

/**
 * Runs `reload` when one of `topics` changes, and whenever updates start again, since what changed meanwhile was not
 * told. On hold, it waits. Pass `topics` from a constant: a new array starts over.
 */
export function useLiveTopics(
  topics: readonly LiveTopic[],
  reload: (reason: LiveReason) => Promise<void>,
  hold = false
) {
  const { listen } = use(LiveContext)
  const run = useEffectEvent(reload)
  const reloads = useRef<ReturnType<typeof liveReload> | null>(null)

  useEffect(() => {
    const current = liveReload((reason) => run(reason))
    reloads.current = current
    const leave = listen({ topics, ask: (reason) => current.ask(reason) })
    return () => {
      leave()
      current.stop()
    }
  }, [listen, topics])

  useEffect(() => reloads.current?.hold(hold), [hold, listen, topics])
}

/**
 * Loads this page's data again when one of `topics` changes. Hold it while a dialog is open or an action runs, so the
 * page doesn't change under the user: it catches up right after.
 */
export function useLiveReload(topics: readonly LiveTopic[], hold = false) {
  const router = useRouter()
  const routeId = useMatch({ strict: false, select: (match) => match.routeId })
  useLiveTopics(topics, (reason) => reloadPage(router, routeId, reason), hold)
}
