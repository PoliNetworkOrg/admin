import { createServerFn } from "@tanstack/react-start"

import { associationCreditsManageMiddleware, associationSelfMiddleware } from "@/server/auth.middleware"

import { CREDIT_UNCERTAIN } from "./portal-credits"
import { portalSubmissionError } from "./portal-errors"
import { portalCreditsApi } from "./portal.api.server"
import {
  creditAccountInputSchema,
  creditAdjustSchema,
  creditOpenPeriodSchema,
  creditSanctionInputSchema,
  creditSaveRulesSchema,
} from "./portal.contract"

// Promotion credits (backend#280, RRI reg. 4 art. 7). The rules and an association's account reach every signed-in
// account: the backend answers the account only to that association's representatives, approvers, promotion reviewers
// and credit managers. Everything else is the credit managers' (`admin:access` and `associations:credits:manage`).

/** The backend's refusal in Italian, or `fallback`. */
const failure = (message: string, fallback: string) => new Error(portalSubmissionError(message, fallback))

/** The current rules: whether credits are on, the costs, the semesters, the bonus courses. */
export const getCreditRules = createServerFn()
  .middleware([associationSelfMiddleware])
  .handler(({ context }) => portalCreditsApi(context).rules())
/** An association's balance per bucket, its last opened semester, expected usage and movements, newest first. */
export const getCreditAccount = createServerFn()
  .middleware([associationSelfMiddleware])
  .validator(creditAccountInputSchema)
  .handler(({ context, data }) => portalCreditsApi(context).account(data))
/** Every registered association's balances and last grant, and the semesters opened. */
export const getCreditOverview = createServerFn()
  .middleware([associationCreditsManageMiddleware])
  .handler(({ context }) => portalCreditsApi(context).overview())
/** A new version of the rules, refused if they changed since `from`: past movements keep what they were. */
export const saveCreditRules = createServerFn({ method: "POST" })
  .middleware([associationCreditsManageMiddleware])
  .validator(creditSaveRulesSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalCreditsApi(context).saveRules(data)
    } catch (error) {
      console.error(error)
      throw failure(
        error instanceof Error ? error.message : "",
        "Impossibile salvare le regole. Ricarica la pagina e riprova."
      )
    }
  })
/** The semester's grant to every registered association; with `dryRun`, only the counts. */
export const openCreditPeriod = createServerFn({ method: "POST" })
  .middleware([associationCreditsManageMiddleware])
  .validator(creditOpenPeriodSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalCreditsApi(context).openPeriod(data)
    } catch (error) {
      console.error(error)
      throw failure(
        error instanceof Error ? error.message : "",
        "Impossibile aprire il semestre. Ricarica la pagina e riprova."
      )
    }
  })
/**
 * ± credits in one bucket, with a reason the association's representatives read; never below zero. Sent again with the
 * same `id`, it is recorded once.
 */
export const adjustCredits = createServerFn({ method: "POST" })
  .middleware([associationCreditsManageMiddleware])
  .validator(creditAdjustSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalCreditsApi(context).adjust(data)
    } catch (error) {
      console.error(error)
      throw failure(error instanceof Error ? error.message : "", CREDIT_UNCERTAIN.adjust)
    }
  })
/** RRI c. 10: zeroes the association's credits and skips its next grants. Emails its responsibles, once per `id`. */
export const sanctionCredits = createServerFn({ method: "POST" })
  .middleware([associationCreditsManageMiddleware])
  .validator(creditSanctionInputSchema)
  .handler(async ({ context, data }) => {
    try {
      return await portalCreditsApi(context).sanction(data)
    } catch (error) {
      console.error(error)
      throw failure(error instanceof Error ? error.message : "", CREDIT_UNCERTAIN.sanction)
    }
  })
