import { cn } from "@/lib/utils"

import { CONFIDENCE } from "./suggestion-format"
import type { SuggestionConfidence } from "./types"

/** How sure the suggestion is, from a filled dot to a faint one, always with its word. */
const CONFIDENCE_DOT = {
  exact: "bg-(--pn-success-solid)",
  high: "bg-(--pn-accent)",
  medium: "bg-(--pn-warning-solid)",
  low: "border border-(--pn-fg-subtle)",
} satisfies Record<SuggestionConfidence, string>

export function ConfidenceMark({ confidence }: { confidence: SuggestionConfidence }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", CONFIDENCE_DOT[confidence])} />
      {CONFIDENCE[confidence]}
      <span className="sr-only">confidence</span>
    </span>
  )
}
