import { getCreditAccount, getCreditRules } from "@/features/association-portal/credit.functions"
import {
  creditAccountInputSchema,
  promotionCommandSchema,
  promotionCreateSchema,
  promotionExamSearchSchema,
  promotionFreeDateSchema,
  promotionListInputSchema,
  promotionPosterFieldsSchema,
  promotionTargetGroupSearchSchema,
  refSchema,
} from "@/features/association-portal/portal.contract"
import { getPortalCourses, getPortalHome } from "@/features/association-portal/portal.functions"
import {
  changePortalPromotion,
  createPortalPromotion,
  getPortalPromotion,
  getPortalPromotions,
  getPromotionFreeDate,
  searchPromotionExams,
  searchPromotionTargetGroups,
  uploadPromotionPoster,
} from "@/features/association-portal/promotion.functions"

import { destructive, read, write } from "../operation"

const PROMOTION =
  "A promotion request: { id, associationId, associationName, eventId, status: draft | submitted | changes_requested | approved | scheduled | published | rejected | withdrawn, revision, content: { title, text, link, poster, targets, desiredAt, deadlineAt, noteForReviewers }, resolution: { groups: [{ targetIndex, telegramId (null for a WhatsApp group or a channel), whatsappId (only a WhatsApp group), title }] } after approval, unlinkedGroups: [{ targetIndex, platform, id }] (only for reviewers, from associations.promotions.get: chosen groups the directory doesn't link to their target, to look at), scheduledAt, published: { at, links }, transitions, canEdit, canSubmit, canWithdraw, canComment }."

export const associationsOperations = [
  read("associations.courses.list", getPortalCourses, {
    guard: "associationSelfMiddleware",
    description:
      "Politecnico's degree courses and campuses an association profile may name (polimi_courses): { courses: [{ code, name, level, school, regulation, campuses, active }], campuses }. A degree under two regulations has two codes with the same name, level and school: prefer regulation 96/23, as 270 is being phased out. Courses no longer offered (active: false) appear only when a profile the account can see lists them.",
  }),
  read("associations.home.get", getPortalHome, {
    guard: "associationSelfMiddleware",
    description:
      'What needs the account\'s attention in the association portal ("Da fare"), computed by the backend from current state: { items: [{ kind, associationId, associationName, targetId, urgency: action | todo | info, at }], counters }. Items cover only the associations the account represents or its own requests; counters (submitted profiles, registrations, access requests, events, and later promotions and handovers) only for approvers, each only with the permission that reviews it, otherwise null.',
  }),

  // Promotion requests (RRI reg. 4 art. 7): the association's representatives, by their approved representation.
  read("associations.promotions.list", getPortalPromotions, {
    guard: "associationSelfMiddleware",
    input: promotionListInputSchema,
    description: `An association's promotion requests, for its representatives and approvers. ${PROMOTION}`,
  }),
  read("associations.promotions.get", getPortalPromotion, {
    guard: "associationSelfMiddleware",
    input: refSchema,
    description: `One promotion request with its timeline (comments; reviewers' internal notes only for reviewers). ${PROMOTION}`,
  }),
  read("associations.exams.search", searchPromotionExams, {
    guard: "associationSelfMiddleware",
    input: promotionExamSearchSchema,
    description:
      "Politecnico exams for an examGroup target, by name or code, optionally of one course: [{ examCode, nameIt, nameEn, courses }] (courses: those whose tracks list the exam, for the course discount).",
  }),
  read("associations.groups.search", searchPromotionTargetGroups, {
    guard: "associationSelfMiddleware",
    input: promotionTargetGroupSearchSchema,
    description:
      "PoliNetwork's Telegram (tg) and WhatsApp (wa) groups by title or label (at least 2 characters), to choose in a promotion's targets for an active association the account represents: [{ platform, id, title, labels }], at most 20, never the hidden ones.",
  }),
  read("associations.promotions.freeDate", getPromotionFreeDate, {
    guard: "associationSelfMiddleware",
    input: promotionFreeDateSchema,
    description:
      "The first time, at or after `at`, that the 15-day rule leaves free in all the groups together, and in each: { at, groups: [{ platform, id, freeAt }] }. It never says which association holds a group. A later desired date is only a suggestion: the reviewers' approval is what the rule refuses.",
  }),
  write("associations.promotions.create", createPortalPromotion, {
    guard: "associationSelfMiddleware",
    input: promotionCreateSchema,
    description:
      "Create a promotion request as a draft, for an active association the account represents; with eventId, from one of its published events (or one it confirmed as co-organizer). The client picks the id, so a retry finds the request already made. Targets: courseAll, courseBroadcast, levelGeneral, examGroup, poliassociazioni, other; courseAll, levelGeneral and examGroup may name the groups to post in (groups: [{ platform, id, title }] from associations.groups.search, each once in a request, at most 100), and leave the choice to the reviewers otherwise; at most 4096 characters of text, 1024 with a poster; the desired date at least 3 days ahead when sent.",
  }),
  destructive("associations.promotions.change", changePortalPromotion, {
    guard: "associationSelfMiddleware",
    input: promotionCommandSchema,
    description:
      "A representative's command on a promotion request, with its revision: save (content), submit (responsibles only: sends it to PoliNetwork), withdraw (closes it; it can't be reopened), comment (body). Reviewers' actions go through promotions.review.",
  }),
  write("associations.promotions.uploadPoster", uploadPromotionPoster, {
    guard: "associationSelfMiddleware",
    input: promotionPosterFieldsSchema,
    files: [{ field: "file", required: true, description: "One PNG or JPEG poster, at most 5 MB." }],
    description:
      "Upload a poster for a promotion request of an association the account represents: returns its URL, to put in content.poster.",
  }),

  // Promotion credits (RRI reg. 4 art. 7, off until the Direttivo turns them on); amounts in hundredths of a credit.
  read("associations.credits.rules.get", getCreditRules, {
    guard: "associationSelfMiddleware",
    description:
      'The promotion credit rules: { enabled, semesterGrant, semesterStarts: [{ month, day }], costs: { levelGeneral, courseAll, examGroup, courseBroadcast, poliassociazioni }, ownCourseMultiplierPercent, bonus: { amount, courseCodes }, sanctionSemesters }. Amounts in hundredths (150 = 1.5 credits); "other" targets are priced by the reviewer. With enabled false nothing is charged.',
  }),
  read("associations.credits.account.get", getCreditAccount, {
    guard: "associationSelfMiddleware",
    input: creditAccountInputSchema,
    description:
      "An association's promotion credits, for its representatives, approvers, promotion reviewers and credit managers: { period (last semester opened), balance: { general, bonus }, expected: { general, bonus } (what its submitted requests are estimated to take from each), courses, sanction, entries: [{ period, kind: grant | bonus | expiry | debit | reversal | adjustment | sanction, bucket, amount (signed hundredths), promotionId, promotionTitle, reason, at }] } newest first.",
  }),
]
