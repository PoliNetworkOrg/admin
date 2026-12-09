import { randomUUID } from "node:crypto"

import { TRPCError } from "@trpc/server"

import { withAssociationEmail } from "./portal-form.ts"
import * as C from "./portal.contract.ts"
import { type CalendarEvent, createEventService, memoryEventStore } from "./portal.fake-events.server.ts"
import {
  createAssociationService,
  type Mail,
  type Record,
  type Store,
  type Viewer,
} from "./portal.fake-service.server.ts"

type User = { sub: string; name: string; email: string }
type Scenario = "operator" | "responsible" | "collaborator" | "none"

/**
 * `samples` adds what agent mode previews: a second association to choose as co-organizer, and events of both. Tests
 * leave it out to start from the single association.
 */
export function createPortalFixture(user: User, scenario: Scenario, { samples = false } = {}) {
  const records = new Map<string, Record>()
  const created = new Map<string, { id: string; fingerprint?: string }>()
  const profile: C.Profile = {
    name: "Associazione Alfa",
    acronym: "ALFA",
    descriptionIt: "Attività per gli studenti del Politecnico.",
    descriptionEn: "Activities for students at the Politecnico.",
    logo: null,
    email: "info@associazione.example.org",
    links: samples
      ? [
          { platform: "website", label: "Sito dell’associazione", url: "https://associazione.example.org" },
          { platform: "instagram", label: "Instagram", url: "https://www.instagram.com/" },
          { platform: "facebook", label: "Facebook", url: "https://www.facebook.com/" },
        ]
      : [],
  }
  const id = randomUUID()
  const member =
    scenario === "responsible" || scenario === "collaborator"
      ? { sub: user.sub, name: user.name, role: scenario, active: true }
      : { sub: "sample-responsible", name: "Giulia Bianchi", role: "responsible" as const, active: true }
  const sampleRequests: C.Request[] = []
  if (samples && scenario === "operator") {
    const now = new Date().toISOString()
    const base = {
      redirectId: null,
      status: "submitted",
      by: member.sub,
      byName: member.name,
      response: "",
      targetSub: null,
      targetName: null,
      targetEmail: "",
      role: "collaborator",
      email: "giulia@example.org",
      remove: false,
      accepted: false,
      createdAt: now,
      updatedAt: now,
      decidedBy: null,
    } as const
    sampleRequests.push(
      {
        ...base,
        id: randomUUID(),
        kind: "content",
        explanation: "Abbiamo aggiornato le attività e l’indirizzo di contatto.",
        profile: {
          ...profile,
          descriptionIt: "Organizziamo laboratori e incontri per gli studenti del Politecnico.",
          descriptionEn: "We organise workshops and meetups for Politecnico students.",
          email: "contatti@associazione.example.org",
        },
      },
      {
        ...base,
        id: randomUUID(),
        kind: "access",
        by: "sample-applicant",
        byName: "Elena Verdi",
        explanation: withAssociationEmail(
          "Mi occupo della comunicazione dell’associazione e vorrei aggiornare la scheda pubblica.",
          "elena@associazione.example.org"
        ),
        profile: null,
        targetSub: "sample-applicant",
        targetName: "Elena Verdi",
        email: "elena@example.org",
        accepted: true,
      }
    )
  }
  records.set(id, {
    id,
    legacyId: 1,
    revision: 1,
    creator: member.sub,
    registered: true,
    status: "active",
    profile,
    published: profile,
    members: samples
      ? [member, { sub: "sample-collaborator", name: "Sara Conti", role: "collaborator", active: true }]
      : [member],
    requests: sampleRequests,
    events: [],
    invitations: [],
    notes: "",
    commands: [],
  })
  const partnerId = randomUUID()
  if (samples) {
    const partner: C.Profile = {
      ...profile,
      name: "Associazione Beta",
      acronym: "BETA",
      email: "info@beta.example.org",
      links: [],
    }
    records.set(partnerId, {
      id: partnerId,
      legacyId: 2,
      revision: 1,
      creator: "sample-beta",
      registered: true,
      status: "active",
      profile: partner,
      published: partner,
      members: [{ sub: "sample-beta", name: "Marco Rossi", role: "responsible", active: true }],
      requests: [],
      events: [],
      invitations: [],
      notes: "",
      commands: [],
    })
  }
  const store: Store = {
    list: async () => structuredClone([...records.values()]),
    get: async (id) => structuredClone(records.get(id) ?? null),
    byInvitation: async (hash) =>
      structuredClone([...records.values()].find((r) => r.invitations.some((invite) => invite.hash === hash)) ?? null),
    published: async () => structuredClone([...records.values()].filter((r) => r.published)),
    async create(record, commandId, actor) {
      const key = actor + ":" + commandId
      const previous = created.get(key)
      if (previous) {
        if (previous.fingerprint !== record.creationFingerprint)
          throw new TRPCError({ code: "CONFLICT", message: "This registration command ID was already used." })
        return { id: previous.id, replayed: true }
      }
      records.set(record.id, structuredClone(record))
      created.set(key, { id: record.id, fingerprint: record.creationFingerprint })
      return { id: record.id, replayed: false }
    },
    async change(id, operation, options) {
      const record = records.get(id)
      if (!record) throw new Error("Associazione non trovata.")
      const next = structuredClone(record)
      const mail: Mail[] = []
      const since = new Date(Date.now() - 86_400_000).toISOString()
      const recentRequests = options?.requester
        ? [...records.values()]
            .flatMap((record) => record.requests)
            .filter(
              (request) =>
                request.by === options.requester &&
                request.createdAt > since &&
                !request.staffProposal &&
                (request.kind === "membership" || request.kind === "access")
            ).length
        : 0
      const recipient = options?.recipient?.toLowerCase()
      const recentInvitation =
        !!recipient &&
        [...records.values()].some((association) =>
          association.requests.some(
            (request) =>
              request.membershipSource === "invite" &&
              request.email.toLowerCase() === recipient &&
              request.createdAt > since
          )
        )
      const result = operation(next, { mail, recentRequests, recentInvitation })
      records.set(id, next)
      for (const message of mail) console.info("[agent] Mail associazioni:", message.subject)
      return result
    },
    async transfer(from, to, operation) {
      const source = records.get(from)
      const destination = records.get(to)
      if (!source || !destination) throw new Error("Associazione non trovata.")
      const sourceCopy = structuredClone(source)
      const destinationCopy = structuredClone(destination)
      const result = operation(sourceCopy, destinationCopy)
      records.set(from, sourceCopy)
      records.set(to, destinationCopy)
      return result
    },
  }
  const dashboardUrl = new URL("http://localhost")
  dashboardUrl.port = process.env.PORT ?? "3001"
  const service = createAssociationService(store, dashboardUrl.origin)
  const events = createEventService(
    memoryEventStore(store, samples ? sampleEvents(id, member, partnerId) : []),
    store,
    dashboardUrl.origin
  )
  return {
    service,
    events,
    viewer(user: User, permissions: readonly string[]): Viewer {
      return {
        ...user,
        operator:
          scenario === "operator" &&
          permissions.includes("admin:access") &&
          permissions.includes("associations:review"),
      }
    },
  }
}

/** Sample events: Alfa's own in each step of the review, and one of Beta's that Alfa co-organizes. */
function sampleEvents(alfa: string, author: C.Member, beta: string): CalendarEvent[] {
  const now = Date.now()
  const at = (days: number, hour: number) => {
    const day = new Date(now + days * 86_400_000)
    day.setUTCHours(hour, 0, 0, 0)
    return day.toISOString()
  }
  const created = new Date(now - 3 * 86_400_000).toISOString()
  const event = (
    title: string,
    days: number,
    status: EventStatus,
    owner = alfa,
    by: { sub: string; name: string } = author,
    coOrganizerIds: string[] = []
  ): CalendarEvent => {
    const history: [EventStatus, string][] =
      status === "draft"
        ? [["draft", ""]]
        : status === "submitted"
          ? [
              ["draft", ""],
              ["submitted", ""],
            ]
          : [
              ["draft", ""],
              ["submitted", ""],
              [
                status,
                status === "changes_requested"
                  ? "Indicate a chi è rivolto l’incontro e come iscriversi."
                  : "Tutto in ordine, grazie.",
              ],
            ]
    return {
      id: randomUUID(),
      associationId: owner,
      status,
      revision: history.length - 1,
      content: {
        title,
        descriptionIt: `${title}: tutte le informazioni nella pagina dell’evento.`,
        descriptionEn: `${title}: all the details on the event page.`,
        startsAt: at(days, 16),
        endsAt: at(days, 19),
        online: false,
        venue: "Aula 3.1.2, edificio 3, Milano Leonardo",
        link: "https://example.org/evento",
        poster: null,
        coOrganizerIds,
      },
      createdBy: by.sub,
      createdByName: by.name,
      createdByEmail: "",
      submittedBy: status === "draft" ? null : by.sub,
      submittedByName: status === "draft" ? "" : by.name,
      submittedByEmail: "",
      createdAt: created,
      updatedAt: created,
      deletedAt: null,
      transitions: history.map(([to, note], index) => ({
        id: randomUUID(),
        kind: "transition" as const,
        from: index === 0 ? null : history[index - 1][0],
        to,
        at: created,
        actorName: index === 2 ? "PoliNetwork" : by.name,
        note,
        internal: false,
      })),
    }
  }
  return [
    event("Torneo di scacchi", 10, "approved"),
    event("Conferenza sull’intelligenza artificiale", 14, "submitted"),
    event("Cena sociale", 20, "draft"),
    event("Incontro di benvenuto", 22, "changes_requested"),
    event("Hackathon d’inverno", 25, "submitted", beta, { sub: "sample-beta", name: "Marco Rossi" }, [alfa]),
  ]
}
type EventStatus = C.EventStatus

const fixtures = new Map<string, ReturnType<typeof createPortalFixture>>()
function fixtureFor(user: User, scenario: Scenario) {
  let fixture = fixtures.get(scenario)
  if (!fixture) {
    fixture = createPortalFixture(user, scenario, { samples: true })
    fixtures.set(scenario, fixture)
  }
  return fixture
}

export function fakePortalApi(user: User, permissions: readonly string[], scenario: Scenario) {
  const fixture = fixtureFor(user, scenario)
  const { service } = fixture
  const viewer = fixture.viewer(user, permissions)
  return {
    uploadLogo: async (_input: FormData) => ({ url: "https://example.org/association-logo.png" }),
    list: async () => C.dashboardSchema.parse(await service.list(viewer)),
    directory: async () => C.directorySchema.parse(await service.directory()),
    get: async ({ id }: { id: string }) => C.detailSchema.parse(await service.get(viewer, id)),
    create: async (input: Parameters<typeof service.create>[1]) => service.create(viewer, input),
    command: async (input: C.Command) => service.command(viewer, input),
    invitation: async ({ token }: { token: string }) => service.invitation(token),
    accept: async ({ token }: { token: string }) => service.accept(viewer, token),
  }
}

export function fakePortalEventsApi(user: User, permissions: readonly string[], scenario: Scenario) {
  const fixture = fixtureFor(user, scenario)
  const { events } = fixture
  const viewer = fixture.viewer(user, permissions)
  return {
    list: async ({ associationId }: { associationId: string }) =>
      C.calendarEventListSchema.parse(await events.list(viewer, associationId)),
    queue: async ({ status }: { status?: C.EventStatus }) =>
      C.calendarEventListSchema.parse(await events.queue(viewer, status)),
    get: async ({ id }: { id: string }) => C.calendarEventSchema.parse(await events.get(viewer, id)),
    create: async (input: Parameters<typeof events.create>[1]) => ({ id: (await events.create(viewer, input)).id }),
    command: async (input: C.EventCommand) => events.command(viewer, input),
    uploadPoster: async (input: FormData) => {
      // `posterFormSchema` has already checked the form; this only reads the association back out of it.
      const { id: associationId } = C.refSchema.parse({ id: input.get("associationId") })
      if (!(await events.canPropose(viewer, associationId))) throw new TRPCError({ code: "FORBIDDEN" })
      return { url: "https://example.org/event-poster.png" }
    },
  }
}
