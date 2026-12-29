import {
  adjustCredits,
  getCreditOverview,
  openCreditPeriod,
  sanctionCredits,
  saveCreditRules,
} from "@/features/association-portal/credit.functions"
import {
  creditAdjustSchema,
  creditOpenPeriodSchema,
  creditSanctionInputSchema,
  creditSaveRulesSchema,
} from "@/features/association-portal/portal.contract"

import { destructive, read, write } from "../operation"

/**
 * The credit managers (`associations:credits:manage`, the Direttivo): the rules, each semester's grant, adjustments and
 * sanctions. Amounts are integers in hundredths of a credit. Representatives read their account through
 * associations.credits.account.get.
 */
export const creditsOperations = [
  read("credits.overview.get", getCreditOverview, {
    guard: "associationCreditsManageMiddleware",
    description:
      "Every registered association's credits: { current (the semester running today, by its first day), open, periods: [{ period, openedAt, openedByName }], associations: [{ associationId, name, general, bonus, lastGrant, sanctionedUntil }] }.",
  }),
  write("credits.rules.save", saveCreditRules, {
    guard: "associationCreditsManageMiddleware",
    input: creditSaveRulesSchema,
    description:
      "Save the whole credit rules (rules) in place of the ones the change was made on (from, exactly as associations.credits.rules.get returned them; enabled only reports the switch association-credits: send it as it was read, changing it is refused). Refused with a conflict if the rules changed meanwhile: read them again and redo the change. A new version: past movements are not recalculated.",
  }),
  destructive("credits.periods.open", openCreditPeriod, {
    guard: "associationCreditsManageMiddleware",
    input: creditOpenPeriodSchema,
    description:
      "Open a semester (period: its first day, one of the rules' semesterStarts, not in the future): every registered association's leftover credits expire and it gets the semester's grant, plus the bonus for an eligible course; sanctioned ones get nothing. It can't be undone: run it with dryRun: true first, which returns { alreadyOpen, granted, bonus, sanctioned } and changes nothing.",
  }),
  write("credits.adjust", adjustCredits, {
    guard: "associationCreditsManageMiddleware",
    input: creditAdjustSchema,
    description:
      "Add or remove credits in one bucket (general or bonus) of an association, in signed hundredths, with a reason its representatives read. Never below zero. id: a new UUID per adjustment; retry an uncertain outcome with the same id and values, recorded once.",
  }),
  destructive("credits.sanction", sanctionCredits, {
    guard: "associationCreditsManageMiddleware",
    input: creditSanctionInputSchema,
    description:
      "Sanction an association (RRI reg. 4 art. 7 c. 10): its credits go to zero now and the next sanctionSemesters grants are skipped; its responsibles are emailed with the reason. id: a new UUID per sanction; retry an uncertain outcome with the same id, which counts once. It can't be undone.",
  }),
]
