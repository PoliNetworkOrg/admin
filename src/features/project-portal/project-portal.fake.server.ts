import { randomUUID } from "node:crypto"

import type { z } from "zod"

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
    labelIt: null
    labelEn: null
  }[]
}
type Owner = { projectId: number; sub: string; source: C.ProjectOwnerSource; addedBy: string; createdAt: Date }
type Request = {
  id: string
  kind: C.ProjectRequestKind
  status: C.ProjectRequestStatus
  projectId: number | null
  requesterSub: string
  message: string
  verification: C.ProjectVerification | null
  decisionReason: string | null
  decidedBy: string | null
  revision: number
  submittedAt: Date | null
  decidedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

/** The backend's HTTP status for each reason (`STATUS_OF` in its service). */
const STATUS_OF: Record<
  C.ProjectPortalReason,
  "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "SERVICE_UNAVAILABLE"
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

const OPEN_STATUSES: C.ProjectRequestStatus[] = ["draft", "submitted"]
const sameNumber = (a: string, b: string) => a.replace(/\D/g, "") === b.replace(/\D/g, "")
const iso = (date: Date | null) => date?.toISOString() ?? null
const byTitle = (a: { title: string; id: number }, b: { title: string; id: number }) =>
  a.title.toLowerCase().localeCompare(b.title.toLowerCase()) || a.id - b.id

/**
 * Agent mode's stand-in for the backend's `web.projectPortal`, with its rules and refusals: three projects (one the
 * preview account owns as `owner`, one someone else owns, one nobody manages) and a claim waiting for the IT Lead.
 * State lives for the dev server's lifetime, so changes show up on reload.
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
    message: row.message,
    verification: row.verification,
    decisionReason: row.decisionReason,
    revision: row.revision,
    submittedAt: iso(row.submittedAt),
    decidedAt: iso(row.decidedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  })
  const reviewOwner = (owner: Owner) => ({
    sub: owner.sub,
    name: name(owner.sub),
    email: accounts.get(owner.sub)?.email ?? null,
    source: owner.source,
    since: owner.createdAt.toISOString(),
    addedBy: owner.addedBy,
  })
  const published = ({ resources: _resources, ...project }: Project) => project
  const addOwner = (projectId: number, sub: string, source: C.ProjectOwnerSource, addedBy: string) => {
    const current = ownersOf(projectId)
    if (current.some((owner) => owner.sub === sub)) return false
    if (current.length >= C.MAX_PROJECT_OWNERS) fail("OWNER_LIMIT")
    owners.push({ projectId, sub, source, addedBy, createdAt: new Date() })
    return true
  }
  const decide = (row: Request, viewer: Viewer, status: C.ProjectRequestStatus, reason: string | null = null) => {
    const now = new Date()
    Object.assign(row, {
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
    const row = requests.find((r) => r.id === input.id.toLowerCase() && r.status !== "draft")
    if (!row) fail("REQUEST_NOT_FOUND")
    if (row.status !== "submitted") fail("REQUEST_DECIDED")
    if (row.revision !== input.revision) fail("STALE_REVISION")
    if (row.kind !== "claim")
      throw Object.assign(new Error("Only claims can be decided for now"), { data: { code: "BAD_REQUEST" } })
    return row
  }

  const service = {
    directory: (viewer: Viewer): C.ProjectDirectory =>
      [...projects].sort(byTitle).map((project) => ({
        ...published(project),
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
        .filter((r) => r.requesterSub === viewer.sub)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map(myRequest),
    }),
    get: (viewer: Viewer, projectId: number): C.ProjectDetail => {
      const project = projectOf(projectId)
      const current = ownersOf(projectId)
      const mine = current.some((owner) => owner.sub === viewer.sub)
      const change = mine
        ? requests.find((r) => r.projectId === projectId && r.kind === "change" && OPEN_STATUSES.includes(r.status))
        : undefined
      return {
        ...published(project),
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
    request: (viewer: Viewer, id: string) => {
      const row = requests.find((r) => r.id === id.toLowerCase() && r.requesterSub === viewer.sub)
      return row ? myRequest(row) : fail("REQUEST_NOT_FOUND")
    },
    supportContacts: () => structuredClone(contacts),
    claim: (viewer: Viewer, input: z.output<typeof C.claimSchema>) => {
      const { verification } = input
      if (verification.method === "message") {
        const listed =
          verification.channel === "email"
            ? contacts.emails.some((email) => email.toLowerCase() === verification.to.toLowerCase())
            : contacts.whatsapp.some((number) => sameNumber(number, verification.to))
        if (!listed) fail("UNLISTED_CONTACT")
      }
      const project = projectOf(input.projectId)
      const current = ownersOf(project.id)
      if (current.some((owner) => owner.sub === viewer.sub)) fail("ALREADY_OWNER")
      if (current.length >= C.MAX_PROJECT_OWNERS) fail("OWNER_LIMIT")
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
    withdraw: (viewer: Viewer, input: { id: string; revision: number }) => {
      const row = requests.find((r) => r.id === input.id.toLowerCase() && r.requesterSub === viewer.sub)
      if (!row) fail("REQUEST_NOT_FOUND")
      if (row.kind !== "claim" || row.status !== "submitted") fail("REQUEST_DECIDED")
      if (row.revision !== input.revision) fail("STALE_REVISION")
      Object.assign(row, { status: "withdrawn", verification: null, updatedAt: new Date(), revision: row.revision + 1 })
      return { id: row.id, status: row.status, revision: row.revision }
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
            r.status !== "draft" &&
            (!filter.kind || r.kind === filter.kind) &&
            (!filter.status || r.status === filter.status)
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
          requester: { sub: row.requesterSub, name: name(row.requesterSub) },
          revision: row.revision,
          submittedAt: iso(row.submittedAt),
          decidedAt: iso(row.decidedAt),
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }))
      },
      get: (id: string): C.ProjectReviewDetail => {
        const row = requests.find((r) => r.id === id.toLowerCase() && r.status !== "draft")
        if (!row) fail("REQUEST_NOT_FOUND")
        const requester = accounts.get(row.requesterSub)
        const project = row.projectId === null ? undefined : projects.find((p) => p.id === row.projectId)
        return {
          ...myRequest(row),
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
      approve: (viewer: Viewer, input: { id: string; revision: number }) => {
        const row = decidable(input)
        if (row.projectId === null) fail("PROJECT_NOT_FOUND")
        const project = projectOf(row.projectId)
        // An owner already (added by the IT Lead meanwhile): the claim is granted all the same.
        addOwner(project.id, row.requesterSub, "claim", viewer.sub)
        return decide(row, viewer, "approved")
      },
      reject: (viewer: Viewer, input: { id: string; revision: number; reason: string }) =>
        decide(decidable(input), viewer, "rejected", input.reason),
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
        return { projectId: project.id, sub: input.sub }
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
    get: async (input: z.infer<typeof C.projectRefSchema>) =>
      C.projectDetailSchema.parse(service.get(viewer, input.projectId)),
    request: async (input: z.infer<typeof C.requestRefSchema>) =>
      C.myRequestSchema.parse(service.request(viewer, input.id)),
    supportContacts: async () => C.projectSupportContactsSchema.parse(service.supportContacts()),
    claim: async (input: z.infer<typeof C.claimSchema>) =>
      C.myRequestSchema.parse(service.claim(viewer, C.claimSchema.parse(input))),
    withdraw: async (input: z.infer<typeof C.withdrawSchema>) =>
      C.requestResultSchema.parse(service.withdraw(viewer, input)),
    leave: async (input: z.infer<typeof C.projectRefSchema>) => service.leave(viewer, input.projectId),
    reviewList: async (input: z.infer<typeof C.reviewFilterSchema>) =>
      C.reviewListSchema.parse(review(() => service.review.list(input))),
    reviewGet: async (input: z.infer<typeof C.requestRefSchema>) =>
      C.reviewDetailSchema.parse(review(() => service.review.get(input.id))),
    approve: async (input: z.infer<typeof C.approveSchema>) =>
      C.requestResultSchema.parse(review(() => service.review.approve(viewer, input))),
    reject: async (input: z.infer<typeof C.rejectSchema>) =>
      C.requestResultSchema.parse(review(() => service.review.reject(viewer, input))),
    pendingCount: async () => review(() => service.review.pendingCount()),
    setSupportContacts: async (input: C.ProjectSupportContacts) =>
      C.projectSupportContactsSchema.parse(review(() => service.review.setSupportContacts(input))),
    owners: async (input: z.infer<typeof C.projectRefSchema>) =>
      review(() => service.owners.list(input.projectId)).map((owner) => C.reviewOwnerSchema.parse(owner)),
    addOwner: async (input: z.infer<typeof C.addOwnerSchema>) => review(() => service.owners.add(viewer, input)),
    removeOwner: async (input: z.infer<typeof C.removeOwnerSchema>) => review(() => service.owners.remove(input)),
  }
}
