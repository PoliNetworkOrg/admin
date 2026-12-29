import { useDeferredValue, useEffect, useState } from "react"

/** Reading a longer text again takes long enough to be felt between two keys. */
const LONG_TEXT = 10_000
const PAUSE_MS = 500

/**
 * The text a preview draws: the current one, or for a long text the one at the last pause, so that typing stays quick.
 * Nothing while it isn't `shown`.
 */
export function usePreviewSource(text: string, shown: boolean) {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), text.length > LONG_TEXT ? PAUSE_MS : 0)
    return () => clearTimeout(timer)
  }, [text])
  return useDeferredValue(shown ? settled : "")
}
