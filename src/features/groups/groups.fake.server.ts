import { SAMPLE_GROUPS } from "@/features/association-portal/portal.fake.server"
import { isSameWhatsappInvite } from "@/features/whatsapp/whatsapp.validation"
import type { ApiOutput, GroupLinkReport } from "@/lib/api/types"

import type { GroupsApi } from "./groups.api.server"
import type { AgentShortLinks } from "./short-links"

/**
 * Agent mode's groups, labels and link reports, kept in memory until the server restarts. Short links follow the
 * backend's rules: a new invite reaches the shortener a moment later, and until then the group has no `joinUrl`.
 * Synthetic data only.
 */

type Label = ApiOutput["groups"]["labels"]["getAll"][number]
type Report = Omit<GroupLinkReport, "groupTitle"> & { updatedAt: Date | null }
type Group = {
  type: "tg" | "wa"
  id: number
  title: string
  tag: string | null
  link: string | null
  hide: boolean
  labels: string[]
  createdAt: Date
  code: string
  /** The invite the shortener has, null for none. */
  synced: string | null
  /** When `link` last changed, or null for one the shortener keeps refusing. */
  changedAt: number | null
}

const CREATED = new Date("2026-09-01T08:00:00Z")
const HOUR = 3_600_000
/** How long the shortener takes to have a new invite. */
const PUSH_MS = 2_000
const CODE_CHARACTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

const CS = "didattica.3i.triennale.ingegneria-informatica"
const CSE = "didattica.3i.magistrale.computer-science-and-engineering"
const AERO = "didattica.3i.triennale.ingegneria-aerospaziale"
const DESIGN = "didattica.design.triennale.design-della-comunicazione"

const LABELS: readonly [label: string, color: string][] = [
  ["didattica", "#1156ae"],
  ["didattica.3i", "#1156ae"],
  ["didattica.3i.triennale", "#1156ae"],
  [CS, "#1156ae"],
  [AERO, "#1156ae"],
  ["didattica.3i.magistrale", "#1156ae"],
  [CSE, "#1156ae"],
  ["didattica.design", "#b4530a"],
  ["didattica.design.triennale", "#b4530a"],
  [DESIGN, "#b4530a"],
  ["leonardo", "#0f766e"],
  ["bovisa", "#7c3aed"],
  ["eng", "#be123c"],
]

const TELEGRAM_LABELS = new Map([
  [-1001234500531, [CS, "leonardo"]],
  [-1001234500542, [CSE, "leonardo", "eng"]],
  [-1001234500514, [AERO, "bovisa"]],
  [-1001234501021, [DESIGN, "bovisa"]],
  [-1001234554322, [CS]],
])

/** The nth sample join code: "K7MX22", "K7MX23"… */
function sampleCode(index: number) {
  const { length } = CODE_CHARACTERS
  return `K7MX${CODE_CHARACTERS.charAt(Math.floor(index / length) % length)}${CODE_CHARACTERS.charAt(index % length)}`
}

function sampleGroups(): Group[] {
  const telegram = SAMPLE_GROUPS.map(({ telegramId, title, tag }) => ({
    type: "tg" as const,
    id: telegramId,
    title,
    tag,
    link: `https://t.me/+sample${Math.abs(telegramId) % 1_000_000}`,
    labels: [...(TELEGRAM_LABELS.get(telegramId) ?? [])],
  }))
  const unshared = {
    type: "tg" as const,
    id: -1001234600010,
    title: "Gruppo senza invito",
    tag: null,
    link: null,
    labels: [],
  }
  const whatsapp = [
    { id: 41, title: "Aerospaziale Bovisa primo anno", labels: [AERO, "bovisa"] },
    { id: 42, title: "Software Engineering 2 project", labels: [CSE] },
    { id: 43, title: "Design matricole 2026", labels: [DESIGN] },
  ].map((group) => ({
    ...group,
    type: "wa" as const,
    tag: null,
    link: `https://chat.whatsapp.com/Sample${group.id}Invite`,
  }))
  return [...telegram, unshared, ...whatsapp].map((group, index) => ({
    ...group,
    hide: group.id === 43,
    createdAt: CREATED,
    code: sampleCode(index),
    synced: group.link,
    changedAt: 0,
  }))
}

/** Links the shortener keeps refusing: these groups stay pending until their invite changes. */
const REFUSED = ["tg:-1001234554321", "wa:42"]

/** One in-memory backend. `now` is for the tests. */
export function createFakeGroupsApi(mode: AgentShortLinks, now: () => number = Date.now): GroupsApi {
  const groups = sampleGroups()
  let lastSyncedAt = now() - (mode === "stuck" ? 3 * HOUR : 5 * 60_000)
  for (const group of groups)
    if (REFUSED.includes(`${group.type}:${group.id}`)) Object.assign(group, { synced: null, changedAt: null })
  const labels = LABELS.map(([label, color], index): Label => ({
    id: index + 1,
    label,
    color,
    description: null,
    createdAt: CREATED,
    updatedAt: null,
    legacyCreatedByTgId: null,
    legacyModifiedByTgId: null,
    createdBySub: null,
    updatedBySub: null,
  }))
  let nextId = 100

  /** What the shortener has taken by now. */
  function push() {
    if (mode !== "on") return
    for (const group of groups) {
      if (group.synced === group.link || group.changedAt === null || now() - group.changedAt < PUSH_MS) continue
      group.synced = group.link
      lastSyncedAt = Math.max(lastSyncedAt, group.changedAt + PUSH_MS)
    }
  }

  const urlOf = ({ code }: Group) => `https://polinet.cc/g/${code}`
  const joinUrl = (group: Group) =>
    mode !== "off" && group.link !== null && group.synced === group.link ? urlOf(group) : null

  function list(type: Group["type"]) {
    push()
    return groups.filter((group) => group.type === type)
  }
  const find = (type: Group["type"], id: number) => list(type).find((group) => group.id === id)

  const row = ({ title, link, hide, createdAt }: Group) => ({ title, link, hide, createdAt, updatedAt: null })
  const whatsappRow = (group: Group) => ({ ...row(group), id: group.id })
  const ref = (group: Group) => ({
    id: group.id,
    type: group.type,
    title: group.title,
    link: group.link,
    joinUrl: joinUrl(group),
    hide: group.hide,
  })

  function setHide(type: Group["type"], id: number, hide: boolean) {
    const group = find(type, id)
    if (group) group.hide = hide
    return group !== undefined
  }

  function remove(type: Group["type"], id: number) {
    const index = groups.findIndex((group) => group.type === type && group.id === id)
    if (index >= 0) groups.splice(index, 1)
    return index >= 0
  }

  function relation(type: Group["type"], groupId: number, label: string) {
    const group = find(type, groupId)
    const found = labels.find((candidate) => candidate.label === label)
    if (!group || !found) throw new Error("Group or label not found")
    return { group, row: { createdAt: CREATED, updatedAt: null, groupId, labelId: found.id } }
  }

  const reports = sampleReports(groups, urlOf, now())

  function close(ids: readonly number[], status: "resolved" | "dismissed") {
    const closed = reports.filter((report) => ids.includes(report.id))
    for (const report of closed) Object.assign(report, { status, updatedAt: new Date(now()) })
    return closed.map((report) => ({ ...report }))
  }

  return {
    telegram: async () =>
      list("tg").map((group) => ({
        ...row(group),
        telegramId: group.id,
        tag: group.tag,
        joinUrl: joinUrl(group),
      })),
    hideTelegram: async ({ telegramId, hide }) => setHide("tg", telegramId, hide),
    leaveTelegram: async ({ chatId }) => ({ error: remove("tg", chatId) ? null : "NOT_FOUND" }),
    whatsapp: async () => list("wa").map((group) => ({ ...whatsappRow(group), joinUrl: joinUrl(group) })),
    whatsappById: async ({ id }) => {
      const group = find("wa", id)
      return group ? { ...whatsappRow(group), joinUrl: joinUrl(group) } : null
    },
    addWhatsapp: async ({ title, link, hide = false }) => {
      const group: Group = {
        type: "wa",
        id: nextId++,
        title,
        tag: null,
        link,
        hide,
        labels: [],
        createdAt: new Date(now()),
        code: sampleCode(nextId),
        synced: null,
        changedAt: now(),
      }
      groups.push(group)
      return whatsappRow(group)
    },
    editWhatsapp: async ({ id, title, link }) => {
      const group = find("wa", id)
      if (!group) return undefined
      const replaced = group.link === null || !isSameWhatsappInvite(group.link, link)
      if (group.link !== link) Object.assign(group, { link, changedAt: now() })
      group.title = title
      if (replaced)
        close(
          reports
            .filter(({ type, groupId, status }) => type === "wa" && groupId === id && status === "pending")
            .filter((report) => !isSameWhatsappInvite(report.inviteLink ?? report.reportedLink ?? "", link))
            .map((report) => report.id),
          "resolved"
        )
      return whatsappRow(group)
    },
    deleteWhatsapp: async ({ id }) => remove("wa", id),
    hideWhatsapp: async ({ id, hide }) => setHide("wa", id, hide),
    withLabels: async () => {
      push()
      return groups.map((group) => ({ ...ref(group), labels: [...group.labels] }))
    },
    byJoinCode: async ({ code }) => {
      push()
      const group = groups.find((candidate) => candidate.code === code.trim().toUpperCase())
      return group ? ref(group) : null
    },
    shortLinks: async () => {
      push()
      return {
        enabled: mode !== "off",
        pending: mode === "off" ? 0 : groups.filter((group) => group.link !== group.synced).length,
        lastSyncedAt: mode === "off" ? null : new Date(lastSyncedAt),
      }
    },
    labels: async () => labels.map((label) => ({ ...label })),
    tag: async ({ type, groupId, label }) => {
      const { group, row: added } = relation(type, groupId, label)
      if (!group.labels.includes(label)) group.labels.push(label)
      return [added]
    },
    untag: async ({ type, groupId, label }) => {
      const { group, row: removed } = relation(type, groupId, label)
      group.labels = group.labels.filter((candidate) => candidate !== label)
      return [removed]
    },
    reports: async (input) => {
      const statuses = input?.statuses ?? ["pending"]
      return reports
        .filter((report) => statuses.includes(report.status))
        .map(({ updatedAt: _updatedAt, ...report }) => ({
          ...report,
          groupTitle: groups.find((group) => group.type === report.type && group.id === report.groupId)?.title ?? null,
        }))
    },
    openReports: async () => ({ count: reports.filter((report) => report.status === "pending").length }),
    resolveReports: async ({ ids }) => close(ids, "resolved"),
    dismissReports: async ({ ids }) => close(ids, "dismissed"),
  }
}

/** Reports of a short link, with the invite it led to, and one from before short links. */
function sampleReports(groups: readonly Group[], urlOf: (group: Group) => string, now: number): Report[] {
  function broken(type: Group["type"], id: number, reported: "short" | "invite", inviteLink?: string) {
    const group = groups.find((candidate) => candidate.type === type && candidate.id === id)
    if (!group) throw new Error(`No sample group ${type}:${id}`)
    const invite = inviteLink ?? group.link
    return {
      type,
      groupId: id,
      reportType: "broken_link" as const,
      reportedLink: reported === "short" ? urlOf(group) : invite,
      inviteLink: invite,
      label: null,
      details: null,
      status: "pending" as const,
    }
  }
  const samples = [
    broken("wa", 41, "short"),
    broken("tg", -1001234500531, "short", "https://t.me/+oldInviteOfTheGroup"),
    broken("wa", 42, "invite"),
    {
      type: null,
      groupId: null,
      reportType: "missing" as const,
      reportedLink: null,
      inviteLink: null,
      label: CSE,
      details: "Manca il gruppo del secondo anno",
      status: "pending" as const,
    },
    { ...broken("tg", -1001234500542, "short"), status: "resolved" as const },
  ]
  return samples.map((report, index) => ({
    ...report,
    id: index + 1,
    createdAt: new Date(now - (samples.length - index) * 24 * HOUR),
    updatedAt: null,
  }))
}

const samples = new Map<AgentShortLinks, GroupsApi>()

/** The dev server's one in-memory backend. */
export function sampleGroupsApi(mode: AgentShortLinks) {
  const api = samples.get(mode) ?? createFakeGroupsApi(mode)
  samples.set(mode, api)
  return api
}
