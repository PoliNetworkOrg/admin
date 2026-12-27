import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"

import { SUGGESTION_KINDS, SUGGESTION_STATUSES } from "./types"

type Groups = ApiInput["groups"]

/** What one accept or reject call takes: the page sends a longer selection in several calls. */
export const DECISION_MAX = 100

const suggestionId = z.number().int().positive()
const platform = z.enum(["tg", "wa"])
const groupId = z.number().int()
const courseCode = z.number().int().positive()

export const suggestionListInput = z.object({
  status: z.enum(SUGGESTION_STATUSES).optional().describe("Pending when left out"),
  courseCode: courseCode.optional(),
  kinds: z.array(z.enum(SUGGESTION_KINDS)).min(1).optional(),
  group: z.object({ platform, groupId }).optional(),
  label: z.string().min(1).max(128).optional(),
}) satisfies z.ZodType<Groups["suggestions"]["list"]>

export const decisionInput = z.object({
  ids: z
    .array(suggestionId)
    .min(1)
    .max(DECISION_MAX)
    .refine((ids) => new Set(ids).size === ids.length, "Each suggestion once"),
}) satisfies z.ZodType<Groups["suggestions"]["acceptMany"]>

export const courseExamsInput = z.object({ courseCode }) satisfies z.ZodType<Groups["exams"]["byCourse"]>

export const groupExamsInput = z.object({ platform, groupId }) satisfies z.ZodType<Groups["exams"]["forGroup"]>

const examCode = z.string().regex(/^\d{6}$/, "An exam code has six digits")

export const linkExamInput = z.object({
  platform,
  groupId,
  examCode,
  courseCode: courseCode
    .nullable()
    .default(null)
    .describe("Only when the group is for this course's edition of the exam; null for every course's"),
}) satisfies z.ZodType<Groups["exams"]["link"]>

export const unlinkExamInput = z.object({ platform, groupId, examCode }) satisfies z.ZodType<Groups["exams"]["unlink"]>
