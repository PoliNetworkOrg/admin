import { createServerFn } from "@tanstack/react-start"

import { adminMiddleware, labelsWriteMiddleware } from "@/server/auth.middleware"

import { groupSuggestionsApi } from "./group-suggestions.api.server"
import { courseExamsInput, groupExamsInput, linkExamInput, unlinkExamInput } from "./group-suggestions.validation"

/** Politecnico's courses, as the exam catalogue knows them. */
export const getExamCourses = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await groupSuggestionsApi(context)).courses())

/** A course's exams by track and study year, each with the groups linked to it; null when it has none this year. */
export const getCourseExams = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(courseExamsInput)
  .handler(async ({ data, context }) => (await groupSuggestionsApi(context)).courseExams(data))

/** The exams one group is linked to. */
export const getGroupExams = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(groupExamsInput)
  .handler(async ({ data, context }) => (await groupSuggestionsApi(context)).groupExams(data))

/** Every Telegram and WhatsApp group, by title, for choosing one to link. */
export const getLinkableGroups = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await groupSuggestionsApi(context)).groups())

/** Links a group to an exam, or changes which course's edition it is for. A pending suggestion of it is accepted. */
export const linkExam = createServerFn({ method: "POST" })
  .middleware([labelsWriteMiddleware])
  .validator(linkExamInput)
  .handler(async ({ data, context }) => (await groupSuggestionsApi(context)).link(data))

/** Unlinks a group from an exam, and the matchers don't propose it again. */
export const unlinkExam = createServerFn({ method: "POST" })
  .middleware([labelsWriteMiddleware])
  .validator(unlinkExamInput)
  .handler(async ({ data, context }) => (await groupSuggestionsApi(context)).unlink(data))
