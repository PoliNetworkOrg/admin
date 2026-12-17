import { createContext, useContext } from "react"

import type { CreditRules } from "./portal.contract"

/**
 * The promotion credit rules (`getCreditRules`) for the pages under an association: null when they could not be read,
 * which the pages treat as credits off, as the backend does for anything it doesn't charge.
 */
const CreditRulesContext = createContext<CreditRules | null>(null)
export const CreditRulesProvider = CreditRulesContext.Provider
export const useCreditRules = () => useContext(CreditRulesContext)
/** Whether credits are on: the Crediti tab, the cost in the form, the price fields, the course discount's hint. */
export const useCreditsEnabled = () => useContext(CreditRulesContext)?.enabled === true
