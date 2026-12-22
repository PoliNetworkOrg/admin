import { LoadingButton } from "@/components/primitives"
import { cn } from "@/lib/utils"

import { actionCopy, orderedActions } from "./moderation-copy"
import type { ItemAction, ModerationItem } from "./moderation.contract"

/** What keeps the person out for good: danger text. Who is kicked can join again. */
const BANS: readonly ItemAction[] = ["ban", "ban_all", "confirm"]

type ItemActionsProps = {
  item: ModerationItem
  running: ItemAction | null
  onAction: (action: ItemAction, trigger: HTMLElement) => void
}

/** A card's buttons, from the mildest to the strongest: a row, or two columns in a narrow card. */
export function ItemActions({ item, running, onAction }: ItemActionsProps) {
  return (
    <div className="grid grid-cols-2 gap-2 @min-[480px]:flex @min-[640px]:ml-auto">
      {orderedActions(item).map((action) => (
        <LoadingButton
          key={action}
          variant="outline"
          tone={BANS.includes(action) ? "dangerOutline" : "default"}
          pending={running === action}
          disabled={running !== null}
          onClick={(event) => onAction(action, event.currentTarget)}
          className={cn(
            "h-11 leading-4 whitespace-normal @min-[480px]:h-9 @min-[480px]:whitespace-nowrap",
            // Alone on its row, a button takes all of it.
            "last:odd:col-span-2"
          )}
        >
          {actionCopy(item, action).label}
        </LoadingButton>
      ))}
    </div>
  )
}
