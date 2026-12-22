import { initialsOf, LoadingButton, StatusBadge } from "@/components/primitives"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import { ItemContent, TelegramLink } from "./item-content"
import { actionCopy, chatName, isBan, orderedActions, personName, reviewSource, SUSPICION } from "./moderation-copy"
import type { ItemAction, ModerationItem } from "./moderation.contract"
import { PersonLink } from "./person-link"

/** Where, and who asked for a decision: the reporter, the filter, or the grant. */
function Origin({ item }: { item: ModerationItem }) {
  const at = formatDateTime(item.openedAt)
  return (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[13px] leading-5 text-(--pn-fg-muted)">
      <span className="min-w-0 truncate font-medium text-(--pn-fg)">{chatName(item.chat)}</span>
      <span aria-hidden>·</span>
      {item.reporter ? (
        <span className="flex min-w-0 items-baseline gap-1">
          <span className="shrink-0">Reported by</span>
          <PersonLink person={item.reporter} />
        </span>
      ) : (
        item.review && <span>{reviewSource(item.review)}</span>
      )}
      {(item.reporter || item.review) && <span aria-hidden>·</span>}
      <time dateTime={item.openedAt.toISOString()} className="whitespace-nowrap tabular-nums">
        {at}
      </time>
    </p>
  )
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

/** A card waiting for a moderator: who, where, what they wrote, why it is here, and the same buttons as in Telegram. */
export function ItemCard({ item, canAct, running, onAction }: ItemCardProps) {
  const name = personName(item.target)
  const actions = canAct ? orderedActions(item) : []
  const forbidden = canAct && actions.length === 0
  return (
    <article
      aria-label={`${name}, ${chatName(item.chat)}`}
      className="overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) text-(--pn-fg)"
    >
      <div className="flex flex-col gap-4 p-4">
        <header className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-full bg-(--pn-muted) text-[12px] font-medium text-(--pn-fg-muted)"
          >
            {initialsOf(name)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <h3 className="flex min-w-0 items-baseline gap-2 text-[15px] leading-[22px] font-semibold">
              <PersonLink person={item.target} />
              {item.target.username && (
                <span className="min-w-0 truncate text-[13px] font-normal text-(--pn-fg-muted)">
                  @{item.target.username}
                </span>
              )}
            </h3>
            <Origin item={item} />
          </div>
          {item.review && (
            <StatusBadge tone={SUSPICION[item.review.suspicion].tone}>
              {SUSPICION[item.review.suspicion].label}
            </StatusBadge>
          )}
          {item.done.map((action) =>
            action === "delete" || action === "interrupt" ? (
              <StatusBadge key={action} tone="neutral">
                {DONE[action]}
              </StatusBadge>
            ) : null
          )}
        </header>
        <ItemContent item={item} />
      </div>
      {(item.cardUrl || actions.length > 0 || forbidden) && (
        <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-(--pn-line) px-4 py-3">
          {item.cardUrl ? <TelegramLink href={item.cardUrl}>Open card in Telegram</TelegramLink> : <span />}
          {forbidden && (
            <p className="text-[13px] leading-5 text-(--pn-fg-muted)">You don't have permission to decide on this.</p>
          )}
          {actions.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-2 max-shell:grid max-shell:w-full max-shell:grid-cols-2">
              {actions.map((action) => (
                <LoadingButton
                  key={action}
                  variant="outline"
                  tone={isBan(action) ? "dangerOutline" : "default"}
                  pending={running === action}
                  disabled={running !== null}
                  onClick={(event) => onAction(action, event.currentTarget)}
                  className={cn(action === "ban_all" && "max-shell:col-span-2")}
                >
                  {actionCopy(item, action).label}
                </LoadingButton>
              ))}
            </div>
          )}
        </footer>
      )}
    </article>
  )
}
