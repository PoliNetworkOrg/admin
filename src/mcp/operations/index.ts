import type { Operation } from "../operation"
import { acknowledgementsOperations } from "./acknowledgements"
import { auditOperations } from "./audit"
import { esignOperations } from "./esign"
import { labelsOperations } from "./labels"
import { microsoft365Operations } from "./microsoft365"
import { overviewOperations } from "./overview"
import { peopleOperations } from "./people"
import { regulationsOperations } from "./regulations"
import { reportsOperations } from "./reports"
import { sociOperations } from "./soci"
import { telegramOperations } from "./telegram"
import { websiteOperations } from "./website"
import { whatsappOperations } from "./whatsapp"

/**
 * Every dashboard operation the admin MCP offers, one per server function. `tests/mcp.test.mjs` fails when a server
 * function is neither here nor in `MCP_EXCLUDED`, so a new dashboard feature reaches the MCP with it.
 */
export const OPERATIONS: readonly Operation[] = [
  ...overviewOperations,
  ...telegramOperations,
  ...whatsappOperations,
  ...labelsOperations,
  ...websiteOperations,
  ...acknowledgementsOperations,
  ...reportsOperations,
  ...microsoft365Operations,
  ...peopleOperations,
  ...sociOperations,
  ...esignOperations,
  ...regulationsOperations,
  ...auditOperations,
]

/** Server functions the MCP deliberately leaves out (`file#export`), each with the reason. */
export const MCP_EXCLUDED = {
  "src/features/association-portal/portal.functions.ts#getPortal":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#getPortalDirectory":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#getPortalAssociation":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#getPortalInvitation":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#createPortalAssociation":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#changePortalAssociation":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#acceptPortalInvitation":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#uploadPortalLogo":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal-review.functions.ts#reviewPortalAssociation":
    "Approving a representative means checking their identity through an official channel of the association: a person's decision, made in the dashboard.",
  "src/features/association-portal/portal-review.functions.ts#resolvePortalRoleIssue":
    "Retrying or dismissing a representative role change follows the Direttivo checking the person in Auth: a decision made in the dashboard, next to the approvals.",
  "src/features/association-portal/credit.functions.ts#getPortalCredits":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/event.functions.ts#changePortalEvent":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/event.functions.ts#createPortalEvent":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/event.functions.ts#getPortalEvent":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/event.functions.ts#getPortalEvents":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#getPortalCatalogue":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#getPortalHome":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal-review.functions.ts#getCreditConfig":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#getPortalEventQueue":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#getPortalPromotionQueue":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#grantSemesterCredits":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#operateCredits":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#reviewPortalEvent":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#reviewPortalPromotion":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#saveCreditConfig":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/portal-review.functions.ts#savePortalCatalogue":
    "An association approval by the Direttivo (catalogue, promotion and event queues, credits): a person's decision, made in the dashboard next to the other approvals.",
  "src/features/association-portal/promotion.functions.ts#changePortalPromotion":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/promotion.functions.ts#createPortalPromotion":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/promotion.functions.ts#getPortalPromotion":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/promotion.functions.ts#getPortalPromotions":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/promotion.functions.ts#uploadPortalPoster":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/auth/auth.functions.ts#getSessionState": "Browser session plumbing; whoami describes the MCP caller.",
  "src/features/auth/auth.functions.ts#getDashboardAccess":
    "Browser session plumbing; whoami describes the MCP caller.",
  "src/features/auth/auth.functions.ts#getIdpLinks":
    "Links for the browser to PoliNetwork Auth's account and /link pages.",
  "src/features/auth/auth.functions.ts#refreshMyAccess":
    "Browser session plumbing: drops the session's cached access after a login method was linked.",
  "src/features/people/people-self.functions.ts#updateMyChecklist":
    "My area's display choices for the browser's setup checklist; people.me.area shows the account's setup.",
  "src/features/regulations/regulations-editor.functions.ts#issueCollabTicket":
    "A single-use websocket ticket for the browser's editor; regulations.drafts.readSource, editSource and comments.createOnText ask for one and use it.",
} satisfies Record<string, string>
