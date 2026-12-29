import type { TgModerationAction, TgModerationItem, TgModerationKind } from "@polinetwork/backend"

import type { ApiInput, ApiOutput } from "@/lib/api/types"

import { everyMember } from "../../../lib/api/every-member.ts"

/*
 * Telegram moderation's types (`tg.moderation` and `tg.auditLog.list`), from `@polinetwork/backend`. The inputs the
 * dashboard validates are in `moderation.validation.ts`.
 */

type Output = ApiOutput["tg"]

/**
 * A card the bot posted for the moderators in the log group: a user's report, a campaign spam review, or a message sent
 * thanks to a grant. It is open until someone decides, in Telegram or here, or until it expires.
 *
 * - A `name` is null when neither the item nor the bot's users have it any more.
 * - `message.media` is what it carries besides the text, e.g. "photo", which only Telegram shows; its `url` is null once
 *   deleted.
 * - `review.messageDeleted` is false when Telegram refused to delete the message: a moderator has to. Null without one.
 * - `contentCleared`: the backend deletes the message and the review some days after the item ended.
 * - `done`: actions already taken on a card that stays open (a message sent with a grant).
 * - `resolution` is null while the item is open, and when it expired without a decision; its `by` is null when the bot
 *   closed it itself.
 * - `actions`: what the viewer may do now, from their permissions; empty once the item ended.
 * - `message.translation`: the message in English, for a report or a review of one in neither Italian nor English. The
 *   backend makes it when the bot posts the card; null or missing when there is none.
 */
export type ModerationItem = Omit<TgModerationItem, "message"> & {
  // TODO: back to `TgModerationItem` once `@polinetwork/backend` has `translation`.
  message: (NonNullable<TgModerationItem["message"]> & { translation?: ItemTranslation | null }) | null
}
/** `from` is the language the message was in, as a BCP 47 tag such as "fr" or "zh-Hans". */
export type ItemTranslation = { text: string; from: string }
export type ItemKind = TgModerationKind
export type ItemAction = TgModerationAction
/**
 * How an item ended. `already_banned`: kicking found the person banned already, and the ban stays. `superseded`: a newer
 * review of the same person in the same group took its place. `handled`: every action of the card was taken, or it was
 * decided in a way the bot no longer knows.
 */
export type ItemOutcome = NonNullable<ModerationItem["resolution"]>["outcome"]
export type ItemPerson = ModerationItem["target"]
export type ItemReview = NonNullable<ModerationItem["review"]>

export type ItemPage = Output["moderation"]["list"]
export type ItemCursor = NonNullable<ItemPage["nextCursor"]>
export type OpenCounts = Output["moderation"]["openCounts"]

/**
 * What came of pressing a button: `message` is the bot's own words, as its button would show them, and `error` is null
 * when the action took effect. Otherwise:
 * - `refused`: the bot did not do it, and `message` says why.
 * - `gone`: the bot no longer has the card.
 * - `ended`: someone had already decided.
 * - `unavailable`: the bot can't read the card right now; nothing happened.
 * - `offline`: no bot is connected; nothing happened.
 * - `timeout`: the bot did not answer in time; the action may still have run.
 */
export type ActResult = Output["moderation"]["act"]

/**
 * The dashboard's own, not the backend's: why the backend refused before it asked the bot, so nothing happened. It is
 * returned because in the browser a thrown one looks like a proxy's error page, after which the bot may have acted.
 */
export type ActRefusal = { refusal: string }

export type LogPage = Output["auditLog"]["list"]
/**
 * One ban, kick or mute. `group` is null for the actions on every group, `actor` for an automatic action and for one
 * made in Telegram whose author is unknown. `basis` is why the actor was allowed to act; `review` flags the record for a
 * human look: the moderator lacked the permission, or it couldn't be checked.
 */
export type LogRecord = LogPage["records"][number]
export type LogType = NonNullable<NonNullable<ApiInput["tg"]["auditLog"]["list"]>["type"]>

export const ITEM_KINDS = everyMember<ItemKind>()(["report", "campaign_review", "granted_message"])
export const ITEM_ACTIONS = everyMember<ItemAction>()([
  "ignore",
  "delete",
  "kick",
  "ban",
  "ban_all",
  "confirm",
  "release",
  "interrupt",
])
export const LOG_TYPES = everyMember<LogType>()(["ban", "unban", "kick", "mute", "unmute", "ban_all", "unban_all"])
/** Only what people did, only what the bot did by itself, or only the records flagged for a look. */
export const LOG_VIEWS = ["people", "automatic", "review"] as const
