import type { ReactNode } from "react"

import { Sensitive } from "@/components/primitives"

/**
 * `text` with each of `values` (names, emails, titles a sentence was built from) through `Sensitive`, the rest
 * readable. The longest value wins where two overlap.
 */
export function HiddenValues({ text, values }: { text: string; values: readonly (string | null | undefined)[] }) {
  const found = [...new Set(values.filter((value): value is string => Boolean(value)))].sort(
    (a, b) => b.length - a.length
  )
  const parts: ReactNode[] = []
  let rest = text
  while (rest !== "") {
    let at = -1
    let match = ""
    for (const value of found) {
      const index = rest.indexOf(value)
      if (index >= 0 && (at < 0 || index < at)) {
        at = index
        match = value
      }
    }
    if (at < 0) {
      parts.push(rest)
      break
    }
    if (at > 0) parts.push(rest.slice(0, at))
    parts.push(<Sensitive key={parts.length}>{match}</Sensitive>)
    rest = rest.slice(at + match.length)
  }
  return parts
}
