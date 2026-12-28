import type { ReactNode } from "react"

import { Hint } from "@/components/primitives"

/** A table cell's value, with what belongs to it below in muted text; each opens whole on hover when cut. */
export function TwoLines({ first, second }: { first: ReactNode; second?: ReactNode }) {
  return (
    <span className="flex max-w-full min-w-0 flex-col max-shell:flex-row max-shell:flex-wrap max-shell:items-baseline max-shell:gap-x-2">
      <Hint overflowOnly label={first}>
        <span className="truncate">{first}</span>
      </Hint>
      {second && (
        <Hint overflowOnly label={second}>
          <span className="truncate text-xs text-(--pn-fg-muted)">{second}</span>
        </Hint>
      )}
    </span>
  )
}
