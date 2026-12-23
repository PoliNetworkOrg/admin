import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { Ban, Check, Clock, type LucideIcon, Trash2, X } from "lucide-react"

import { dialogMotion, dialogPanel, IconButton, scrimClasses, Sensitive } from "@/components/primitives"
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import { Cause, Evidence, Story, TelegramLink } from "./item-content"
import { decidedBy, endedAt, outcomeOf } from "./moderation-copy"
import type { ModerationItem } from "./moderation.contract"

const TONE = {
  success: { band: "bg-(--pn-success-bg) text-(--pn-success-fg)", icon: Check },
  warning: { band: "bg-(--pn-warning-bg) text-(--pn-warning-fg)", icon: Trash2 },
  danger: { band: "bg-(--pn-danger-bg) text-(--pn-danger-fg)", icon: Ban },
  neutral: { band: "bg-(--pn-muted) text-(--pn-fg)", icon: Check },
} satisfies Record<string, { band: string; icon: LucideIcon }>

type ItemDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Kept after closing, so the content survives the exit animation. */
  item: ModerationItem
}

/** An ended card, read from the top like an open one: the decision, who it was about, and why the card was there. */
export function ItemDialog({ open, onOpenChange, item }: ItemDialogProps) {
  const { resolution, review } = item
  const outcome = outcomeOf(item)
  const by = decidedBy(item)
  const { band, icon } = TONE[outcome.tone]
  const Icon = resolution ? icon : Clock
  const when = formatDateTime(endedAt(item))
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className={scrimClasses} />
        {/* In dark, the muted fill is the raised surface's own color: the bubble and the neutral band need the next one. */}
        <DialogPrimitive.Popup
          className={cn(dialogPanel, dialogMotion, "max-w-[600px] dark:[--pn-muted:var(--pn-line)]")}
        >
          <header className={cn("flex shrink-0 items-start gap-3 py-3.5 pr-3 pl-5", band)}>
            <span aria-hidden className="grid size-10 shrink-0 place-items-center">
              <Icon className="size-5" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <DialogTitle className="text-[16px] leading-[22px] font-semibold [overflow-wrap:anywhere]">
                {outcome.label}
                {by && (
                  <>
                    {" "}
                    by <Sensitive>{by}</Sensitive>
                  </>
                )}
              </DialogTitle>
              <DialogDescription className="text-[13px] leading-5 text-current tabular-nums">
                {resolution
                  ? `${when}, ${resolution.via === "dashboard" ? "from the dashboard" : "in Telegram"}`
                  : `${when}, nobody decided in time`}
              </DialogDescription>
            </div>
            <IconButton
              label="Close"
              icon={X}
              onClick={() => onOpenChange(false)}
              className="text-current hover:text-current"
            />
          </header>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <Story item={item} className="p-5" />
            <div className="flex flex-col gap-3 border-t border-(--pn-line) px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px] leading-5 font-semibold">
                <Cause item={item} />
                <time
                  dateTime={item.openedAt.toISOString()}
                  className="text-xs font-normal text-(--pn-fg-muted) tabular-nums"
                >
                  {formatDateTime(item.openedAt)}
                </time>
              </div>
              {review && <Evidence item={item} review={review} />}
            </div>
            {(item.message?.url || item.cardUrl) && (
              <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-(--pn-line) px-5 py-3.5">
                {item.message?.url && <TelegramLink href={item.message.url}>Open message</TelegramLink>}
                {item.cardUrl && <TelegramLink href={item.cardUrl}>Open card</TelegramLink>}
              </footer>
            )}
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}
