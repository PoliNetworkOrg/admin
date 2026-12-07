import { randomUUID } from "node:crypto"

import * as C from "./portal.contract.ts"
import {
  createAssociationService,
  type Mail,
  type Record,
  roleDecision,
  type RoleSync,
  type Store,
  type Viewer,
} from "./portal.fake-service.server.ts"

type User = { sub: string; name: string; email: string }
type Scenario = "operator" | "responsible" | "collaborator" | "none"

export function createPortalFixture(user: User, scenario: Scenario) {
  const records = new Map<string, Record>()
  const created = new Map<string, string>()
  const roleHolders = new Set<string>()
  const profile: C.Profile = {
    name: "Associazione Alfa",
    acronym: "ALFA",
    descriptionIt: "Attività per gli studenti del Politecnico.",
    descriptionEn: "Activities for students at the Politecnico.",
    logo: null,
    email: "info@associazione.example.org",
    links: [],
  }
  const id = randomUUID()
  const member =
    scenario === "responsible" || scenario === "collaborator"
      ? { sub: user.sub, name: user.name, role: scenario, active: true }
      : { sub: "sample-responsible", name: "Giulia Bianchi", role: "responsible" as const, active: true }
  roleHolders.add(member.sub)
  records.set(id, {
    id,
    legacyId: 1,
    revision: 1,
    creator: member.sub,
    registered: true,
    status: "active",
    profile,
    published: profile,
    members: [member],
    requests: [],
    events: [],
    invitations: [],
    notes: "",
    commands: [],
  })
  const store: Store = {
    list: async () => structuredClone([...records.values()]),
    get: async (id) => structuredClone(records.get(id) ?? null),
    byInvitation: async (hash) =>
      structuredClone([...records.values()].find((r) => r.invitations.some((invite) => invite.hash === hash)) ?? null),
    published: async () => structuredClone([...records.values()].filter((r) => r.published)),
    roleIssues: async () => [],
    resolveRoleIssue: async () => null,
    async create(record, commandId, actor) {
      const key = actor + ":" + commandId
      const previous = created.get(key)
      if (previous) return previous
      records.set(record.id, structuredClone(record))
      created.set(key, record.id)
      return record.id
    },
    async change(id, operation, options) {
      const record = records.get(id)
      if (!record) throw new Error("Associazione non trovata.")
      const next = structuredClone(record)
      const mail: Mail[] = []
      const roles: RoleSync[] = []
      const since = new Date(Date.now() - 86_400_000).toISOString()
      const recentRequests = options?.requester
        ? [...records.values()]
            .flatMap((record) => record.requests)
            .filter(
              (request) =>
                request.by === options.requester &&
                request.createdAt > since &&
                (request.kind === "membership" || request.kind === "access")
            ).length
        : 0
      const result = operation(next, { mail, roles, recentRequests })
      records.set(id, next)
      for (const role of roles) {
        const active = roleDecision([...records.values()], role.sub, role.intent)
        if (active === true) roleHolders.add(role.sub)
        if (active === false) roleHolders.delete(role.sub)
      }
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
  const service = createAssociationService(store, dashboardUrl.origin, async () => ({ status: "checked", items: [] }))
  return {
    service,
    viewer(user: User, permissions: readonly string[]): Viewer {
      return {
        ...user,
        operator:
          scenario === "operator" &&
          permissions.includes("admin:access") &&
          permissions.includes("associations:review"),
        manage: roleHolders.has(user.sub),
      }
    },
  }
}

const fixtures = new Map<string, ReturnType<typeof createPortalFixture>>()

export function fakePortalApi(user: User, permissions: readonly string[], scenario: Scenario) {
  let fixture = fixtures.get(scenario)
  if (!fixture) {
    fixture = createPortalFixture(user, scenario)
    fixtures.set(scenario, fixture)
  }
  const { service } = fixture
  const viewer = fixture.viewer(user, permissions)
  return {
    uploadLogo: async (_input: FormData) => ({ url: "https://example.org/association-logo.png" }),
    list: async () => C.dashboardSchema.parse(await service.list(viewer)),
    directory: async () => C.directorySchema.parse(await service.directory()),
    get: async ({ id }: { id: string }) => C.detailSchema.parse(await service.get(viewer, id)),
    create: async (input: Parameters<typeof service.create>[1]) => service.create(viewer, input),
    command: async (input: C.Command) => service.command(viewer, input),
    resolveRoleIssue: async (input: Parameters<typeof service.resolveRoleIssue>[1]) => {
      await service.resolveRoleIssue(viewer, input)
      return { id: input.id }
    },
    invitation: async ({ token }: { token: string }) => service.invitation(token),
    accept: async ({ token }: { token: string }) => service.accept(viewer, token),
  }
}
