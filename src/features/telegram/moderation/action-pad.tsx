import { Ban, Check, DoorOpen, LockOpen, type LucideIcon, ShieldOff, Siren, Trash2 } from "lucide-react"

import { buttonMotion, Spinner } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import type { ItemAction } from "./moderation.contract"

const COLOR = {
  green: "bg-(--pn-pad-green-bg) hover:bg-(--pn-pad-green-bg) [--pad-icon:var(--pn-pad-green-fg)]",
  gray: "bg-(--pn-pad-gray-bg) hover:bg-(--pn-pad-gray-bg) [--pad-icon:var(--pn-pad-gray-fg)]",
  yellow: "bg-(--pn-pad-yellow-bg) hover:bg-(--pn-pad-yellow-bg) [--pad-icon:var(--pn-pad-yellow-fg)]",
  orange: "bg-(--pn-pad-orange-bg) hover:bg-(--pn-pad-orange-bg) [--pad-icon:var(--pn-pad-orange-fg)]",
  red: "bg-(--pn-pad-red-bg) hover:bg-(--pn-pad-red-bg) [--pad-icon:var(--pn-pad-red-fg)]",
}

/** One color per strength, from leaving the person alone to banning them everywhere. */
const TILE = {
  ignore: { label: "Ignore", icon: Check, color: "green" },
  release: { label: "Release", icon: LockOpen, color: "green" },
  delete: { label: "Delete", icon: Trash2, color: "gray" },
  interrupt: { label: "End grant", icon: ShieldOff, color: "yellow" },
  kick: { label: "Kick", icon: DoorOpen, color: "yellow" },
  ban: { label: "Ban", icon: Ban, color: "orange" },
  ban_all: { label: "Ban all", icon: Siren, color: "red" },
  confirm: { label: "Ban all", icon: Siren, color: "red" },
} satisfies Record<ItemAction, { label: string; icon: LucideIcon; color: keyof typeof COLOR }>

type ActionPadProps = {
  actions: readonly ItemAction[]
  running: ItemAction | null
  onAction: (action: ItemAction, trigger: HTMLElement) => void
  className?: string
}

/** A card's buttons as large tiles, two per row; an odd last one takes the whole row. */
export function ActionPad({ actions, running, onAction, className }: ActionPadProps) {
  return (
    <div className={cn("grid auto-rows-[68px] grid-cols-2 content-start gap-2", className)}>
      {actions.map((action) => {
        const { label, icon: Icon, color } = TILE[action]
        return (
          <Button
            key={action}
            variant="outline"
            disabled={running !== null}
            aria-busy={running === action || undefined}
            onClick={(event) => onAction(action, event.currentTarget)}
            className={cn(
              buttonMotion,
              "h-full flex-col gap-1 border-transparent px-2 text-xs font-medium text-(--pn-fg) shadow-none last:odd:col-span-2",
              COLOR[color],
              // The fill says which action it is, so it stays on hover: only the border changes.
              "hover:border-(--pn-hover-line) hover:text-(--pn-fg)"
            )}
          >
            <span aria-hidden className="grid size-7 place-items-center text-(--pad-icon)">
              {running === action ? <Spinner className="size-6" /> : <Icon className="size-7" strokeWidth={1.75} />}
            </span>
            {label}
          </Button>
        )
      })}
    </div>
  )
}
