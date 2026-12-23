import { z } from "zod"

/**
 * The Telegram moderation contract: a copy of the backend's `src/moderation/contract.ts` (what the dashboard reads of
 * it) and of `tg.auditLog.list`. Change it there first, then copy it here.
 *
 * An item is a card the bot posted for the moderators in the log group: a user's report, a campaign spam review, or a
 * message sent thanks to a grant. It is open until someone decides, in Telegram or here, or until it expires.
 */
export const ITEM_KINDS = ["report", "campaign_review", "granted_message"] as const
export type ItemKind = (typeof ITEM_KINDS)[number]

export const ITEM_ACTIONS = ["ignore", "delete", "kick", "ban", "ban_all", "confirm", "release", "interrupt"] as const
export type ItemAction = (typeof ITEM_ACTIONS)[number]

const ITEM_OUTCOMES = [
  "ignored",
  "deleted",
  "kicked",
  "banned",
  // Kicking found the person banned already: the ban stays.
  "already_banned",
  "ban_all",
  "confirmed",
  "released",
  // A newer review of the same person in the same group took its place.
  "superseded",
  // Every action of the card was taken, or it was decided in a way the bot no longer knows.
  "handled",
] as const
export type ItemOutcome = (typeof ITEM_OUTCOMES)[number]

/** A name is null when neither the item nor the bot's users have it any more. */
const personSchema = z.object({ id: z.number(), name: z.string().nullable(), username: z.string().nullable() })
export type ItemPerson = z.infer<typeof personSchema>

const messageSchema = z.object({
  /** The text or the caption; null for a message without one. */
  text: z.string().nullable(),
  /** What it carries besides the text, e.g. "photo", which only Telegram shows. */
  media: z.string().nullable(),
  sentAt: z.date(),
  /** Null once deleted. */
  url: z.string().nullable(),
})

const reviewSchema = z.object({
  source: z.enum(["join_request", "member_join", "message"]),
  suspicion: z.enum(["high", "medium", "low"]),
  /** Why the filter flagged it, and what the text is about, in the sentences of the bot's card. */
  reasons: z.array(z.string()),
  topics: z.array(z.string()),
  hiddenLinks: z.array(z.string()),
  /** The text before an edit turned it into this one; `originalText` is null when the bot no longer has it. */
  edit: z.object({ originalText: z.string().nullable(), secondsAfterPost: z.number() }).nullable(),
  /** False when Telegram refused to delete the message: a moderator has to. Null without a message. */
  messageDeleted: z.boolean().nullable(),
  attempts: z.number(),
  firstAttemptAt: z.date().nullable(),
  mutedUntil: z.date().nullable(),
  joinedAt: z.date().nullable(),
})
export type ItemReview = z.infer<typeof reviewSchema>

const itemSchema = z.object({
  id: z.string(),
  kind: z.enum(ITEM_KINDS),
  openedAt: z.date(),
  expiresAt: z.date(),
  target: personSchema,
  chat: z.object({ id: z.number(), title: z.string().nullable() }),
  reporter: personSchema.nullable(),
  /** The card in the log group. */
  cardUrl: z.string().nullable(),
  message: messageSchema.nullable(),
  review: reviewSchema.nullable(),
  /** The backend deletes the message and the review some days after the item ended. */
  contentCleared: z.boolean(),
  /** Actions already taken on a card that stays open (a message sent with a grant). */
  done: z.array(z.enum(ITEM_ACTIONS)),
  /** Null while the item is open, and when it expired without a decision. */
  resolution: z
    .object({
      outcome: z.enum(ITEM_OUTCOMES),
      at: z.date(),
      via: z.enum(["telegram", "dashboard"]),
      /** Null when the bot closed it itself. */
      by: z.object({ id: z.number(), name: z.string().nullable() }).nullable(),
    })
    .nullable(),
  /** What the viewer may do now, from their permissions; empty once the item ended. */
  actions: z.array(z.enum(ITEM_ACTIONS)),
})
export type ModerationItem = z.infer<typeof itemSchema>

const itemCursorSchema = z.object({ at: z.date(), id: z.string() })
export type ItemCursor = z.infer<typeof itemCursorSchema>

export const itemPageSchema = z.object({ items: z.array(itemSchema), nextCursor: itemCursorSchema.nullable() })
export type ItemPage = z.infer<typeof itemPageSchema>

export const itemListInputSchema = z.object({
  /** `open`: waiting for a moderator. `ended`: decided, superseded or expired. */
  state: z.enum(["open", "ended"]),
  kind: z.enum(ITEM_KINDS).optional(),
  /** The previous page's `nextCursor`. */
  cursor: itemCursorSchema.optional(),
})
export type ItemListInput = z.infer<typeof itemListInputSchema>

export const openCountsSchema = z.object({
  report: z.number(),
  campaign_review: z.number(),
  granted_message: z.number(),
})
export type OpenCounts = z.infer<typeof openCountsSchema>

export const actInputSchema = z.object({
  id: z.string().min(1).max(64),
  action: z.enum(ITEM_ACTIONS),
})
export type ActInput = z.infer<typeof actInputSchema>

export const actResultSchema = z.object({
  /**
   * Null when the action took effect. Otherwise:
   * - `refused`: the bot did not do it, and `message` says why.
   * - `gone`: the bot no longer has the card.
   * - `ended`: someone had already decided.
   * - `unavailable`: the bot can't read the card right now; nothing happened.
   * - `offline`: no bot is connected; nothing happened.
   * - `timeout`: the bot did not answer in time; the action may still have run.
   */
  error: z.enum(["refused", "gone", "unavailable", "ended", "offline", "timeout"]).nullable(),
  /** The bot's own words, as its button would show them. */
  message: z.string().nullable(),
  item: itemSchema,
})
export type ActResult = z.infer<typeof actResultSchema>

/**
 * The dashboard's own, not the backend's: why the backend refused before it asked the bot, so nothing happened. It is
 * returned because in the browser a thrown one looks like a proxy's error page, after which the bot may have acted.
 */
export type ActRefusal = { refusal: string }

export const LOG_TYPES = ["ban", "unban", "kick", "mute", "unmute", "ban_all", "unban_all"] as const
export type LogType = (typeof LOG_TYPES)[number]

const logRecordSchema = z.object({
  id: z.number(),
  createdAt: z.date(),
  type: z.enum(LOG_TYPES),
  target: z.object({ id: z.number(), name: z.string().nullable() }),
  /** Null for the actions on every group. */
  group: z.object({ id: z.number(), title: z.string().nullable() }).nullable(),
  until: z.date().nullable(),
  reason: z.string().nullable(),
  /** Why the actor was allowed to act, e.g. "idp_permission" or "automatic". */
  basis: z.string(),
  /** Flagged for a human look: the moderator lacked the permission, or it couldn't be checked. */
  review: z.enum(["permission_missing", "unverified"]).nullable(),
  /** Null for an automatic action, and for one made in Telegram whose author is unknown. */
  actor: z.object({ id: z.number(), name: z.string().nullable() }).nullable(),
})
export type LogRecord = z.infer<typeof logRecordSchema>

export const logPageSchema = z.object({ records: z.array(logRecordSchema), nextCursor: z.number().nullable() })
export type LogPage = z.infer<typeof logPageSchema>

export const LOG_VIEWS = ["people", "automatic", "review"] as const
export const logInputSchema = z.object({
  type: z.enum(LOG_TYPES).optional(),
  /** Only what people did, only what the bot did by itself, or only the records flagged for a look. */
  view: z.enum(LOG_VIEWS).optional(),
  /** The previous page's `nextCursor`. */
  cursor: z.number().int().positive().optional(),
})
export type LogInput = z.infer<typeof logInputSchema>
