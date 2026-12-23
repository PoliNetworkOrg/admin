import type { StatusTone } from "@/components/primitives"

import { formatDateTime, pluralize } from "../../../lib/format.ts"
import type {
  ActResult,
  ItemAction,
  ItemKind,
  ItemPerson,
  LogRecord,
  LogType,
  ModerationItem,
  OpenCounts,
} from "./moderation.types"

/** The order of the queue: a person waits behind a report, a filter behind a review, nobody behind a granted message. */
export const KIND_ORDER = ["report", "campaign_review", "granted_message"] as const satisfies readonly ItemKind[]

export const openTotal = (counts: OpenCounts) => KIND_ORDER.reduce((sum, kind) => sum + counts[kind], 0)

/** Every kind's open cards in one list, newest first like each kind's own. */
export const newestFirst = (items: Record<ItemKind, ModerationItem[]>) =>
  KIND_ORDER.flatMap((kind) => items[kind]).sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime())

export const KIND = {
  report: { one: "User report", title: "Reports", empty: "No open reports" },
  campaign_review: { one: "Spam review", title: "Spam", empty: "No reviews waiting" },
  granted_message: { one: "Granted message", title: "Granted", empty: "No messages to check" },
} satisfies Record<ItemKind, { one: string; title: string; empty: string }>

/** A card's kind in a table; one newer than this dashboard has no name yet. */
export const kindName = (kind: ItemKind) => (Object.hasOwn(KIND, kind) ? KIND[kind].one : "Other card")

export const SUSPICION = {
  high: "High",
  medium: "Medium",
  low: "Low",
} satisfies Record<NonNullable<ModerationItem["review"]>["suspicion"], string>

export function personName({ id, name }: Pick<ItemPerson, "id" | "name">) {
  return name || `User ${id}`
}

export type NamedPerson = Pick<ItemPerson, "id" | "name"> & Partial<Pick<ItemPerson, "username">>

/** The name and the username apart. The log and who decided carry them as one text, "Name (@username)". */
export function personParts({ id, name, username }: NamedPerson) {
  const joined = username ? null : name?.match(/^(.*?)\s*\(@(\w+)\)$/su)
  return joined
    ? { name: personName({ id, name: joined[1] }), username: joined[2] }
    : { name: personName({ id, name }), username: username || null }
}

export function chatName({ id, title }: ModerationItem["chat"]) {
  return title || `Chat ${id}`
}

/** What privacy mode hides in a sentence about a card: who it is about, who decided, a group known only by its ID. */
export function hiddenIn(item: ModerationItem): (string | null)[] {
  return [personName(item.target), decidedBy(item), item.chat.title ? null : String(item.chat.id)]
}

type ActionCopy = {
  label: string
  /** Left out when nothing changes that can't be put right. The title starts with the action in capitals. */
  confirm?: { title: string; description: string }
  /** The toast, when the bot says nothing itself. */
  done: string
}

/** A card's button here: its label, what it asks before running, and what it says after. */
export function actionCopy(item: ModerationItem, action: ItemAction): ActionCopy {
  const name = personName(item.target)
  const chat = chatName(item.chat)
  const everywhere = { label: "Ban from all groups", done: `Banning ${name} from all groups.` }
  switch (action) {
    case "ignore":
      return { label: "Ignore", done: "Report ignored." }
    case "release":
      return { label: "Release", done: `${name} released.` }
    case "delete":
      return {
        label: "Delete message",
        confirm: {
          title: "DELETE message?",
          description: `The message is deleted from ${chat}. ${name} stays in the group.`,
        },
        done: "Message deleted.",
      }
    case "kick":
      return {
        label: "Kick",
        confirm: {
          title: `KICK ${name}?`,
          description: `They are removed from ${chat} and their message is deleted. They can join again.`,
        },
        done: `${name} kicked.`,
      }
    case "ban":
      return {
        label: "Ban",
        confirm: {
          title: `BAN ${name}?`,
          description: `They are banned from ${chat} for good and their message is deleted. Their other groups don't change.`,
        },
        done: `${name} banned.`,
      }
    case "ban_all":
      return {
        ...everywhere,
        confirm: {
          title: `BAN ALL ${name}?`,
          description: "They are banned from every PoliNetwork group and their message is deleted.",
        },
      }
    case "confirm":
      return {
        ...everywhere,
        confirm: {
          title: `BAN ALL ${name}?`,
          description:
            "They are banned from every PoliNetwork group, and the filter learns to recognize this campaign.",
        },
      }
    case "interrupt":
      return {
        label: "End grant",
        confirm: {
          title: `END GRANT for ${name}?`,
          description: "From now on their messages go through automatic moderation. This message stays.",
        },
        done: "Grant ended.",
      }
  }
}

/** The buttons from the mildest to the strongest, whatever order the bot shows them in. */
const BUTTON_ORDER = [
  "ignore",
  "release",
  "delete",
  "interrupt",
  "kick",
  "ban",
  "ban_all",
  "confirm",
] as const satisfies readonly ItemAction[]

export function orderedActions(item: Pick<ModerationItem, "actions">): ItemAction[] {
  return BUTTON_ORDER.filter((action) => item.actions.includes(action))
}

type Outcome = { label: string; tone: Extract<StatusTone, "neutral" | "success" | "warning" | "danger"> }
const OUTCOME = {
  ignored: { label: "Ignored", tone: "neutral" },
  deleted: { label: "Message deleted", tone: "warning" },
  kicked: { label: "Kicked", tone: "warning" },
  banned: { label: "Banned", tone: "danger" },
  already_banned: { label: "Already banned", tone: "danger" },
  ban_all: { label: "Banned from all groups", tone: "danger" },
  confirmed: { label: "Banned from all groups", tone: "danger" },
  released: { label: "Released", tone: "success" },
  superseded: { label: "Newer review", tone: "neutral" },
  handled: { label: "Handled", tone: "neutral" },
} satisfies Record<NonNullable<ModerationItem["resolution"]>["outcome"], Outcome>
const EXPIRED: Outcome = { label: "Expired", tone: "neutral" }

/** How an ended item ended: expired when nobody decided in time, handled when the way is newer than this dashboard. */
export function outcomeOf(item: ModerationItem): Outcome {
  if (!item.resolution) return EXPIRED
  const { outcome } = item.resolution
  return Object.hasOwn(OUTCOME, outcome) ? OUTCOME[outcome] : OUTCOME.handled
}

/** When an ended item ended. */
export function endedAt(item: ModerationItem) {
  return item.resolution?.at ?? item.expiresAt
}

/** Who decided on an ended item, or null when nobody did. */
export function decidedBy(item: ModerationItem): string | null {
  const by = item.resolution?.by
  return by ? personName(by) : null
}

/** A lost answer says nothing about the bot: like after a timeout, the action may have run. */
export const NO_ANSWER =
  "No answer came back, and the bot may have done it anyway. Check the card in Telegram before trying again."

/** The backend refused without saying why. */
export const REFUSED = "You can't do this from here, so nothing happened. Reload the page and try again."

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

/**
 * What to say after pressing a button. `settled`: the card is no longer waiting, so the page reloads and the dialog
 * closes; otherwise the action can be tried again. `quoted`: `message` is the bot's, so it may name anyone.
 */
export type ActOutcome = {
  settled: boolean
  tone: "success" | "info" | "error"
  message: string
  quoted: boolean
}

export function actOutcome(pressed: { item: ModerationItem; action: ItemAction }, result: ActResult): ActOutcome {
  const bot = result.message ? sentence(result.message) : null
  // Whatever stopped this press, the card has ended or lost the button meanwhile: there is nothing to try again.
  const overtaken = result.error !== null && !result.item.actions.includes(pressed.action)
  switch (overtaken ? "ended" : result.error) {
    case null: {
      const outcome = result.item.resolution?.outcome
      const changedPlan = outcome === "already_banned" || outcome === "superseded"
      return {
        settled: true,
        tone: changedPlan ? "info" : "success",
        message: bot ?? actionCopy(pressed.item, pressed.action).done,
        quoted: bot !== null,
      }
    }
    case "ended":
    case "gone": {
      const by = decidedBy(result.item)
      return {
        settled: true,
        tone: "info",
        message: by ? `${by} already handled this.` : (bot ?? "This was already handled, or is too old."),
        quoted: !by && bot !== null,
      }
    }
    case "refused":
      return { settled: false, tone: "error", message: bot ?? "The bot refused the action.", quoted: bot !== null }
    case "unavailable":
      return {
        settled: false,
        tone: "error",
        message: "The bot can't read this card right now, so nothing happened. Try again in a minute.",
        quoted: false,
      }
    case "offline":
      return {
        settled: false,
        tone: "error",
        message: "The bot is offline, so nothing happened. Try again later.",
        quoted: false,
      }
    case "timeout":
      return {
        settled: false,
        tone: "error",
        message: "The bot hasn't answered yet and may still do it. Check the card in Telegram before trying again.",
        quoted: false,
      }
    // An answer newer than this dashboard: nothing says whether the bot acted.
    default:
      return { settled: false, tone: "error", message: NO_ANSWER, quoted: false }
  }
}

export const LOG_TYPE_LABEL = {
  ban: "Ban",
  unban: "Unban",
  kick: "Kick",
  mute: "Mute",
  unmute: "Unmute",
  ban_all: "BAN ALL",
  unban_all: "Unban from all groups",
} satisfies Record<LogType, string>

/** What takes someone out is red, what holds them back amber, what gives them back their place green. */
export const LOG_TYPE_TONE = {
  ban: "danger",
  unban: "success",
  kick: "warning",
  mute: "warning",
  unmute: "success",
  ban_all: "danger",
  unban_all: "success",
} as const satisfies Record<LogType, StatusTone>

export const LOG_REVIEW_HINT = {
  permission_missing: "The moderator didn't hold the permission for this action.",
  unverified: "The moderator's permission couldn't be checked at the time.",
} satisfies Record<NonNullable<LogRecord["review"]>, string>

/** Who acted: a person, the bot by itself, or nobody the bot could name. */
export function logActor({ actor, basis }: Pick<LogRecord, "actor" | "basis">) {
  if (actor) return personName(actor)
  return basis === "automatic" ? "Moderation bot" : "Unknown"
}

const SOURCE = {
  join_request: "asked to join",
  member_join: "joined",
  message: "wrote in",
} satisfies Record<NonNullable<ModerationItem["review"]>["source"], string>

const MINUTE_MS = 60_000

/** "10 minutes", "1 day", "1 hour 30 minutes". Past an hour, to the nearest five minutes. */
function lengthOf(ms: number) {
  const exact = Math.max(1, Math.round(ms / MINUTE_MS))
  const minutes = exact < 60 ? exact : Math.round(exact / 5) * 5
  const parts: [number, string][] = [
    [Math.floor(minutes / 1440), "day"],
    [Math.floor((minutes % 1440) / 60), "hour"],
    [minutes % 60, "minute"],
  ]
  return parts.flatMap(([count, unit]) => (count > 0 ? [pluralize(count, unit)] : [])).join(" ")
}

export type BotStep = { step: "muted" | "held" | "not_deleted"; text: string; note?: string }

/**
 * What the filter already did by itself before asking, and for how long. It always deletes the message, so only a failure
 * is worth saying.
 */
export function botSteps(
  { expiresAt, openedAt, resolution, review }: Pick<ModerationItem, "expiresAt" | "openedAt" | "resolution" | "review">,
  now: Date
): BotStep[] {
  if (!review) return []
  const waiting = resolution === null && expiresAt > now
  // Without a message there is no timed mute: the bot lets the person in, but not write.
  if (review.source !== "message")
    return [
      waiting
        ? { step: "held", text: "Writing blocked", note: "until someone decides" }
        : { step: "held", text: "Writing blocked while the card waited" },
    ]
  const steps: BotStep[] = []
  const { messageDeleted, mutedUntil } = review
  if (mutedUntil) {
    const muted: BotStep = {
      step: "muted",
      text: `Muted for ${lengthOf(mutedUntil.getTime() - openedAt.getTime())}`,
    }
    // The decision lifts the mute or replaces it with a ban, so its end only matters before.
    if (waiting) muted.note = `${mutedUntil > now ? "until" : "over since"} ${formatDateTime(mutedUntil)}`
    steps.push(muted)
  }
  if (messageDeleted === false)
    steps.push({
      step: "not_deleted",
      text: "Message not deleted",
      note: "Telegram didn't let the bot: delete it there",
    })
  return steps
}

/** What the person did, as the words between their name and the group's: "wrote in", "joined". */
export function deedOf({ review }: Pick<ModerationItem, "review">) {
  return SOURCE[review?.source ?? "message"]
}
