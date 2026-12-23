import { initialsOf, Sensitive, StatusBadge, useUnlessPrivate } from "@/components/primitives"
import { formatDateTime } from "@/lib/format"

import { ActionPad } from "./action-pad"
import { ItemContent, TelegramLink } from "./item-content"
import { chatName, orderedActions, personName, reviewSource, SUSPICION } from "./moderation-copy"
import type { ItemAction, ModerationItem } from "./moderation.contract"
import { ChatName, PersonLink } from "./person-link"

/** Where, and who asked for a decision: the reporter, the filter, or the grant. */
function Origin({ item }: { item: ModerationItem }) {
  const at = formatDateTime(item.openedAt)
  return (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[13px] leading-5 text-(--pn-fg-muted)">
      <span className="min-w-0 truncate font-medium text-(--pn-fg)">
        <ChatName chat={item.chat} />
      </span>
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
  const unlessPrivate = useUnlessPrivate()
  const name = personName(item.target)
  const actions = canAct ? orderedActions(item) : []
  const forbidden = canAct && actions.length === 0
  return (
    <article
      aria-label={unlessPrivate(`${name}, ${chatName(item.chat)}`, item.chat.title || "Card")}
      className="@container overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) text-(--pn-fg)"
    >
      <div className="flex flex-col @min-[560px]:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
          <header className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden
              className="grid size-9 shrink-0 place-items-center rounded-full bg-(--pn-muted) text-[12px] font-medium text-(--pn-fg-muted)"
            >
              <Sensitive>{initialsOf(name)}</Sensitive>
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <h3 className="flex min-w-0 items-baseline gap-2 text-[15px] leading-[22px] font-semibold">
                <PersonLink person={item.target} />
                {item.target.username && (
                  <span className="min-w-0 truncate text-[13px] font-normal text-(--pn-fg-muted)">
                    <Sensitive>@{item.target.username}</Sensitive>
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
          {item.cardUrl && <TelegramLink href={item.cardUrl}>Open card in Telegram</TelegramLink>}
          {forbidden && (
            <p className="text-[13px] leading-5 text-(--pn-fg-muted)">You don't have permission to decide on this.</p>
          )}
        </div>
        {actions.length > 0 && (
          <ActionPad
            actions={actions}
            running={running}
            onAction={onAction}
            className="border-t border-(--pn-line) p-3 @min-[560px]:w-56 @min-[560px]:shrink-0 @min-[560px]:border-t-0 @min-[560px]:border-l"
          />
        )}
      </div>
    </article>
  )
}
