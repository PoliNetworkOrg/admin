import { Ban, DoorOpen, Gavel, LockOpen, type LucideIcon, ShieldOff, Trash2, X } from "lucide-react"

import { LoadingButton } from "@/components/primitives"
import { cn } from "@/lib/utils"

import type { ItemAction } from "./moderation.contract"

const TONE = {
  neutral: "",
  free: "border-(--pn-success-fg)/45 text-(--pn-success-fg)",
  ban: "border-(--pn-danger-fg)/40 text-(--pn-danger-fg)",
  // The one filled button of a card, always the last: the strongest thing a moderator can do.
  banAll:
    "border-transparent bg-(--pn-ban-all-bg) text-(--pn-ban-all-fg) hover:border-transparent hover:bg-(--pn-ban-all-bg-hover) hover:text-(--pn-ban-all-fg)",
}

const BUTTON = {
  ignore: { label: "Ignore", icon: X, tone: "neutral" },
  release: { label: "Release", icon: LockOpen, tone: "free" },
  delete: { label: "Delete", icon: Trash2, tone: "neutral" },
  interrupt: { label: "End grant", icon: ShieldOff, tone: "neutral" },
  kick: { label: "Kick", icon: DoorOpen, tone: "neutral" },
  ban: { label: "Ban", icon: Ban, tone: "ban" },
  ban_all: { label: "Ban all", icon: Gavel, tone: "banAll" },
  confirm: { label: "Ban all", icon: Gavel, tone: "banAll" },
} satisfies Record<ItemAction, { label: string; icon: LucideIcon; tone: keyof typeof TONE }>

type ItemActionsProps = {
  actions: readonly ItemAction[]
  running: ItemAction | null
  onAction: (action: ItemAction, trigger: HTMLElement) => void
  className?: string
}

/** A card's buttons, from the mildest to the strongest: a row, or two columns in a narrow card. */
export function ItemActions({ actions, running, onAction, className }: ItemActionsProps) {
  return (
    <div className={cn("grid grid-cols-2 gap-2 @min-[500px]:flex @min-[500px]:justify-end", className)}>
      {actions.map((action) => {
        const { label, icon, tone } = BUTTON[action]
        return (
          <LoadingButton
            key={action}
            variant="outline"
            icon={icon}
            pending={running === action}
            disabled={running !== null}
            onClick={(event) => onAction(action, event.currentTarget)}
            className={cn(
              "h-11 px-3.5 text-[14px] has-data-[icon=inline-start]:pl-3 last:odd:col-span-2 @min-[500px]:h-10",
              TONE[tone]
            )}
          >
            {label}
          </LoadingButton>
        )
      })}
    </div>
  )
}
