import {
  ChevronDown,
  ExternalLink,
  Flag,
  KeyRound,
  type LucideIcon,
  Maximize2,
  MicOff,
  Minimize2,
  Paperclip,
  TriangleAlert,
} from "lucide-react"
import { type ReactNode, useEffect, useId, useRef, useState } from "react"

import {
  IconButton,
  initialsOf,
  KeyValueList,
  type KeyValueItem,
  Reveal,
  Sensitive,
  SensitiveDetails,
  SensitiveLink,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import { GroupLink } from "./group-link"
import { type BotStep, botSteps, deedOf, personName, SUSPICION } from "./moderation-copy"
import type { ItemReview, ItemTranslation, ModerationItem } from "./moderation.types"
import { PersonLink } from "./person-link"

type Suspicion = ItemReview["suspicion"]

const textLink =
  "inline-flex min-w-0 items-center gap-1 font-medium text-(--pn-accent) underline-offset-2 transition-[color] duration-120 hover:text-(--pn-accent-hover) hover:underline"

/** A link to a message in Telegram, in a new tab. Its address holds the chat's ID, so privacy mode turns it off. */
export function TelegramLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <SensitiveLink
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn(textLink, "text-xs [&:not([href])]:text-(--pn-fg-subtle)")}
    >
      {children}
      <ExternalLink aria-hidden className="size-3 shrink-0" />
    </SensitiveLink>
  )
}

/** "video_note" → "Video note". */
function mediaName(media: string) {
  const text = media.replaceAll("_", " ")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const languageNames = new Intl.DisplayNames("en", { type: "language" })
/** "zh-Hans" → "Simplified Chinese". A tag it can't name shows as it is, instead of breaking the page. */
function languageName(tag: string) {
  try {
    return languageNames.of(tag) ?? tag
  } catch (error) {
    console.error(error)
    return tag
  }
}

const quotedText = "whitespace-pre-wrap [overflow-wrap:anywhere]"

/**
 * What the person wrote, and smaller under it the same in English when it is in another language: three lines of each
 * until opened. How much fits depends on the width, so it is measured.
 */
function Bubble({ text, translation }: { text: string; translation?: ItemTranslation | null }) {
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  const ref = useRef<HTMLQuoteElement>(null)
  useEffect(() => {
    if (!ref.current || open) return
    const paragraphs = [...ref.current.querySelectorAll("[data-clamped]")]
    const observer = new ResizeObserver(() =>
      setLong(paragraphs.some(({ scrollHeight, clientHeight }) => scrollHeight > clientHeight + 1))
    )
    for (const paragraph of paragraphs) observer.observe(paragraph)
    return () => observer.disconnect()
  }, [open, translation])
  return (
    <blockquote
      ref={ref}
      className="relative w-full rounded-(--pn-r-3) bg-(--pn-muted) py-3 pr-12 pl-3.5 text-[14px] leading-[22px] text-(--pn-fg)"
    >
      <p data-clamped className={cn(quotedText, !open && "line-clamp-3")}>
        <Sensitive>{text}</Sensitive>
      </p>
      {translation && (
        <div className="mt-2 text-xs leading-[18px] text-(--pn-fg-muted)">
          <p className="font-medium">Translated from {languageName(translation.from)}</p>
          <p data-clamped className={cn(quotedText, !open && "line-clamp-3")}>
            <Sensitive>{translation.text}</Sensitive>
          </p>
        </div>
      )}
      {long && (
        <IconButton
          label={open ? "Show less" : "Show the whole message"}
          icon={open ? Minimize2 : Maximize2}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="absolute top-1.5 right-1.5"
        />
      )}
    </blockquote>
  )
}

const STEP_ICON = {
  muted: MicOff,
  held: MicOff,
  not_deleted: TriangleAlert,
} satisfies Record<BotStep["step"], LucideIcon>

/** What the filter already did without a moderator, and for how long, side by side. Nothing on other cards. */
export function BotSteps({ item }: { item: ModerationItem }) {
  const steps = botSteps(item, new Date())
  if (steps.length === 0) return null
  return (
    <ul aria-label="What the bot did" className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {steps.map(({ step, text, note }) => {
        const Icon = STEP_ICON[step]
        const warning = step === "not_deleted"
        return (
          <li key={step} className={cn("flex items-center gap-2.5", warning && "text-(--pn-warning-fg)")}>
            <Icon aria-hidden className={cn("size-[18px] shrink-0", !warning && "text-(--pn-fg-muted)")} />
            <span className="flex min-w-0 flex-col">
              <span className="text-[14px] leading-5 font-semibold">{text}</span>
              {note && (
                <span className={cn("text-xs leading-[18px] tabular-nums", !warning && "text-(--pn-fg-muted)")}>
                  {note}
                </span>
              )}
            </span>
          </li>
        )
      })}
    </ul>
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

/** A message much older than its card says when it was sent. */
const SENT_GAP_MS = 60 * 60 * 1000

/** Who the card is about, in which group, and what they wrote. */
export function Story({ item, className }: { item: ModerationItem; className?: string }) {
  const { message, target } = item
  const name = personName(target)
  return (
    <div className={cn("flex min-w-0 items-start gap-3", className)}>
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-full bg-(--pn-muted) text-[13px] font-medium text-(--pn-fg-muted)"
      >
        <Sensitive>{initialsOf(name)}</Sensitive>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex min-w-0 flex-col">
          <h3 className="flex min-w-0 items-baseline gap-2 text-[16px] leading-[22px] font-semibold">
            <PersonLink person={target} />
            <span className="min-w-0 truncate text-[13px] font-normal text-(--pn-fg-muted) tabular-nums">
              <Sensitive>{target.username ? `@${target.username}` : `#${target.id}`}</Sensitive>
            </span>
          </h3>
          <p className="text-sm leading-[22px] text-(--pn-fg-muted)">
            {deedOf(item)} <GroupLink chat={item.chat} className="font-medium text-(--pn-fg)" />
          </p>
        </div>
        {message?.text && <Bubble text={message.text} translation={message.translation} />}
        {message?.media && (
          <p className="flex items-center gap-1.5 text-[13px] leading-5 text-(--pn-fg-muted)">
            <Paperclip aria-hidden className="size-4 shrink-0" />
            {mediaName(message.media)}, only visible in Telegram
          </p>
        )}
        {message && item.openedAt.getTime() - message.sentAt.getTime() > SENT_GAP_MS && (
          <p className="text-[13px] leading-5 text-(--pn-fg-muted) tabular-nums">
            Sent {formatDateTime(message.sentAt)}
          </p>
        )}
        {item.contentCleared && (
          <p className="text-[13px] leading-5 text-(--pn-fg-muted)">
            The message is no longer kept: it is deleted 7 days after the card ends.
          </p>
        )}
      </div>
    </div>
  )
}

const BARS = { low: 1, medium: 2, high: 3 } satisfies Record<Suspicion, number>

/** The suspicion in words and as one to three bars, so it never rests on the color alone. */
function SuspicionLevel({ level }: { level: Suspicion }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {SUSPICION[level]} suspicion
      <span aria-hidden className="flex items-end gap-0.5">
        {[1, 2, 3].map((bar) => (
          <span
            key={bar}
            className={cn(
              "w-1 rounded-[1px] bg-current",
              bar === 1 && "h-1.5",
              bar === 2 && "h-2",
              bar === 3 && "h-2.5",
              bar > BARS[level] && "opacity-30"
            )}
          />
        ))}
      </span>
    </span>
  )
}

/** Why the card is here: who reported it, how sure the filter is, or the grant that let the message through. */
export function Cause({ item }: { item: ModerationItem }) {
  if (item.review) return <SuspicionLevel level={item.review.suspicion} />
  if (item.kind === "granted_message")
    return (
      <span className="flex min-w-0 items-center gap-2">
        <KeyRound aria-hidden className="size-4 shrink-0" />
        Sent with a grant
      </span>
    )
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Flag aria-hidden className="size-4 shrink-0" />
      {item.reporter ? (
        <span className="flex min-w-0 gap-1">
          <span className="shrink-0 font-normal">Reported by</span>
          <PersonLink person={item.reporter} className="decoration-current/50 hover:text-current" />
        </span>
      ) : (
        "Reported"
      )}
    </span>
  )
}

/** What the filter knows beyond its reasons; each of these is hinted at by a reason, so it can wait for a click. */
function detailsOf(review: ItemReview): KeyValueItem[] {
  const { topics, hiddenLinks, edit, attempts, firstAttemptAt, joinedAt } = review
  const items: KeyValueItem[] = []
  if (topics.length > 0) items.push({ key: "What it says", value: <FactList items={topics} /> })
  if (hiddenLinks.length > 0)
    items.push({ key: "Hidden links", value: <FactList items={[...new Set(hiddenLinks)]} mono quoted /> })
  if (edit)
    items.push({
      key: "Before the edit",
      value: (
        <span className="whitespace-pre-wrap">
          {edit.originalText === null ? (
            "The bot no longer has the first text."
          ) : (
            <Sensitive>{edit.originalText}</Sensitive>
          )}
        </span>
      ),
    })
  if (attempts > 1)
    items.push({
      key: "Attempts",
      value: `${attempts} in this group${firstAttemptAt ? `, the first on ${formatDateTime(firstAttemptAt)}` : ""}`,
    })
  if (joinedAt) items.push({ key: "Joined", value: formatDateTime(joinedAt) })
  return items
}

/** The filter's reasons, and the rest of what it knows behind a button. */
export function Evidence({ review }: { review: ItemReview }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const details = detailsOf(review)
  return (
    <div className="flex min-w-0 flex-col items-start gap-1 text-[13px] leading-5">
      <h4 className="font-medium text-(--pn-fg-muted)">Why it was flagged</h4>
      <FactList items={review.reasons} />
      {details.length > 0 && (
        <>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
            className="-mb-1.5 -ml-2.5 text-(--pn-fg-muted)"
          >
            Details
            <ChevronDown
              aria-hidden
              data-icon="inline-end"
              className={cn("transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")}
            />
          </Button>
          <div id={id} className={cn("w-full", !open && "-mt-1")}>
            <Reveal open={open}>
              <KeyValueList items={details} className="pt-1" />
            </Reveal>
          </div>
        </>
      )}
    </div>
  )
}
