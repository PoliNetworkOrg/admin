import type { Operation } from "../operation"
import { acknowledgementsOperations } from "./acknowledgements"
import { associationsOperations } from "./associations"
import { auditOperations } from "./audit"
import { creditsOperations } from "./credits"
import { esignOperations } from "./esign"
import { labelsOperations } from "./labels"
import { microsoft365Operations } from "./microsoft365"
import { overviewOperations } from "./overview"
import { peopleOperations } from "./people"
import { projectPortalOperations } from "./project-portal"
import { promotionsOperations } from "./promotions"
import { regulationsOperations } from "./regulations"
import { reportsOperations } from "./reports"
import { sociOperations } from "./soci"
import { switchesOperations } from "./switches"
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
  ...associationsOperations,
  ...promotionsOperations,
  ...creditsOperations,
  ...reportsOperations,
  ...microsoft365Operations,
  ...peopleOperations,
  ...sociOperations,
  ...esignOperations,
  ...regulationsOperations,
  ...projectPortalOperations,
  ...auditOperations,
  ...switchesOperations,
]

/** Server functions the MCP deliberately leaves out (`file#export`), each with the reason. */
export const MCP_EXCLUDED = {
  "src/features/telegram/moderation/moderation.functions.ts#getModerationOpenCounts":
    "The counts on the browser's Moderation tabs; telegram.moderation.open returns them with the cards.",
  "src/features/acknowledgements/acknowledgements.functions.ts#getAcknowledgementPeople":
    "People's names as suggestions for the browser's Ringraziamenti name field; people.persons.list lists People records.",
  "src/features/association-portal/portal.functions.ts#getPortal":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#getMyPortalAssociations":
    "A slice of getPortal for the browser's My area card (the account's own associations); the MCP's associations.home.get already says what waits on the account.",
  "src/features/association-portal/portal.functions.ts#getPortalDirectory":
    "Association portal self-service: representatives, who usually have no PoliNetwork account, apply and edit in the browser.",
  "src/features/association-portal/portal.functions.ts#getPortalSupportContacts":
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
  "src/features/association-portal/portal-review.functions.ts#setPortalSupportContacts":
    "The contacts applicants write to are part of the association portal, set by the Direttivo in the browser.",
  "src/features/association-portal/event.functions.ts#getPortalEvents":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/event.functions.ts#getPortalEvent":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/event.functions.ts#createPortalEvent":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/event.functions.ts#changePortalEvent":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/event.functions.ts#uploadPortalPoster":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/portal-review.functions.ts#getPortalEventQueue":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/portal-review.functions.ts#getPortalEventsPendingCount":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/portal-review.functions.ts#getPortalRequestsPendingCount":
    "The navigation's counter of association requests, which the Direttivo decides in the browser.",
  "src/features/association-portal/portal-review.functions.ts#reviewPortalEvent":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/association-portal/portal-review.functions.ts#createPoliNetworkEvent":
    "Association calendar events are proposed and reviewed by representatives and the Direttivo in the browser, like the rest of the association portal.",
  "src/features/project-portal/project-review.functions.ts#approveProjectRequest":
    "Approving makes a claim's or a new project's requester an owner once the IT Lead has verified them through the channel they chose, and puts a new project or a change online: a person's decision, made in the dashboard after reading the comparison.",
  "src/features/project-portal/project-invitation.functions.ts#getProjectInvitation":
    "An invitation's landing page reads it through the browser's sealed one-hour cookie, never the token, which only the invited person's email holds: opened from the email's link, in the browser.",
  "src/features/project-portal/project-invitation.functions.ts#acceptProjectInvitation":
    "Accepting an invitation needs the browser's sealed cookie from the email's link, and makes the signed-in account an owner or opens a claim: the invited person's own step, in the browser.",
  "src/features/project-portal/project-review.functions.ts#addProjectOwner":
    "Adding an owner gives an account the project at once, on the IT Lead's own check of who uses the address: a person's decision, made in the dashboard.",
  "src/features/switches/switches.functions.ts#setSwitch":
    "Turning production features on or off is a person's decision, made in the dashboard. Agents only read the switches.",
  "src/features/switches/switches.functions.ts#previewSwitch":
    "The count a person reads before turning on a switch that deletes data: turning production features on or off is a person's decision, made in the dashboard.",
  "src/features/auth/auth.functions.ts#getSessionState": "Browser session plumbing; whoami describes the MCP caller.",
  "src/features/auth/auth.functions.ts#getDashboardAccess":
    "Browser session plumbing; whoami describes the MCP caller.",
  "src/features/auth/auth.functions.ts#getIdpLinks":
    "Links for the browser to PoliNetwork Auth's account and /link pages.",
  "src/features/auth/auth.functions.ts#refreshMyAccess":
    "Browser session plumbing: drops the session's cached access after a login method was linked.",
  "src/features/person/person.functions.ts#getPersonByRecord":
    "The browser's person page, one person's records joined in one read; people.persons.get returns the record with its socio, soci.socios.get the register entry.",
  "src/features/person/person.functions.ts#getPersonBySocio":
    "The browser's person page, one person's records joined in one read; soci.socios.get returns the register entry with its People record, people.persons.get that record.",
  "src/features/person/person.functions.ts#getPersonByMember":
    "The browser's person page, one person's records joined in one read; microsoft365.members.list returns the account, soci.socios.get and people.persons.get the rest.",
  "src/features/person/person.functions.ts#getDirectoryAccount":
    "One account of the directory for the browser's person page; microsoft365.members.list returns them all.",
  "src/features/people/people-self.functions.ts#updateMyChecklist":
    "My area's display choices for the browser's setup checklist; people.me.area shows the account's setup.",
  "src/features/favorites/favorites.functions.ts#getMyFavorites":
    "The pages the person keeps in the browser's sidebar: display only, nothing an agent works with.",
  "src/features/favorites/favorites.functions.ts#setFavorite":
    "The pages the person keeps in the browser's sidebar: display only, nothing an agent works with.",
  "src/features/search/search.functions.ts#getSearchSource":
    "The browser's search index, one compact list per kind; the MCP searches through each area's own list operation, which returns the same records in full.",
  "src/features/regulations/regulations-editor.functions.ts#issueCollabTicket":
    "A single-use websocket ticket for the browser's editor; regulations.drafts.readSource, editSource and comments.createOnText ask for one and use it.",
} satisfies Record<string, string>
