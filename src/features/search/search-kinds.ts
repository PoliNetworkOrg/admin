import { type PeopleRoles, sectionVisible, serviceById, type ServiceId } from "@/components/shell/nav"

/** What the search finds, in the order of their buttons. */
export const SEARCH_KINDS = [
  "people",
  "soci",
  "telegram-users",
  "m365-accounts",
  "telegram-groups",
  "whatsapp-groups",
  "m365-groups",
  "associations",
  "events",
  "projects",
  "project-requests",
  "regulations",
  "drafts",
  "signatures",
  "posts",
  "web-documents",
  "faqs",
  "labels",
  "reports",
  "grants",
  "pages",
] as const

export type SearchKindId = (typeof SEARCH_KINDS)[number]
/** The kinds with data behind them: Pages is built in the browser, from the navigation. */
export type SourceKindId = Exclude<SearchKindId, "pages">

export const SOURCE_KINDS = SEARCH_KINDS.filter((kind): kind is SourceKindId => kind !== "pages")

export type SearchKind = {
  id: SearchKindId
  label: string
  /** For `pluralNoun`: the field's placeholder and the empty state. */
  noun: string
  /** The section whose rule decides who may search it. */
  section: readonly [ServiceId, string]
  /** Drawn with its service's icon, when the section's own says less. */
  serviceIcon?: boolean
  /** Its titles are personal data, or documents that aren't public: privacy mode hides them. */
  personal?: boolean
  /** What decides when nothing else tells two results apart: the name, unless it says otherwise. */
  order?: "newest" | "given"
}

const KINDS = {
  people: {
    label: "Volunteers",
    noun: "volunteer",
    section: ["people", "overview"],
    serviceIcon: true,
    personal: true,
  },
  soci: { label: "Soci", noun: "socio", section: ["people", "soci"], personal: true },
  "telegram-users": { label: "Telegram users", noun: "Telegram user", section: ["telegram", "users"], personal: true },
  "m365-accounts": {
    label: "Microsoft 365 accounts",
    noun: "Microsoft 365 account",
    section: ["m365", "members"],
    personal: true,
  },
  "telegram-groups": { label: "Telegram groups", noun: "Telegram group", section: ["telegram", "groups"] },
  "whatsapp-groups": { label: "WhatsApp groups", noun: "WhatsApp group", section: ["whatsapp", "groups"] },
  "m365-groups": { label: "Microsoft 365 groups", noun: "Microsoft 365 group", section: ["m365", "groups"] },
  associations: { label: "Associazioni", noun: "association", section: ["associations", "portal"] },
  events: { label: "Eventi", noun: "event", section: ["associations", "events"], order: "newest" },
  projects: { label: "Progetti", noun: "project", section: ["projects", "portal"] },
  "project-requests": {
    label: "Richieste progetti",
    noun: "project request",
    section: ["projects", "requests"],
    order: "newest",
  },
  regulations: { label: "Regolamenti", noun: "document", section: ["regulations", "documents"] },
  drafts: { label: "Bozze", noun: "draft", section: ["regulations", "drafts"], order: "newest" },
  signatures: {
    label: "Signatures",
    noun: "signature request",
    section: ["esign", "requests"],
    personal: true,
    order: "newest",
  },
  posts: { label: "Post del blog", noun: "post", section: ["web", "blog"], order: "newest" },
  "web-documents": { label: "Website documents", noun: "website document", section: ["web", "documents"] },
  faqs: { label: "FAQs", noun: "FAQ", section: ["web", "faqs"] },
  labels: { label: "Labels", noun: "label", section: ["web", "labels"] },
  reports: { label: "Reports", noun: "report", section: ["reports", "open"], serviceIcon: true, order: "newest" },
  grants: {
    label: "Telegram grants",
    noun: "grant",
    section: ["telegram", "grants"],
    personal: true,
    order: "newest",
  },
  pages: { label: "Pages", noun: "page", section: ["account", "security"], order: "given" },
} satisfies Record<SearchKindId, Omit<SearchKind, "id">>

export function searchKind(id: SearchKindId): SearchKind {
  return { id, ...KINDS[id] }
}

/** The section a kind belongs to, as the navigation defines it. */
export function kindSection(id: SearchKindId) {
  const [serviceId, sectionId] = KINDS[id].section
  const service = serviceById(serviceId)
  return { service, section: service.sections.find((section) => section.id === sectionId) }
}

/**
 * Whether the user may search a kind: exactly when the navigation shows them its section. The server function asks
 * before it reads anything, and the backend checks every call again.
 */
export function kindVisible(id: SearchKindId, permissions: readonly string[], roles: PeopleRoles) {
  if (id === "pages") return true
  const { section } = kindSection(id)
  return section !== undefined && sectionVisible(section, permissions, roles)
}
