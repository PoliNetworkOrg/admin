import {
  CalendarDays,
  BookOpen,
  CircleCheck,
  Coins,
  CircleQuestionMark,
  ClipboardList,
  Cloud,
  Crown,
  FileCheck2,
  FilePenLine,
  FileText,
  Files,
  Flag,
  FolderKanban,
  FolderTree,
  Gavel,
  GraduationCap,
  Globe,
  Handshake,
  HeartHandshake,
  IdCard,
  HardDrive,
  Inbox,
  KeyRound,
  LayoutList,
  Lightbulb,
  Link2,
  LayoutDashboard,
  Megaphone,
  Receipt,
  type LucideIcon,
  Landmark,
  Scale,
  MessageCircle,
  MessagesSquare,
  MonitorDown,
  Newspaper,
  PenLine,
  Rocket,
  ScrollText,
  Send,
  ShieldCheck,
  Signature,
  Tags,
  ToggleRight,
  UserCog,
  UserRound,
  Users,
  UsersRound,
} from "lucide-react"

import azureLogo from "@/assets/svg/azure.svg"
import telegramLogo from "@/assets/svg/telegram.svg"
import whatsappLogo from "@/assets/svg/whatsapp.svg"
import { urlSegmentsToLabelPath } from "@/features/group-labels/label-tree"
import type { FileRoutesByTo } from "@/routeTree.gen"
import {
  hasPermission,
  MODERATION_PERMISSIONS,
  type Permission,
  POSTS_PERMISSIONS,
  SUGGESTION_PERMISSIONS,
} from "@/server/permissions"

/** Every navigable dashboard route path, as TanStack `Link`'s `to` accepts it. */
export type DashboardPath = Extract<keyof FileRoutesByTo, `/dashboard${string}`>

export type ServiceId =
  | "overview"
  | "associations"
  | "projects"
  | "people"
  | "telegram"
  | "whatsapp"
  | "m365"
  | "web"
  | "esign"
  | "regulations"
  | "reports"
  | "audit"
  | "switches"
  | "account"

export type Section = {
  /** Saved in people's favorites as `service/section` (`favoriteKey`): changing one drops it from them. */
  id: string
  title: string
  icon: LucideIcon
  path: DashboardPath
  searchPlaceholder?: string
  permission?: Permission
  anyPermission?: readonly Permission[]
  /**
   * Opens the section from the signed-in person's own record, without (or instead of) a permission: Capo Admins see
   * Telegram › Capo Admin, Team Leads see People › Teams.
   */
  role?: PeopleRole
  /** Open with `people:self` alone (Account). Every other section also needs `admin:access`. */
  selfService?: boolean
  /**
   * The heading this section sits under (People: Volunteers, Soci). The panel and the section picker draw it above the
   * group's first visible section. Sections of a group are listed together.
   */
  group?: string
}

/**
 * Roles that come from backend data, not from IdP permissions: the person's People record (`people.me.roles`), and
 * Regolamenti drafts they're assigned to or deleghe to rectify (`regulations.me.get`).
 */
export type PeopleRole = "capo" | "lead" | "regulations"

/** What the signed-in person's record grants them in the navigation. */
export type PeopleRoles = {
  capoScope: string | null
  leads: readonly string[]
  /** A draft assignment or a delega opens Regolamenti › Bozze, with or without `admin:access`. */
  regulations?: boolean
}

export const NO_PEOPLE_ROLES: PeopleRoles = { capoScope: null, leads: [] }

/**
 * `path` is where the service lands (its first section, or its own page for Overview and Account). `logo` is the
 * branded mark that replaces `icon` wherever the service is named (rail, panel, menu, search, Overview);
 * `icon` is the monochrome glyph of services without one. `short` replaces a title too long for the rail and the menu
 * tiles.
 */
export type Service = {
  id: ServiceId
  title: string
  short?: string
  icon: LucideIcon
  logo?: string
  path: DashboardPath
  sections: Section[]
  /** Neighbours that belong together: the rail draws a line where it changes. */
  group?: "community" | "channels" | "content" | "oversight"
}

export type PageMatch =
  | { kind: "overview" }
  | { kind: "association-portal" }
  | { kind: "association-detail"; id: string }
  | { kind: "association-events" }
  | { kind: "association-event"; eventId: string }
  | { kind: "association-promotions" }
  | { kind: "association-promotion"; promotionId: string }
  | { kind: "association-credits" }
  | { kind: "projects-portal" }
  | { kind: "projects-project"; projectId: number }
  | { kind: "projects-new" }
  | { kind: "projects-edit"; projectId: number }
  | { kind: "projects-requests" }
  | { kind: "projects-request"; requestId: string }
  | { kind: "account" }
  | { kind: "account-me" }
  | { kind: "account-signature" }
  | { kind: "people-overview" }
  | { kind: "people-person"; personId: string }
  | { kind: "people-soci" }
  | { kind: "people-socio"; number: number }
  | { kind: "people-fees" }
  | { kind: "people-admins" }
  | { kind: "people-teams" }
  | { kind: "people-team"; teamId: string }
  | { kind: "people-census" }
  | { kind: "people-campaign"; campaignId: string }
  | { kind: "people-linking" }
  | { kind: "telegram-capo" }
  | { kind: "telegram-moderation" }
  | { kind: "telegram-users" }
  | { kind: "telegram-user"; userId: number }
  | { kind: "telegram-groups" }
  | { kind: "telegram-grants" }
  | { kind: "whatsapp-groups" }
  | { kind: "m365-groups" }
  | { kind: "m365-members" }
  | { kind: "web-projects" }
  | { kind: "web-project"; projectId: number }
  | { kind: "web-blog" }
  | { kind: "web-post"; postId: string }
  | { kind: "web-freshman" }
  | { kind: "web-documents" }
  | { kind: "web-faqs" }
  | { kind: "web-acknowledgements" }
  | { kind: "web-labels" }
  | { kind: "web-categories" }
  | { kind: "web-category"; path: string }
  | { kind: "web-tag"; tag: string }
  | { kind: "web-suggestions" }
  | { kind: "web-exams" }
  | { kind: "esign-inbox" }
  | { kind: "esign-requests" }
  | { kind: "esign-files" }
  | { kind: "esign-request"; id: string }
  | { kind: "esign-new" }
  | { kind: "esign-sign" }
  | { kind: "esign-drives" }
  | { kind: "esign-setup" }
  | { kind: "regulations-documents" }
  | { kind: "regulations-document"; documentKey: string }
  | { kind: "regulations-drafts" }
  | { kind: "regulations-draft"; draftId: string }
  | { kind: "regulations-procedure"; draftId: string }
  | { kind: "regulations-diff"; draftId: string }
  | { kind: "regulations-merge"; draftId: string }
  | { kind: "regulations-deleghe" }
  | { kind: "reports-open" }
  | { kind: "reports-closed" }
  | { kind: "audit-log" }
  | { kind: "switches" }
  | { kind: "not-found" }

export type PageKind = PageMatch["kind"]

const overview: Service = {
  id: "overview",
  title: "Overview",
  icon: LayoutDashboard,
  path: "/dashboard",
  sections: [],
}
const account: Service = {
  id: "account",
  title: "Account",
  icon: UserRound,
  path: "/dashboard/account/me",
  sections: [
    {
      id: "me",
      title: "My area",
      icon: UserRound,
      path: "/dashboard/account/me",
      permission: "people:self",
      selfService: true,
    },
    // PoliNetwork's people (admins, team members, soci), whatever their roles: the signature is theirs to fill in. An
    // association's representative or a project owner without either signs for their own organization, not here.
    {
      id: "signature",
      title: "Email signature",
      icon: Signature,
      path: "/dashboard/account/signature",
      anyPermission: ["admin:access", "people:self"],
      selfService: true,
    },
    { id: "security", title: "Sign-in & security", icon: KeyRound, path: "/dashboard/account", selfService: true },
  ],
}

const people: Service = {
  id: "people",
  title: "People",
  icon: UsersRound,
  group: "community",
  path: "/dashboard/people",
  sections: [
    {
      id: "overview",
      title: "Overview",
      icon: LayoutList,
      path: "/dashboard/people",
      permission: "people:read",
      group: "Volunteers",
      searchPlaceholder: "Search by name, email, Telegram or course…",
    },
    {
      id: "admins",
      title: "Admins",
      icon: UserCog,
      path: "/dashboard/people/admins",
      permission: "people:read",
      group: "Volunteers",
      searchPlaceholder: "Search by name, course or username…",
    },
    {
      id: "teams",
      title: "Teams",
      icon: Users,
      path: "/dashboard/people/teams",
      permission: "people:read",
      role: "lead",
      group: "Volunteers",
      searchPlaceholder: "Search team members…",
    },
    // Census is an unconnected mockup (Phase 3, #145).
    {
      id: "census",
      title: "Census",
      icon: ClipboardList,
      path: "/dashboard/people/census",
      permission: "people:read",
      group: "Volunteers",
    },
    {
      id: "linking",
      title: "Linking",
      icon: Link2,
      path: "/dashboard/people/linking",
      permission: "people:read",
      group: "Volunteers",
      searchPlaceholder: "Search by name or email…",
    },
    {
      id: "soci",
      title: "Register",
      icon: IdCard,
      path: "/dashboard/people/soci",
      permission: "soci:read",
      group: "Soci",
      searchPlaceholder: "Search by name, number, mailbox or CF…",
    },
    {
      id: "fees",
      title: "Fees",
      icon: Receipt,
      path: "/dashboard/people/fees",
      permission: "soci:read",
      group: "Soci",
      searchPlaceholder: "Search by name, number or mailbox…",
    },
  ],
}

const telegram: Service = {
  id: "telegram",
  title: "Telegram",
  icon: Send,
  logo: telegramLogo,
  group: "channels",
  path: "/dashboard/telegram/users",
  sections: [
    {
      id: "moderation",
      title: "Moderation",
      icon: Gavel,
      path: "/dashboard/telegram/moderation",
      // The cards need a permission behind one of their buttons, the log its own.
      anyPermission: [...MODERATION_PERMISSIONS, "tg:audit:read"],
    },
    {
      id: "users",
      title: "Users",
      icon: UserRound,
      path: "/dashboard/telegram/users",
      permission: "tg:users:read",
      searchPlaceholder: "Search name, username or ID…",
    },
    {
      id: "groups",
      title: "Groups",
      icon: MessagesSquare,
      path: "/dashboard/telegram/groups",
      searchPlaceholder: "Search by group name or tag…",
    },
    {
      id: "grants",
      title: "Grants",
      icon: ShieldCheck,
      path: "/dashboard/telegram/grants",
      permission: "tg:grants:read",
      searchPlaceholder: "Search user, reason or grantor…",
    },
    { id: "capo", title: "Capo Admin", icon: Crown, path: "/dashboard/telegram/capo", role: "capo" },
  ],
}

const whatsapp: Service = {
  id: "whatsapp",
  title: "WhatsApp",
  icon: MessageCircle,
  logo: whatsappLogo,
  group: "channels",
  path: "/dashboard/whatsapp/groups",
  sections: [
    {
      id: "groups",
      title: "Groups",
      icon: MessagesSquare,
      path: "/dashboard/whatsapp/groups",
      searchPlaceholder: "Search by group name…",
    },
  ],
}

const m365: Service = {
  id: "m365",
  title: "Microsoft 365",
  short: "M365",
  icon: Cloud,
  logo: azureLogo,
  group: "channels",
  path: "/dashboard/azure/groups",
  sections: [
    {
      id: "groups",
      title: "Groups",
      icon: UsersRound,
      path: "/dashboard/azure/groups",
      permission: "azure:groups:read",
      searchPlaceholder: "Search by group or email…",
    },
    {
      id: "members",
      title: "Members",
      icon: UserRound,
      path: "/dashboard/azure/members",
      permission: "azure:members:read",
      searchPlaceholder: "Search name, email or ID…",
    },
  ],
}

const web: Service = {
  id: "web",
  title: "Web",
  icon: Globe,
  group: "content",
  path: "/dashboard/web/projects",
  sections: [
    { id: "projects", title: "Projects", icon: FolderKanban, path: "/dashboard/web/projects" },
    {
      id: "blog",
      title: "Blog",
      icon: Newspaper,
      path: "/dashboard/web/blog",
      anyPermission: POSTS_PERMISSIONS,
      searchPlaceholder: "Cerca per titolo…",
    },
    { id: "freshman", title: "Freshman", icon: BookOpen, path: "/dashboard/web/freshman" },
    { id: "documents", title: "Documents", icon: FileText, path: "/dashboard/web/documents" },
    {
      id: "faqs",
      title: "FAQs",
      icon: CircleQuestionMark,
      path: "/dashboard/web/faqs",
      searchPlaceholder: "Search questions…",
    },
    {
      id: "acknowledgements",
      title: "Ringraziamenti",
      icon: HeartHandshake,
      path: "/dashboard/web/acknowledgements",
    },
    {
      id: "labels",
      title: "Labels",
      icon: Tags,
      path: "/dashboard/web/group-labels",
      searchPlaceholder: "Search labels…",
    },
    {
      id: "categories",
      title: "Categories",
      icon: FolderTree,
      path: "/dashboard/web/groups-by-label",
      searchPlaceholder: "Search by group name or tag…",
    },
    {
      id: "exams",
      title: "Course exams",
      icon: GraduationCap,
      path: "/dashboard/web/exams",
      searchPlaceholder: "Search exam, code or group…",
    },
    {
      id: "suggestions",
      title: "Suggestions",
      icon: Lightbulb,
      path: "/dashboard/web/group-suggestions",
      anyPermission: SUGGESTION_PERMISSIONS,
      searchPlaceholder: "Search group, exam or label…",
    },
  ],
}

const esign: Service = {
  id: "esign",
  title: "Signatures",
  icon: FilePenLine,
  group: "content",
  path: "/dashboard/esign/inbox",
  sections: [
    {
      id: "inbox",
      title: "To sign",
      icon: PenLine,
      path: "/dashboard/esign/inbox",
      permission: "esign:sign",
      searchPlaceholder: "Search documents…",
    },
    {
      id: "requests",
      title: "Requests",
      icon: Files,
      path: "/dashboard/esign/requests",
      permission: "esign:sign",
      searchPlaceholder: "Search by title or signer…",
    },
    {
      id: "files",
      title: "Signed files",
      icon: FileCheck2,
      path: "/dashboard/esign/files",
      permission: "esign:sign",
      searchPlaceholder: "Search by title, file or signer…",
    },
    {
      id: "drives",
      title: "Drives",
      icon: HardDrive,
      path: "/dashboard/esign/drives",
      permission: "esign:drives:manage",
    },
    { id: "setup", title: "Setup", icon: MonitorDown, path: "/dashboard/esign/setup", permission: "esign:sign" },
  ],
}

const regulations: Service = {
  id: "regulations",
  title: "Regolamenti",
  short: "Docs",
  icon: Scale,
  group: "content",
  path: "/dashboard/regulations",
  sections: [
    {
      id: "documents",
      title: "Documenti",
      icon: Landmark,
      path: "/dashboard/regulations",
      permission: "regulations:read",
    },
    {
      id: "drafts",
      title: "Bozze",
      icon: ScrollText,
      path: "/dashboard/regulations/drafts",
      permission: "regulations:read",
      role: "regulations",
      searchPlaceholder: "Cerca per titolo o autore…",
    },
    {
      id: "deleghe",
      title: "Deleghe",
      icon: KeyRound,
      path: "/dashboard/regulations/deleghe",
      permission: "regulations:rectify",
    },
  ],
}

const associations: Service = {
  id: "associations",
  title: "Associazioni",
  short: "Assoc",
  // Not People's UsersRound: the two sit side by side in the rail.
  icon: Handshake,
  group: "community",
  path: "/dashboard/associations",
  sections: [
    {
      id: "portal",
      title: "Portale associazioni",
      icon: Handshake,
      path: "/dashboard/associations",
      selfService: true,
    },
    {
      id: "events",
      title: "Eventi",
      icon: CalendarDays,
      path: "/dashboard/associations/events",
      permission: "associations:review",
    },
    {
      id: "promotions",
      title: "Promozioni",
      icon: Megaphone,
      path: "/dashboard/associations/promotions",
      permission: "associations:promotions:review",
    },
    {
      id: "credits",
      title: "Crediti",
      icon: Coins,
      path: "/dashboard/associations/credits",
      permission: "associations:credits:manage",
    },
  ],
}

const projects: Service = {
  id: "projects",
  title: "Progetti",
  // Not Web › Projects' FolderKanban: the portal is where owners manage their own projects.
  icon: Rocket,
  group: "community",
  path: "/dashboard/projects",
  sections: [
    {
      id: "portal",
      title: "Portale progetti",
      icon: Rocket,
      path: "/dashboard/projects",
      selfService: true,
    },
    {
      id: "requests",
      title: "Richieste",
      icon: Inbox,
      path: "/dashboard/projects/requests",
      permission: "projects:review",
    },
  ],
}

const reports: Service = {
  id: "reports",
  title: "Reports",
  icon: Flag,
  group: "oversight",
  path: "/dashboard/reports/group-links",
  sections: [
    {
      id: "open",
      title: "Open",
      icon: Inbox,
      path: "/dashboard/reports/group-links",
      permission: "web:reports:manage",
      searchPlaceholder: "Search by group, label or link…",
    },
    {
      id: "closed",
      title: "Closed",
      icon: CircleCheck,
      path: "/dashboard/reports/resolved",
      permission: "web:reports:manage",
      searchPlaceholder: "Search by group, label or link…",
    },
  ],
}

const audit: Service = {
  id: "audit",
  title: "Audit log",
  icon: ScrollText,
  group: "oversight",
  path: "/dashboard/audit-log",
  sections: [
    {
      id: "audit-log",
      title: "Audit log",
      icon: ScrollText,
      path: "/dashboard/audit-log",
      permission: "audit:read",
    },
  ],
}

const switches: Service = {
  id: "switches",
  title: "Switches",
  icon: ToggleRight,
  group: "oversight",
  path: "/dashboard/switches",
  sections: [
    {
      id: "switches",
      title: "Switches",
      icon: ToggleRight,
      path: "/dashboard/switches",
      permission: "audit:read",
    },
  ],
}

/** Rail order: Overview, services with sections, then Account. */
export const services: Service[] = [
  overview,
  associations,
  projects,
  people,
  telegram,
  whatsapp,
  m365,
  web,
  esign,
  regulations,
  reports,
  audit,
  switches,
  account,
]

/** The services that own a panel, in rail order. */
export const panelServices: Service[] = services.filter((service) => service.sections.length > 0)

/** Rail and menu services: Account has sections but lives under the avatar. */
export function isRailService(service: Service) {
  return service.id !== "account" && service.sections.length > 0
}

/**
 * Whether the user sees a section: a record role opens it on its own; otherwise its permissions, plus `admin:access`
 * for every section that isn't self-service.
 */
export function sectionVisible(section: Section, permissions: readonly string[], roles: PeopleRoles) {
  if (hasPermission(permissions, "people:self") && section.role === "capo" && roles.capoScope !== null) return true
  if (hasPermission(permissions, "people:self") && section.role === "lead" && roles.leads.length > 0) return true
  if (section.role === "regulations" && roles.regulations) return true
  if (section.role && !section.permission && !section.anyPermission) return false
  if (!section.selfService && !hasPermission(permissions, "admin:access")) return false
  return (
    (!section.permission || hasPermission(permissions, section.permission)) &&
    (!section.anyPermission || section.anyPermission.some((permission) => hasPermission(permissions, permission)))
  )
}

/** The services the user can open, each with only the sections they can open; it lands on the first of them. */
export function visibleServices(permissions: readonly string[], roles: PeopleRoles) {
  return services.flatMap((service) => {
    if (service.sections.length === 0) return hasPermission(permissions, "admin:access") ? [service] : []
    const sections = service.sections.filter((candidate) => sectionVisible(candidate, permissions, roles))
    return sections.length ? [{ ...service, sections, path: sections[0].path }] : []
  })
}

/** Whether the user may open this page; the `/dashboard` route sends everything else to My area or Sign-in. */
export function canOpenPage(match: PageMatch, permissions: readonly string[], roles: PeopleRoles) {
  if (match.kind === "not-found") return true
  const current = sectionFor(match)
  if (!current) return hasPermission(permissions, "admin:access")
  // Team pages: a Team Lead without people:read only reaches their own team, which People › Teams opens directly.
  if (
    match.kind === "people-team" &&
    !(hasPermission(permissions, "admin:access") && hasPermission(permissions, "people:read"))
  ) {
    return hasPermission(permissions, "people:self") && roles.leads.includes(match.teamId)
  }
  return sectionVisible(current, permissions, roles)
}

export function serviceById(id: ServiceId): Service {
  return services.find((service) => service.id === id) ?? overview
}

function section(service: Service, id: string): Section | null {
  return service.sections.find((candidate) => candidate.id === id) ?? null
}

/** Matches a full pathname ("/dashboard/telegram/users/123"); anything outside `/dashboard` is not found. */
export function matchPath(pathname: string): PageMatch {
  const segments = pathname.split("/").filter(Boolean)
  try {
    for (let i = 0; i < segments.length; i++) segments[i] = decodeURIComponent(segments[i])
  } catch (error) {
    console.error(error)
    return { kind: "not-found" }
  }
  const [root, ...pageSegments] = segments
  if (root !== "dashboard") return { kind: "not-found" }
  const [head, second, third, ...rest] = pageSegments

  if (head === undefined) return { kind: "overview" }
  if (head === "associations" && second === "events" && rest.length === 0)
    return third === undefined ? { kind: "association-events" } : { kind: "association-event", eventId: third }
  if (head === "associations" && second === "promotions" && rest.length === 0)
    return third === undefined
      ? { kind: "association-promotions" }
      : { kind: "association-promotion", promotionId: third }
  if (head === "associations" && second === "credits" && third === undefined) return { kind: "association-credits" }
  if (head === "associations" && third === undefined)
    return second ? { kind: "association-detail", id: second } : { kind: "association-portal" }
  if (head === "projects" && rest.length === 0) {
    if (second === undefined) return { kind: "projects-portal" }
    if (second === "requests" && third === undefined) return { kind: "projects-requests" }
    if (second === "requests" && third !== undefined && /^[0-9a-f-]{36}$/i.test(third))
      return { kind: "projects-request", requestId: third }
    if (second === "new" && third === undefined) return { kind: "projects-new" }
    if (/^[1-9]\d{0,9}$/.test(second) && third === undefined)
      return { kind: "projects-project", projectId: Number(second) }
    if (/^[1-9]\d{0,9}$/.test(second) && third === "edit") return { kind: "projects-edit", projectId: Number(second) }
    return { kind: "not-found" }
  }
  if (head === "account" && second === undefined) return { kind: "account" }
  if (head === "account" && second === "me" && third === undefined && rest.length === 0) return { kind: "account-me" }
  if (head === "account" && second === "signature" && third === undefined && rest.length === 0)
    return { kind: "account-signature" }

  // Category pages take the whole label path as their splat.
  if (head === "web" && second === "groups-by-label" && third !== undefined) {
    return { kind: "web-category", path: urlSegmentsToLabelPath([third, ...rest]) }
  }
  if (head === "regulations" && second === "drafts" && third !== undefined && rest.length <= 1) {
    const [page] = rest
    if (page === undefined) return { kind: "regulations-draft", draftId: third }
    if (page === "procedure") return { kind: "regulations-procedure", draftId: third }
    if (page === "diff") return { kind: "regulations-diff", draftId: third }
    if (page === "merge") return { kind: "regulations-merge", draftId: third }
  }
  if (rest.length > 0) return { kind: "not-found" }

  if (head === "people") {
    if (second === undefined) return { kind: "people-overview" }
    if (third === undefined) {
      if (second === "soci") return { kind: "people-soci" }
      if (second === "fees") return { kind: "people-fees" }
      if (second === "admins") return { kind: "people-admins" }
      if (second === "teams") return { kind: "people-teams" }
      if (second === "census") return { kind: "people-census" }
      if (second === "linking") return { kind: "people-linking" }
      if (/^P-\d{4,}$/.test(second)) return { kind: "people-person", personId: second }
    }
    if (second === "teams" && third !== undefined) return { kind: "people-team", teamId: third }
    if (second === "soci" && third !== undefined && /^[1-9]\d{0,5}$/.test(third))
      return { kind: "people-socio", number: Number(third) }
    if (second === "census" && third !== undefined) return { kind: "people-campaign", campaignId: third }
  }

  if (head === "telegram") {
    if (second === "capo" && third === undefined) return { kind: "telegram-capo" }
    if (second === "moderation" && third === undefined) return { kind: "telegram-moderation" }
    if (second === "users" && third === undefined) return { kind: "telegram-users" }
    if (second === "users" && third !== undefined && /^\d+$/.test(third)) {
      return { kind: "telegram-user", userId: Number(third) }
    }
    if (second === "groups" && third === undefined) return { kind: "telegram-groups" }
    if (second === "grants" && third === undefined) return { kind: "telegram-grants" }
  }

  if (head === "whatsapp" && second === "groups" && third === undefined) return { kind: "whatsapp-groups" }

  if (head === "azure" && third === undefined) {
    if (second === "groups") return { kind: "m365-groups" }
    if (second === "members") return { kind: "m365-members" }
  }

  if (head === "web") {
    if (third === undefined) {
      if (second === "projects") return { kind: "web-projects" }
      if (second === "associations") return { kind: "association-portal" }
      if (second === "blog") return { kind: "web-blog" }
      if (second === "freshman") return { kind: "web-freshman" }
      if (second === "guides") return { kind: "web-freshman" }
      if (second === "documents") return { kind: "web-documents" }
      if (second === "faqs") return { kind: "web-faqs" }
      if (second === "acknowledgements") return { kind: "web-acknowledgements" }
      if (second === "group-labels") return { kind: "web-labels" }
      if (second === "groups-by-label") return { kind: "web-categories" }
      if (second === "exams") return { kind: "web-exams" }
      if (second === "group-suggestions") return { kind: "web-suggestions" }
    }
    if (second === "tags" && third !== undefined) return { kind: "web-tag", tag: third }
    if (second === "blog" && third !== undefined && /^[0-9a-f-]{36}$/i.test(third))
      return { kind: "web-post", postId: third }
    if (second === "projects" && third !== undefined && /^[1-9]\d*$/.test(third)) {
      return { kind: "web-project", projectId: Number(third) }
    }
  }

  if (head === "esign") {
    if (third === undefined) {
      if (second === "inbox") return { kind: "esign-inbox" }
      if (second === "requests") return { kind: "esign-requests" }
      if (second === "files") return { kind: "esign-files" }
      if (second === "new") return { kind: "esign-new" }
      if (second === "sign") return { kind: "esign-sign" }
      if (second === "drives") return { kind: "esign-drives" }
      if (second === "setup") return { kind: "esign-setup" }
    }
    if (second === "requests" && third !== undefined && /^[0-9a-f-]{36}$/i.test(third)) {
      return { kind: "esign-request", id: third }
    }
  }

  if (head === "regulations") {
    if (second === undefined) return { kind: "regulations-documents" }
    if (second === "drafts" && third === undefined) return { kind: "regulations-drafts" }
    if (second === "deleghe" && third === undefined) return { kind: "regulations-deleghe" }
    if (second === "documents" && third !== undefined) return { kind: "regulations-document", documentKey: third }
  }

  if (head === "reports" && third === undefined) {
    if (second === "group-links") return { kind: "reports-open" }
    if (second === "resolved") return { kind: "reports-closed" }
  }

  if (head === "audit-log" && second === undefined) return { kind: "audit-log" }
  if (head === "switches" && second === undefined) return { kind: "switches" }

  return { kind: "not-found" }
}

export function serviceFor(match: PageMatch): Service {
  switch (match.kind) {
    case "association-portal":
    case "association-detail":
    case "association-events":
    case "association-event":
    case "association-promotions":
    case "association-promotion":
    case "association-credits":
      return associations
    case "projects-portal":
    case "projects-project":
    case "projects-new":
    case "projects-edit":
    case "projects-requests":
    case "projects-request":
      return projects
    case "overview":
    case "not-found":
      return overview
    case "account":
    case "account-me":
    case "account-signature":
      return account
    case "people-overview":
    case "people-person":
    case "people-soci":
    case "people-socio":
    case "people-fees":
    case "people-admins":
    case "people-teams":
    case "people-team":
    case "people-census":
    case "people-campaign":
    case "people-linking":
      return people
    case "telegram-capo":
    case "telegram-moderation":
    case "telegram-users":
    case "telegram-user":
    case "telegram-groups":
    case "telegram-grants":
      return telegram
    case "whatsapp-groups":
      return whatsapp
    case "m365-groups":
    case "m365-members":
      return m365
    case "web-projects":
    case "web-project":
    case "web-blog":
    case "web-post":
    case "web-freshman":
    case "web-documents":
    case "web-faqs":
    case "web-acknowledgements":
    case "web-labels":
    case "web-categories":
    case "web-category":
    case "web-tag":
    case "web-exams":
    case "web-suggestions":
      return web
    case "esign-inbox":
    case "esign-requests":
    case "esign-files":
    case "esign-request":
    case "esign-new":
    case "esign-sign":
    case "esign-drives":
    case "esign-setup":
      return esign
    case "regulations-documents":
    case "regulations-document":
    case "regulations-drafts":
    case "regulations-draft":
    case "regulations-procedure":
    case "regulations-diff":
    case "regulations-merge":
    case "regulations-deleghe":
      return regulations
    case "reports-open":
    case "reports-closed":
      return reports
    case "audit-log":
      return audit
    case "switches":
      return switches
  }
}

/** The panel section a page belongs to. Deep pages return their parent section (see `isDeepPage`). */
export function sectionFor(match: PageMatch): Section | null {
  switch (match.kind) {
    case "association-portal":
    case "association-detail":
    // Representatives open their events and promotion requests from their association; approvers and reviewers reach
    // them from their queues too.
    case "association-event":
    case "association-promotion":
      return section(associations, "portal")
    case "association-events":
      return section(associations, "events")
    case "association-promotions":
      return section(associations, "promotions")
    case "association-credits":
      return section(associations, "credits")
    case "projects-portal":
    case "projects-project":
    case "projects-new":
    case "projects-edit":
      return section(projects, "portal")
    case "projects-requests":
    case "projects-request":
      return section(projects, "requests")
    case "overview":
    case "not-found":
      return null
    case "account":
      return section(account, "security")
    case "account-me":
      return section(account, "me")
    case "account-signature":
      return section(account, "signature")
    case "people-overview":
    case "people-person":
      return section(people, "overview")
    case "people-soci":
    case "people-socio":
      return section(people, "soci")
    case "people-fees":
      return section(people, "fees")
    case "people-admins":
      return section(people, "admins")
    case "people-teams":
    case "people-team":
      return section(people, "teams")
    case "people-census":
    case "people-campaign":
      return section(people, "census")
    case "people-linking":
      return section(people, "linking")
    case "telegram-capo":
      return section(telegram, "capo")
    case "telegram-moderation":
      return section(telegram, "moderation")
    case "telegram-users":
    case "telegram-user":
      return section(telegram, "users")
    case "telegram-groups":
      return section(telegram, "groups")
    case "telegram-grants":
      return section(telegram, "grants")
    case "whatsapp-groups":
      return section(whatsapp, "groups")
    case "m365-groups":
      return section(m365, "groups")
    case "m365-members":
      return section(m365, "members")
    case "web-projects":
    case "web-project":
      return section(web, "projects")
    case "web-blog":
    case "web-post":
      return section(web, "blog")
    case "web-freshman":
      return section(web, "freshman")
    case "web-documents":
      return section(web, "documents")
    case "web-faqs":
      return section(web, "faqs")
    case "web-acknowledgements":
      return section(web, "acknowledgements")
    case "web-labels":
    case "web-tag":
      return section(web, "labels")
    case "web-categories":
    case "web-category":
      return section(web, "categories")
    case "web-exams":
      return section(web, "exams")
    case "web-suggestions":
      return section(web, "suggestions")
    case "esign-inbox":
    case "esign-sign":
      return section(esign, "inbox")
    case "esign-requests":
    case "esign-request":
    case "esign-new":
      return section(esign, "requests")
    case "esign-files":
      return section(esign, "files")
    case "esign-drives":
      return section(esign, "drives")
    case "esign-setup":
      return section(esign, "setup")
    case "regulations-documents":
    case "regulations-document":
      return section(regulations, "documents")
    case "regulations-drafts":
    case "regulations-draft":
    case "regulations-procedure":
    case "regulations-diff":
    case "regulations-merge":
      return section(regulations, "drafts")
    case "regulations-deleghe":
      return section(regulations, "deleghe")
    case "reports-open":
      return section(reports, "open")
    case "reports-closed":
      return section(reports, "closed")
    case "audit-log":
      return section(audit, "audit-log")
    case "switches":
      return section(switches, "switches")
  }
}

/** Deep pages are reached from a section but are not themselves in the panel. */
export function isDeepPage(match: PageMatch): boolean {
  return (
    match.kind === "association-detail" ||
    match.kind === "association-event" ||
    match.kind === "association-promotion" ||
    match.kind === "projects-project" ||
    match.kind === "projects-new" ||
    match.kind === "projects-edit" ||
    match.kind === "projects-request" ||
    match.kind === "telegram-user" ||
    match.kind === "web-category" ||
    match.kind === "web-tag" ||
    match.kind === "web-project" ||
    match.kind === "web-post" ||
    match.kind === "people-person" ||
    match.kind === "people-team" ||
    match.kind === "people-socio" ||
    match.kind === "people-campaign" ||
    match.kind === "esign-request" ||
    match.kind === "esign-new" ||
    match.kind === "esign-sign" ||
    match.kind === "regulations-document" ||
    match.kind === "regulations-draft" ||
    match.kind === "regulations-procedure" ||
    match.kind === "regulations-diff" ||
    match.kind === "regulations-merge"
  )
}

/** `document.title`: "{Section} - {Service} - PoliNetwork Admin", or "{Service} - PoliNetwork Admin". */
export function documentTitle(match: PageMatch): string {
  if (match.kind === "not-found") return "Page not found - PoliNetwork Admin"
  const service = serviceFor(match)
  const current = sectionFor(match)
  return current ? `${current.title} - ${service.title} - PoliNetwork Admin` : `${service.title} - PoliNetwork Admin`
}

export type PendingKey =
  | "reports"
  | "moderation"
  | "signatures"
  | "fees"
  | "approvals"
  | "events"
  | "associationRequests"
  | "projectRequests"
  | "drafts"
  | "posts"
  | "groupSuggestions"

/** What waits for the user in one section. `label` names it in To do and on Overview ("Open reports"). */
export type PendingItem = { key: PendingKey; label: string; icon: LucideIcon; service: ServiceId; section: string }

/**
 * Everything the dashboard counts as waiting, in the order To do lists it. Each count is loaded by `loadPendingCounts`;
 * its section, its service and To do all read it from here.
 */
export const pendingItems: readonly PendingItem[] = [
  { key: "reports", label: "Open reports", icon: Flag, service: "reports", section: "open" },
  { key: "moderation", label: "Telegram reports and reviews", icon: Gavel, service: "telegram", section: "moderation" },
  { key: "signatures", label: "Documents to sign", icon: PenLine, service: "esign", section: "inbox" },
  { key: "fees", label: "Fee receipts to review", icon: Receipt, service: "people", section: "fees" },
  { key: "approvals", label: "Roles to approve", icon: Link2, service: "people", section: "linking" },
  { key: "events", label: "Event proposals", icon: CalendarDays, service: "associations", section: "events" },
  {
    key: "associationRequests",
    label: "Association requests",
    icon: Handshake,
    service: "associations",
    section: "portal",
  },
  { key: "projectRequests", label: "Project requests", icon: Rocket, service: "projects", section: "requests" },
  { key: "drafts", label: "Drafts in approval", icon: Scale, service: "regulations", section: "drafts" },
  { key: "groupSuggestions", label: "Group suggestions", icon: Lightbulb, service: "web", section: "suggestions" },
  { key: "posts", label: "Posts to review", icon: Newspaper, service: "web", section: "blog" },
]

/** The counts the user may load, streaming in. A missing one isn't theirs to see; null couldn't be loaded. */
export type PendingCounts = Partial<Record<PendingKey, Promise<number | null>>>

/** The count next to a section in the panel, the section picker and the menu, if it has one. */
export function sectionPending(serviceId: ServiceId, sectionId: string, pending: PendingCounts) {
  const item = pendingItems.find((candidate) => candidate.service === serviceId && candidate.section === sectionId)
  return item && pending[item.key]
}

// `use()` needs the same promise on every render, so what is derived from one load is kept with it.
const totals = new WeakMap<PendingCounts, Map<ServiceId, Promise<number>>>()

/** Everything waiting in a service, over the sections that have a count: its dot in the rail and its tile's count. */
export function servicePending(id: ServiceId, pending: PendingCounts): Promise<number> | undefined {
  const known = totals.get(pending) ?? new Map<ServiceId, Promise<number>>()
  totals.set(pending, known)
  const cached = known.get(id)
  if (cached) return cached
  const counts = pendingItems.flatMap((item) => (item.service === id ? (pending[item.key] ?? []) : []))
  if (counts.length === 0) return undefined
  const total = Promise.all(counts).then((values) => values.reduce<number>((sum, value) => sum + (value ?? 0), 0))
  known.set(id, total)
  return total
}

/** What To do and Overview list: the items with something waiting, and whether a count couldn't be loaded. */
export type PendingList = { items: { item: PendingItem; count: number }[]; total: number; incomplete: boolean }

const lists = new WeakMap<PendingCounts, Promise<PendingList>>()

export function pendingList(pending: PendingCounts): Promise<PendingList> {
  const cached = lists.get(pending)
  if (cached) return cached
  const mine = pendingItems.flatMap((item) => {
    const count = pending[item.key]
    return count ? [count.then((value) => ({ item, count: value }))] : []
  })
  const list = Promise.all(mine).then((counts) => ({
    items: counts.flatMap(({ item, count }) => (count ? [{ item, count }] : [])),
    total: counts.reduce((sum, { count }) => sum + (count ?? 0), 0),
    incomplete: counts.some(({ count }) => count === null),
  }))
  lists.set(pending, list)
  return list
}
