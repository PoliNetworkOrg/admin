import { Ban, Check, DoorOpen, Gavel, LockOpen, type LucideIcon, ShieldOff, Trash2 } from "lucide-react"

import { LoadingButton } from "@/components/primitives"
import { cn } from "@/lib/utils"

import type { ItemAction } from "./moderation.types"

/** Outlines, with the color on the border, the icon and the label. Only Ban all is filled. */
const COLOR = {
  green:
    "border-(--pn-act-green)/50 text-(--pn-act-green) hover:border-(--pn-act-green) hover:bg-(--pn-act-green)/8 hover:text-(--pn-act-green)",
  blue: "border-(--pn-act-blue)/50 text-(--pn-act-blue) hover:border-(--pn-act-blue) hover:bg-(--pn-act-blue)/8 hover:text-(--pn-act-blue)",
  yellow:
    "border-(--pn-act-yellow)/50 text-(--pn-act-yellow) hover:border-(--pn-act-yellow) hover:bg-(--pn-act-yellow)/8 hover:text-(--pn-act-yellow)",
  orange:
    "border-(--pn-act-orange)/50 text-(--pn-act-orange) hover:border-(--pn-act-orange) hover:bg-(--pn-act-orange)/8 hover:text-(--pn-act-orange)",
  red: "border-transparent bg-(--pn-ban-all-bg) bg-clip-border text-(--pn-ban-all-fg) hover:border-transparent hover:bg-(--pn-ban-all-bg-hover) hover:text-(--pn-ban-all-fg)",
}

/** The same colors on the icon of the button's confirmation; Ban all's dialog is red already, with a white icon. */
export const ICON_COLOR = {
  green: "border-(--pn-act-green)/30 bg-(--pn-act-green)/10 text-(--pn-act-green)",
  blue: "border-(--pn-act-blue)/30 bg-(--pn-act-blue)/10 text-(--pn-act-blue)",
  yellow: "border-(--pn-act-yellow)/30 bg-(--pn-act-yellow)/10 text-(--pn-act-yellow)",
  orange: "border-(--pn-act-orange)/30 bg-(--pn-act-orange)/10 text-(--pn-act-orange)",
  red: undefined,
} satisfies Record<keyof typeof COLOR, string | undefined>

/** One color per strength, from leaving the person alone to banning them everywhere. */
export const BUTTON = {
  ignore: { label: "Ignore", icon: Check, color: "green" },
  release: { label: "Release", icon: LockOpen, color: "green" },
  delete: { label: "Delete", icon: Trash2, color: "blue" },
  interrupt: { label: "End grant", icon: ShieldOff, color: "yellow" },
  kick: { label: "Kick", icon: DoorOpen, color: "yellow" },
  ban: { label: "Ban", icon: Ban, color: "orange" },
  ban_all: { label: "Ban all", icon: Gavel, color: "red" },
  confirm: { label: "Ban all", icon: Gavel, color: "red" },
} satisfies Record<ItemAction, { label: string; icon: LucideIcon; color: keyof typeof COLOR }>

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
        const { label, icon, color } = BUTTON[action]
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
              COLOR[color]
            )}
          >
            {label}
          </LoadingButton>
        )
      })}
    </div>
  )
}
