import { ExternalLink, TriangleAlert } from "lucide-react"
import { type ReactNode, useState } from "react"

import { Chip } from "@/components/primitives"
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
      <blockquote className="w-fit max-w-[min(100%,72ch)] rounded-(--pn-r-4) rounded-tl-(--pn-r-1) bg-(--pn-muted) px-3.5 py-2.5 text-[14px] leading-[22px] text-(--pn-fg)">
        <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", long && !open && "line-clamp-5")}>{text}</p>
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

/** The message a card is about: its text, and where to see it in Telegram. */
function Message({ message }: { message: NonNullable<ModerationItem["message"]> }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {message.text !== null && <Bubble text={message.text} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-(--pn-fg-muted)">
        {message.media && <Chip>{mediaName(message.media)}</Chip>}
        <time dateTime={message.sentAt.toISOString()} className="tabular-nums">
          Sent {formatDateTime(message.sentAt)}
        </time>
        {message.url && <TelegramLink href={message.url}>Open message</TelegramLink>}
      </div>
    </div>
  )
}

/** One thing the filter knows: its name beside the values (above them in narrow containers). */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-0.5 @min-[520px]:grid-cols-[120px_minmax(0,1fr)]">
      <dt className="text-(--pn-fg-muted)">{name}</dt>
      <dd className="flex max-w-[72ch] min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

/** What the campaign filter saw, and what it already did. */
function Review({ review }: { review: ItemReview }) {
  const { edit } = review
  const state = [
    review.joinedAt && `Joined on ${formatDateTime(review.joinedAt)}`,
    review.attempts > 1 &&
      `Attempt ${review.attempts} in this group${review.firstAttemptAt ? ` since ${formatDateTime(review.firstAttemptAt)}` : ""}`,
    review.mutedUntil && `Muted until ${formatDateTime(review.mutedUntil)}`,
    review.messageDeleted === true && "Message already deleted",
  ].filter((text) => text !== null && text !== false)
  return (
    <dl className="flex min-w-0 flex-col gap-3 text-[13px] leading-5">
      {edit && (
        <Fact name="Before the edit">
          {edit.originalText === null ? (
            <span className="text-(--pn-fg-muted)">The bot no longer has the first text.</span>
          ) : (
            <span className="whitespace-pre-wrap">{edit.originalText}</span>
          )}
          <span className="text-xs leading-5 text-(--pn-fg-muted) tabular-nums">
            Edited {edit.secondsAfterPost} {edit.secondsAfterPost === 1 ? "second" : "seconds"} after posting
          </span>
        </Fact>
      )}
      {review.reasons.length > 0 && (
        <Fact name="Why it was flagged">
          {review.reasons.map((text) => (
            <span key={text}>{text}</span>
          ))}
        </Fact>
      )}
      {review.topics.length > 0 && (
        <Fact name="What it says">
          {review.topics.map((text) => (
            <span key={text}>{text}</span>
          ))}
        </Fact>
      )}
      {review.hiddenLinks.length > 0 && (
        <Fact name="Links behind words">
          {[...new Set(review.hiddenLinks)].map((url) => (
            <span key={url} className="font-mono text-xs leading-5">
              {url}
            </span>
          ))}
        </Fact>
      )}
      {(state.length > 0 || review.messageDeleted === false) && (
        <Fact name="So far">
          {state.map((text) => (
            <span key={text} className="tabular-nums">
              {text}
            </span>
          ))}
          {review.messageDeleted === false && (
            <span className="flex items-start gap-1.5 font-medium text-(--pn-warning-fg)">
              <TriangleAlert aria-hidden className="mt-[3px] size-3.5 shrink-0" />
              Telegram didn't let the bot delete the message: delete it there.
            </span>
          )}
        </Fact>
      )}
    </dl>
  )
}

/** The message and, for a campaign review, what the filter saw under it. */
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
    <div className="@container flex min-w-0 flex-col gap-4">
      {message && <Message message={message} />}
      {review && <Review review={review} />}
    </div>
  )
}
