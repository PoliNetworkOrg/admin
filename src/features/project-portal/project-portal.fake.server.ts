import { createHash, randomBytes, randomUUID } from "node:crypto"

import type { z } from "zod"

import { projectSlugFromTitle } from "../projects/projects.validation.ts"
import { logoFormFields, logoKind } from "./project-logo.ts"
import * as C from "./project-portal.contract.ts"

type User = { sub: string; name: string; email: string }
/** `AGENT_PROJECT_ROLE`: the IT Lead (with `admin:access` and `projects:review`), an owner, or a new account. */
export type ProjectRole = "reviewer" | "owner" | "none"
type Viewer = { sub: string; reviewer: boolean }
type Account = { sub: string; name: string; email: string; identity?: C.ProjectReviewDetail["requester"]["identity"] }
type Project = {
  id: number
  title: string
  slug: string
  descriptionIt: string
  descriptionEn: string
  logo: string | null
  link: string | null
  resources: {
    id: number
    kind: (typeof C.PROJECT_RESOURCE_KINDS)[number]
    url: string
    labelIt: string | null
    labelEn: string | null
  }[]
}
type Owner = { projectId: number; sub: string; source: C.ProjectOwnerSource; addedBy: string; createdAt: Date }
/** An invitation to manage a project: its token is only in the email (here, the dev server's log). */
type Invite = {
  id: string
  projectId: number
  email: string
  tokenHash: string
  invitedBy: string
  expiresAt: Date
  createdAt: Date
  acceptedAt: Date | null
  acceptedBy: string | null
  revokedAt: Date | null
  /** The claim an acceptance with another account opened. */
  requestId: string | null
}
type Request = {
  id: string
  kind: C.ProjectRequestKind
  status: C.ProjectRequestStatus
  projectId: number | null
  requesterSub: string
  message: string
  verification: C.ProjectVerification | null
  /** What a creation or a change proposes. */
  content: C.ProjectContent | null
  /** For a change: the published content it was prepared against, and from `submit` the one it was sent against. */
  base: C.PublishedProjectContent | null
  duplicateOf: number | null
  decisionReason: string | null
  decidedBy: string | null
  revision: number
  submittedAt: Date | null
  decidedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

/** A rejected claim or new project stays on its requester's Home this long after the decision (as the backend). */
const HOME_REJECTED_DAYS = 30
/** How soon each Home item needs the viewer (`HOME_URGENCY` in the backend's service). */
const HOME_URGENCY: Record<C.ProjectHomeItemKind, C.ProjectHomeUrgency> = {
  "change.rejected": "action",
  "invite.pending": "action",
  "creation.draft": "todo",
  "change.draft": "todo",
  "request.submitted": "info",
  "request.rejected": "info",
  "change.submitted": "info",
}
const URGENCY_RANK: Record<C.ProjectHomeUrgency, number> = { action: 0, todo: 1, info: 2 }
const homeItem = (
  kind: C.ProjectHomeItemKind,
  at: Date,
  fields: Pick<C.ProjectHomeItem, "projectId" | "requestId" | "requestKind" | "title">
): C.ProjectHomeItem => ({ kind, ...fields, at: at.toISOString(), urgency: HOME_URGENCY[kind] })
/** By urgency, then newest first. */
const byUrgency = (a: C.ProjectHomeItem, b: C.ProjectHomeItem) =>
  URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] ||
  b.at.localeCompare(a.at) ||
  (a.requestId ?? "").localeCompare(b.requestId ?? "")
/** Where an open proposal stands: a draft with the IT Lead's reason was sent back, until it is sent again. */
const changeState = (row: Request) => {
  if (row.status === "submitted") return { state: "submitted" as const, at: row.submittedAt ?? row.createdAt }
  if (row.decisionReason !== null) return { state: "rejected" as const, at: row.decidedAt ?? row.updatedAt }
  return { state: "draft" as const, at: row.updatedAt }
}

/** The backend's HTTP status for each reason (`STATUS_OF` in its service). */
const STATUS_OF: Record<
  C.ProjectPortalReason,
  "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "TOO_MANY_REQUESTS" | "SERVICE_UNAVAILABLE"
> = {
  ALREADY_OWNER: "CONFLICT",
  CLAIM_OPEN: "CONFLICT",
  OWNER_LIMIT: "CONFLICT",
  REQUEST_DECIDED: "CONFLICT",
  STALE_REVISION: "CONFLICT",
  NOT_OWNER: "FORBIDDEN",
  PROJECT_NOT_FOUND: "NOT_FOUND",
  REQUEST_NOT_FOUND: "NOT_FOUND",
  UNLISTED_CONTACT: "BAD_REQUEST",
  ACCOUNT_NOT_FOUND: "NOT_FOUND",
  DUPLICATE_SLUG: "CONFLICT",
  INVALID_LOGO_TYPE: "BAD_REQUEST",
  LOGO_TOO_LARGE: "BAD_REQUEST",
  LOGO_NOT_UPLOADED: "BAD_REQUEST",
  REQUEST_SUBMITTED: "CONFLICT",
  VERIFICATION_REQUIRED: "BAD_REQUEST",
  MESSAGE_REQUIRED: "BAD_REQUEST",
  DESCRIPTION_REQUIRED: "BAD_REQUEST",
  NO_CHANGES: "BAD_REQUEST",
  OPEN_REQUEST_LIMIT: "CONFLICT",
  INVITE_NOT_FOUND: "NOT_FOUND",
  INVITE_OPEN: "CONFLICT",
  INVITE_LIMIT: "TOO_MANY_REQUESTS",
  ACCOUNT_AMBIGUOUS: "CONFLICT",
  ACCOUNT_MERGED: "CONFLICT",
  DIRECTORY_UNAVAILABLE: "SERVICE_UNAVAILABLE",
}

/** A refusal where the real backend puts it (`error.data.reason`), for `projectPortalReasonOf`. */
function fail(reason: C.ProjectPortalReason, code = STATUS_OF[reason]): never {
  throw Object.assign(new Error(reason), { data: { reason, code } })
}
function forbidden(): never {
  throw Object.assign(new Error("FORBIDDEN"), { data: { code: "FORBIDDEN" } })
}
function badRequest(message: string): never {
  throw Object.assign(new Error(message), { data: { code: "BAD_REQUEST" } })
}

const OPEN_STATUSES: C.ProjectRequestStatus[] = ["draft", "submitted"]
const sameNumber = (a: string, b: string) => a.replace(/\D/g, "") === b.replace(/\D/g, "")
const iso = (date: Date | null) => date?.toISOString() ?? null
const byTitle = (a: { title: string; id: number }, b: { title: string; id: number }) =>
  a.title.toLowerCase().localeCompare(b.title.toLowerCase()) || a.id - b.id
/** Two values of the same shape, built in the same key order (`published`, `proposed`), as the backend compares them. */
const sameJson = <T extends object>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b)
const byKey = ([a]: [string, unknown], [b]: [string, unknown]) => a.localeCompare(b)
const sameVerification = (a: C.ProjectVerification | null, b: C.ProjectVerification | null) =>
  JSON.stringify(a && Object.entries(a).sort(byKey)) === JSON.stringify(b && Object.entries(b).sort(byKey))

/** The fields a proposal may change, in a fixed order, so that two contents compare by their JSON (as the backend). */
const published = (c: C.PublishedProjectContent): C.PublishedProjectContent => ({
  title: c.title,
  descriptionIt: c.descriptionIt,
  descriptionEn: c.descriptionEn,
  link: c.link,
  logo: c.logo,
  resources: c.resources.map((r) => ({ kind: r.kind, url: r.url, labelIt: r.labelIt, labelEn: r.labelEn })),
})
const proposed = (c: C.ProjectContent): C.ProjectContent => {
  const content: C.ProjectContent = published(c)
  if (c.slug !== undefined) content.slug = c.slug
  return content
}
/** The fields `review.approve` copies to the project when a change proposes them. */
const SCALAR_FIELDS = ["title", "descriptionIt", "descriptionEn", "link", "logo"] as const
/** What a change proposes, field by field: the resources, an ordered list, are one. */
const CONTENT_FIELDS = [...SCALAR_FIELDS, "resources"] as const
type ContentField = (typeof CONTENT_FIELDS)[number]
/** As the backend: the whitespace around a text is never a change. */
const comparable = (content: C.PublishedProjectContent, field: ContentField) =>
  field === "resources"
    ? published(content).resources.map((r) => ({ ...r, labelIt: r.labelIt?.trim(), labelEn: r.labelEn?.trim() }))
    : content[field]?.trim()
const sameField = (a: C.PublishedProjectContent, b: C.PublishedProjectContent, field: ContentField) =>
  JSON.stringify(comparable(a, field)) === JSON.stringify(comparable(b, field))
/** `from` with the fields `take` picks as `other` has them. */
const takeFields = (
  from: C.PublishedProjectContent,
  other: C.PublishedProjectContent,
  take: (field: ContentField) => boolean
) => published({ ...from, ...Object.fromEntries(CONTENT_FIELDS.filter(take).map((field) => [field, other[field]])) })
/** A change draft brought up to the website (`live`): the fields it leaves as in `base` follow the direct edits since. */
const rebased = (
  content: C.PublishedProjectContent,
  base: C.PublishedProjectContent | null,
  live: C.PublishedProjectContent
) => takeFields(content, live, (field) => sameField(content, base ?? live, field))

type Proposal = { content: C.PublishedProjectContent; base: C.PublishedProjectContent }
/** Whether two change drafts propose the same: the same fields, each with the same value. */
const sameProposal = (a: Proposal, b: Proposal) =>
  CONTENT_FIELDS.every((field) => {
    const untouched = sameField(a.content, a.base, field)
    return untouched === sameField(b.content, b.base, field) && (untouched || sameField(a.content, b.content, field))
  })

/** The backend's `freeSlug`: `slug`, or the first of `slug-2`, `slug-3`, … not taken. */
function freeSlug(slug: string, taken: ReadonlySet<string>) {
  if (!taken.has(slug)) return slug
  for (let n = 2; ; n++) {
    const suffix = `-${n}`
    const shortened = slug.slice(0, 100 - suffix.length).replace(/-+$/, "")
    const candidate = `${/[a-z]/.test(shortened) ? shortened : "project"}${suffix}`
    if (!taken.has(candidate)) return candidate
  }
}

const DAY_MS = 86_400_000
/** What the backend keeps of an invitation's token: its SHA-256. */
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex")
/** The claim's message when an invitation accepted with another account comes without one (as the backend). */
const INVITE_CLAIM_MESSAGE = "Ho accettato un invito a gestire il progetto con un account diverso da quello invitato."
/** An address as the invitation's landing page shows it (the backend's `maskEmail`): `m•••@polimi.it`. */
const maskEmail = (email: string) => {
  const at = email.lastIndexOf("@")
  const [first = ""] = Array.from(email.slice(0, Math.max(at, 0)))
  return `${first}•••@${at < 0 ? "" : email.slice(at + 1)}`
}
/**
 * The sample invitations' tokens, the same on every dev server, so a preview opens them without the log:
 * `/projects/invite?token=…`. One is to the preview account's own address, one to another.
 */
export const AGENT_INVITE_TOKENS = {
  sameAddress: "agent-preview-project-invite-same-address",
  otherAddress: "agent-preview-project-invite-other-address",
} as const

/** The dashboard's address in agent mode, for the links the fake's emails would carry. */
function dashboardUrl() {
  const url = new URL("http://localhost")
  url.port = process.env.PORT ?? "3001"
  return url
}

/**
 * Logos the fake "uploads": the dashboard's own favicon, each upload at its own address, so that a replacement is a
 * change, and the only images it accepts besides a project's current logo, as the backend accepts only its own uploads.
 */
let uploads = 0
function fakeLogoUrl() {
  const url = new URL("/favicon.ico", dashboardUrl())
  url.searchParams.set("upload", String(++uploads))
  return url.href
}

/**
 * Agent mode's stand-in for the backend's `web.projectPortal`, with its rules and refusals: three projects (one the
 * preview account owns as `owner`, one someone else owns, one nobody manages), and a claim, a new project and a change
 * waiting for the IT Lead; an `owner` also finds a rejected change back in draft and a new project not sent yet. Every
 * role has an invitation to Polimappe at its own address and one to Appunti condivisi at another
 * (`AGENT_INVITE_TOKENS`); PoliNetwork Bot has one waiting for Giulia Bianchi. State lives for the dev server's lifetime, so changes show up on reload.
 */
export function createProjectPortalFixture(user: User, role: ProjectRole) {
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000)
  const accounts = new Map<string, Account>(
    [
      { sub: user.sub, name: user.name, email: user.email },
      {
        sub: "sample-owner",
        name: "Marco Rossi",
        email: "marco.rossi@example.org",
        identity: { givenName: "Marco", familyName: "Rossi", nameVerified: true },
      },
      {
        sub: "sample-requester",
        name: "Elena Verdi",
        email: "elena.verdi@example.org",
        identity: { givenName: "Elena", familyName: "Verdi", nameVerified: false },
      },
      { sub: "sample-colleague", name: "Sara Conti", email: "sara.conti@example.org" },
      { sub: "sample-it-lead", name: "Luca Neri", email: "luca.neri@example.org" },
    ].map((account) => [account.sub, account])
  )
  const projects: Project[] = [
    {
      id: 1,
      title: "PoliNetwork Bot",
      slug: "polinetwork-bot",
      descriptionIt: "Il bot che modera i gruppi Telegram di PoliNetwork e aiuta gli admin.",
      descriptionEn: "The bot that moderates PoliNetwork's Telegram groups and helps their admins.",
      logo: null,
      link: "https://github.com/PoliNetworkOrg",
      resources: [
        { id: 11, kind: "telegram", url: "https://t.me/", labelIt: null, labelEn: null },
        { id: 12, kind: "source", url: "https://github.com/PoliNetworkOrg", labelIt: null, labelEn: null },
      ],
    },
    {
      id: 2,
      title: "Polimappe",
      slug: "polimappe",
      descriptionIt: "Le mappe delle aule e degli edifici del Politecnico.",
      descriptionEn: "Maps of the Politecnico's classrooms and buildings.",
      logo: null,
      link: "https://example.org/polimappe",
      resources: [{ id: 21, kind: "web", url: "https://example.org/polimappe", labelIt: null, labelEn: null }],
    },
    {
      id: 3,
      title: "Appunti condivisi",
      slug: "appunti-condivisi",
      descriptionIt: "Appunti e materiali dei corsi, scritti e corretti dagli studenti.",
      descriptionEn: "Course notes and materials, written and corrected by students.",
      logo: null,
      link: null,
      resources: [],
    },
  ]
  const owners: Owner[] = [
    {
      projectId: 1,
      sub: role === "owner" ? user.sub : "sample-colleague",
      source: "claim",
      addedBy: "sample-it-lead",
      createdAt: hoursAgo(24 * 40),
    },
    { projectId: 1, sub: "sample-owner", source: "operator", addedBy: "sample-it-lead", createdAt: hoursAgo(24 * 30) },
    { projectId: 2, sub: "sample-owner", source: "operator", addedBy: "sample-it-lead", createdAt: hoursAgo(24 * 20) },
  ]
  const contacts: C.ProjectSupportContacts = { emails: ["progetti@polinetwork.org"], whatsapp: ["+39 300 000 0000"] }
  const sampleClaim = (sub: string, projectId: number, message: string, verification: C.ProjectVerification) => {
    const submittedAt = hoursAgo(sub === user.sub ? 3 : 26)
    return {
      id: randomUUID(),
      kind: "claim" as const,
      status: "submitted" as const,
      projectId,
      requesterSub: sub,
      message,
      verification,
      content: null,
      base: null,
      duplicateOf: null,
      decisionReason: null,
      decidedBy: null,
      revision: 0,
      submittedAt,
      decidedAt: null,
      createdAt: submittedAt,
      updatedAt: submittedAt,
    }
  }
  const requests: Request[] = [
    sampleClaim(
      "sample-requester",
      3,
      "Ho avviato io il progetto nel 2024 e ne curo ancora i contenuti con altri due studenti.",
      { method: "message", channel: "email", to: "progetti@polinetwork.org" }
    ),
  ]
  // A new account follows its own claim; the IT Lead has one to decide on top.
  if (role === "none")
    requests.push(
      sampleClaim(user.sub, 2, "Faccio parte del gruppo che sviluppa Polimappe dal 2025.", {
        method: "email",
        email: user.email,
      })
    )

  const resourcesOf = (project: Project) =>
    project.resources.map(({ kind, url, labelIt, labelEn }) => ({ kind, url, labelIt, labelEn }))
  const publishedOf = (project: Project): C.PublishedProjectContent =>
    published({ ...project, resources: resourcesOf(project) })
  // A new project waiting for the IT Lead, with a slug its requester suggests.
  const creationAt = hoursAgo(5)
  requests.push({
    id: randomUUID(),
    kind: "creation",
    status: "submitted",
    projectId: null,
    requesterSub: "sample-colleague",
    message: "Ho scritto io l’app con due compagni di corso: il repository è a mio nome.",
    verification: { method: "email", email: "sara.conti@example.org" },
    content: {
      title: "Orari PoliMi",
      slug: "orari-polimi",
      descriptionIt: "Gli orari delle lezioni del Politecnico in un calendario da aggiungere al telefono.",
      descriptionEn: "The Politecnico's lecture timetables as a calendar for your phone.",
      link: "https://example.org/orari",
      logo: null,
      resources: [
        { kind: "web", url: "https://example.org/orari", labelIt: null, labelEn: null },
        { kind: "source", url: "https://github.com/example/orari", labelIt: null, labelEn: null },
      ],
    },
    base: null,
    duplicateOf: null,
    decisionReason: null,
    decidedBy: null,
    revision: 1,
    submittedAt: creationAt,
    decidedAt: null,
    createdAt: hoursAgo(7),
    updatedAt: creationAt,
  })
  // A change to Polimappe sent by its owner; Web › Projects edited the English description after it was sent.
  const polimappe = projects[1]
  const changeAt = hoursAgo(30)
  const polimappeBase = { ...publishedOf(polimappe), descriptionEn: "Maps of the Politecnico's classrooms." }
  requests.push({
    id: randomUUID(),
    kind: "change",
    status: "submitted",
    projectId: polimappe.id,
    requesterSub: "sample-owner",
    message: "",
    verification: null,
    content: {
      ...polimappeBase,
      descriptionIt:
        "Le mappe delle aule e degli edifici del Politecnico, con le indicazioni per arrivarci da ogni ingresso.",
      resources: [
        ...polimappeBase.resources,
        { kind: "android", url: "https://example.org/polimappe/android", labelIt: null, labelEn: null },
      ],
    },
    base: polimappeBase,
    duplicateOf: null,
    decisionReason: null,
    decidedBy: null,
    revision: 2,
    submittedAt: changeAt,
    decidedAt: null,
    createdAt: hoursAgo(32),
    updatedAt: changeAt,
  })
  // An owner finds their last proposal back in draft, with the IT Lead's reason.
  if (role === "owner") {
    const bot = projects[0]
    const rejectedAt = hoursAgo(20)
    requests.push({
      id: randomUUID(),
      kind: "change",
      status: "draft",
      projectId: bot.id,
      requesterSub: user.sub,
      message: "",
      verification: null,
      content: {
        ...publishedOf(bot),
        resources: [
          ...resourcesOf(bot).filter((resource) => resource.kind !== "source"),
          { kind: "source", url: "https://gitlab.example.org/polinetwork-bot", labelIt: null, labelEn: null },
        ],
      },
      base: publishedOf(bot),
      duplicateOf: null,
      decisionReason: "Il nuovo link al codice sorgente punta a un repository privato: usa quello pubblico.",
      decidedBy: "sample-it-lead",
      revision: 3,
      submittedAt: null,
      decidedAt: rejectedAt,
      createdAt: hoursAgo(28),
      updatedAt: rejectedAt,
    })
    // And a new project of their own, saved but not sent: the Home's «Da fare» lists both.
    const draftAt = hoursAgo(2)
    requests.push({
      id: randomUUID(),
      kind: "creation",
      status: "draft",
      projectId: null,
      requesterSub: user.sub,
      message: "",
      verification: null,
      content: {
        title: "Calendario esami",
        descriptionIt: "Gli appelli d’esame del Politecnico in un calendario.",
        descriptionEn: "",
        link: null,
        logo: null,
        resources: [],
      },
      base: null,
      duplicateOf: null,
      decisionReason: null,
      decidedBy: null,
      revision: 0,
      submittedAt: null,
      decidedAt: null,
      createdAt: draftAt,
      updatedAt: draftAt,
    })
  }

  const invites: Invite[] = []
  /** Opens an invitation and logs its link, the email the backend would queue. */
  const sendInvite = (
    projectId: number,
    email: string,
    invitedBy: string,
    createdAt = new Date(),
    token = randomBytes(32).toString("base64url")
  ) => {
    const invite: Invite = {
      id: randomUUID(),
      projectId,
      email,
      tokenHash: tokenHash(token),
      invitedBy,
      expiresAt: new Date(createdAt.getTime() + C.PROJECT_INVITE_DAYS * DAY_MS),
      createdAt,
      acceptedAt: null,
      acceptedBy: null,
      revokedAt: null,
      requestId: null,
    }
    invites.push(invite)
    const link = new URL("/projects/invite", dashboardUrl())
    link.searchParams.set("token", token)
    console.info(`[agent] Mail progetti: invito a ${email} per il progetto ${projectId}: ${link.href}`)
    return invite
  }
  sendInvite(2, user.email, "sample-owner", hoursAgo(4), AGENT_INVITE_TOKENS.sameAddress)
  sendInvite(3, "appunti.condivisi@example.org", "sample-it-lead", hoursAgo(9), AGENT_INVITE_TOKENS.otherAddress)
  sendInvite(1, "giulia.bianchi@example.org", "sample-owner", hoursAgo(50))
  /** Not accepted, not revoked, not expired. */
  const isOpen = (invite: Invite, now = Date.now()) =>
    !invite.acceptedAt && !invite.revokedAt && invite.expiresAt.getTime() > now
  const openInvitesOf = (projectId: number) =>
    invites.filter((invite) => invite.projectId === projectId && isOpen(invite))

  const name = (sub: string) => accounts.get(sub)?.name ?? `Account ${sub}`
  const ownersOf = (projectId: number) =>
    owners
      .filter((owner) => owner.projectId === projectId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.sub.localeCompare(b.sub))
  const projectOf = (projectId: number) =>
    projects.find((project) => project.id === projectId) ?? fail("PROJECT_NOT_FOUND")
  const openClaim = (sub: string, projectId: number) => {
    const claim = requests.find(
      (r) => r.requesterSub === sub && r.kind === "claim" && r.status === "submitted" && r.projectId === projectId
    )
    return claim ? { id: claim.id, revision: claim.revision } : null
  }
  const myRequest = (row: Request): C.MyProjectRequest => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    projectId: row.projectId,
    projectTitle: row.projectId === null ? null : (projects.find((p) => p.id === row.projectId)?.title ?? null),
    proposedTitle: row.content?.title ?? null,
    message: row.message,
    verification: row.verification,
    decisionReason: row.decisionReason,
    revision: row.revision,
    submittedAt: iso(row.submittedAt),
    decidedAt: iso(row.decidedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  })
  const requestDetail = (row: Request): C.ProjectRequestDetail => ({
    ...myRequest(row),
    content: row.content && structuredClone(row.content),
    // A draft keeps its base for `submit`: only what was sent says what it was sent against.
    base: row.status === "draft" ? null : row.base && structuredClone(row.base),
    duplicateOf: row.duplicateOf,
  })
  /** A change draft as its owners edit it: as `submit` would send it now, with what the website shows. */
  const draftDetail = (row: Request, live: C.PublishedProjectContent): C.ProjectRequestDetail => ({
    ...requestDetail({ ...row, content: row.content && rebased(row.content, row.base, live) }),
    published: live,
  })
  /** The IT Lead finds only what was sent to them: never a draft, nor one discarded before it was sent. */
  const wasSent = (row: Request) => row.status !== "draft" && row.submittedAt !== null
  const owns = (projectId: number, sub: string) => ownersOf(projectId).some((owner) => owner.sub === sub)
  const ownsProjectOf = (row: Request, sub: string) => row.projectId !== null && owns(row.projectId, sub)
  /** An open proposal is its owners': its sender loses it with the project, until it is decided. */
  const openChange = (row: Request) => row.kind === "change" && OPEN_STATUSES.includes(row.status)
  const openChangeOf = (projectId: number) =>
    requests.find((r) => r.projectId === projectId && r.kind === "change" && OPEN_STATUSES.includes(r.status))
  /**
   * A request its reader may change: a creation is its requester's, a change every owner's of its project. Anyone else
   * finds nothing; a requester who no longer owns the project is told so.
   */
  const lockOwn = (viewer: Viewer, id: string) => {
    const row = requests.find((r) => r.id === id.toLowerCase())
    if (!row || !(row.requesterSub === viewer.sub || row.kind === "change")) fail("REQUEST_NOT_FOUND")
    if (
      row.kind === "change" &&
      !(row.projectId !== null && projects.some((p) => p.id === row.projectId) && owns(row.projectId, viewer.sub))
    )
      fail(row.requesterSub === viewer.sub ? "NOT_OWNER" : "REQUEST_NOT_FOUND")
    return row
  }
  /** Only a draft is edited or sent: a change waiting for the IT Lead is withdrawn first. */
  const draftOnly = (row: Request) => {
    if (row.status === "submitted") fail("REQUEST_SUBMITTED")
    if (row.status !== "draft") fail("REQUEST_DECIDED")
  }
  const checkLogo = (logo: string | null, ...allowed: (string | null | undefined)[]) => {
    if (logo !== null && !allowed.includes(logo)) fail("LOGO_NOT_UPLOADED")
  }
  const checkContact = (verification: C.ProjectVerification | null | undefined) => {
    if (verification?.method !== "message") return
    const listed =
      verification.channel === "email"
        ? contacts.emails.some((email) => email.toLowerCase() === verification.to.toLowerCase())
        : contacts.whatsapp.some((number) => sameNumber(number, verification.to))
    if (!listed) fail("UNLISTED_CONTACT")
  }
  const slugTaken = (slug: string) => projects.some((project) => project.slug === slug)
  let resourceIds = 100
  const withIds = (resources: C.ProjectContent["resources"]) =>
    resources.map((resource) => ({ id: ++resourceIds, ...resource }))
  const touch = (row: Request, changes: Partial<Request>) => {
    Object.assign(row, changes, { updatedAt: new Date(), revision: row.revision + 1 })
    return row
  }
  const resultOf = (row: Request) => ({ id: row.id, status: row.status, revision: row.revision })
  const reviewOwner = (owner: Owner) => ({
    sub: owner.sub,
    name: name(owner.sub),
    email: accounts.get(owner.sub)?.email ?? null,
    source: owner.source,
    since: owner.createdAt.toISOString(),
    addedBy: owner.addedBy,
  })
  const publishedFields = ({ resources: _resources, ...project }: Project) => project
  const inviteOut = (invite: Invite): C.ProjectInvite => ({
    id: invite.id,
    projectId: invite.projectId,
    email: invite.email,
    invitedBy: { sub: invite.invitedBy, name: name(invite.invitedBy) },
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  })
  /** Revokes a project's open invitations to an account's address: it becomes, or stops being, an owner another way. */
  const revokeSentTo = (projectId: number, sub: string) => {
    for (const invite of openInvitesOf(projectId)) if (sentTo(invite, sub)) invite.revokedAt = new Date()
  }
  const sentTo = (invite: Invite, sub: string) =>
    invite.email.toLowerCase() === accounts.get(sub)?.email.trim().toLowerCase()
  /** The invitations to the new owner's address are revoked, and the place they held is the owner's. */
  const addOwner = (projectId: number, sub: string, source: C.ProjectOwnerSource, addedBy: string) => {
    const current = ownersOf(projectId)
    if (current.some((owner) => owner.sub === sub)) return false
    const held = openInvitesOf(projectId).filter((invite) => !sentTo(invite, sub))
    if (current.length + held.length >= C.MAX_PROJECT_OWNERS) fail("OWNER_LIMIT")
    revokeSentTo(projectId, sub)
    owners.push({ projectId, sub, source, addedBy, createdAt: new Date() })
    return true
  }
  const decide = (
    row: Request,
    viewer: Viewer,
    status: C.ProjectRequestStatus,
    reason: string | null = null,
    also: Partial<Request> = {}
  ) => {
    const now = new Date()
    Object.assign(row, {
      ...also,
      status,
      decisionReason: reason,
      decidedBy: viewer.sub,
      decidedAt: now,
      updatedAt: now,
      revision: row.revision + 1,
    })
    return { id: row.id, status: row.status, revision: row.revision }
  }
  /** A request to decide: drafts are their requester's own, so nobody else finds them. */
  const decidable = (input: { id: string; revision: number }) => {
    const row = requests.find((r) => r.id === input.id.toLowerCase() && wasSent(r))
    if (!row) fail("REQUEST_NOT_FOUND")
    if (row.status !== "submitted") fail("REQUEST_DECIDED")
    if (row.revision !== input.revision) fail("STALE_REVISION")
    return row
  }
  /** As the backend: an address more than one account uses says nothing about which one is meant. */
  const usesAddress = (sub: string, email: string) => {
    const found = [...accounts.values()].filter((a) => a.email.trim().toLowerCase() === email.toLowerCase())
    return found.length === 1 && found[0].sub === sub
  }

  const service = {
    directory: (viewer: Viewer): C.ProjectDirectory =>
      [...projects].sort(byTitle).map((project) => ({
        ...publishedFields(project),
        hasOwners: ownersOf(project.id).length > 0,
        mine: ownersOf(project.id).some((owner) => owner.sub === viewer.sub),
        openClaim: openClaim(viewer.sub, project.id),
      })),
    mine: (viewer: Viewer): C.ProjectMine => ({
      projects: owners
        .filter((owner) => owner.sub === viewer.sub)
        .map((owner) => ({ owner, project: projectOf(owner.projectId) }))
        .sort((a, b) => byTitle(a.project, b.project))
        .map(({ owner, project }) => ({
          id: project.id,
          title: project.title,
          slug: project.slug,
          logo: project.logo,
          source: owner.source,
          since: owner.createdAt.toISOString(),
        })),
      requests: requests
        .filter((r) => r.requesterSub === viewer.sub && (!openChange(r) || ownsProjectOf(r, viewer.sub)))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map(myRequest),
    }),
    /**
     * As the backend's `home`: the viewer's projects with their open proposal, the items to follow (their own claims and
     * new projects, and the proposals of the projects they own) and, for the IT Lead alone, the requests waiting.
     */
    home: (viewer: Viewer): C.ProjectHome => {
      const rejectedSince = Date.now() - HOME_REJECTED_DAYS * 86_400_000
      const items: C.ProjectHomeItem[] = []
      const owned = owners
        .filter((owner) => owner.sub === viewer.sub)
        .map((owner) => ({ owner, project: projectOf(owner.projectId) }))
        .sort((a, b) => byTitle(a.project, b.project))
      const projectsHome = owned.map(({ owner, project }) => {
        const change = openChangeOf(project.id)
        const base = {
          id: project.id,
          title: project.title,
          slug: project.slug,
          logo: project.logo,
          since: owner.createdAt.toISOString(),
        }
        if (!change) return { ...base, change: null }
        const { state, at } = changeState(change)
        items.push(
          homeItem(`change.${state}`, at, {
            projectId: project.id,
            requestId: change.id,
            requestKind: "change",
            title: project.title,
          })
        )
        return { ...base, change: { id: change.id, state, revision: change.revision, at: at.toISOString() } }
      })
      const ownedIds = new Set(owned.map(({ project }) => project.id))
      // Invitations to the viewer's address, to projects they don't manage yet: the token is in the email, not here.
      const address = accounts.get(viewer.sub)?.email.trim().toLowerCase()
      if (address)
        for (const invite of invites
          .filter((i) => isOpen(i) && i.email.toLowerCase() === address && !ownedIds.has(i.projectId))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()))
          items.push(
            homeItem("invite.pending", invite.createdAt, {
              projectId: invite.projectId,
              requestId: null,
              requestKind: null,
              title: projectOf(invite.projectId).title,
            })
          )
      const own = requests.filter(
        (r) =>
          r.requesterSub === viewer.sub &&
          r.kind !== "change" &&
          (OPEN_STATUSES.includes(r.status) ||
            (r.status === "rejected" && (r.decidedAt?.getTime() ?? 0) > rejectedSince))
      )
      /** A later claim of the account on the same project, however it ended: `requests` keeps them in order. */
      const claimedAgain = (claim: Request) =>
        requests
          .slice(requests.indexOf(claim) + 1)
          .some((r) => r.kind === "claim" && r.requesterSub === claim.requesterSub && r.projectId === claim.projectId)
      for (const request of own) {
        const projectTitle =
          request.projectId === null ? null : (projects.find((p) => p.id === request.projectId)?.title ?? null)
        const fields = {
          projectId: request.projectId,
          requestId: request.id,
          requestKind: request.kind,
          title: request.kind === "creation" ? (request.content?.title ?? projectTitle) : projectTitle,
        }
        if (request.status === "submitted")
          items.push(homeItem("request.submitted", request.submittedAt ?? request.createdAt, fields))
        else if (request.status === "draft" && request.kind === "creation")
          items.push(homeItem("creation.draft", request.updatedAt, fields))
        else if (request.status === "rejected") {
          // A rejected claim is old news once the account manages the project, or claimed it again.
          const superseded =
            request.kind === "claim" &&
            request.projectId !== null &&
            (ownedIds.has(request.projectId) || claimedAgain(request))
          if (!superseded) items.push(homeItem("request.rejected", request.decidedAt ?? request.updatedAt, fields))
        }
      }
      const waiting = (kind: C.ProjectRequestKind) =>
        requests.filter((r) => r.kind === kind && r.status === "submitted").length
      return {
        items: items.sort(byUrgency),
        projects: projectsHome,
        counters: viewer.reviewer
          ? { claims: waiting("claim"), creations: waiting("creation"), changes: waiting("change") }
          : null,
      }
    },
    get: (viewer: Viewer, projectId: number): C.ProjectDetail => {
      const project = projectOf(projectId)
      const current = ownersOf(projectId)
      const mine = current.some((owner) => owner.sub === viewer.sub)
      const change = mine
        ? requests.find((r) => r.projectId === projectId && r.kind === "change" && OPEN_STATUSES.includes(r.status))
        : undefined
      return {
        ...publishedFields(project),
        resources: project.resources,
        hasOwners: current.length > 0,
        mine,
        owners:
          mine || viewer.reviewer
            ? current.map((owner) => ({
                sub: owner.sub,
                name: name(owner.sub),
                source: owner.source,
                since: owner.createdAt.toISOString(),
              }))
            : null,
        openChange: change
          ? {
              id: change.id,
              status: change.status,
              revision: change.revision,
              updatedAt: change.updatedAt.toISOString(),
            }
          : null,
        openClaim: openClaim(viewer.sub, projectId),
      }
    },
    /**
     * One of the viewer's requests with what it proposes; a change also for every owner of its project, and only for them
     * while it is open. A change draft reads as `submit` would send it now.
     */
    request: (viewer: Viewer, id: string) => {
      const row = requests.find((r) => r.id === id.toLowerCase())
      const readable =
        row &&
        ((row.requesterSub === viewer.sub && !openChange(row)) ||
          (row.kind === "change" && ownsProjectOf(row, viewer.sub)))
      if (!readable) fail("REQUEST_NOT_FOUND")
      const project = row.kind === "change" && row.status === "draft" && projects.find((p) => p.id === row.projectId)
      return project ? draftDetail(row, publishedOf(project)) : requestDetail(row)
    },
    supportContacts: () => structuredClone(contacts),
    claim: (viewer: Viewer, input: z.output<typeof C.claimSchema>) => {
      const { verification } = input
      checkContact(verification)
      const project = projectOf(input.projectId)
      const current = ownersOf(project.id)
      if (current.some((owner) => owner.sub === viewer.sub)) fail("ALREADY_OWNER")
      if (current.length + openInvitesOf(project.id).length >= C.MAX_PROJECT_OWNERS) fail("OWNER_LIMIT")
      if (openClaim(viewer.sub, project.id)) fail("CLAIM_OPEN")
      const now = new Date()
      const row: Request = {
        id: randomUUID(),
        kind: "claim",
        status: "submitted",
        projectId: project.id,
        requesterSub: viewer.sub,
        message: input.message,
        verification,
        content: null,
        base: null,
        duplicateOf: null,
        decisionReason: null,
        decidedBy: null,
        revision: 0,
        submittedAt: now,
        decidedAt: null,
        createdAt: now,
        updatedAt: now,
      }
      requests.push(row)
      return myRequest(row)
    },
    /**
     * Takes a request back one step: a claim or a new project is withdrawn, a change waiting for the IT Lead goes back
     * to a draft, and a draft change is discarded (withdrawn).
     */
    withdraw: (viewer: Viewer, input: { id: string; revision: number }) => {
      const row = lockOwn(viewer, input.id)
      const open = row.kind === "claim" ? row.status === "submitted" : OPEN_STATUSES.includes(row.status)
      if (!open) fail("REQUEST_DECIDED")
      if (row.revision !== input.revision) fail("STALE_REVISION")
      const back = row.kind === "change" && row.status === "submitted"
      touch(
        row,
        back
          ? { status: "draft", submittedAt: null }
          : {
              status: "withdrawn",
              base: null,
              verification: null,
              content: row.content && { ...row.content, logo: null },
            }
      )
      return resultOf(row)
    },
    /** A new project, saved as a draft under the id the browser generated; the same save again changes nothing. */
    saveCreation: (viewer: Viewer, input: z.output<typeof C.saveCreationSchema>) => {
      const content = proposed(input.content)
      const verification = input.verification ?? null
      const row = requests.find((r) => r.id === input.id)
      if (row && (row.requesterSub !== viewer.sub || row.kind !== "creation")) fail("REQUEST_NOT_FOUND")
      if (
        row?.content &&
        sameJson(proposed(row.content), content) &&
        row.message === input.message &&
        sameVerification(row.verification, verification)
      )
        return requestDetail(row)
      if (row) {
        draftOnly(row)
        if (row.revision !== input.revision) fail("STALE_REVISION")
      } else {
        const open = requests.filter(
          (r) => r.requesterSub === viewer.sub && r.kind === "creation" && OPEN_STATUSES.includes(r.status)
        )
        if (open.length >= C.MAX_OPEN_CREATIONS) fail("OPEN_REQUEST_LIMIT")
      }
      checkLogo(content.logo, row?.content?.logo)
      checkContact(verification)
      if (content.slug && slugTaken(content.slug)) fail("DUPLICATE_SLUG")
      if (row) return requestDetail(touch(row, { content, message: input.message, verification }))
      const now = new Date()
      const created: Request = {
        id: input.id,
        kind: "creation",
        status: "draft",
        projectId: null,
        requesterSub: viewer.sub,
        message: input.message,
        verification,
        content,
        base: null,
        duplicateOf: null,
        decisionReason: null,
        decidedBy: null,
        revision: 0,
        submittedAt: null,
        decidedAt: null,
        createdAt: now,
        updatedAt: now,
      }
      requests.push(created)
      return requestDetail(created)
    },
    /** Creates or updates the project's single open proposal, which all its owners share. */
    saveChange: (viewer: Viewer, input: z.output<typeof C.saveChangeSchema>) => {
      const sent = published(input.content)
      const project = projectOf(input.projectId)
      if (!owns(project.id, viewer.sub)) fail("NOT_OWNER")
      const row = openChangeOf(project.id)
      const live = publishedOf(project)
      // What the editor started from tells the fields its owner edited from the ones that follow the website.
      const from = input.startedFrom && published(input.startedFrom)
      const content = from ? rebased(sent, from, live) : sent
      const detail = (saved: Request) => (saved.status === "draft" ? draftDetail(saved, live) : requestDetail(saved))
      const replay =
        row?.content &&
        (from
          ? sameProposal({ content: row.content, base: row.base ?? live }, { content: sent, base: from })
          : sameJson(published(row.content), sent))
      if (row && replay) return detail(row)
      if (row) {
        draftOnly(row)
        if (row.revision !== input.revision) fail("STALE_REVISION")
      } else if (input.revision !== undefined) fail("STALE_REVISION")
      checkLogo(content.logo, row?.content?.logo, project.logo)
      const base = from && takeFields(from, live, (field) => sameField(sent, from, field))
      if (row) {
        // Each field it still changes keeps the base it was first prepared against.
        const known = row.base ? takeFields(row.base, live, (field) => sameField(content, live, field)) : live
        return detail(touch(row, { content, base: base ?? known }))
      }
      const now = new Date()
      const created: Request = {
        id: randomUUID(),
        kind: "change",
        status: "draft",
        projectId: project.id,
        requesterSub: viewer.sub,
        message: "",
        verification: null,
        content,
        base: base ?? live,
        duplicateOf: null,
        decisionReason: null,
        decidedBy: null,
        revision: 0,
        submittedAt: null,
        decidedAt: null,
        createdAt: now,
        updatedAt: now,
      }
      requests.push(created)
      return detail(created)
    },
    /** Sends a draft to the IT Lead: a new project needs a message and a verification, a change follows the direct edits and stores its base. */
    submit: (viewer: Viewer, input: { id: string; revision: number }) => {
      const row = lockOwn(viewer, input.id)
      draftOnly(row)
      if (row.revision !== input.revision) fail("STALE_REVISION")
      let content = row.content ?? fail("REQUEST_NOT_FOUND")
      let base: C.PublishedProjectContent | null = null
      if (row.kind === "creation") {
        if (!row.message.trim()) fail("MESSAGE_REQUIRED")
        if (!row.verification) fail("VERIFICATION_REQUIRED")
        checkContact(row.verification)
        if (content.slug && slugTaken(content.slug)) fail("DUPLICATE_SLUG")
      } else {
        const project = row.projectId === null ? undefined : projects.find((p) => p.id === row.projectId)
        const live = project ? publishedOf(project) : fail("PROJECT_NOT_FOUND")
        content = rebased(content, row.base, live)
        if (CONTENT_FIELDS.every((field) => sameField(content, live, field))) fail("NO_CHANGES")
        base = live
      }
      if (!content.descriptionIt.trim() || !content.descriptionEn.trim()) fail("DESCRIPTION_REQUIRED")
      const now = new Date()
      touch(row, {
        status: "submitted",
        content,
        base,
        requesterSub: row.kind === "change" ? viewer.sub : row.requesterSub,
        submittedAt: now,
        decisionReason: null,
        decidedBy: null,
        decidedAt: null,
      })
      return resultOf(row)
    },
    /** A draft's logo, PNG or JPEG by its bytes up to 1 MiB, saved in the draft at once. */
    uploadLogo: async (viewer: Viewer, input: { requestId: string; file: File; revision?: number }) => {
      const { file } = input
      if (file.size > C.MAX_PROJECT_LOGO_BYTES) fail("LOGO_TOO_LARGE")
      const check = (draft: Request) => {
        draftOnly(draft)
        if (input.revision !== undefined && draft.revision !== input.revision) fail("STALE_REVISION")
      }
      check(lockOwn(viewer, input.requestId))
      const kind = logoKind(new Uint8Array(await file.slice(0, 8).arrayBuffer()))
      if (!kind || file.type !== (kind === "png" ? "image/png" : "image/jpeg")) fail("INVALID_LOGO_TYPE")
      const row = lockOwn(viewer, input.requestId)
      check(row)
      const content = row.content ?? fail("REQUEST_NOT_FOUND")
      const url = fakeLogoUrl()
      touch(row, { content: { ...content, logo: url } })
      return { url, revision: row.revision }
    },
    leave: (viewer: Viewer, projectId: number) => {
      projectOf(projectId)
      const index = owners.findIndex((owner) => owner.projectId === projectId && owner.sub === viewer.sub)
      if (index === -1) fail("NOT_OWNER")
      owners.splice(index, 1)
      return { projectId }
    },
    review: {
      list: (filter: { kind?: C.ProjectRequestKind; status?: C.ProjectRequestStatus } = {}) => {
        const matching = requests.filter(
          (r) =>
            wasSent(r) && (!filter.kind || r.kind === filter.kind) && (!filter.status || r.status === filter.status)
        )
        const submitted = matching
          .filter((r) => r.status === "submitted")
          .sort((a, b) => (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0))
        const decided = matching
          .filter((r) => r.status !== "submitted")
          .sort((a, b) => (b.decidedAt ?? b.updatedAt).getTime() - (a.decidedAt ?? a.updatedAt).getTime())
          .slice(0, 300)
        return [...submitted, ...decided].map((row): C.ProjectReviewItem => ({
          id: row.id,
          kind: row.kind,
          status: row.status,
          projectId: row.projectId,
          projectTitle: myRequest(row).projectTitle,
          proposedTitle: row.content?.title ?? null,
          requester: { sub: row.requesterSub, name: name(row.requesterSub) },
          revision: row.revision,
          submittedAt: iso(row.submittedAt),
          decidedAt: iso(row.decidedAt),
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }))
      },
      get: (id: string): C.ProjectReviewDetail => {
        const row = requests.find((r) => r.id === id.toLowerCase() && wasSent(r))
        if (!row) fail("REQUEST_NOT_FOUND")
        const requester = accounts.get(row.requesterSub)
        const project = row.projectId === null ? undefined : projects.find((p) => p.id === row.projectId)
        const invite = row.kind === "claim" ? invites.find((i) => i.requestId === row.id) : undefined
        return {
          ...requestDetail(row),
          invite: invite
            ? {
                email: invite.email,
                invitedBy: { sub: invite.invitedBy, name: name(invite.invitedBy) },
                createdAt: invite.createdAt.toISOString(),
              }
            : null,
          published: row.kind === "change" && project ? publishedOf(project) : null,
          requester: {
            sub: row.requesterSub,
            name: name(row.requesterSub),
            email: requester?.email ?? null,
            ...(requester?.identity && { identity: requester.identity }),
          },
          decidedBy: row.decidedBy ? { sub: row.decidedBy, name: name(row.decidedBy) } : null,
          project: project
            ? {
                id: project.id,
                title: project.title,
                slug: project.slug,
                logo: project.logo,
                owners: ownersOf(project.id).map(reviewOwner),
              }
            : null,
        }
      },
      /**
       * A claim makes its requester an owner; a new project goes online with the given, suggested or generated slug and
       * its requester as owner; a change applies only the fields it changed from `base` (category, slug and order never).
       */
      approve: (viewer: Viewer, input: { id: string; revision: number; slug?: string }) => {
        const row = decidable(input)
        if (row.kind === "claim") {
          if (row.projectId === null) fail("PROJECT_NOT_FOUND")
          const project = projectOf(row.projectId)
          // An owner already (added by the IT Lead meanwhile): the claim is granted all the same.
          if (!addOwner(project.id, row.requesterSub, "claim", viewer.sub)) revokeSentTo(project.id, row.requesterSub)
          return decide(row, viewer, "approved")
        }
        const content = row.content ?? fail("REQUEST_NOT_FOUND")
        if (row.kind === "creation") {
          const chosen = input.slug ?? content.slug
          if (chosen && slugTaken(chosen)) fail("DUPLICATE_SLUG")
          const slug =
            chosen ?? freeSlug(projectSlugFromTitle(content.title), new Set(projects.map((project) => project.slug)))
          const created: Project = {
            id: Math.max(0, ...projects.map((project) => project.id)) + 1,
            title: content.title,
            slug,
            descriptionIt: content.descriptionIt,
            descriptionEn: content.descriptionEn,
            link: content.link,
            logo: content.logo,
            resources: withIds(content.resources),
          }
          projects.push(created)
          addOwner(created.id, row.requesterSub, "creation", viewer.sub)
          return decide(row, viewer, "approved", null, { projectId: created.id })
        }
        const project = row.projectId === null ? fail("PROJECT_NOT_FOUND") : projectOf(row.projectId)
        const base = row.base ?? fail("REQUEST_NOT_FOUND")
        const proposal = published(content)
        for (const field of SCALAR_FIELDS)
          if (!sameField(proposal, base, field)) Object.assign(project, { [field]: proposal[field] })
        if (!sameField(proposal, base, "resources")) project.resources = withIds(proposal.resources)
        return decide(row, viewer, "approved")
      },
      /** A change goes back to a draft its owners may fix; a claim or a new project is closed for good. */
      reject: (viewer: Viewer, input: { id: string; revision: number; reason: string }) => {
        const row = decidable(input)
        return row.kind === "change"
          ? decide(row, viewer, "draft", input.reason, { submittedAt: null })
          : decide(row, viewer, "rejected", input.reason, { content: row.content && { ...row.content, logo: null } })
      },
      /** A new project that already exists: closed, and a claim on that project with its message and verification. */
      markDuplicate: (viewer: Viewer, input: { id: string; revision: number; projectId: number }) => {
        const project = projectOf(input.projectId)
        const row = requests.find((r) => r.id === input.id.toLowerCase() && wasSent(r))
        if (!row) fail("REQUEST_NOT_FOUND")
        if (row.kind !== "creation") badRequest("Only a new project can be a duplicate")
        if (row.status !== "submitted") fail("REQUEST_DECIDED")
        if (row.revision !== input.revision) fail("STALE_REVISION")
        // The claim takes the verification over: a closed request keeps none.
        const { verification } = row
        const result = decide(
          row,
          viewer,
          "closed",
          `Il progetto esiste già: la richiesta è diventata una richiesta di gestione di «${project.title}».`,
          { content: row.content && { ...row.content, logo: null }, duplicateOf: project.id, verification: null }
        )
        const waiting = requests.find(
          (r) =>
            r.projectId === project.id &&
            r.requesterSub === row.requesterSub &&
            r.kind === "claim" &&
            r.status === "submitted"
        )
        if (waiting || owns(project.id, row.requesterSub))
          return { ...result, claim: waiting ? resultOf(waiting) : null }
        const now = new Date()
        const claim: Request = {
          id: randomUUID(),
          kind: "claim",
          status: "submitted",
          projectId: project.id,
          requesterSub: row.requesterSub,
          message: row.message,
          verification,
          content: null,
          base: null,
          duplicateOf: null,
          decisionReason: null,
          decidedBy: null,
          revision: 0,
          submittedAt: row.submittedAt,
          decidedAt: null,
          createdAt: now,
          updatedAt: now,
        }
        requests.push(claim)
        return { ...result, claim: resultOf(claim) }
      },
      pendingCount: () => requests.filter((r) => r.status === "submitted").length,
      setSupportContacts: (input: C.ProjectSupportContacts) => {
        contacts.emails = [...input.emails]
        contacts.whatsapp = [...input.whatsapp]
        return structuredClone(contacts)
      },
    },
    owners: {
      list: (projectId: number) => {
        projectOf(projectId)
        return ownersOf(projectId).map(reviewOwner)
      },
      add: (viewer: Viewer, input: { projectId: number; email: string }) => {
        const account = [...accounts.values()].find((a) => a.email.toLowerCase() === input.email.toLowerCase())
        if (!account) fail("ACCOUNT_NOT_FOUND")
        const project = projectOf(input.projectId)
        if (!addOwner(project.id, account.sub, "operator", viewer.sub)) fail("ALREADY_OWNER")
        // A claim it had on the project, waiting for the IT Lead, is approved with it.
        for (const row of requests)
          if (
            row.projectId === project.id &&
            row.requesterSub === account.sub &&
            row.kind === "claim" &&
            row.status === "submitted"
          )
            decide(row, viewer, "approved")
        return { projectId: project.id, sub: account.sub }
      },
      remove: (input: { projectId: number; sub: string }) => {
        const project = projectOf(input.projectId)
        const index = owners.findIndex((owner) => owner.projectId === project.id && owner.sub === input.sub)
        if (index === -1) fail("NOT_OWNER", "NOT_FOUND")
        owners.splice(index, 1)
        // As the backend: whoever is removed doesn't come back through an invitation sent before, by them or to them.
        revokeSentTo(project.id, input.sub)
        for (const invite of openInvitesOf(project.id))
          if (invite.invitedBy === input.sub) invite.revokedAt = new Date()
        return { projectId: project.id, sub: input.sub }
      },
    },
    /**
     * An open invitation, for its landing page: never the token or the full address. An owner of the project also reads
     * one no longer open (accepted, revoked or expired), with nothing left to accept.
     */
    invitation: (viewer: Viewer, token: string): C.ProjectInvitation => {
      const invite = invites.find((i) => i.tokenHash === tokenHash(token))
      if (!invite || (!isOpen(invite) && !owns(invite.projectId, viewer.sub))) fail("INVITE_NOT_FOUND")
      const project = projectOf(invite.projectId)
      return {
        projectId: project.id,
        title: project.title,
        slug: project.slug,
        logo: project.logo,
        email: maskEmail(invite.email),
        invitedBy: name(invite.invitedBy),
        expiresAt: invite.expiresAt.toISOString(),
        addressMatches: usesAddress(viewer.sub, invite.email),
        mine: owns(project.id, viewer.sub),
      }
    },
    invites: {
      /** A project's open invitations, oldest first: for its owners and the IT Lead. */
      list: (viewer: Viewer, projectId: number): C.ProjectInvite[] => {
        projectOf(projectId)
        if (!viewer.reviewer && !owns(projectId, viewer.sub)) fail("NOT_OWNER")
        return openInvitesOf(projectId)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
          .map(inviteOut)
      },
      /**
       * Invites an address for 14 days, holding one of the project's owner places: any owner, or the IT Lead. An address
       * is invited to a project at most once a day, and an account sends at most 20 invitations a day.
       */
      create: (viewer: Viewer, input: { projectId: number; email: string }): C.ProjectInvite => {
        const email = input.email.trim()
        const address = email.toLowerCase()
        const project = projectOf(input.projectId)
        if (!viewer.reviewer && !owns(project.id, viewer.sub)) fail("NOT_OWNER")
        const current = ownersOf(project.id)
        if (current.some((owner) => accounts.get(owner.sub)?.email.toLowerCase() === address)) fail("ALREADY_OWNER")
        const now = Date.now()
        const sameAddress = (i: Invite) => i.projectId === project.id && i.email.toLowerCase() === address
        // An expired invitation to the address gives way to the new one.
        for (const expired of invites.filter(
          (i) => sameAddress(i) && !i.acceptedAt && !i.revokedAt && i.expiresAt.getTime() <= now
        ))
          invites.splice(invites.indexOf(expired), 1)
        const previous = invites.filter(
          (i) => sameAddress(i) && ((!i.acceptedAt && !i.revokedAt) || i.createdAt.getTime() > now - DAY_MS)
        )
        if (previous.some((i) => !i.acceptedAt && !i.revokedAt)) fail("INVITE_OPEN")
        if (previous.length) fail("INVITE_LIMIT")
        const sent = invites.filter((i) => i.invitedBy === viewer.sub && i.createdAt.getTime() > now - DAY_MS)
        if (sent.length >= C.MAX_DAILY_PROJECT_INVITES) fail("INVITE_LIMIT")
        if (current.length + openInvitesOf(project.id).length >= C.MAX_PROJECT_OWNERS) fail("OWNER_LIMIT")
        return inviteOut(sendInvite(project.id, email, viewer.sub))
      },
      /** Revokes an open invitation: any owner of its project, or the IT Lead. */
      revoke: (viewer: Viewer, id: string) => {
        const invite = invites.find((i) => i.id === id.toLowerCase())
        if (!invite) fail("INVITE_NOT_FOUND")
        const project = projectOf(invite.projectId)
        if (!viewer.reviewer && !owns(project.id, viewer.sub)) fail("NOT_OWNER")
        if (!isOpen(invite)) fail("INVITE_NOT_FOUND")
        invite.revokedAt = new Date()
        return { id: invite.id, projectId: project.id }
      },
      /**
       * Accepts an invitation, once. The account that uses the invited address becomes an owner at once, and a claim it
       * had waiting on the project is approved with it; any other account opens a claim for the IT Lead, with a
       * verification. The same account accepting again gets the same answer.
       */
      accept: (viewer: Viewer, input: z.output<typeof C.acceptInviteSchema>): C.ProjectInviteAcceptance => {
        const invite = invites.find((i) => i.tokenHash === tokenHash(input.token))
        if (!invite) fail("INVITE_NOT_FOUND")
        if (invite.acceptedBy === viewer.sub) {
          const request = invite.requestId
            ? requests.find((r) => r.id === invite.requestId && r.requesterSub === viewer.sub)
            : undefined
          return {
            projectId: invite.projectId,
            outcome: invite.requestId ? "claim" : "owner",
            request: request ? myRequest(request) : null,
          }
        }
        const project = projectOf(invite.projectId)
        if (owns(project.id, viewer.sub)) fail("ALREADY_OWNER")
        if (!isOpen(invite)) fail("INVITE_NOT_FOUND")
        const sameAddress = usesAddress(viewer.sub, invite.email)
        const verification = input.verification ?? null
        if (!sameAddress) {
          if (!verification) fail("VERIFICATION_REQUIRED")
          checkContact(verification)
        }
        const now = new Date()
        if (sameAddress) {
          Object.assign(invite, { acceptedBy: viewer.sub, acceptedAt: now })
          addOwner(project.id, viewer.sub, "invite", invite.invitedBy)
          for (const row of requests)
            if (
              row.projectId === project.id &&
              row.requesterSub === viewer.sub &&
              row.kind === "claim" &&
              row.status === "submitted"
            )
              decide(row, { sub: invite.invitedBy, reviewer: false }, "approved")
          return { projectId: project.id, outcome: "owner", request: null }
        }
        // This invitation's place is given up: the IT Lead decides the claim within the limit, as any other.
        if (ownersOf(project.id).length + openInvitesOf(project.id).length - 1 >= C.MAX_PROJECT_OWNERS)
          fail("OWNER_LIMIT")
        if (openClaim(viewer.sub, project.id)) fail("CLAIM_OPEN")
        const claim: Request = {
          id: randomUUID(),
          kind: "claim",
          status: "submitted",
          projectId: project.id,
          requesterSub: viewer.sub,
          message: input.message?.trim() || INVITE_CLAIM_MESSAGE,
          verification,
          content: null,
          base: null,
          duplicateOf: null,
          decisionReason: null,
          decidedBy: null,
          revision: 0,
          submittedAt: now,
          decidedAt: null,
          createdAt: now,
          updatedAt: now,
        }
        requests.push(claim)
        Object.assign(invite, { acceptedBy: viewer.sub, acceptedAt: now, requestId: claim.id })
        return { projectId: project.id, outcome: "claim", request: myRequest(claim) }
      },
    },
  }

  return {
    service,
    /** As the backend's: the IT Lead holds `admin:access` and `projects:review`; this fixture's `reviewer` role too. */
    viewer(account: User, permissions: readonly string[]): Viewer {
      return {
        sub: account.sub,
        reviewer:
          role === "reviewer" &&
          permissions.includes("admin:access") &&
          permissions.includes(C.PROJECT_REVIEW_PERMISSION),
      }
    },
  }
}

const fixtures = new Map<ProjectRole, ReturnType<typeof createProjectPortalFixture>>()

/** The fake `projectPortalApi`: the same methods, answered by the fixture of the preview's role. */
export function fakeProjectPortalApi(user: User, permissions: readonly string[], role: ProjectRole) {
  let fixture = fixtures.get(role)
  if (!fixture) {
    fixture = createProjectPortalFixture(user, role)
    fixtures.set(role, fixture)
  }
  const { service } = fixture
  const viewer = fixture.viewer(user, permissions)
  const review = <T>(run: () => T) => (viewer.reviewer ? run() : forbidden())
  return {
    directory: async () => C.directorySchema.parse(service.directory(viewer)),
    mine: async () => C.mineSchema.parse(service.mine(viewer)),
    home: async () => C.homeSchema.parse(service.home(viewer)),
    get: async (input: z.infer<typeof C.projectRefSchema>) =>
      C.projectDetailSchema.parse(service.get(viewer, input.projectId)),
    request: async (input: z.infer<typeof C.requestRefSchema>) =>
      C.requestDetailSchema.parse(service.request(viewer, input.id)),
    supportContacts: async () => C.projectSupportContactsSchema.parse(service.supportContacts()),
    claim: async (input: z.infer<typeof C.claimSchema>) =>
      C.myRequestSchema.parse(service.claim(viewer, C.claimSchema.parse(input))),
    withdraw: async (input: z.infer<typeof C.withdrawSchema>) =>
      C.requestResultSchema.parse(service.withdraw(viewer, input)),
    leave: async (input: z.infer<typeof C.projectRefSchema>) => service.leave(viewer, input.projectId),
    saveCreation: async (input: z.input<typeof C.saveCreationSchema>) =>
      C.requestDetailSchema.parse(service.saveCreation(viewer, C.saveCreationSchema.parse(input))),
    saveChange: async (input: z.input<typeof C.saveChangeSchema>) =>
      C.requestDetailSchema.parse(service.saveChange(viewer, C.saveChangeSchema.parse(input))),
    submit: async (input: z.input<typeof C.submitSchema>) =>
      C.requestResultSchema.parse(service.submit(viewer, C.submitSchema.parse(input))),
    // As the backend's router: the request id and the file from the form.
    uploadLogo: async (input: FormData) => {
      const { requestId, revision } = logoFormFields.parse({
        requestId: input.get("requestId"),
        revision: input.get("revision") ?? undefined,
      })
      const file = input.get("file")
      if (!(file instanceof File)) badRequest("Invalid upload")
      return C.uploadLogoResultSchema.parse(await service.uploadLogo(viewer, { requestId, file, revision }))
    },
    reviewList: async (input: z.infer<typeof C.reviewFilterSchema>) =>
      C.reviewListSchema.parse(review(() => service.review.list(input))),
    reviewGet: async (input: z.infer<typeof C.requestRefSchema>) =>
      C.reviewDetailSchema.parse(review(() => service.review.get(input.id))),
    approve: async (input: z.infer<typeof C.approveSchema>) =>
      C.requestResultSchema.parse(review(() => service.review.approve(viewer, input))),
    reject: async (input: z.infer<typeof C.rejectSchema>) =>
      C.requestResultSchema.parse(review(() => service.review.reject(viewer, input))),
    markDuplicate: async (input: z.infer<typeof C.markDuplicateSchema>) =>
      C.markDuplicateResultSchema.parse(review(() => service.review.markDuplicate(viewer, input))),
    pendingCount: async () => review(() => service.review.pendingCount()),
    setSupportContacts: async (input: C.ProjectSupportContacts) =>
      C.projectSupportContactsSchema.parse(review(() => service.review.setSupportContacts(input))),
    owners: async (input: z.infer<typeof C.projectRefSchema>) =>
      review(() => service.owners.list(input.projectId)).map((owner) => C.reviewOwnerSchema.parse(owner)),
    addOwner: async (input: z.infer<typeof C.addOwnerSchema>) => review(() => service.owners.add(viewer, input)),
    removeOwner: async (input: z.infer<typeof C.removeOwnerSchema>) => review(() => service.owners.remove(input)),
    invitation: async (input: z.infer<typeof C.invitationRefSchema>) =>
      C.invitationSchema.parse(service.invitation(viewer, input.token)),
    invites: async (input: z.infer<typeof C.projectRefSchema>) =>
      service.invites.list(viewer, input.projectId).map((invite) => C.projectInviteSchema.parse(invite)),
    invite: async (input: z.infer<typeof C.createInviteSchema>) =>
      C.projectInviteSchema.parse(service.invites.create(viewer, C.createInviteSchema.parse(input))),
    revokeInvite: async (input: z.infer<typeof C.inviteRefSchema>) =>
      C.revokeInviteResultSchema.parse(service.invites.revoke(viewer, input.id)),
    acceptInvite: async (input: z.input<typeof C.acceptInviteSchema>) =>
      C.acceptInviteResultSchema.parse(service.invites.accept(viewer, C.acceptInviteSchema.parse(input))),
  }
}
