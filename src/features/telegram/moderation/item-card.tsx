import { useUnlessPrivate } from "@/components/primitives"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import { ItemActions } from "./item-actions"
import { Cause, Evidence, Story, TelegramLink } from "./item-content"
import { chatName, orderedActions, personName } from "./moderation-copy"
import type { ItemAction, ModerationItem } from "./moderation.contract"

const FRAME = {
  high: "bg-(--pn-frame-high-bg) text-(--pn-frame-high-fg)",
  medium: "bg-(--pn-frame-medium-bg) text-(--pn-frame-medium-fg)",
  low: "bg-(--pn-frame-low-bg) text-(--pn-frame-low-fg)",
  report: "bg-(--pn-frame-report-bg) text-(--pn-frame-report-fg)",
  granted: "bg-(--pn-frame-granted-bg) text-(--pn-frame-granted-fg)",
}

function frameOf({ kind, review }: ModerationItem) {
  if (review) return FRAME[review.suspicion]
  return kind === "granted_message" ? FRAME.granted : FRAME.report
}

const DONE = { delete: "Message deleted", interrupt: "Grant ended" } satisfies Partial<Record<ItemAction, string>>

type ItemCardProps = {
  item: ModerationItem
  /** False hides the buttons: the bot acts as the viewer's Telegram account, and there is none. */
  canAct: boolean
  /** The button being pressed on this card. */
  running: ItemAction | null
  onAction: (action: ItemAction, trigger: HTMLElement) => void
}

/**
 * A card waiting for a moderator, read from the top: why it is here (the frame), who the decision is about and what
 * they wrote, then the bot's buttons.
 */
export function ItemCard({ item, canAct, running, onAction }: ItemCardProps) {
  const unlessPrivate = useUnlessPrivate()
  const { message, review, target } = item
  const name = personName(target)
  const actions = canAct ? orderedActions(item) : []
  const forbidden = canAct && actions.length === 0
  const done = item.done.flatMap((action) => (action === "delete" || action === "interrupt" ? [DONE[action]] : []))
  return (
    <article
      aria-label={unlessPrivate(`${name}, ${chatName(item.chat)}`, item.chat.title || "Card")}
      className={cn("@container rounded-(--pn-r-5) p-[3px] pt-0", frameOf(item))}
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 px-4 py-1.5 text-[13px] leading-5 font-semibold">
        <Cause item={item} />
        <time dateTime={item.openedAt.toISOString()} className="shrink-0 text-xs font-normal tabular-nums">
          {formatDateTime(item.openedAt)}
        </time>
      </div>
      <div className="flex flex-col rounded-[9px] bg-(--pn-surface) text-(--pn-fg)">
        <div className="grid gap-x-10 gap-y-4 p-4 @min-[860px]:grid-cols-[minmax(0,1fr)_360px]">
          <Story item={item} className={cn(!review && "@min-[860px]:col-span-2")} />
          {review && <Evidence item={item} review={review} />}
        </div>
        <footer className="flex flex-col gap-3 border-t border-(--pn-line) px-4 py-3 @min-[680px]:flex-row @min-[680px]:items-center @min-[680px]:justify-between">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {message?.url && <TelegramLink href={message.url}>Open message</TelegramLink>}
            {item.cardUrl && <TelegramLink href={item.cardUrl}>Open card</TelegramLink>}
            {done.length > 0 && <span className="text-xs text-(--pn-fg-muted)">{done.join(", ")}</span>}
          </div>
          {forbidden ? (
            <p className="text-[13px] leading-5 text-(--pn-fg-muted)">You don't have permission to decide on this.</p>
          ) : (
            actions.length > 0 && <ItemActions actions={actions} running={running} onAction={onAction} />
          )}
        </footer>
      </div>
    </article>
  )
}
