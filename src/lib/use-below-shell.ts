import { useSyncExternalStore } from "react"

/** `max-shell:` (styles.css, `--breakpoint-shell`), for what CSS alone can't switch. */
const BELOW_SHELL = "(width < 47.5rem)"

function subscribe(onChange: () => void) {
  const query = window.matchMedia(BELOW_SHELL)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** Whether the viewport is narrower than the `shell` breakpoint, where dialogs are bottom sheets. False on the server. */
export function useBelowShell() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(BELOW_SHELL).matches,
    () => false
  )
}
