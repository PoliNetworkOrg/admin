import { Mail, RefreshCw, ShieldPlus, UsersRound, X } from "lucide-react"

import { buttonMotion, Sensitive } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import type { BulkAction } from "./people-bulk"

const ACTIONS = [
  { action: "invite", label: "Send invites", icon: Mail },
  { action: "resend", label: "Resend invites", icon: RefreshCw },
  { action: "revoke", label: "Revoke invites", icon: X },
  { action: "admin", label: "Make admin", icon: ShieldPlus },
  { action: "team", label: "Add to team", icon: UsersRound },
] as const satisfies readonly { action: BulkAction; label: string; icon: unknown }[]

/**
 * Above a People table while rows are selected: how many, "Select all n matching" the current search and filters,
 * and the actions that apply to some of them, each with how many ("Send invites (112)"). Each action opens its dialog,
 * which checks with the backend before anything happens.
 */
export function SelectionBar({
  selected,
  matching,
  counts,
  actions = ACTIONS.map((entry) => entry.action),
  onSelectAll,
  onClear,
  onAction,
}: {
  selected: number
  /** The rows the current search and filters show, on every page. */
  matching: number
  counts: Record<BulkAction, number>
  /** The actions this page offers. */
  actions?: readonly BulkAction[]
  onSelectAll: () => void
  onClear: () => void
  onAction: (action: BulkAction) => void
}) {
  if (!selected) return null
  const offered = ACTIONS.filter((entry) => actions.includes(entry.action) && counts[entry.action] > 0)
  return (
    <section
      aria-label="Selection"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-accent-soft) px-3.5 py-2.5"
    >
      <p role="status" className="text-[14px] font-medium text-(--pn-fg)">
        <Sensitive>{selected}</Sensitive> selected
      </p>
      {selected < matching ? (
        <Button size="sm" variant="ghost" className={buttonMotion} onClick={onSelectAll}>
          Select all <Sensitive>{matching}</Sensitive> matching
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" className={buttonMotion} onClick={onClear}>
        Clear selection
      </Button>
      <div className={cn("flex flex-wrap items-center gap-2 shell:ml-auto", !offered.length && "hidden")}>
        {offered.map(({ action, label, icon: Icon }) => (
          <Button
            key={action}
            size="sm"
            variant="outline"
            className={cn(buttonMotion, action === "revoke" && "text-(--pn-danger-fg)")}
            onClick={() => onAction(action)}
          >
            <Icon data-icon="inline-start" />
            {label} (<Sensitive>{counts[action]}</Sensitive>)
          </Button>
        ))}
      </div>
      {offered.length ? null : (
        <p className="text-[13px] text-(--pn-fg-muted)">None of these actions applies to the selected rows.</p>
      )}
    </section>
  )
}
