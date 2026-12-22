import { Hint, initialsOf, StatusBadge } from "@/components/primitives"
import { formatDateTime } from "@/lib/format"

import { ItemActions } from "./item-actions"
import { ItemContent, TelegramLink } from "./item-content"
import { chatName, personName, reviewSource, SUSPICION } from "./moderation-copy"
import type { ItemAction, ModerationItem } from "./moderation.contract"
import { PersonLink } from "./person-link"

/** Where, and who asked for a decision (the reporter, the filter, or the grant): one per line in a narrow card. */
function Origin({ item }: { item: ModerationItem }) {
  return (
    <div className="flex min-w-0 flex-col text-[13px] leading-5 text-(--pn-fg-muted) @min-[640px]:flex-row @min-[640px]:gap-1.5">
      <Hint overflowOnly label={chatName(item.chat)}>
        <span className="min-w-0 truncate font-medium text-(--pn-fg)">{chatName(item.chat)}</span>
      </Hint>
      <span aria-hidden className="hidden @min-[640px]:inline">
        ·
      </span>
      <p className="flex min-w-0 flex-col @min-[480px]:flex-row @min-[480px]:gap-1.5 @min-[640px]:shrink-0">
        {item.reporter ? (
          <span className="flex min-w-0 items-baseline gap-1">
            <span className="shrink-0">Reported by</span>
            <PersonLink person={item.reporter} />
          </span>
        ) : (
          item.review && <span>{reviewSource(item.review)}</span>
        )}
        {(item.reporter || item.review) && (
          <span aria-hidden className="hidden @min-[480px]:inline">
            ·
          </span>
        )}
        <time dateTime={item.openedAt.toISOString()} className="shrink-0 whitespace-nowrap tabular-nums">
          {formatDateTime(item.openedAt)}
        </time>
      </p>
    </div>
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
  return (
    <article
      aria-label={`${name}, ${chatName(item.chat)}`}
      className="@container overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) text-(--pn-fg)"
    >
      <div className="flex min-w-0 flex-col gap-4 p-4">
        <header className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-full bg-(--pn-muted) text-[12px] font-medium text-(--pn-fg-muted)"
          >
            {initialsOf(name)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <h3 className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[15px] leading-[22px] font-semibold">
                <PersonLink person={item.target} />
                {item.target.username && (
                  <span className="min-w-0 truncate text-[13px] font-normal text-(--pn-fg-muted)">
                    @{item.target.username}
                  </span>
                )}
              </h3>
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
            </div>
            <Origin item={item} />
          </div>
        </header>
        <ItemContent item={item} />
      </div>
      {(item.cardUrl || canAct) && (
        <footer className="flex flex-col gap-3 border-t border-(--pn-line) px-4 py-3 @min-[640px]:flex-row @min-[640px]:items-center">
          {item.cardUrl && <TelegramLink href={item.cardUrl}>Open card in Telegram</TelegramLink>}
          {canAct &&
            (item.actions.length > 0 ? (
              <ItemActions item={item} running={running} onAction={onAction} />
            ) : (
              <p className="text-[13px] leading-5 text-(--pn-fg-muted) @min-[640px]:ml-auto">
                You don't have permission to decide on this.
              </p>
            ))}
        </footer>
      )}
    </article>
  )
}
