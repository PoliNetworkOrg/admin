import { defaultStringifySearch } from "@tanstack/react-router"

import type { StatusTone } from "@/components/primitives"
import { labelDisplayName, labelKind } from "@/components/primitives/label-name"
import { eventStatusLabel, eventStatusTone } from "@/features/association-portal/portal-events"
import type { CalendarEvent, DirectoryEntry } from "@/features/association-portal/portal.contract"
import {
  isPublicText,
  STATE_LABELS as POST_STATE_LABELS,
  STATE_TONES as POST_STATE_TONES,
} from "@/features/blog/blog-format"
import type { PostSummary } from "@/features/blog/types"
import { isUnlisted } from "@/features/documents/types"
import { requestBadge } from "@/features/esign/request-card"
import { formatLabelBreadcrumb, labelPathToUrlSegments } from "@/features/group-labels/label-tree"
import { joinCodeOf } from "@/features/groups/short-links"
import {
  CAMPUS_LABEL,
  currentAssignments,
  personName,
  roleLabels,
  telegramLabel,
} from "@/features/people/people-format"
import type { PersonRow } from "@/features/people/types"
import type { ProjectDirectory, ProjectReviewItem } from "@/features/project-portal/project-portal.types"
import { requestKindLabel, requestStatusLabel, requestTone } from "@/features/project-portal/project-request-labels"
import {
  DOCUMENT_KIND_LABELS,
  KIND_LABELS,
  formatDay as formatItalianDay,
  STATE_LABELS,
  STATE_TONES,
} from "@/features/regulations/regulations-format"
import type { DocumentInfo, DraftSummary } from "@/features/regulations/regulations.types"
import { FEE_STATUS, formatMemberNumber, SOCIO_STATUS, socioName } from "@/features/soci/soci-format"
import type { SocioRow } from "@/features/soci/types"
import type {
  ApiOutput,
  AzureGroup,
  AzureMember,
  EsignRequest,
  FAQs,
  GroupLinkReport,
  GroupWithLabels,
  TgGroup,
  TgGroupLabel,
  TgUser,
  WaGroup,
} from "@/lib/api/types"
import { formatDate, pluralize } from "@/lib/format"

import type { PackedUser, SearchDoc, SearchFact } from "./search-doc"

/**
 * What each list of the dashboard becomes in the search. Pure, and run on the server: only what a result shows or is
 * found by travels to the browser.
 */

type Line = string | null | undefined | false

/** "Admin · IT · Informatica": the parts there are. */
function line(...parts: Line[]) {
  return parts.filter(Boolean).join(" · ") || undefined
}

function texts(...parts: Line[]) {
  return parts.flatMap((part) => part || [])
}

/** The facts with a value; `null` for one there isn't. */
function facts(...list: (Omit<SearchFact, "value"> & { value: Line })[]) {
  return list.flatMap(({ value, ...fact }) => (value ? [{ ...fact, value }] : []))
}

/** Written as the router reads it back: a group named "2024" would otherwise arrive as a number. */
function searchedPath(path: string, query: string) {
  return path + defaultStringifySearch({ q: query })
}

/** A description short enough for one line. */
function excerpt(text: string) {
  const plain = text.replace(/\s+/g, " ").trim()
  return plain.length > 140 ? `${plain.slice(0, 139).trimEnd()}…` : plain
}

function digits(text: string) {
  return text.replace(/\D/g, "")
}

export function peopleDocs(people: readonly PersonRow[]): SearchDoc[] {
  return people.map((person) => {
    const current = currentAssignments(person)
    // "Capo Admin (Informatica)": the dot separates the roles from the course here.
    const roles = roleLabels(person).map((role) => role.replace(/ · (.+)$/, " ($1)"))
    const inviteEmail = person.account.status === "invite" ? person.account.email : null
    const { telegram, phone, course, campus } = person
    return {
      id: person.id,
      title: personName(person),
      detail: line(roles.join(", ") || "No role", course?.name),
      admin: current.some(({ kind }) => kind === "admin" || kind === "capo") || undefined,
      keys: texts(phone && digits(phone), telegram?.id),
      words: line(course && String(course.code), campus && CAMPUS_LABEL[campus]),
      facts: facts(
        { label: "Email", value: person.contactEmail, id: true },
        { label: "Invited as", value: inviteEmail !== person.contactEmail && inviteEmail, id: true },
        { label: "Phone", value: phone, id: true },
        { label: "Telegram", value: telegram && telegramLabel(telegram), id: true },
        { label: "Campus", value: campus && CAMPUS_LABEL[campus], open: true },
        { label: "Record", value: person.id, id: true }
      ),
      path: `/dashboard/people/${person.id}`,
      past: current.length === 0,
    }
  })
}

export function sociDocs(soci: readonly SocioRow[]): SearchDoc[] {
  return soci.map((socio) => {
    const number = formatMemberNumber(socio.number)
    const state = socio.endedOn ? SOCIO_STATUS.ended : null
    const badge = state ?? (socio.fee && FEE_STATUS[socio.fee])
    return {
      id: String(socio.number),
      title: socioName(socio),
      contact: line(number, socio.mailbox),
      badge: badge ? { label: state ? badge.label : `Fee ${badge.label.toLowerCase()}`, tone: badge.tone } : undefined,
      keys: texts(number, String(socio.number), socio.mailbox),
      words: line(socio.alias, socio.displayName !== socioName(socio) && socio.displayName),
      facts: facts(
        { label: "Codice fiscale", value: socio.codiceFiscale, id: true },
        { label: "Alias", value: socio.alias }
      ),
      path: `/dashboard/people/soci/${socio.number}`,
      past: socio.endedOn !== null,
    }
  })
}

export function packUsers(users: readonly TgUser[]): PackedUser[] {
  return users.map(
    (user) => [user.id, fullName(user.firstName, user.lastName) || `User ${user.id}`, user.username ?? null] as const
  )
}

function fullName(firstName: string, lastName: string | null | undefined) {
  return `${firstName} ${lastName ?? ""}`.trim()
}

export function m365AccountDocs(members: readonly AzureMember[]): SearchDoc[] {
  return members.map((member) => ({
    id: member.id,
    title: member.displayName ?? "Unnamed member",
    contact: line(member.mail, member.employeeId && `#${member.employeeId}`),
    keys: texts(member.mail, member.employeeId),
    words: line(member.givenName, member.surname),
    facts: facts({ label: "Object ID", value: member.id, id: true }),
    path: searchedPath("/dashboard/azure/members", member.mail ?? member.displayName ?? member.id),
  }))
}

function groupBadge(hidden: boolean, link: string | null): SearchDoc["badge"] {
  if (hidden) return { label: "Hidden", tone: "neutral" }
  return link ? undefined : { label: "Not shared", tone: "warning" }
}

/** Telegram and WhatsApp groups, with their labels from the cross-platform list when it could be read. */
function chatGroupDoc(
  group: {
    id: string
    title: string
    link: string | null
    joinUrl: string | null
    hide: boolean
    tag?: string | null
  },
  labels: readonly string[],
  path: string
): SearchDoc {
  const names = labels.map(labelDisplayName)
  return {
    id: group.id,
    title: group.title,
    contact: group.tag ? `@${group.tag}` : undefined,
    detail: names.slice(0, 3).join(", ") || undefined,
    badge: groupBadge(group.hide, group.link),
    keys: texts(group.tag),
    words: names.slice(3).join(" ") || undefined,
    facts: facts(
      { label: "Join code", value: group.joinUrl && joinCodeOf(group.joinUrl), id: true },
      { label: "Short link", value: group.joinUrl, id: true },
      { label: "Invite link", value: group.link, id: true },
      { label: "Labels", value: names.slice(3).join(", "), open: true },
      { label: "ID", value: group.id, id: true }
    ),
    path,
  }
}

function labelsById(groups: readonly GroupWithLabels[], type: GroupWithLabels["type"]) {
  return new Map(groups.flatMap((group) => (group.type === type ? [[String(group.id), group.labels] as const] : [])))
}

export function telegramGroupDocs(groups: readonly TgGroup[], labelled: readonly GroupWithLabels[]): SearchDoc[] {
  const labels = labelsById(labelled, "tg")
  return groups.map(({ telegramId, title, tag, link, joinUrl, hide }) => {
    const id = String(telegramId)
    // Titles repeat across courses; the page finds the one group by its ID.
    const path = searchedPath("/dashboard/telegram/groups", id)
    return chatGroupDoc({ id, title, tag, link, joinUrl, hide }, labels.get(id) ?? [], path)
  })
}

export function whatsappGroupDocs(groups: readonly WaGroup[], labelled: readonly GroupWithLabels[]): SearchDoc[] {
  const labels = labelsById(labelled, "wa")
  return groups.map(({ id, title, link, joinUrl, hide }) =>
    chatGroupDoc(
      { id: String(id), title, link, joinUrl, hide },
      labels.get(String(id)) ?? [],
      searchedPath("/dashboard/whatsapp/groups", title)
    )
  )
}

export function m365GroupDocs(groups: readonly AzureGroup[]): SearchDoc[] {
  return groups.map((group) => ({
    id: group.id,
    title: group.displayName,
    contact: group.mailAddress ?? undefined,
    keys: texts(group.mailAddress),
    facts: facts({ label: "Object ID", value: group.id, id: true }),
    path: searchedPath("/dashboard/azure/groups", group.mailAddress ?? group.displayName),
  }))
}

export function associationDocs(associations: readonly DirectoryEntry[]): SearchDoc[] {
  return associations.map((association) => ({
    id: association.id,
    title: association.name,
    detail: association.campuses.join(", ") || undefined,
    path: `/dashboard/associations/${association.id}`,
  }))
}

export function eventDocs(events: readonly CalendarEvent[]): SearchDoc[] {
  return events.map((event) => {
    const { content } = event
    const day = content.startsAt ? formatItalianDay(content.startsAt) : null
    return {
      id: event.id,
      title: content.title || "Evento senza titolo",
      detail: line(event.associationName, day),
      badge: { label: eventStatusLabel[event.status], tone: eventStatusTone[event.status] },
      words: line(content.venue, ...event.coOrganizers.map((association) => association.name)),
      facts: facts(
        { label: "Con", value: event.coOrganizers.map((association) => association.name).join(", "), open: true },
        { label: "Luogo", value: content.venue, open: true }
      ),
      path: `/dashboard/associations/events/${event.id}`,
      at: event.updatedAt,
    }
  })
}

export function projectDocs(projects: ProjectDirectory): SearchDoc[] {
  return projects.map((project) => ({
    id: String(project.id),
    title: project.title,
    detail: excerpt(project.descriptionIt) || undefined,
    keys: texts(project.slug),
    words: excerpt(project.descriptionEn) || undefined,
    facts: facts({ label: "Link", value: project.link, id: true, open: true }),
    path: `/dashboard/projects/${project.id}`,
  }))
}

export function projectRequestDocs(requests: readonly ProjectReviewItem[]): SearchDoc[] {
  return requests.map((request) => ({
    id: request.id,
    title: request.proposedTitle || request.projectTitle || requestKindLabel[request.kind],
    contact: request.requester.name,
    detail: requestKindLabel[request.kind],
    badge: { label: requestStatusLabel[request.status], tone: requestTone[request.status] },
    path: `/dashboard/projects/requests/${request.id}`,
    at: request.updatedAt,
  }))
}

export function regulationDocs(documents: readonly DocumentInfo[]): SearchDoc[] {
  return documents.map((document) => ({
    id: document.key,
    title: document.title,
    detail: line(DOCUMENT_KIND_LABELS[document.kind], document.latestVersion?.label),
    keys: [document.key],
    path: `/dashboard/regulations/documents/${encodeURIComponent(document.key)}`,
    hidden: document.kind === "privato",
  }))
}

export function draftDocs(drafts: readonly DraftSummary[]): SearchDoc[] {
  return drafts.map((draft) => ({
    id: draft.id,
    title: draft.title,
    contact: draft.createdBy.name,
    detail: line(KIND_LABELS[draft.kind], formatItalianDay(draft.updatedAt)),
    badge: { label: STATE_LABELS[draft.state], tone: STATE_TONES[draft.state] },
    path: `/dashboard/regulations/drafts/${encodeURIComponent(draft.id)}`,
    at: draft.updatedAt,
    hidden: draft.secret,
  }))
}

export function postDocs(posts: readonly PostSummary[]): SearchDoc[] {
  return posts.map((post) => ({
    id: post.id,
    title: post.titleIt || post.titleEn || "Senza titolo",
    contact: post.author.name ?? undefined,
    keys: texts(post.slug),
    words: line(post.titleEn),
    detail: line(post.tags.map((tag) => tag.nameIt).join(", "), formatItalianDay(post.updatedAt)),
    badge: { label: POST_STATE_LABELS[post.state], tone: POST_STATE_TONES[post.state] },
    path: `/dashboard/web/blog/${encodeURIComponent(post.id)}`,
    at: post.updatedAt,
    hidden: !isPublicText(post),
  }))
}

export function signatureDocs(requests: readonly EsignRequest[]): SearchDoc[] {
  return requests.map((request) => {
    const signers = request.signers.map((signer) => signer.name)
    const createdAt = new Date(request.createdAt)
    return {
      id: request.id,
      title: request.title,
      contact: signers.join(", "),
      detail: formatDate(createdAt),
      badge: requestBadge(request),
      words: request.createdByName,
      facts: facts({ label: "Requested by", value: request.createdByName }),
      path: `/dashboard/esign/requests/${request.id}`,
      at: createdAt.toISOString(),
    }
  })
}

type DocumentsCatalog = ApiOutput["web"]["documents"]["getAdminCatalog"]

export function webDocumentDocs(catalog: DocumentsCatalog): SearchDoc[] {
  return catalog.flatMap((category) =>
    category.documents.map((document) => ({
      id: String(document.id),
      title: document.title,
      detail: category.title,
      words: document.description ? excerpt(document.description) : undefined,
      facts: facts({ label: "Description", value: document.description && excerpt(document.description), open: true }),
      path: `/dashboard/web/documents?document=${document.id}`,
      // Not published: only its link opens it.
      hidden: isUnlisted(category),
    }))
  )
}

export function faqDocs(categories: FAQs): SearchDoc[] {
  return categories.flatMap((category) =>
    category.faqs.map((faq) => ({
      id: String(faq.faqId),
      title: faq.titleIt,
      detail: line(category.titleEn, faq.titleEn),
      words: `${faq.descriptionIt} ${faq.descriptionEn}`,
      path: `/dashboard/web/faqs?faq=${faq.faqId}`,
    }))
  )
}

const LABEL_KIND = { category: "Category", attribute: "Attribute", publication: "Publication" } as const

export function labelDocs(labels: readonly TgGroupLabel[]): SearchDoc[] {
  return labels.map(({ label, description }) => {
    const kind = labelKind(label)
    const target =
      kind === "category"
        ? `/dashboard/web/groups-by-label/${labelPathToUrlSegments(label).map(encodeURIComponent).join("/")}`
        : `/dashboard/web/tags/${encodeURIComponent(label)}`
    return {
      id: label,
      title: labelDisplayName(label),
      detail: line(LABEL_KIND[kind], description && excerpt(description)),
      facts: facts({ label: "Path", value: label, id: true, open: true }),
      path: target,
    }
  })
}

const REPORT_ISSUE = { broken_link: "Broken link", missing: "Missing group" } as const
const REPORT_STATUS = {
  pending: { label: "Open", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
  dismissed: { label: "Not an issue", tone: "neutral" },
} as const satisfies Record<GroupLinkReport["status"], { label: string; tone: StatusTone }>

/** One result per group and status, as the Reports pages list them, whatever the number of people who reported it. */
export function reportDocs(reports: readonly GroupLinkReport[]): SearchDoc[] {
  const groups = new Map<string, { latest: GroupLinkReport; count: number }>()
  for (const report of reports) {
    const about =
      report.reportType === "broken_link" ? `${report.type}:${report.groupId}` : `missing:${report.label ?? ""}`
    const key = `${report.status}:${about}`
    const group = groups.get(key)
    if (!group) groups.set(key, { latest: report, count: 1 })
    else {
      group.count++
      if (report.createdAt > group.latest.createdAt) group.latest = report
    }
  }
  return Array.from(groups, ([key, { latest, count }]) => {
    const label = latest.label ? formatLabelBreadcrumb(latest.label) : null
    const title = (latest.reportType === "broken_link" ? latest.groupTitle : label) ?? "Unnamed group"
    const createdAt = new Date(latest.createdAt)
    return {
      id: key,
      title,
      detail: line(REPORT_ISSUE[latest.reportType], formatDate(createdAt), count > 1 && pluralize(count, "report")),
      badge: REPORT_STATUS[latest.status],
      words: line(latest.reportType === "broken_link" && label, latest.details && excerpt(latest.details)),
      facts: facts(
        { label: "Reported link", value: latest.reportedLink, id: true },
        { label: "Invite link", value: latest.inviteLink !== latest.reportedLink && latest.inviteLink, id: true },
        { label: "Details", value: latest.details && excerpt(latest.details) }
      ),
      path: searchedPath(
        latest.status === "pending" ? "/dashboard/reports/group-links" : "/dashboard/reports/resolved",
        latest.reportType === "broken_link" ? (latest.groupTitle ?? latest.reportedLink ?? "") : (label ?? "")
      ),
      at: createdAt.toISOString(),
    }
  })
}

type Grants = ApiOutput["tg"]["grants"]["getOngoing"]["grants"]

export function grantDocs(ongoing: Grants, scheduled: Grants): SearchDoc[] {
  const doc = ({ grant, user }: Grants[number], status: "active" | "scheduled"): SearchDoc => {
    const since = formatDate(new Date(grant.validSince))
    const until = formatDate(new Date(grant.validUntil))
    return {
      id: String(grant.id),
      title: (user && fullName(user.firstName, user.lastName)) || `User ${grant.userId}`,
      contact: user?.username ? `@${user.username}` : String(grant.userId),
      detail: `${since} → ${until}`,
      badge: status === "active" ? { label: "Active", tone: "success" } : { label: "Scheduled", tone: "brand" },
      keys: texts(user?.username, String(grant.userId)),
      words: grant.reason ?? undefined,
      facts: facts({ label: "Reason", value: grant.reason }),
      path: `/dashboard/telegram/users/${grant.userId}`,
      at: new Date(grant.validSince).toISOString(),
    }
  }
  return [...ongoing.map((grant) => doc(grant, "active")), ...scheduled.map((grant) => doc(grant, "scheduled"))]
}
