import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { X } from "lucide-react"

import {
  dialogMotion,
  dialogPanel,
  IconButton,
  KeyValueList,
  scrimClasses,
  Sensitive,
  StatusBadge,
} from "@/components/primitives"
import { dialogDescriptionText, dialogTitleText } from "@/components/primitives/confirm-dialog"
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import { ItemContent, TelegramLink } from "./item-content"
import { decidedBy, endedAt, KIND, outcomeOf, personName } from "./moderation-copy"
import type { ModerationItem } from "./moderation.contract"
import { ChatName, PersonLink } from "./person-link"

type ItemDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Kept after closing, so the content survives the exit animation. */
  item: ModerationItem
}

/** An ended card: how it ended, who decided and where, and what it was about while that is kept. */
export function ItemDialog({ open, onOpenChange, item }: ItemDialogProps) {
  const outcome = outcomeOf(item)
  const by = decidedBy(item)
  const where = item.resolution?.via === "dashboard" ? "In the dashboard" : "In Telegram"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className={scrimClasses} />
        <DialogPrimitive.Popup className={cn(dialogPanel, dialogMotion, "max-w-[720px]")}>
          <header className="relative flex shrink-0 flex-col gap-1.5 px-5 pt-5 pr-14">
            <DialogTitle className={dialogTitleText}>
              <Sensitive>{personName(item.target)}</Sensitive>
            </DialogTitle>
            <DialogDescription className={dialogDescriptionText}>
              {KIND[item.kind].one} · <ChatName chat={item.chat} />
            </DialogDescription>
            <IconButton label="Close" icon={X} onClick={() => onOpenChange(false)} className="absolute top-3 right-3" />
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-5">
            <KeyValueList
              items={[
                { key: "Outcome", value: <StatusBadge tone={outcome.tone}>{outcome.label}</StatusBadge> },
                ...(by ? [{ key: "Decided by", value: <Sensitive>{by}</Sensitive>, hint: where }] : []),
                ...(item.reporter ? [{ key: "Reported by", value: <PersonLink person={item.reporter} /> }] : []),
                { key: "Opened", value: <span className="tabular-nums">{formatDateTime(item.openedAt)}</span> },
                { key: "Ended", value: <span className="tabular-nums">{formatDateTime(endedAt(item))}</span> },
              ]}
            />
            <ItemContent item={item} />
            {item.cardUrl && <TelegramLink href={item.cardUrl}>Open card in Telegram</TelegramLink>}
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}
