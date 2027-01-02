import { randomUUID } from "node:crypto"

import { TRPCError } from "@trpc/server"

import { lastMonths, monthOf } from "../../lib/calendar.ts"
import { isFakeSwitchOn } from "../switches/switches.fake.server.ts"
import { currentPeriod, DEFAULT_CREDIT_RULES, previousPeriod } from "./portal-credits.ts"
import { withAssociationEmail } from "./portal-form.ts"
import type { PortalApi, PortalCreditsApi, PortalEventsApi, PortalPromotionsApi } from "./portal.api.server"
import * as C from "./portal.contract.ts"
import { createCreditService, type CreditSeed } from "./portal.fake-credits.server.ts"
import { type CalendarEvent, createEventService, memoryEventStore, ownUpcoming } from "./portal.fake-events.server.ts"
import { createHomeService, homeSampleRecords } from "./portal.fake-home.server.ts"
import {
  createPromotionService,
  pendingDelivery,
  type SampleExam,
  type SampleGroup,
  type StoredDelivery,
  type StoredPromotion,
} from "./portal.fake-promotions.server.ts"
import {
  createAssociationService,
  type Mail,
  type Record,
  type Store,
  type Viewer,
} from "./portal.fake-service.server.ts"

type User = { sub: string; name: string; email: string }

/** What the fake uploads return, and so the only images it accepts, as the backend accepts only its own uploads. */
const FAKE_LOGO = "https://example.org/association-logo.png"
/** Each poster upload gets its own URL, as the backend's do, so a replacement is a change. */
const fakePosters = new Set<string>()
const isFakeUpload = (url: string) => url === FAKE_LOGO || fakePosters.has(url)
type Scenario = "operator" | "responsible" | "collaborator" | "none"

/**
 * A small sample of Politecnico's courses (`polimi_courses`) across the four schools and three levels, every campus
 * among the courses still offered. Ingegneria Informatica is under both regulations (531 and 358). Computer Science and Engineering's older version (481) is no longer offered: Alfa
 * still lists it, so it can be removed but never chosen again.
 */
export const SAMPLE_CATALOGUE: C.CatalogueCourse[] = [
  course(1031, "Progettazione dell'Architettura", "bachelor", "auic", "96/23", [
    "Milano Leonardo",
    "Mantova",
    "Piacenza",
  ]),
  course(1033, "Ingegneria Edile - Architettura", "single-cycle", "auic", "96/23", ["Lecco"]),
  course(507, "Ingegneria Civile", "bachelor", "icat", "96/23", ["Milano Leonardo"]),
  course(512, "Ingegneria Civile - Civil Engineering", "master", "icat", "96/23", ["Milano Leonardo"]),
  course(514, "Ingegneria Aerospaziale", "bachelor", "3i", "96/23", ["Milano Bovisa"]),
  course(358, "Ingegneria Informatica", "bachelor", "3i", "270", ["Milano Leonardo", "Cremona"]),
  course(531, "Ingegneria Informatica", "bachelor", "3i", "96/23", ["Milano Leonardo", "Cremona"]),
  course(542, "Computer Science and Engineering", "master", "3i", "96/23", ["Milano Leonardo"]),
  course(
    481,
    "Computer Science and Engineering - Ingegneria Informatica",
    "master",
    "3i",
    "270",
    ["Milano Leonardo"],
    false
  ),
  course(1021, "Design della Comunicazione", "bachelor", "design", "96/23", ["Milano Bovisa"]),
]
function course(
  code: number,
  name: string,
  level: C.CatalogueCourse["level"],
  school: C.CatalogueCourse["school"],
  regulation: string,
  campuses: string[],
  active = true
): C.CatalogueCourse {
  return { code, name, level, school, regulation, campuses, active }
}

/** A few of this academic year's Polimi exams (`polimi_exams`), with the courses whose tracks include them. */
export const SAMPLE_EXAMS: SampleExam[] = [
  { examCode: "054321", nameIt: "Analisi Matematica 1", nameEn: "Mathematical Analysis 1", courses: [531, 514, 507] },
  { examCode: "054322", nameIt: "Fondamenti di Informatica", nameEn: "Computer Science Fundamentals", courses: [531] },
  {
    examCode: "089999",
    nameIt: "Algoritmi e Principi dell’Informatica",
    nameEn: "Algorithms and Principles of Computer Science",
    courses: [531],
  },
  { examCode: "052500", nameIt: "Fisica Sperimentale", nameEn: "Experimental Physics", courses: [514, 507] },
  { examCode: "095911", nameIt: "Ingegneria del Software 2", nameEn: "Software Engineering 2", courses: [542] },
]
/**
 * The directory's groups: Telegram ones the bot knows (`tg_groups`) and WhatsApp ones (`wa_groups`). One is hidden, which
 * only the reviewers' Telegram search finds.
 */
export const SAMPLE_DIRECTORY: SampleGroup[] = [
  group("tg", -1001234500531, "Ingegneria Informatica", "ingegneria-informatica", ["Triennale", "531"], {
    courses: [531],
    levels: ["bachelor"],
  }),
  group("tg", -1001234500542, "Computer Science and Engineering", "cse", ["Magistrale", "542"], {
    courses: [542],
    levels: ["master"],
  }),
  group("tg", -1001234500514, "Ingegneria Aerospaziale", "aerospaziale", ["Triennale", "514"], {
    courses: [514],
    levels: ["bachelor"],
  }),
  group("tg", -1001234501021, "Design della Comunicazione", "design-comunicazione", ["Triennale", "1021"], {
    courses: [1021],
    levels: ["bachelor"],
  }),
  group("tg", -1001234509001, "PoliNetwork · Triennali", "triennali", ["Generale"], { levels: ["bachelor"] }),
  group("tg", -1001234509002, "PoliNetwork · Magistrali", "magistrali", ["Generale"], { levels: ["master"] }),
  group("tg", -1001234509003, "PoliNetwork · Matricole Triennali", "matricole", ["Generale"], { levels: ["bachelor"] }),
  group("tg", -1001234554321, "Analisi Matematica 1", "analisi-1", ["Esame", "054321"], {
    exams: [{ examCode: "054321", courseCode: null }],
  }),
  group("tg", -1001234554322, "Fondamenti di Informatica", "fondinf", ["Esame", "054322"], {
    exams: [{ examCode: "054322", courseCode: null }],
  }),
  group("tg", -1001234500999, "Rappresentanti Informatica (riservato)", null, ["531"], { courses: [531], hide: true }),
  group("wa", 11, "Informatica Triennale 2026/27", null, ["Triennale", "531"], {
    courses: [531],
    levels: ["bachelor"],
  }),
  group("wa", 12, "Triennali PoliMi · WhatsApp", null, ["Generale"], { levels: ["bachelor"] }),
  group("wa", 13, "Fondamenti di Informatica · Scaglione A-L", null, ["Esame", "054322"], {
    exams: [{ examCode: "054322", courseCode: 531 }],
  }),
  group("wa", 14, "Matricole Bovisa", null, []),
]
function group(
  platform: C.PromotionPlatform,
  id: number,
  title: string,
  tag: string | null,
  labels: string[],
  about: Partial<Pick<SampleGroup, "hide" | "courses" | "levels" | "exams">> = {}
): SampleGroup {
  return { platform, id, title, tag, labels, hide: false, courses: [], levels: [], exams: [], ...about }
}

/** The directory's Telegram groups that anyone may see, for the other areas' samples. */
export const SAMPLE_GROUPS: C.PromotionGroup[] = SAMPLE_DIRECTORY.flatMap(
  ({ platform, id, title, tag, labels, hide }) =>
    platform === "tg" && !hide ? [{ telegramId: id, title, tag, labels }] : []
)

/** A collaborator who left Alfa, still linked to its treasury contact: the handover asks to update it. */
const ALFA_FORMER = { sub: "sample-former-alfa", name: "Andrea Colombo" }
const ALFA_TREASURY: C.Contact = {
  id: "e2a8c4f6-1b3d-4e5f-8a7b-9c0d1e2f3a46",
  function: "other",
  label: "Tesoreria",
  email: "tesoreria@associazione.example.org",
  name: ALFA_FORMER.name,
  phone: "",
  visibility: "polinetwork",
  linkedSub: ALFA_FORMER.sub,
}
const DELTA_ID = "e8f2a6b0-7c1d-4e5f-9a9b-2c6d0e8f4a55"
const DELTA_SUCCESSOR = { sub: "sample-delta-successor", name: "Elisa Fontana", role: "responsible" as const }
/** Beta's handover in progress, with its history. */
function betaHandover(): Pick<Record, "handover" | "events"> {
  const startedAt = new Date(Date.now() - 12 * 86_400_000).toISOString()
  const confirmedAt = new Date(Date.now() - 11 * 86_400_000).toISOString()
  const entry = (action: string, at: string, detail = "") => ({
    id: randomUUID(),
    at,
    actor: "Marco Rossi",
    action,
    detail,
  })
  return {
    handover: {
      id: "c3d5e7f9-2a4b-4c6d-8e0f-1a3b5c7d9e21",
      outgoingSub: "sample-beta",
      startedAt,
      contactsConfirmedAt: confirmedAt,
      openItemsReviewedAt: null,
    },
    events: [
      entry("handover.started", startedAt),
      entry("handover.confirmed", confirmedAt, JSON.stringify({ step: "contacts" })),
    ],
  }
}

const ETA_ID = "f4a6c8e0-2b3d-4f5a-8c7e-9d1b3a5c7e62"
const ETA_FORMER = { sub: "sample-eta-former", name: "Marta Greco" }
const ETA_SUCCESSOR = { sub: "sample-eta-successor", name: "Luca Ferri", email: "luca.ferri@example.org" }
/**
 * As `operator`, Eta: the account is its only responsible, so one preview runs the whole handover. A successor's
 * invitation, already accepted, waits for the Direttivo, which the same account approves from Richieste; Tesoreria is
 * linked to a former collaborator, to fix before confirming the contacts.
 */
function etaHandoverSample(user: User, base: C.Profile): Record {
  const profile: C.Profile = {
    ...base,
    name: "Associazione Eta",
    acronym: "ETA",
    logo: null,
    email: "info@eta.example.org",
    links: [],
    courses: [],
    crossProgramme: true,
    campuses: [],
    contacts: [
      {
        id: "a5b7c9d1-3e4f-4a6b-8c0d-2e4f6a8b0c73",
        function: "presidency",
        label: "Presidenza",
        email: "presidenza@eta.example.org",
        name: "",
        phone: "",
        visibility: "public",
        linkedSub: user.sub,
      },
    ],
  }
  const at = new Date(Date.now() - 3 * 86_400_000).toISOString()
  return {
    id: ETA_ID,
    legacyId: null,
    revision: 1,
    creator: user.sub,
    registered: true,
    status: "active",
    profile,
    published: profile,
    members: [
      { sub: user.sub, name: user.name, role: "responsible", active: true },
      { ...ETA_FORMER, role: "collaborator", active: false },
    ],
    requests: [
      {
        id: "b6c8d0e2-4f5a-4b7c-9d1e-3f5a7b9c1d84",
        redirectId: null,
        kind: "membership",
        status: "submitted",
        by: user.sub,
        byName: user.name,
        explanation: "Mi succede come responsabile.",
        response: "",
        membershipSource: "invite",
        staffProposal: false,
        profile: null,
        targetSub: ETA_SUCCESSOR.sub,
        targetName: ETA_SUCCESSOR.name,
        targetEmail: ETA_SUCCESSOR.email,
        role: "responsible",
        email: ETA_SUCCESSOR.email,
        remove: false,
        accepted: true,
        createdAt: at,
        updatedAt: at,
        decidedBy: null,
      },
    ],
    events: [],
    invitations: [],
    notes: "",
    commands: [],
    contacts: [
      {
        id: "c7d9e1f3-5a6b-4c8d-8e2f-4a6b8c0d2e95",
        function: "other",
        label: "Tesoreria",
        email: "tesoreria@eta.example.org",
        name: ETA_FORMER.name,
        phone: "",
        visibility: "polinetwork",
        linkedSub: ETA_FORMER.sub,
      },
    ],
    collaboration: { open: false, contactId: null, updatedAt: null },
  }
}

/**
 * `samples` adds what agent mode previews: a second association to choose as co-organizer, and events of both. Tests
 * leave it out to start from the single association.
 */
export function createPortalFixture(
  user: User,
  scenario: Scenario,
  {
    samples = false,
    homeSamples = false,
    catalogue = SAMPLE_CATALOGUE,
    credits = () => false,
    bot = () => false,
    botSamples = false,
    handoverSamples = false,
  }: {
    samples?: boolean
    /** With `samples`, the associations that give "Da fare" every kind of item (`homeSampleRecords`): agent mode's. */
    homeSamples?: boolean
    catalogue?: C.CatalogueCourse[]
    /**
     * Whether promotion credits are on (backend#280), read at every call: agent mode's is the Switches page's
     * `association-credits`. With `samples`, last semester's ledger is there either way (`sampleCredits`).
     */
    credits?: () => boolean
    /** Whether a reviewer can leave a promotion to the bot (backend#322): agent mode's is `association-promotions-bot`. */
    bot?: () => boolean
    /** With `samples`, a promotion left to the bot in each state (`sampleBotPromotions`): agent mode's. */
    botSamples?: boolean
    /**
     * With `samples`, what previews the guided handover (backend#281): Alfa gains a contact linked to a former
     * collaborator, Beta has a handover in progress (Marco Rossi's), with `homeSamples` Delta has a second
     * responsible, so that its handover can be completed, and as `operator` the account is Eta's only responsible,
     * with a successor's accepted invitation to approve (`etaHandoverSample`). Agent mode's.
     */
    handoverSamples?: boolean
  } = {}
) {
  const dashboardUrl = new URL("http://localhost")
  // One contact of each visibility; the one only PoliNetwork sees names a representative (Sara Conti), so revoking her
  // flags it "Da aggiornare".
  const presidency: C.PublicContact = {
    id: "5b1f1c7e-2f6a-4d0c-9e3b-0a7c1d2e3f41",
    function: "presidency",
    label: "Presidenza",
    email: "presidenza@associazione.example.org",
    name: "",
    phone: "",
    visibility: "public",
    linkedSub: null,
  }
  const alfaContacts: C.Contact[] = [
    {
      id: "6c2a2d8f-3a7b-4e1d-8f4c-1b8d2e3f4a52",
      function: "events",
      label: "Ufficio eventi",
      email: "eventi@associazione.example.org",
      name: "",
      phone: "",
      visibility: "associations",
      linkedSub: null,
    },
    {
      id: "7d3b3e90-4b8c-4f2e-9a5d-2c9e3f4a5b63",
      function: "communication",
      label: "Comunicazione",
      email: "sara@associazione.example.org",
      name: "Sara Conti",
      phone: "+39 333 123 4567",
      visibility: "polinetwork",
      linkedSub: "sample-collaborator",
    },
  ]
  dashboardUrl.port = process.env.PORT ?? "3001"
  const records = new Map<string, Record>()
  const created = new Map<string, { id: string; fingerprint?: string }>()
  const profile: C.Profile = {
    name: "Associazione Alfa",
    acronym: "ALFA",
    descriptionIt: samples
      ? "Alfa riunisce studenti del Politecnico che vogliono conoscere altre persone e organizzare attività nel tempo libero. Durante il semestre proponiamo tornei, serate di gioco e incontri in campus. Le attività sono aperte a tutti, anche a chi parte da zero."
      : "Attività per gli studenti del Politecnico.",
    descriptionEn: samples
      ? "Alfa brings together students at Politecnico who want to meet new people and organise activities in their free time. Each semester we run tournaments, game nights and meetups on campus. Everyone is welcome, including complete beginners."
      : "Activities for students at the Politecnico.",
    logo: samples ? new URL("/association-preview/alfa.webp", dashboardUrl).href : null,
    email: "info@associazione.example.org",
    links: samples
      ? [
          { platform: "website", label: "Sito dell’associazione", url: "https://associazione.example.org" },
          { platform: "instagram", label: "Instagram", url: "https://www.instagram.com/" },
          { platform: "facebook", label: "Facebook", url: "https://www.facebook.com/" },
        ]
      : [],
    // Two courses, one of them no longer offered, and one campus.
    courses: samples ? [531, 481] : [],
    crossProgramme: false,
    campuses: samples ? ["Milano Leonardo"] : [],
    contacts: samples ? [presidency] : [],
  }
  const id = samples ? "ad324998-e174-40f9-bf42-a8edb86a5b31" : randomUUID()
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
        explanation: "Abbiamo aggiornato le attività, l’indirizzo di contatto e i canali social.",
        profile: {
          ...profile,
          descriptionIt: "Organizziamo laboratori e incontri per gli studenti del Politecnico.",
          descriptionEn: "We organise workshops and meetups for Politecnico students.",
          email: "contatti@associazione.example.org",
          links: [
            ...profile.links.filter((link) => link.platform !== "facebook"),
            { platform: "telegram", label: "Telegram", url: "https://t.me/" },
          ],
          // Drops the course no longer offered, adds the master's degree and a campus.
          courses: [531, 542],
          campuses: ["Milano Leonardo", "Cremona"],
          // Changes the presidency's address and adds a public contact for events.
          contacts: [
            { ...presidency, email: "presidente@associazione.example.org", name: "Giulia Bianchi" },
            {
              id: "8e4c4fa1-5c9d-4a3f-8b6e-3daf4a5b6c74",
              function: "events",
              label: "Eventi",
              email: "eventi@associazione.example.org",
              name: "",
              phone: "",
              visibility: "public",
              linkedSub: null,
            },
          ],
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
      ? [
          member,
          { sub: "sample-collaborator", name: "Sara Conti", role: "collaborator", active: true },
          ...(handoverSamples ? [{ ...ALFA_FORMER, role: "collaborator" as const, active: false }] : []),
        ]
      : [member],
    requests: sampleRequests,
    events: [],
    invitations: [],
    notes: "",
    commands: [],
    contacts: samples ? [...alfaContacts, ...(handoverSamples ? [ALFA_TREASURY] : [])] : [],
    collaboration: { open: false, contactId: null, updatedAt: null },
  })
  const partnerId = "911846f9-c589-4b6c-9892-ffdeaafcfc7f"
  if (samples) {
    const partner: C.Profile = {
      ...profile,
      name: "Associazione Beta",
      acronym: "BETA",
      logo: null,
      descriptionIt: "Progetti e iniziative per gli studenti del Politecnico.",
      descriptionEn: "Projects and initiatives for Politecnico students.",
      email: "info@beta.example.org",
      links: [],
      courses: [],
      crossProgramme: true,
      campuses: ["Milano Bovisa", "Milano Leonardo"],
      contacts: [{ ...presidency, id: "9f5d5ab2-6dae-4b40-9c7f-4eb05b6c7d85", email: "presidenza@beta.example.org" }],
    }
    // Open to collaborations, through a contact only representatives of active associations see.
    const betaCollaborations = "a06e6bc3-7ebf-4c51-8d80-5fc16c7d8e96"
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
      contacts: [
        {
          id: betaCollaborations,
          function: "collaborations",
          label: "Collaborazioni",
          email: "collaborazioni@beta.example.org",
          name: "",
          phone: "",
          visibility: "associations",
          linkedSub: null,
        },
        {
          id: "b17f7cd4-8fc0-4d62-9e91-60d27d8e9fa7",
          function: "other",
          label: "Tesoreria",
          email: "tesoreria@beta.example.org",
          name: "",
          phone: "",
          visibility: "polinetwork",
          linkedSub: null,
        },
      ],
      collaboration: { open: true, contactId: betaCollaborations, updatedAt: new Date().toISOString() },
      // Marco Rossi started handing Beta over twelve days ago and stopped after reviewing the contacts: the Direttivo
      // sees it in progress and can close it.
      ...(handoverSamples && betaHandover()),
    })
  }
  // Every "Da fare" kind has a sample (`homeSampleRecords`).
  if (samples && homeSamples)
    for (const record of homeSampleRecords(user, scenario, profile)) records.set(record.id, record)
  // Delta's second responsible, who can carry on once the account completes the handover and leaves.
  const delta = records.get(DELTA_ID)
  if (samples && homeSamples && handoverSamples && delta) delta.members.push({ ...DELTA_SUCCESSOR, active: true })
  if (samples && handoverSamples && scenario === "operator") records.set(ETA_ID, etaHandoverSample(user, profile))
  /**
   * As the backend, in the transaction that archives or deletes an association: its open promotions are withdrawn, and
   * a restore reopens none. A merge moves them to the destination instead.
   */
  function afterChange(before: Record, after: Record) {
    const open = (r: Record) => !r.deletedAt && r.status !== "archived"
    if (after.mergedInto && !before.mergedInto) promotions.moveAssociation(after.id, after.mergedInto)
    else if (open(before) && !open(after))
      promotions.retireAssociation(after.id, after.deletedAt ? "Associazione eliminata" : "Associazione archiviata")
  }
  const store: Store = {
    list: async () => structuredClone([...records.values()]),
    get: async (id) => structuredClone(records.get(id) ?? null),
    byInvitation: async (hash) =>
      structuredClone(
        [...records.values()].find(
          (r) =>
            r.invitations.some((invite) => invite.hash === hash) ||
            !!r.acceptedInvitations?.some((invite) => invite.hash === hash)
        ) ?? null
      ),
    published: async () => structuredClone([...records.values()].filter((r) => r.published)),
    async create(record, commandId, actor, check) {
      const key = actor + ":" + commandId
      const previous = created.get(key)
      if (previous) {
        if (previous.fingerprint !== record.creationFingerprint)
          throw new TRPCError({ code: "CONFLICT", message: "This registration command ID was already used." })
        return { id: previous.id, replayed: true }
      }
      check?.()
      records.set(record.id, structuredClone(record))
      created.set(key, { id: record.id, fingerprint: record.creationFingerprint })
      return { id: record.id, replayed: false }
    },
    async change(id, operation, options) {
      const record = records.get(id)
      if (!record) throw new TRPCError({ code: "NOT_FOUND", message: "Association not found" })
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
      afterChange(record, next)
      for (const message of mail) console.info("[agent] Mail associazioni:", message.subject)
      return result
    },
    async transfer(from, to, operation, _actor, moveEvents) {
      const source = records.get(from)
      const destination = records.get(to)
      if (!source || !destination) throw new TRPCError({ code: "NOT_FOUND" })
      const sourceCopy = structuredClone(source)
      const destinationCopy = structuredClone(destination)
      const result = operation(sourceCopy, destinationCopy)
      records.set(from, sourceCopy)
      records.set(to, destinationCopy)
      afterChange(source, sourceCopy)
      afterChange(destination, destinationCopy)
      if (moveEvents) moveEvents(eventStore.moveAssociation(from, to))
      return result
    },
  }
  // The accounts PoliNetwork Auth would find by address: the signed-in user, the sample people and one who represents
  // nothing yet (Luca Ferri), for representatives the Direttivo adds directly.
  const accounts = [
    { sub: user.sub, name: user.name, email: user.email },
    { sub: "sample-responsible", name: "Giulia Bianchi", email: "giulia@example.org" },
    { sub: "sample-collaborator", name: "Sara Conti", email: "sara@example.org" },
    { sub: "sample-beta", name: "Marco Rossi", email: "marco@example.org" },
    { sub: "sample-applicant", name: "Elena Verdi", email: "elena@example.org" },
    { sub: "sample-luca", name: "Luca Ferri", email: "luca@example.org" },
    { ...DELTA_SUCCESSOR, email: "elisa@example.org" },
  ]
  const findAccount = async (email: string) => {
    const matches = accounts.filter((account) => account.email.toLowerCase() === email.trim().toLowerCase())
    if (matches.length > 1)
      throw new TRPCError({
        code: "CONFLICT",
        message: "More than one account uses this address: send an invitation instead",
      })
    return matches[0] ?? null
  }
  // The merge is saved: what cannot follow is logged, as the backend does.
  const service = createAssociationService(
    store,
    dashboardUrl.origin,
    isFakeUpload,
    findAccount,
    async (...args) => {
      try {
        await events.afterMerge(...args)
      } catch (error) {
        console.error("[agent] Unione: eventi non aggiornati", error)
      }
    },
    async (sub) => {
      const account = accounts.find((candidate) => candidate.sub === sub)
      return { email: account?.email, name: account?.name }
    },
    async () => structuredClone(catalogue),
    // The handover's open work: the association's own events not over yet and its promotion requests.
    async (viewer, associationId) => ({
      events: ownUpcoming(await events.list(viewer, associationId), associationId).map((e) => ({
        id: e.id,
        title: e.content.title,
        status: e.status,
      })),
      promotions: (await promotions.list(viewer, associationId)).map((p) => ({
        id: p.id,
        title: p.content.title,
        status: p.status,
      })),
    })
  )
  const chessPoster = new URL("/association-preview/torneo-scacchi.webp", dashboardUrl).href
  const eventStore = memoryEventStore(store, samples ? sampleEvents(id, member, partnerId, chessPoster) : [])
  const events = createEventService(eventStore, store, dashboardUrl.origin, isFakeUpload)
  const creditRules = DEFAULT_CREDIT_RULES
  const creditService = createCreditService(
    {
      registry: store,
      catalogue,
      exams: SAMPLE_EXAMS,
      promotions: () => promotions.all(),
      enabled: credits,
    },
    samples ? sampleCredits(creditRules, [...records.values()], id, partnerId) : { rules: creditRules }
  )
  const promotions = createPromotionService(
    {
      registry: store,
      catalogue: async () => structuredClone(catalogue),
      exams: SAMPLE_EXAMS,
      groups: SAMPLE_DIRECTORY,
      event: (eventId) => eventStore.event(eventId),
      // The sample event's poster stands for one uploaded through the portal.
      isUpload: (url) => url === chessPoster || isFakeUpload(url),
      credits: creditService,
      bot,
    },
    samples ? samplePromotions(id, member, partnerId, chessPoster, botSamples) : []
  )
  return {
    store,
    service,
    events,
    promotions,
    credits: creditService,
    home: createHomeService(store, events, promotions),
    /**
     * As the backend's: `override` is an operator who also holds `associations:override` (the Master Admin);
     * `promotionReviewer` holds `associations:promotions:review`, with or without `associations:review`.
     */
    viewer(user: User, permissions: readonly string[]): Viewer {
      const admin = scenario === "operator" && permissions.includes("admin:access")
      const operator = admin && permissions.includes("associations:review")
      return {
        ...user,
        operator,
        override: operator && permissions.includes("associations:override"),
        promotionReviewer: admin && permissions.includes("associations:promotions:review"),
        creditsManager: admin && permissions.includes("associations:credits:manage"),
      }
    },
    /** For tests: another account at an address that one already uses, as PoliNetwork Auth may have. */
    addAccount(account: { sub: string; name: string; email: string }) {
      accounts.push(account)
    },
  }
}

/**
 * Sample events: Alfa's own in each step of the review (the approved one within the week, an upcoming item in "Da fare"),
 * one of Beta's that Alfa co-organizes, and two of the Direttivo's: PoliNetwork's own, published, and one it prepared
 * for Alfa, waiting for Alfa's confirmation.
 */
function sampleEvents(alfa: string, author: C.Member, beta: string, chessPoster: string): CalendarEvent[] {
  const now = Date.now()
  const at = (days: number, hour: number) => {
    const day = new Date(now + days * 86_400_000)
    day.setUTCHours(hour, 0, 0, 0)
    return day.toISOString()
  }
  const created = new Date(now - 3 * 86_400_000).toISOString()
  const direttivo = { sub: "sample-direttivo", name: "Laura Neri" }
  const event = (
    id: string,
    title: string,
    days: number,
    status: EventStatus,
    owner: string | null = alfa,
    by: { sub: string; name: string } = author,
    coOrganizerIds: string[] = [],
    details: Partial<C.EventContent> = {}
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
    const content: C.EventContent = {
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
      ...details,
    }
    return {
      id,
      associationId: owner,
      managedBy: "association",
      status,
      revision: history.length - 1,
      collaborationDecisions: {},
      content,
      published: status === "approved" ? { content, collaborationDecisions: {}, approvedAt: created } : null,
      createdBy: by.sub,
      createdByName: by.name,
      createdByEmail: "",
      submittedBy: status === "draft" ? null : by.sub,
      submissionId: null,
      submittedRevision: status === "submitted" ? history.length - 1 : null,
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
  /** The Direttivo's event with nobody to ask: sending it put it online at once, with no review in between. */
  const publishedByDirettivo = (e: CalendarEvent): CalendarEvent => ({
    ...e,
    managedBy: "polinetwork",
    revision: 1,
    transitions: (["draft", "approved"] as const).map((to, index) => ({
      id: randomUUID(),
      kind: "transition",
      from: index === 0 ? null : "draft",
      to,
      at: created,
      actorName: e.createdByName,
      note: "",
      internal: false,
    })),
  })
  /** An approved event whose venue a responsible changed: the approved version stays online while PoliNetwork reviews it. */
  const changedAfterApproval = (e: CalendarEvent): CalendarEvent => ({
    ...e,
    status: "submitted",
    revision: e.revision + 1,
    submittedRevision: e.revision + 1,
    content: { ...e.content, venue: "Aula Magna, edificio 1, Milano Leonardo" },
    transitions: [
      ...e.transitions,
      {
        id: randomUUID(),
        kind: "transition",
        from: "approved",
        to: "submitted",
        at: created,
        actorName: e.createdByName,
        note: "",
        internal: false,
      },
    ],
  })
  return [
    event("cc10b8fc-17c8-4938-b184-1e2f78b19bd3", "Torneo di scacchi", 5, "approved", alfa, author, [], {
      poster: chessPoster,
      descriptionIt:
        "Un pomeriggio di partite a scacchi aperto a chiunque voglia mettersi alla prova. Ci troviamo a Milano Leonardo. Le iscrizioni si fanno sul posto.",
      descriptionEn:
        "An afternoon of chess open to anyone who wants to give it a try. Join us at Milano Leonardo and sign up on the day.",
    }),
    event("f7e14cdc-33d9-4c81-a279-4e6042b70c3c", "Conferenza sull’intelligenza artificiale", 14, "submitted"),
    changedAfterApproval(event("4b0d7c55-1d6f-4f0e-9a43-2f3c8e6a9d10", "Corso di fotografia", 12, "approved")),
    event("09205e12-ae7e-4773-9069-c5ce1d85d015", "Cena sociale", 20, "draft"),
    event("10df16cb-81ce-46ed-80ef-f5164b3b2726", "Incontro di benvenuto", 22, "changes_requested"),
    event(
      "7002667e-7a19-4c4f-bf04-a1a1ea82fd32",
      "Hackathon d’inverno",
      25,
      "submitted",
      beta,
      { sub: "sample-beta", name: "Marco Rossi" },
      [alfa]
    ),
    publishedByDirettivo(
      event("5f0b8a3e-6c1d-4e2a-9b7f-0d4c3e2a1b90", "Festa di inizio anno", 6, "approved", null, direttivo)
    ),
    {
      ...event(
        "8a2e4c6d-0f1b-4d3e-a5c7-9e8f7a6b5c4d",
        "Giornata delle associazioni",
        18,
        "submitted",
        alfa,
        direttivo,
        [beta]
      ),
      managedBy: "polinetwork",
    },
  ]
}
type EventStatus = C.EventStatus

/**
 * One promotion request in each state across Alfa and Beta. Alfa's published one sits in the Ingegneria Informatica
 * group three days ago, so approving its submitted one (eight days ahead, same group) shows a 15-day conflict; its
 * scheduled one, from the chess tournament, holds the Triennali group in two days, so scheduling Beta's approved one
 * earlier than its desired date clashes there too.
 */
function samplePromotions(
  alfa: string,
  author: C.Member,
  beta: string,
  chessPoster: string,
  botSamples: boolean
): StoredPromotion[] {
  const now = Date.now()
  const at = (days: number, hour = 18) => {
    const day = new Date(now + days * 86_400_000)
    day.setUTCHours(hour, 0, 0, 0)
    return day.toISOString()
  }
  const created = new Date(now - 6 * 86_400_000).toISOString()
  const reviewer = { sub: "sample-direttivo", name: "Laura Neri" }
  const marco = { sub: "sample-beta", name: "Marco Rossi" }
  const [INFORMATICA, TRIENNALI, FONDINF] = [-1001234500531, -1001234509001, -1001234554322]
  const [MATRICOLE, INFORMATICA_WA] = [-1001234509003, 11]
  const promotion = (
    id: string,
    associationId: string,
    by: { sub: string; name: string },
    status: StoredPromotion["status"],
    content: Partial<C.PromotionContent> & Pick<C.PromotionContent, "title" | "targets" | "desiredAt">,
    fields: Partial<StoredPromotion> = {},
    steps: [C.PromotionStatus, string, Partial<C.PromotionTransition & { actorSub: string }>?][] = []
  ): StoredPromotion => {
    const history: [C.PromotionStatus, string, Partial<C.PromotionTransition & { actorSub: string }>?][] = [
      ["draft", ""],
      ...steps,
    ]
    let from: C.PromotionStatus | null = null
    return {
      id,
      associationId,
      eventId: null,
      authorSub: by.sub,
      authorName: by.name,
      submittedBySub: status === "draft" ? null : by.sub,
      status,
      revision: history.length - 1,
      content: {
        text: `${content.title}: tutte le informazioni nel link qui sotto. Vi aspettiamo!`,
        link: "https://example.org/iniziativa",
        poster: null,
        deadlineAt: null,
        noteForReviewers: "",
        ...content,
      },
      resolution: null,
      scheduledAt: null,
      delivery: "manual",
      deliveries: [],
      published: null,
      createdAt: created,
      updatedAt: created,
      transitions: history.map(([to, body, extra]) => {
        const reviewed = !["draft", "submitted", "withdrawn"].includes(to)
        const actor = reviewed ? reviewer : by
        const t = {
          id: randomUUID(),
          kind: "transition" as const,
          from,
          to,
          at: created,
          actorSub: actor.sub,
          actorName: actor.name,
          body,
          internal: false,
          data: null,
          ...extra,
        }
        from = to
        return t
      }),
      ...fields,
    }
  }
  const sent: [C.PromotionStatus, string][] = [["submitted", ""]]
  const minutes = (from: number) => new Date(now + from * 60_000).toISOString()
  /**
   * One left to the bot at `scheduledAt`, in `groups` (its Telegram ones, with their state) and `byHand`. Nothing moves
   * them on: there is no bot here.
   */
  const withBot = (
    id: string,
    [associationId, by]: [string, { sub: string; name: string }],
    title: string,
    scheduledAt: string,
    groups: (Pick<C.PromotionDelivery, "telegramId" | "title" | "state"> & Partial<StoredDelivery>)[],
    byHand: { target: C.PromotionTarget; group: Omit<C.PromotionGroupChoice, "targetIndex"> }[] = []
  ) =>
    promotion(
      id,
      associationId,
      by,
      "scheduled",
      {
        title,
        targets: [
          { kind: "other", description: "I gruppi Telegram più adatti" },
          ...byHand.map(({ target }) => target),
        ],
        desiredAt: scheduledAt,
      },
      {
        scheduledAt,
        delivery: "bot",
        deliveries: groups.map(({ title: _, ...row }) => ({
          ...pendingDelivery(row.telegramId, scheduledAt, null, scheduledAt),
          ...(row.state !== "pending" && { attempts: 1, askedAt: scheduledAt }),
          ...row,
        })),
        resolution: {
          groups: [
            ...groups.map(({ telegramId, title: name }) => ({ targetIndex: 0, telegramId, title: name })),
            ...byHand.map(({ group }, index) => ({ targetIndex: index + 1, ...group })),
          ],
        },
      },
      [...sent, ["approved", ""], ["scheduled", "", { data: { at: scheduledAt } }]]
    )
  const [ofAlfa, ofBeta]: [string, { sub: string; name: string }][] = [
    [alfa, author],
    [beta, marco],
  ]
  const poliassociazioni = {
    target: { kind: "poliassociazioni" as const },
    group: { telegramId: null, title: "PoliAssociazioni" },
  }
  const leftToBot = () => [
    withBot("3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e10", ofAlfa, "Visita al laboratorio di calcolo", at(1), [
      { telegramId: -1001234500542, title: "Computer Science and Engineering", state: "pending" },
    ]),
    withBot("3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e11", ofAlfa, "Gara di aeroplanini", minutes(-2), [
      {
        telegramId: -1001234500514,
        title: "Ingegneria Aerospaziale",
        state: "sent",
        messageId: 771,
        link: "https://t.me/c/1234500514/771",
      },
      { telegramId: -1001234501021, title: "Design della Comunicazione", state: "sending" },
    ]),
    withBot(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e12",
      ofBeta,
      "Cineforum in Bovisa",
      minutes(-240),
      [{ telegramId: -1001234554321, title: "Analisi Matematica 1", state: "failed", reason: "not_in_group" }],
      [poliassociazioni]
    ),
    withBot("3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e13", ofBeta, "Torneo di pallavolo", minutes(-90), [
      { telegramId: -1001234509002, title: "PoliNetwork · Magistrali", state: "unknown", reason: "no_answer" },
    ]),
    withBot(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e14",
      ofAlfa,
      "Giornata delle matricole",
      minutes(-30),
      [
        {
          telegramId: MATRICOLE,
          title: "PoliNetwork · Matricole Triennali",
          state: "sent",
          messageId: 1904,
          link: "https://t.me/c/1234509003/1904",
        },
      ],
      [
        {
          target: { kind: "levelGeneral", level: "bachelor", groups: [] },
          group: { telegramId: null, whatsappId: 12, title: "Triennali PoliMi · WhatsApp" },
        },
        poliassociazioni,
      ]
    ),
  ]
  return [
    ...(botSamples ? leftToBot() : []),
    promotion("3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e01", alfa, author, "draft", {
      title: "Corso di fotografia: iscrizioni aperte",
      targets: [{ kind: "courseBroadcast", courseCode: 1021 }],
      desiredAt: at(10),
    }),
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e02",
      alfa,
      author,
      "submitted",
      {
        title: "Conferenza sull’intelligenza artificiale",
        // The last group is about nothing in particular: the reviewer sees it isn't linked to the course.
        targets: [
          {
            kind: "courseAll",
            courseCode: 531,
            groups: [
              { platform: "tg", id: INFORMATICA, title: "Ingegneria Informatica" },
              { platform: "wa", id: INFORMATICA_WA, title: "Informatica Triennale 2026/27" },
              { platform: "wa", id: 14, title: "Matricole Bovisa" },
            ],
          },
          { kind: "poliassociazioni" },
        ],
        desiredAt: at(8),
        noteForReviewers: "Se possibile, prima delle 18.",
      },
      {},
      [
        ...sent,
        [
          "submitted",
          "Controllato: il gruppo di Informatica ha già avuto una promozione di recente.",
          {
            kind: "comment",
            from: null,
            to: null,
            actorSub: reviewer.sub,
            actorName: reviewer.name,
            internal: true,
          },
        ],
      ]
    ),
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e03",
      alfa,
      author,
      "changes_requested",
      {
        title: "Cena sociale",
        targets: [
          {
            kind: "levelGeneral",
            level: "bachelor",
            groups: [
              { platform: "tg", id: MATRICOLE, title: "PoliNetwork · Matricole Triennali" },
              { platform: "wa", id: 12, title: "Triennali PoliMi · WhatsApp" },
            ],
          },
        ],
        desiredAt: at(20),
      },
      {},
      [...sent, ["changes_requested", "Accorciate il testo e aggiungete il link alle iscrizioni."]]
    ),
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e04",
      alfa,
      author,
      "scheduled",
      {
        title: "Torneo di scacchi",
        text: "Un pomeriggio di partite a scacchi aperto a chiunque voglia mettersi alla prova. Ci troviamo a Milano Leonardo. Le iscrizioni si fanno sul posto.",
        poster: chessPoster,
        targets: [{ kind: "levelGeneral", level: "bachelor", groups: [] }, { kind: "poliassociazioni" }],
        desiredAt: at(2),
      },
      {
        eventId: "cc10b8fc-17c8-4938-b184-1e2f78b19bd3",
        scheduledAt: at(2),
        resolution: {
          groups: [
            { targetIndex: 0, telegramId: TRIENNALI, title: "PoliNetwork · Triennali" },
            { targetIndex: 1, telegramId: null, title: "PoliAssociazioni" },
          ],
        },
      },
      [...sent, ["approved", ""], ["scheduled", "", { data: { at: at(2) } }]]
    ),
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e05",
      alfa,
      author,
      "published",
      {
        title: "Torneo di Go",
        targets: [{ kind: "courseAll", courseCode: 531, groups: [] }],
        desiredAt: at(-3),
      },
      {
        scheduledAt: at(-3),
        resolution: {
          groups: [
            { targetIndex: 0, telegramId: INFORMATICA, title: "Ingegneria Informatica" },
            { targetIndex: 0, telegramId: null, whatsappId: INFORMATICA_WA, title: "Informatica Triennale 2026/27" },
          ],
        },
        published: {
          at: at(-3),
          links: [
            { telegramId: INFORMATICA, title: "Ingegneria Informatica", url: "https://t.me/c/1234500531/4821" },
            { telegramId: null, whatsappId: INFORMATICA_WA, title: "Informatica Triennale 2026/27", url: null },
          ],
        },
      },
      [
        ...sent,
        ["approved", ""],
        ["scheduled", "", { data: { at: at(-3) } }],
        ["published", "", { data: { at: at(-3) } }],
      ]
    ),
    // With credits on: an exam group of Informatica, Alfa's course with the bonus (half price, from the bonus credits),
    // and an "other" target the reviewer prices when approving.
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e09",
      alfa,
      author,
      "submitted",
      {
        title: "Ripetizioni di Fondamenti di Informatica",
        targets: [
          {
            kind: "examGroup",
            examCode: "054322",
            courseCode: null,
            // Each costs the same: taking one away while approving halves the cost.
            groups: [
              { platform: "tg", id: FONDINF, title: "Fondamenti di Informatica" },
              { platform: "wa", id: 13, title: "Fondamenti di Informatica · Scaglione A-L" },
            ],
          },
          { kind: "other", description: "Bacheca degli annunci del DEIB" },
        ],
        // 16 days before Beta's hackathon in the same exam group: approving it meets the 15-day rule.
        desiredAt: at(4),
      },
      {},
      sent
    ),
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e06",
      beta,
      marco,
      "approved",
      {
        title: "Hackathon d’inverno",
        targets: [
          { kind: "levelGeneral", level: "bachelor", groups: [] },
          { kind: "examGroup", examCode: "054322", courseCode: 531, groups: [] },
        ],
        desiredAt: at(20),
        deadlineAt: at(24),
      },
      {
        resolution: {
          groups: [
            { targetIndex: 0, telegramId: TRIENNALI, title: "PoliNetwork · Triennali" },
            { targetIndex: 1, telegramId: FONDINF, title: "Fondamenti di Informatica" },
          ],
        },
      },
      [...sent, ["approved", ""]]
    ),
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e07",
      beta,
      marco,
      "rejected",
      {
        title: "Vendita di felpe",
        targets: [{ kind: "other", description: "Bacheca degli annunci del Politecnico" }],
        desiredAt: at(-1),
      },
      {},
      [...sent, ["rejected", "Le vendite non rientrano nelle promozioni previste dal regolamento."]]
    ),
    promotion(
      "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e08",
      beta,
      marco,
      "withdrawn",
      {
        title: "Serata di benvenuto",
        targets: [{ kind: "poliassociazioni" }],
        desiredAt: at(5),
      },
      {},
      [...sent, ["withdrawn", ""]]
    ),
  ]
}

/**
 * Last semester's ledger: the Direttivo opened it (this one isn't open yet, so the Crediti page can open it), every
 * registered association got its 3 credits, Alfa also the bonus for Ingegneria Informatica (a bonus course here) and a
 * debit for its published promotion ("Torneo di Go": all the groups of its own course, half price) and a credit back by
 * hand (Rettifica), and Beta was then sanctioned, so this semester and the next give it nothing. Alfa has 2,5 credits
 * and its submitted requests expect 2: the draft for a course's broadcast channel (1 credit) is over its balance.
 */
function sampleCredits(rules: C.CreditRules, records: Record[], alfa: string, beta: string): CreditSeed {
  const sampleRules: C.CreditRules = { ...rules, bonus: { ...rules.bonus, courseCodes: [531] } }
  const period = previousPeriod(sampleRules, currentPeriod(sampleRules))
  const opened = `${period}T08:00:00.000Z`
  const direttivo = "sample-direttivo"
  const entry = (
    associationId: string,
    fields: Pick<C.CreditEntry, "kind" | "bucket" | "amount"> & Partial<C.CreditEntry>
  ): NonNullable<CreditSeed["entries"]>[number] => ({
    id: randomUUID(),
    associationId,
    actorSub: direttivo,
    period,
    at: opened,
    promotionId: null,
    promotionTitle: null,
    reversesId: null,
    reason: null,
    ...fields,
  })
  const registered = records.filter((r) => r.registered && r.status !== "archived" && !r.deletedAt)
  const published = "3f6b1c2d-8e4a-4b5c-9d7e-1a2b3c4d5e05"
  const sanctionedAt = new Date(Date.now() - 20 * 86_400_000).toISOString()
  const sanctionReason =
    "Messaggio promozionale pubblicato in un gruppo di PoliNetwork senza passare dal portale (RRI, reg. 4 art. 7 c. 10)."
  return {
    rules: sampleRules,
    periods: [{ period, openedAt: opened, openedBySub: direttivo, openedByName: "Laura Neri" }],
    entries: [
      ...registered.map((r) => entry(r.id, { kind: "grant", bucket: "general", amount: sampleRules.semesterGrant })),
      entry(alfa, { kind: "bonus", bucket: "bonus", amount: sampleRules.bonus.amount }),
      entry(alfa, {
        kind: "debit",
        bucket: "general",
        amount: -150,
        promotionId: published,
        promotionTitle: "Torneo di Go",
        at: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      }),
      entry(alfa, {
        kind: "adjustment",
        bucket: "general",
        amount: 100,
        reason: "Il Torneo di Go è uscito con due giorni di ritardo per un nostro errore: restituiamo un credito.",
        at: new Date(Date.now() - 4 * 86_400_000).toISOString(),
      }),
      ...(records.some((r) => r.id === beta)
        ? [
            entry(beta, {
              kind: "sanction",
              bucket: "general",
              amount: -sampleRules.semesterGrant,
              reason: sanctionReason,
              at: sanctionedAt,
            }),
          ]
        : []),
    ],
    sanctions: records.some((r) => r.id === beta)
      ? [
          {
            id: crypto.randomUUID(),
            associationId: beta,
            fromPeriod: currentPeriod(sampleRules),
            periods: sampleRules.sanctionSemesters,
            reason: sanctionReason,
            actorSub: direttivo,
            at: sanctionedAt,
          },
        ]
      : [],
    finals: [
      [
        published,
        { amount: 150, period, breakdown: [{ targetIndex: 0, amount: 150, multiplied: true, bucket: "general" }] },
      ],
    ],
  }
}

const fixtures = new Map<string, ReturnType<typeof createPortalFixture>>()
function fixtureFor(user: User, scenario: Scenario) {
  let fixture = fixtures.get(scenario)
  if (!fixture) {
    fixture = createPortalFixture(user, scenario, {
      samples: true,
      homeSamples: true,
      handoverSamples: true,
      credits: () => isFakeSwitchOn("association-credits"),
      bot: () => isFakeSwitchOn("association-promotions-bot"),
      botSamples: true,
    })
    fixtures.set(scenario, fixture)
  }
  return fixture
}

/** Sample support contacts: in production the Direttivo sets them, and there are none until then. */
let fakeSupportContacts: C.SupportContacts = { emails: ["direttivo@polinetwork.org"], whatsapp: ["+39 371 799 1893"] }
const sameNumber = (a: string, b: string) => a.replace(/\D/g, "") === b.replace(/\D/g, "")

export function fakePortalApi(user: User, permissions: readonly string[], scenario: Scenario): PortalApi {
  const fixture = fixtureFor(user, scenario)
  const { service } = fixture
  const viewer = fixture.viewer(user, permissions)
  return {
    supportContacts: async () => fakeSupportContacts,
    setSupportContacts: async (input) => {
      if (!viewer.operator) throw new TRPCError({ code: "FORBIDDEN" })
      fakeSupportContacts = C.supportContactsSchema.parse(input)
      return fakeSupportContacts
    },
    // As the backend: only someone who can edit the association, or its applicant while the registration is open.
    uploadLogo: async (input: FormData) => {
      const record = await service.get(viewer, C.refSchema.parse({ id: input.get("id") }).id)
      if (
        !record.canEdit &&
        !record.requests.some(
          (q) => q.kind === "registration" && q.by === viewer.sub && ["draft", "changes"].includes(q.status)
        )
      )
        throw new TRPCError({ code: "FORBIDDEN" })
      return { url: FAKE_LOGO }
    },
    list: () => service.list(viewer),
    directory: () => service.directory(viewer),
    count: async () => ({ count: (await service.directory(viewer)).length }),
    home: () => fixture.home.home(viewer),
    courses: () => service.courses(viewer),
    get: ({ id }) => service.get(viewer, id),
    create: async (input) => {
      const created = await service.create(viewer, C.createSchema.parse(input))
      // A registration the Direttivo makes directly is approved at once: it gets the open semester's credits.
      await fixture.credits.settle(created.id, null, viewer.sub)
      return created
    },
    command: async (raw) => {
      const input = C.commandSchema.parse(raw)
      // As the backend's router: only a contact PoliNetwork lists now, checked after replaying a retry.
      let unlistedContact = false
      if (input.action === "access" && input.verification?.method === "message") {
        const { channel, to } = input.verification
        unlistedContact = !(channel === "email"
          ? fakeSupportContacts.emails.some((email) => email.toLowerCase() === to.toLowerCase())
          : fakeSupportContacts.whatsapp.some((number) => sameNumber(number, to)))
      }
      const before = await fixture.store.get(input.id)
      const result = await service.command(viewer, input, { unlistedContact })
      // Registered, restored or publishing other courses, it gets now what it lacks of the open semester (backend#280).
      await fixture.credits.settle(input.id, before, viewer.sub)
      return result
    },
    invitation: ({ token }) => service.invitation(token),
    accept: ({ token }) => service.accept(viewer, token),
  }
}

export function fakePortalEventsApi(user: User, permissions: readonly string[], scenario: Scenario): PortalEventsApi {
  const fixture = fixtureFor(user, scenario)
  const { events } = fixture
  const viewer = fixture.viewer(user, permissions)
  return {
    list: ({ associationId }) => events.list(viewer, associationId),
    queue: ({ status }) => events.queue(viewer, status),
    approvedByMonth: async ({ months = 12, ahead = 0 } = {}) => {
      const starts = (await events.queue(viewer, "approved")).flatMap(({ content }) =>
        content.startsAt === null ? [] : [monthOf(new Date(content.startsAt))]
      )
      return lastMonths(new Date(), months, ahead).map((month) => ({
        month,
        count: starts.filter((start) => start === month).length,
      }))
    },
    get: ({ id }) => events.get(viewer, id),
    create: async (input) => ({ id: (await events.create(viewer, input)).id }),
    createAsPoliNetwork: async (input) => ({ id: (await events.createAsPoliNetwork(viewer, input)).id }),
    command: (input) => events.command(viewer, input),
    uploadPoster: async (input: FormData) => {
      // `posterFormSchema` has already checked the form; this only reads the association back out of it. Without one,
      // a poster for one of the Direttivo's events.
      const associationId = input.get("associationId") ? C.refSchema.parse({ id: input.get("associationId") }).id : null
      const allowed = viewer.operator || (associationId && (await events.canPropose(viewer, associationId)))
      if (!allowed) throw new TRPCError({ code: "FORBIDDEN" })
      const url = `https://example.org/event-poster-${randomUUID()}.png`
      fakePosters.add(url)
      return { url }
    },
  }
}

export function fakePortalPromotionsApi(
  user: User,
  permissions: readonly string[],
  scenario: Scenario
): PortalPromotionsApi {
  const fixture = fixtureFor(user, scenario)
  const { promotions, events } = fixture
  const viewer = fixture.viewer(user, permissions)
  return {
    list: ({ associationId }) => promotions.list(viewer, associationId),
    get: ({ id }) => promotions.get(viewer, id),
    queue: (input) => promotions.queue(viewer, input),
    create: (input) => promotions.create(viewer, C.promotionCreateSchema.parse(input)),
    command: (input) => promotions.command(viewer, C.promotionCommandSchema.parse(input)),
    checkGroups: (input) => promotions.checkGroups(viewer, input),
    searchGroups: ({ query }) => promotions.searchGroups(viewer, query),
    searchTargetGroups: (input) => promotions.searchTargetGroups(viewer, input),
    firstFreeDate: (input) => promotions.firstFreeDate(viewer, input),
    searchExams: ({ query, courseCode }) => promotions.searchExams(query, courseCode),
    // As for event posters: only a representative of an active association uploads one.
    uploadPoster: async (input: FormData) => {
      const associationId = C.refSchema.parse({ id: input.get("associationId") }).id
      if (!(await events.canPropose(viewer, associationId))) throw new TRPCError({ code: "FORBIDDEN" })
      const url = `https://example.org/promotion-poster-${randomUUID()}.png`
      fakePosters.add(url)
      return { url }
    },
  }
}

export function fakePortalCreditsApi(user: User, permissions: readonly string[], scenario: Scenario): PortalCreditsApi {
  const fixture = fixtureFor(user, scenario)
  const { credits } = fixture
  const viewer = fixture.viewer(user, permissions)
  return {
    rules: async () => credits.rules(),
    account: ({ associationId }) => credits.account(viewer, associationId),
    overview: () => credits.overview(viewer),
    saveRules: (input) => credits.saveRules(viewer, input),
    openPeriod: (input) => credits.openPeriod(viewer, input),
    adjust: (input) => credits.adjust(viewer, C.creditAdjustSchema.parse(input)),
    sanction: (input) => credits.sanction(viewer, C.creditSanctionInputSchema.parse(input)),
  }
}
