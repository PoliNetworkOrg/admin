import { ExternalLink } from "lucide-react"
import { type ReactNode, useState } from "react"

import { Chip, Sensitive, SensitiveDetails } from "@/components/primitives"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import type { ItemReview, ModerationItem } from "./moderation.contract"

/** Longer than this, or on more lines, a message starts folded. */
const FOLD_CHARS = 420
const FOLD_LINES = 6

const textLink =
  "inline-flex min-w-0 items-center gap-1 font-medium text-(--pn-accent) underline-offset-2 transition-[color] duration-120 hover:text-(--pn-accent-hover) hover:underline"

/** A link to Telegram, in a new tab. */
export function TelegramLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={cn(textLink, "text-xs")}>
      {children}
      <ExternalLink aria-hidden className="size-3 shrink-0" />
    </a>
  )
}

/** "video_note" → "Video note". */
function mediaName(media: string) {
  const text = media.replaceAll("_", " ")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function Bubble({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > FOLD_CHARS || text.split("\n").length > FOLD_LINES
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <blockquote
        className={cn(
          "w-fit max-w-full rounded-(--pn-r-4) rounded-tl-(--pn-r-1) bg-(--pn-muted) px-3.5 py-2.5 text-[14px] leading-[22px] text-(--pn-fg)"
        )}
      >
        <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", long && !open && "line-clamp-5")}>
          <Sensitive>{text}</Sensitive>
        </p>
      </blockquote>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={cn(textLink, "-my-1.5 min-h-9 text-xs")}
        >
          {open ? "Show less" : "Show the whole message"}
        </button>
      )}
    </div>
  )
}

/** The message a card is about: its text, what it was before an edit, and where to see it in Telegram. */
function Message({ message, edit }: { message: NonNullable<ModerationItem["message"]>; edit?: ItemReview["edit"] }) {
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      {message.text !== null && <Bubble text={message.text} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-(--pn-fg-muted)">
        {message.media && <Chip>{mediaName(message.media)}</Chip>}
        <time dateTime={message.sentAt.toISOString()} className="tabular-nums">
          Sent {formatDateTime(message.sentAt)}
        </time>
        {message.url && <TelegramLink href={message.url}>Open message</TelegramLink>}
      </div>
      {edit && (
        <Facts
          title={`Before the edit, ${edit.secondsAfterPost} ${edit.secondsAfterPost === 1 ? "second" : "seconds"} after posting`}
        >
          {edit.originalText === null ? (
            <p className="text-(--pn-fg-muted)">The bot no longer has the first text.</p>
          ) : (
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              <Sensitive>{edit.originalText}</Sensitive>
            </p>
          )}
        </Facts>
      )}
    </div>
  )
}

function Facts({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 text-[13px] leading-5">
      <h4 className="text-xs leading-5 font-medium text-(--pn-fg-muted)">{title}</h4>
      {children}
    </div>
  )
}

type FactListProps = {
  items: string[]
  mono?: boolean
  /** Part of what the person wrote: privacy mode hides all of it, not only its numbers and usernames. */
  quoted?: boolean
}

function FactList({ items, mono = false, quoted = false }: FactListProps) {
  const Shown = quoted ? Sensitive : SensitiveDetails
  return (
    <ul
      className={cn("flex list-disc flex-col gap-0.5 pl-4 marker:text-(--pn-fg-subtle)", mono && "font-mono text-xs")}
    >
      {items.map((text) => (
        <li key={text} className="[overflow-wrap:anywhere]">
          <Shown>{text}</Shown>
        </li>
      ))}
    </ul>
  )
}

/** What the campaign filter saw, and what it already did. */
function Review({ review }: { review: ItemReview }) {
  const state = [
    review.attempts > 1 &&
      `Attempt ${review.attempts} in this group${review.firstAttemptAt ? ` since ${formatDateTime(review.firstAttemptAt)}` : ""}.`,
    review.joinedAt && `Joined on ${formatDateTime(review.joinedAt)}.`,
    review.mutedUntil && `Muted until ${formatDateTime(review.mutedUntil)}.`,
    review.messageDeleted === true && "The message is already deleted.",
  ].filter(Boolean)
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {review.reasons.length > 0 && (
        <Facts title="Why it was flagged">
          <FactList items={review.reasons} />
        </Facts>
      )}
      {review.topics.length > 0 && (
        <Facts title="What it says">
          <FactList items={review.topics} />
        </Facts>
      )}
      {review.hiddenLinks.length > 0 && (
        <Facts title="Links behind words">
          <FactList items={[...new Set(review.hiddenLinks)]} mono quoted />
        </Facts>
      )}
      {(state.length > 0 || review.messageDeleted === false) && (
        <Facts title="So far">
          {state.length > 0 && <p className="tabular-nums">{state.join(" ")}</p>}
          {review.messageDeleted === false && (
            <p className="font-medium text-(--pn-warning-fg)">
              Telegram didn't let the bot delete the message: delete it there.
            </p>
          )}
        </Facts>
      )}
    </div>
  )
}

/** The message and, for a campaign review, what the filter saw beside it (below it in narrow containers). */
export function ItemContent({ item }: { item: ModerationItem }) {
  const { message, review } = item
  if (item.contentCleared)
    return (
      <p className="text-[13px] leading-5 text-(--pn-fg-muted)">
        The message is no longer kept: it is deleted 7 days after the card ends.
      </p>
    )
  if (!message && !review) return null
  return (
    <div className="@container">
      <div className={cn("grid gap-x-8 gap-y-4", message && review && "@min-[720px]:grid-cols-2")}>
        {message && <Message message={message} edit={review?.edit} />}
        {review && <Review review={review} />}
      </div>
    </div>
  )
}
