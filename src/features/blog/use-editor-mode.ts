import { useSyncExternalStore } from "react"

/** "live" formats the text while it is written, "source" shows its Markdown. */
export type EditorMode = "live" | "source"

const STORAGE_KEY = "polinetwork-blog-editor-mode"

let current: EditorMode | null = null
const listeners = new Set<() => void>()

function read(): EditorMode {
  if (current) return current
  current = "live"
  try {
    if (window.localStorage.getItem(STORAGE_KEY) === "source") current = "source"
  } catch (error) {
    console.error(error)
  }
  return current
}

function change(mode: EditorMode) {
  current = mode
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch (error) {
    console.error(error)
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** How this browser shows a post's text while it is written: one choice for both languages and every post. */
export function useEditorMode() {
  return [useSyncExternalStore(subscribe, read, () => "live" as const), change] as const
}
