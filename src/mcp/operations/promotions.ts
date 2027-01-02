import {
  promotionCheckGroupsSchema,
  promotionCommandSchema,
  promotionGroupSearchSchema,
  promotionQueueSchema,
} from "@/features/association-portal/portal.contract"
import {
  checkPromotionGroups,
  getPromotionQueue,
  reviewPortalPromotion,
  searchPromotionGroups,
} from "@/features/association-portal/promotion-review.functions"

import { destructive, read } from "../operation"

/**
 * The reviewers of promotion requests (RRI reg. 4 art. 7 c. 9): `associations:promotions:review`, which
 * `associations:review` alone does not give. Representatives' operations are under associations.promotions.
 */
export const promotionsOperations = [
  read("promotions.queue.list", getPromotionQueue, {
    guard: "associationPromotionReviewMiddleware",
    input: promotionQueueSchema,
    description:
      "Every association's promotion requests, optionally of one status and with the desired date between from and to (ISO instants), each as associations.promotions.get describes it (without the timeline).",
  }),
  destructive("promotions.review", reviewPortalPromotion, {
    guard: "associationPromotionReviewMiddleware",
    input: promotionCommandSchema,
    description:
      'A reviewer\'s command on a promotion request, with its revision: comment (body, internal: true for a note representatives never see), requestChanges (reason), approve (groups: start from the ones the association chose in content.targets, adding, removing or replacing them only as the user says; at least one group for each group target, a Telegram group the bot knows by telegramId or a WhatsApp group of the directory by whatsappId with telegramId null, or a channel by name with telegramId null; for an "other" target the group if it is one, given as above, so look for it first with promotions.groups.search and, for WhatsApp, associations.groups.search; only when it is no group a name with telegramId null, which skips the 15-day rule; refused if a group has a promotion within 15 days, see promotions.groups.check; while credits are on, otherPrices: [{ targetIndex, amount }] in hundredths for every "other" target, refused without one, and the approval debits the association, refused with "Not enough credits" beyond its balance, see associations.credits.rules.get), reject (reason, also after approval; it can\'t be reopened), schedule (at, before the deadline; delivery: "bot", only when the promotion\'s canUseBot is true, lets the bot post in the Telegram groups at that time, while WhatsApp groups and channels stay by hand; without it, or "manual", everything is by hand; refused, like reject, once the bot has posted in a group or may have), retryDelivery (telegramIds of groups whose delivery is "failed": the bot posts there within minutes), settleDelivery (telegramId of a group whose delivery is "unknown", posted, url of the message or null: only from what the user saw in the group, never a guess, since posted: false lets the message go out again), markPublished (at, links per confirmed group by resolutionIndex, which may leave out the ones the bot posted in; notPosted: the resolutionIndex of groups the bot did not post in and nobody will; never refused for the 15-day rule, so check the groups at that time first and point out any conflict). Every decision but retryDelivery and settleDelivery emails the association, as does settling the last group.',
  }),
  read("promotions.groups.check", checkPromotionGroups, {
    guard: "associationPromotionReviewMiddleware",
    input: promotionCheckGroupsSchema,
    description:
      'The 15-day rule for a promotion\'s chosen groups at a time: { conflicts: [{ telegramId, title, promotionId, associationName, at, nextFreeAt }], whatsappConflicts: the same with whatsappId }, both empty when every group is free. Channels are exempt; an "other" target counts when a group is chosen for it.',
  }),
  read("promotions.groups.search", searchPromotionGroups, {
    guard: "associationPromotionReviewMiddleware",
    input: promotionGroupSearchSchema,
    description:
      "Telegram groups the bot knows, by title or label (at least 2 characters): [{ telegramId, title, tag, labels }], to confirm a promotion's target groups; WhatsApp groups through associations.groups.search.",
  }),
]
