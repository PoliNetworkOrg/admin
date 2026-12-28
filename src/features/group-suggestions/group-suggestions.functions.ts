import { createServerFn } from "@tanstack/react-start"

import { adminMiddleware, groupSuggestionsReviewMiddleware, labelsWriteMiddleware } from "@/server/auth.middleware"

import { everySuggestion, groupSuggestionsApi } from "./group-suggestions.api.server"
import { decisionInput, suggestionListInput } from "./group-suggestions.validation"

/** Every pending suggestion the account may decide, for one course, label or group when asked. */
export const getSuggestions = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(suggestionListInput)
  .handler(async ({ data, context }) => everySuggestion(await groupSuggestionsApi(context), data))

export const getSuggestionsPendingCount = createServerFn({ method: "GET" })
  .middleware([groupSuggestionsReviewMiddleware])
  .handler(async ({ context }) => (await (await groupSuggestionsApi(context)).list({ limit: 1 })).total)

/** Applies suggestions, each on its own: the answer says how every one ended, and why it was refused. */
export const acceptSuggestions = createServerFn({ method: "POST" })
  .middleware([groupSuggestionsReviewMiddleware])
  .validator(decisionInput)
  .handler(async ({ data, context }) => (await groupSuggestionsApi(context)).accept(data))

/** Turns suggestions down for good: the matchers don't propose them again. */
export const rejectSuggestions = createServerFn({ method: "POST" })
  .middleware([groupSuggestionsReviewMiddleware])
  .validator(decisionInput)
  .handler(async ({ data, context }) => (await groupSuggestionsApi(context)).reject(data))

/** Looks for new suggestions now, instead of at the nightly run. */
export const runSuggestions = createServerFn({ method: "POST" })
  .middleware([labelsWriteMiddleware])
  .handler(async ({ context }) => (await groupSuggestionsApi(context)).run())
