import { z } from "zod"

import type { StatusTone } from "@/components/primitives/status-badge"
import type { AuditArea, AuditEvent, AuditOutcome } from "@/lib/api/types"

export const AREA_LABEL = {
  tg: "Telegram",
  wa: "WhatsApp",
  web: "Web",
  groups: "Labels",
  azure: "Microsoft 365",
  esign: "Signatures",
  people: "People",
  soci: "Soci",
  regulations: "Regolamenti",
  me: "My area",
  associationPortal: "Associations",
  associationEvents: "Association events",
  associationPromotions: "Association promotions",
  associationCredits: "Association credits",
  switches: "Switches",
} satisfies Record<AuditArea, string>

export const OUTCOME = {
  success: { label: "Done", tone: "success" },
  failure: { label: "Failed", tone: "danger" },
  denied: { label: "Denied", tone: "warning" },
} satisfies Record<AuditOutcome, { label: string; tone: StatusTone }>

/**
 * Names of the actions the backend records (its mutations' paths, and `people.accountMerged` from Auth). A test in the
 * backend keeps every mutation declaring how it is recorded; one without a name here reads from its path.
 */
const ACTIONS = new Map([
  ["tg.grants.create", "Created grant"],
  ["tg.grants.interrupt", "Interrupted grant"],
  ["tg.moderation.act", "Acted on moderation card"],
  ["tg.groups.create", "Synced groups"],
  ["tg.groups.delete", "Removed group"],
  ["tg.groups.setHide", "Changed group visibility"],
  ["tg.groups.leaveChat", "Left group"],
  ["wa.groups.add", "Added group"],
  ["wa.groups.modify", "Edited group"],
  ["wa.groups.delete", "Deleted group"],
  ["wa.groups.setHide", "Changed group visibility"],
  ["web.faqs.addFaqs", "Added FAQ"],
  ["web.faqs.addFaqsCategory", "Added FAQ category"],
  ["web.faqs.editFaqs", "Edited FAQ"],
  ["web.faqs.editFaqsCategory", "Edited FAQ category"],
  ["web.faqs.deleteFaqs", "Deleted FAQ"],
  ["web.faqs.deleteFaqsCategory", "Deleted FAQ category"],
  ["web.faqs.reorderFaqs", "Reordered FAQs"],
  ["web.faqs.reorderFaqsCategories", "Reordered FAQ categories"],
  ["web.projects.addProject", "Added project"],
  ["web.projects.editProject", "Edited project"],
  ["web.projects.reorderProjects", "Reordered projects"],
  ["web.projects.deleteProject", "Deleted project"],
  ["web.projects.addProjectResource", "Added project resource"],
  ["web.projects.editProjectResource", "Edited project resource"],
  ["web.projects.reorderProjectResources", "Reordered project resources"],
  ["web.projects.deleteProjectResource", "Deleted project resource"],
  // The Progetti portal (`web.projectPortal`): claims, new projects, change proposals, owners and the Recapiti.
  ["web.projectPortal.claim", "Asked to manage project"],
  ["web.projectPortal.withdraw", "Withdrew project request"],
  ["web.projectPortal.leave", "Left project"],
  ["web.projectPortal.review.approve", "Approved project request"],
  ["web.projectPortal.review.reject", "Rejected project request"],
  ["web.projectPortal.review.setSupportContacts", "Changed project portal contacts"],
  ["web.projectPortal.owners.add", "Added project owner"],
  ["web.projectPortal.owners.remove", "Removed project owner"],
  ["web.projectPortal.close", "Closed project request"],
  ["web.projectPortal.saveCreation", "Saved new project proposal"],
  ["web.projectPortal.saveChange", "Saved project change proposal"],
  ["web.projectPortal.submit", "Sent project proposal"],
  ["web.projectPortal.uploadLogo", "Uploaded project proposal logo"],
  ["web.projectPortal.review.markDuplicate", "Marked new project as duplicate"],
  ["web.projectPortal.project.create", "Published new project"],
  ["web.projectPortal.project.update", "Published project changes"],
  ["web.projectPortal.invites.create", "Invited project owner"],
  ["web.projectPortal.invites.revoke", "Revoked project owner invitation"],
  ["web.projectPortal.invites.accept", "Accepted project owner invitation"],
  ["web.associations.addAssociation", "Added association"],
  ["web.associations.editAssociation", "Edited association"],
  ["web.associations.editAssociationLinks", "Edited association links"],
  ["web.associations.deleteAssociation", "Deleted association"],
  ["web.posts.admin.create", "Created post"],
  ["web.posts.admin.requestReview", "Sent post for review"],
  ["web.posts.admin.withdrawReview", "Withdrew post from review"],
  ["web.posts.admin.sendBack", "Sent post back"],
  ["web.posts.admin.publish", "Published post"],
  ["web.posts.admin.unpublish", "Took post offline"],
  ["web.posts.admin.setSlug", "Changed post address"],
  ["web.posts.images.upload", "Uploaded post image"],
  ["web.posts.admin.delete", "Deleted post"],
  ["web.posts.admin.createPreviewLink", "Created post preview link"],
  ["web.posts.admin.revokePreviewLinks", "Revoked post preview links"],
  ["web.posts.tags.create", "Created post tag"],
  ["web.posts.tags.update", "Edited post tag"],
  ["web.posts.tags.delete", "Deleted post tag"],
  ["associationPortal.create", "Registered association"],
  ["associationPortal.command", "Changed association"],
  ["associationPortal.accept", "Accepted association invitation"],
  ["associationPortal.uploadLogo", "Uploaded association logo"],
  ["associationPortal.setSupportContacts", "Changed association portal contacts"],
  ["associationEvents.create", "Created association event"],
  ["associationEvents.createAsPoliNetwork", "Created PoliNetwork event"],
  ["associationEvents.command", "Changed association event"],
  ["associationEvents.uploadPoster", "Uploaded event poster"],
  ["associationEvents.move", "Moved event with a merge"],
  ["associationPromotions.create", "Created promotion request"],
  ["associationPromotions.command", "Changed promotion request"],
  ["associationPromotions.uploadPoster", "Uploaded promotion poster"],
  ["associationCredits.saveRules", "Saved credit rules"],
  ["associationCredits.openPeriod", "Opened credit semester"],
  ["associationCredits.renew", "Renewed credits with a semester"],
  ["associationCredits.adjust", "Adjusted association credits"],
  ["associationCredits.sanction", "Sanctioned association credits"],
  ["web.acknowledgements.projects.create", "Added Ringraziamenti project"],
  ["web.acknowledgements.projects.update", "Edited Ringraziamenti project"],
  ["web.acknowledgements.projects.reorder", "Reordered Ringraziamenti projects"],
  ["web.acknowledgements.projects.delete", "Deleted Ringraziamenti project"],
  ["web.acknowledgements.sections.create", "Added Ringraziamenti section"],
  ["web.acknowledgements.sections.update", "Edited Ringraziamenti section"],
  ["web.acknowledgements.sections.reorder", "Reordered Ringraziamenti sections"],
  ["web.acknowledgements.sections.delete", "Deleted Ringraziamenti section"],
  ["web.acknowledgements.credits.create", "Added person to Ringraziamenti"],
  ["web.acknowledgements.credits.update", "Edited person in Ringraziamenti"],
  ["web.acknowledgements.credits.reorder", "Reordered people in Ringraziamenti"],
  ["web.acknowledgements.credits.delete", "Removed person from Ringraziamenti"],
  // Before projects (backend migration 0061): older events keep these actions.
  ["web.acknowledgements.createGroup", "Added Ringraziamenti group"],
  ["web.acknowledgements.updateGroup", "Edited Ringraziamenti group"],
  ["web.acknowledgements.reorderGroups", "Reordered Ringraziamenti groups"],
  ["web.acknowledgements.deleteGroup", "Deleted Ringraziamenti group"],
  ["web.acknowledgements.createEntry", "Added person to Ringraziamenti"],
  ["web.acknowledgements.updateEntry", "Edited person in Ringraziamenti"],
  ["web.acknowledgements.reorderEntries", "Reordered people in Ringraziamenti"],
  ["web.acknowledgements.deleteEntry", "Removed person from Ringraziamenti"],
  ["web.documents.createCategory", "Added document category"],
  ["web.documents.updateCategory", "Edited document category"],
  ["web.documents.reorderCategories", "Reordered document categories"],
  ["web.documents.deleteCategory", "Deleted document category"],
  ["web.documents.createDocument", "Added document"],
  ["web.documents.updateDocument", "Edited document"],
  ["web.documents.reorderDocuments", "Reordered documents"],
  ["web.documents.deleteDocument", "Deleted document"],
  ["web.documents.addVersion", "Added document version"],
  ["web.documents.deleteVersion", "Deleted document version"],
  ["web.freshman.updateCard", "Edited freshman card"],
  ["web.freshman.updateTelegramCard", "Edited freshman Telegram card"],
  ["web.freshman.moveCard", "Moved freshman card"],
  ["web.freshman.selectFaq", "Chose freshman FAQ"],
  ["web.guides_matricole.addGuide", "Added freshman guide"],
  ["web.guides_matricole.deleteGuide", "Deleted freshman guide"],
  ["web.reports.create", "Reported group"],
  ["web.reports.resolve", "Resolved reports"],
  ["web.reports.dismiss", "Marked reports as not an issue"],
  ["groups.labels.create", "Created label"],
  ["groups.labels.modify", "Edited label"],
  ["groups.labels.delete", "Deleted label"],
  ["groups.labels.tagGroup", "Labelled group"],
  ["groups.labels.untagGroup", "Unlabelled group"],
  ["groups.exams.link", "Linked group to exam"],
  ["groups.exams.unlink", "Unlinked group from exam"],
  // A bulk decision records one event per row under the action it applied, then its own with the counts.
  ["groups.suggestions.accept", "Accepted group suggestion"],
  ["groups.suggestions.reject", "Rejected group suggestion"],
  ["groups.suggestions.acceptMany", "Accepted group suggestions"],
  ["groups.suggestions.rejectMany", "Rejected group suggestions"],
  ["groups.suggestions.run", "Searched for group suggestions"],
  // Microsoft 365's members moved to Soci; their events stay until the retention deletes them.
  ["azure.members.create", "Created member"],
  ["azure.members.setAssocNumber", "Set member number"],
  ["azure.groups.addMember", "Added group member"],
  ["azure.groups.removeMember", "Removed group member"],
  ["esign.signers.resetIdentity", "Reset signer's CIE"],
  ["esign.drive.setAccess", "Changed drive access"],
  ["esign.drive.createFolder", "Created drive folder"],
  ["esign.documents.upload", "Uploaded document"],
  ["esign.documents.fromDrive", "Picked document from drive"],
  ["esign.requests.create", "Created signature request"],
  ["esign.requests.cancel", "Cancelled signature request"],
  ["esign.requests.delete", "Deleted signature request"],
  ["esign.requests.decline", "Declined signature request"],
  ["esign.requests.uploadSigned", "Uploaded signed document"],
  ["esign.requests.retryDelivery", "Retried delivery"],
  ["esign.requests.deleteFile", "Deleted saved copy from drive"],
  ["esign.jobs.create", "Started signature"],
  ["esign.jobs.cancel", "Cancelled signature"],
  // A bulk call records one event per row under the single-row action, then its own with the counts.
  ["people.persons.create", "Created record"],
  ["people.persons.createMany", "Added people"],
  ["people.persons.update", "Edited record"],
  ["people.persons.setNote", "Edited HR note"],
  ["people.persons.merge", "Merged records"],
  ["people.persons.delete", "Deleted record"],
  ["people.admins.assign", "Made admin"],
  ["people.admins.assignMany", "Made admins"],
  ["people.admins.end", "Ended admin role"],
  ["people.admins.setCapoOfReference", "Set Capo Admin of reference"],
  ["people.capos.appoint", "Appointed Capo Admin"],
  ["people.capos.setScope", "Changed Capo Admin scope"],
  ["people.capos.end", "Ended Capo Admin role"],
  ["people.teams.addMember", "Added team member"],
  ["people.teams.addMembers", "Added team members"],
  ["people.teams.updateFields", "Edited team details"],
  ["people.teams.endMembership", "Ended team membership"],
  ["people.assignments.approve", "Approved roles"],
  ["people.assignments.adopt", "Took over pending roles"],
  ["people.linking.link", "Linked account"],
  ["people.linking.unlink", "Unlinked account"],
  ["people.linking.dismissAttention", "Dismissed linking alert"],
  ["people.linking.sendInvite", "Sent invite"],
  ["people.linking.sendInvites", "Sent invites"],
  ["people.linking.revokeInvite", "Revoked invite"],
  ["people.linking.revokeInvites", "Revoked invites"],
  ["people.me.acceptInvite", "Accepted invite"],
  ["people.me.updateChecklist", "Updated setup checklist"],
  ["people.accountMerged", "Followed account merge"],
  ["soci.members.admit", "Admitted socio"],
  ["soci.members.admitExisting", "Admitted socio with existing account"],
  ["soci.members.register", "Registered socio"],
  ["soci.members.update", "Edited socio"],
  ["soci.members.setNumber", "Changed member number"],
  ["soci.fees.confirm", "Confirmed fee receipt"],
  ["soci.fees.reject", "Rejected fee receipt"],
  ["soci.fees.markPaid", "Marked fee as paid"],
  ["soci.greetings.send", "Sent season's greetings"],
  ["switches.set", "Changed switch"],
  ["soci.me.uploadReceipt", "Uploaded transfer receipt"],
  ["soci.me.completeDetails", "Completed own details"],
  ["regulations.documents.create", "Created document"],
  ["regulations.documents.upload", "Uploaded PDF"],
  ["regulations.documents.sync", "Synced documents"],
  ["regulations.versions.upload", "Uploaded new version"],
  ["regulations.drafts.create", "Created draft"],
  ["regulations.drafts.rename", "Renamed draft"],
  ["regulations.drafts.reveal", "Made draft visible"],
  ["regulations.drafts.transition", "Moved draft to next step"],
  ["regulations.drafts.delete", "Deleted draft"],
  ["regulations.assignments.set", "Set draft access"],
  ["regulations.assignments.remove", "Removed draft access"],
  ["regulations.comments.create", "Commented"],
  ["regulations.comments.reply", "Replied to comment"],
  ["regulations.comments.resolve", "Resolved comment"],
  ["regulations.comments.reopen", "Reopened comment"],
  ["regulations.comments.delete", "Deleted comment"],
  ["regulations.snapshots.create", "Saved snapshot"],
  ["regulations.snapshots.restore", "Restored snapshot"],
  ["regulations.merge.execute", "Merged drafts"],
  ["regulations.diff.regenerate", "Regenerated differences"],
  ["regulations.emanation.start", "Started emanation"],
  ["regulations.emanation.retry", "Retried emanation"],
  ["regulations.deleghe.create", "Created delega"],
  ["regulations.deleghe.revoke", "Revoked delega"],
])

const TARGET_TYPES = new Map([
  ["tg.user", "Telegram user"],
  ["tg.group", "Telegram group"],
  ["wa.group", "WhatsApp group"],
  ["web.faq", "FAQ"],
  ["web.faqCategory", "FAQ category"],
  ["web.faqCategories", "FAQ categories"],
  ["web.project", "Project"],
  ["web.projects", "Projects"],
  ["web.projectResource", "Project resource"],
  ["web.projectResources", "Project resources"],
  ["web.project.request", "Project request"],
  ["web.project.owner", "Project owner"],
  ["web.project.invite", "Project owner invitation"],
  ["web.project.settings", "Project portal contacts"],
  ["web.post", "Blog post"],
  ["web.postTag", "Blog tag"],
  ["web.association", "Association"],
  ["web.association.settings", "Association portal contacts"],
  ["web.association.event", "Association event"],
  ["web.association.promotion", "Promotion request"],
  ["web.association.credits", "Association credits"],
  ["web.association.creditRules", "Credit rules"],
  ["web.association.creditPeriod", "Credit semester"],
  ["web.acknowledgementProject", "Ringraziamenti project"],
  ["web.acknowledgementProjects", "Ringraziamenti projects"],
  ["web.acknowledgementSection", "Ringraziamenti section"],
  ["web.acknowledgementCredit", "Person in Ringraziamenti"],
  ["web.acknowledgement", "Person in Ringraziamenti"],
  ["web.acknowledgements", "Ringraziamenti"],
  ["web.acknowledgementGroup", "Ringraziamenti group"],
  ["web.acknowledgementGroups", "Ringraziamenti groups"],
  ["web.document", "Document"],
  ["web.documentCategory", "Document category"],
  ["web.documentCategories", "Document categories"],
  ["web.freshmanCard", "Freshman card"],
  ["web.freshmanFaq", "Freshman FAQ"],
  ["web.guide", "Freshman guide"],
  ["web.report", "Report"],
  ["groups.label", "Label"],
  ["groups.suggestion", "Group suggestion"],
  ["azure.member", "Member"],
  ["azure.group", "Microsoft 365 group"],
  ["esign.signer", "Signer"],
  ["esign.drive", "Drive"],
  ["esign.drive.folder", "Drive folder"],
  ["esign.document", "Document"],
  ["esign.request", "Signature request"],
  ["people.person", "Person"],
  ["people.checklist", "Setup checklist"],
  ["idp.user", "Account"],
  ["soci.member", "Socio"],
  ["soci.greetings", "Season's greetings"],
  ["regulations.document", "Document"],
  ["switches.switch", "Switch"],
])

/** "Edited FAQ"; an action without a name reads from its path ("web.faqs.pinFaq": "Pin faq"). */
export function actionLabel(action: string) {
  const known = ACTIONS.get(action)
  if (known) return known
  const words = (action.split(".").at(-1) ?? action)
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * `associationPortal.command` records which command ran in its input's `action`: those with a name of their own.
 * Every other command reads as the procedure ("Changed association").
 */
const portalCommand = z.object({ action: z.string() })
const PORTAL_COMMANDS = new Map([
  ["contacts", "Changed association contacts"],
  ["collaboration", "Changed association collaborations"],
  // The guided handover (backend#281).
  ["handoverStart", "Started association handover"],
  ["handoverConfirm", "Confirmed association handover step"],
  ["handoverComplete", "Completed association handover"],
  ["handoverCancel", "Closed association handover"],
])

/** `associationPromotions.command` likewise records its command in `action` (backend#279): each has its own name. */
const PROMOTION_COMMANDS = new Map([
  ["save", "Saved promotion request"],
  ["submit", "Submitted promotion request"],
  ["withdraw", "Withdrew promotion request"],
  ["comment", "Commented on promotion request"],
  ["requestChanges", "Requested changes to promotion"],
  ["approve", "Approved promotion"],
  ["reject", "Rejected promotion"],
  ["schedule", "Scheduled promotion"],
  ["retryDelivery", "Asked the bot to post a promotion again"],
  ["settleDelivery", "Checked a promotion's post by the bot"],
  ["markPublished", "Marked promotion published"],
])
const COMMANDS_BY_PROCEDURE = new Map([
  ["associationPortal.command", PORTAL_COMMANDS],
  ["associationPromotions.command", PROMOTION_COMMANDS],
])

/** An event's action, named by the command it ran where the procedure runs many ("Changed association contacts"). */
export function eventActionLabel(event: Pick<AuditEvent, "action" | "input">) {
  const commands = COMMANDS_BY_PROCEDURE.get(event.action)
  const command = commands ? portalCommand.safeParse(event.input) : null
  return (command?.success && commands?.get(command.data.action)) || actionLabel(event.action)
}

function isArea(value: string): value is AuditArea {
  return Object.hasOwn(AREA_LABEL, value)
}

/** Where the change was made: "Telegram" for `tg.grants.create`. */
export function areaLabel(action: string) {
  const area = action.split(".")[0] ?? action
  return isArea(area) ? AREA_LABEL[area] : area
}

export function targetTypeLabel(type: string) {
  return TARGET_TYPES.get(type) ?? type
}

/** The target's name, else its type and ID ("Telegram user 5021007919"); null when the event names no target. */
export function targetName(event: AuditEvent) {
  if (event.targetType === null) return null
  return event.targetLabel ?? `${targetTypeLabel(event.targetType)} ${event.targetId ?? ""}`.trim()
}

/** Who acted: their name, else what identifies them. */
export function actorName(event: AuditEvent) {
  if (event.actorName) return event.actorName
  if (event.actorKind === "service") return event.actorClient ?? "A service"
  if (event.actorTgId !== null) return `User ${event.actorTgId}`
  return event.actorSub ?? "Unknown"
}

/** How they acted: through which client. */
export function actorVia(event: AuditEvent) {
  if (event.actorKind === "telegram") return `On Telegram, through ${event.actorClient ?? "the bot"}`
  if (event.actorKind === "service") return "Service"
  return event.actorClient === "admin-dashboard" ? "Dashboard" : (event.actorClient ?? null)
}
