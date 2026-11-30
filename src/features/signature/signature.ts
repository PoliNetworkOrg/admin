/**
 * Email signatures: which PoliNetwork roles a person can sign as, the templates built on them, and the HTML and plain
 * text a mail client takes. Everything here is pure, so the page previews exactly what it copies and the tests check
 * the markup the clients receive.
 *
 * The HTML follows what Gmail, Outlook (desktop, web, mobile), Apple Mail and Thunderbird all render: nested tables,
 * inline styles only, no classes, web fonts, flexbox, SVG, background images or `data:` URIs, an absolute HTTPS logo
 * with its size in attributes, and explicit line heights (`mso-line-height-rule` keeps Outlook from stretching them).
 */

export const LANGUAGES = ["it", "en"] as const
export type Language = (typeof LANGUAGES)[number]

export const LAYOUTS = ["side", "stacked", "compact"] as const
export type Layout = (typeof LAYOUTS)[number]

export const TEMPLATE_IDS = ["cariche", "direttivo", "admin", "team", "socio"] as const
export type TemplateId = (typeof TEMPLATE_IDS)[number]

type Localized = Record<Language, string>

/** One role a person holds, as a signature line: "Presidente", "Team Lead · IT". */
export type SignatureRole = {
  id: string
  template: TemplateId
  title: Localized
  /** After the title, e.g. the team or the Capo Admin's scope. */
  detail: Localized | null
}

/** The People assignments a signature reads: Admin, Capo Admin, team member or Lead. */
export type SignatureAssignment = {
  kind: "admin" | "capo" | "team"
  team: string | null
  teamRole: "member" | "lead" | null
  capoScope: string | null
}

/** What the backend says about the signed-in person. */
export type SignatureSource = {
  name: string
  email: string
  assignments: readonly SignatureAssignment[]
  /** Effective PoliNetwork Auth role keys (`direttivo`, `presidente`…); `null` when they couldn't be read. */
  roles: readonly string[] | null
}

export const TEMPLATES = {
  cariche: {
    label: "Carica",
    description: "The board's offices: the office above your name.",
    layout: "side",
  },
  direttivo: {
    label: "Direttivo",
    description: "Members of the Consiglio Direttivo.",
    layout: "side",
  },
  admin: {
    label: "Admin",
    description: "Admins and Capo Admins of the groups.",
    layout: "stacked",
  },
  team: {
    label: "Team",
    description: "Team members and Leads.",
    layout: "stacked",
  },
  socio: {
    label: "Socio",
    description: "Soci of PoliNetwork APS.",
    layout: "compact",
  },
} satisfies Record<TemplateId, { label: string; description: string; layout: Layout }>

export const LAYOUT_LABELS = { side: "Side", stacked: "Stacked", compact: "Compact" } satisfies Record<Layout, string>

/** The board's offices, by PoliNetwork Auth role key; Vicepresidente and Tesoriere are ready for when Auth has them. */
const OFFICES = new Map<string, Localized>([
  ["presidente", { it: "Presidente", en: "President" }],
  ["vicepresidente", { it: "Vicepresidente", en: "Vice President" }],
  ["segretario", { it: "Segretario", en: "Secretary" }],
  ["tesoriere", { it: "Tesoriere", en: "Treasurer" }],
])

const TEAM_NAMES = new Map([
  ["it", "IT"],
  ["hr", "HR"],
  ["design", "Design & Marketing"],
  ["events", "Events & Partnerships"],
])

const ORGANIZATION = "PoliNetwork APS"
export const WEBSITE = { label: "polinetwork.org", url: "https://polinetwork.org" }

/** Brand colors, in the signature only: mail clients take no CSS variables. The dashboard's `--pn-brand-*` values. */
const COLOR = {
  name: "#0a2953",
  accent: "#1156ae",
  text: "#3d4b5f",
  muted: "#6b7686",
}
const FONT = "Arial, Helvetica, sans-serif"

/**
 * The roles a person can sign as, most senior first: board offices and Direttivo from PoliNetwork Auth, Capo Admin,
 * Admin and teams from their People record, Socio from Auth.
 */
export function signatureRoles(source: Pick<SignatureSource, "assignments" | "roles">): SignatureRole[] {
  const roles: SignatureRole[] = []
  const held = new Set(source.roles ?? [])
  for (const [key, title] of OFFICES) {
    if (held.has(key)) roles.push({ id: `office:${key}`, template: "cariche", title, detail: null })
  }
  if (held.has("direttivo")) {
    roles.push({
      id: "direttivo",
      template: "direttivo",
      title: { it: "Consiglio Direttivo", en: "Board of Directors" },
      detail: null,
    })
  }
  for (const assignment of source.assignments) {
    if (assignment.kind !== "capo") continue
    const scope = assignment.capoScope?.trim()
    roles.push({
      id: `capo:${scope ?? ""}`,
      template: "admin",
      title: { it: "Capo Admin", en: "Capo Admin" },
      detail: scope ? { it: scope, en: scope } : null,
    })
  }
  if (source.assignments.some((assignment) => assignment.kind === "admin")) {
    roles.push({
      id: "admin",
      template: "admin",
      title: { it: "Admin", en: "Admin" },
      detail: { it: "Gruppi Telegram", en: "Telegram groups" },
    })
  }
  const teams = source.assignments.filter((assignment) => assignment.kind === "team" && assignment.team !== null)
  for (const lead of [true, false]) {
    for (const assignment of teams) {
      if ((assignment.teamRole === "lead") !== lead || assignment.team === null) continue
      const team = TEAM_NAMES.get(assignment.team) ?? assignment.team
      roles.push({
        id: `team:${assignment.team}`,
        template: "team",
        title: lead ? { it: "Team Lead", en: "Team Lead" } : { it: "Membro del team", en: "Team member" },
        detail: { it: team, en: team },
      })
    }
  }
  if (held.has("socio")) {
    roles.push({ id: "socio", template: "socio", title: { it: "Socio", en: "Member" }, detail: null })
  }
  // A person in two assignments of the same kind (two Capo Admin scopes once ended and restarted) signs once.
  return roles.filter((role, index) => roles.findIndex((other) => other.id === role.id) === index)
}

/** The templates the person can use, in the order of `TEMPLATE_IDS`: one per kind of role they hold. */
export function availableTemplates(roles: readonly SignatureRole[]): TemplateId[] {
  return TEMPLATE_IDS.filter((id) => roles.some((role) => role.template === id))
}

export type SignatureOptions = {
  template: TemplateId
  /** The roles shown, by `SignatureRole.id`; the template's own come first. */
  roleIds: readonly string[]
  layout: Layout
  language: Language
  pronouns: string
  phone: string
  linkedin: string
}

/** A template's starting point: its layout and its own roles. */
export function templateDefaults(template: TemplateId, roles: readonly SignatureRole[]) {
  return {
    template,
    layout: TEMPLATES[template].layout,
    roleIds: roles.filter((role) => role.template === template).map((role) => role.id),
  }
}

export const LIMITS = { pronouns: 24, phone: 24 }

/** `null` when valid, else why. Empty optional fields are valid: they leave the line out. */
export function checkPronouns(value: string) {
  const text = value.trim()
  if (text.length > LIMITS.pronouns) return `Keep it under ${LIMITS.pronouns} characters.`
  if (/[<>]/.test(text)) return "Use letters and slashes, like “lei/sua” or “they/them”."
  return null
}

export function checkPhone(value: string) {
  const text = value.trim()
  if (text === "") return null
  if (text.length > LIMITS.phone || !/^\+?[\d\s().-]+$/.test(text)) return "Use digits, spaces and an optional +."
  const digits = text.replace(/\D/g, "")
  if (digits.length < 6 || digits.length > 15) return "A phone number has 6 to 15 digits."
  return null
}

const LINKEDIN_PROFILE = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%]{3,100})\/?(?:[?#].*)?$/i
const LINKEDIN_HANDLE = /^@?([A-Za-z0-9\-_%]{3,100})$/

/** The profile's canonical URL from a pasted link or a bare handle; `null` when it isn't a LinkedIn profile. */
export function linkedinUrl(value: string) {
  const text = value.trim()
  const handle = LINKEDIN_PROFILE.exec(text)?.[1] ?? LINKEDIN_HANDLE.exec(text)?.[1]
  return handle ? `https://www.linkedin.com/in/${handle}` : null
}

export function checkLinkedin(value: string) {
  if (value.trim() === "") return null
  return linkedinUrl(value) ? null : "Paste your profile link (linkedin.com/in/…) or just its handle."
}

export function optionsError(options: Pick<SignatureOptions, "pronouns" | "phone" | "linkedin">) {
  return checkPronouns(options.pronouns) ?? checkPhone(options.phone) ?? checkLinkedin(options.linkedin)
}

function phoneHref(phone: string) {
  const digits = phone.replace(/\D/g, "")
  return `tel:${phone.trim().startsWith("+") ? "+" : ""}${digits}`
}

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/

const HTML_ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
  ["'", "&#39;"],
])

export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES.get(character) ?? character)
}

/** `color: …; font-size: …` from a style object, so every element carries its own complete style. */
function css(style: Record<string, string | number>) {
  return Object.entries(style)
    .map(([property, value]) => `${property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${value}`)
    .join(";")
}

function text(size: number, color: string, extra: Record<string, string | number> = {}) {
  return css({
    fontFamily: FONT,
    fontSize: `${size}px`,
    lineHeight: `${Math.round(size * 1.45)}px`,
    msoLineHeightRule: "exactly",
    color,
    ...extra,
  })
}

function link(href: string, label: string, color = COLOR.accent) {
  return `<a href="${escapeHtml(href)}" style="${text(13, color, { textDecoration: "none", whiteSpace: "nowrap" })}">${escapeHtml(label)}</a>`
}

/** The dot between inline items; the plain space after it is where a narrow screen breaks the line. */
const SEPARATOR = `<span style="${text(13, COLOR.muted)}">&nbsp;&nbsp;·&nbsp; </span>`

export type SignatureContent = {
  name: string
  pronouns: string | null
  roles: string[]
  /** Above the name instead of under it: the board offices. */
  eyebrow: string | null
  organization: string
  contacts: { label: string; href: string }[]
}

/** What the signature says, in the chosen language, before any markup. */
export function signatureContent(
  source: Pick<SignatureSource, "name" | "email">,
  roles: readonly SignatureRole[],
  options: SignatureOptions
): SignatureContent {
  const language = options.language
  const shown = options.roleIds.flatMap((id) => roles.filter((role) => role.id === id))
  const lines = shown.map((role) =>
    role.detail ? `${role.title[language]} · ${role.detail[language]}` : role.title[language]
  )
  // A board office reads as the person's title: it heads the signature, and any other role follows under the name.
  const eyebrow = options.template === "cariche" && shown[0]?.template === "cariche" ? (lines.shift() ?? null) : null
  const contacts: SignatureContent["contacts"] = []
  if (EMAIL.test(source.email)) contacts.push({ label: source.email, href: `mailto:${source.email}` })
  if (options.phone.trim() && checkPhone(options.phone) === null)
    contacts.push({ label: options.phone.trim(), href: phoneHref(options.phone) })
  const linkedin = linkedinUrl(options.linkedin)
  if (options.linkedin.trim() && linkedin) contacts.push({ label: "LinkedIn", href: linkedin })
  contacts.push({ label: WEBSITE.label, href: WEBSITE.url })
  const pronouns = options.pronouns.trim()
  return {
    name: source.name.trim(),
    pronouns: pronouns && checkPronouns(pronouns) === null ? pronouns : null,
    roles: lines,
    eyebrow,
    organization: ORGANIZATION,
    contacts,
  }
}

export type SignatureAssets = { logoUrl: string }

function nameHtml(content: SignatureContent, size: number) {
  const pronouns = content.pronouns
    ? `<span style="${text(13, COLOR.muted, { fontWeight: "normal" })}">&nbsp;(${escapeHtml(content.pronouns)})</span>`
    : ""
  return `<span style="${text(size, COLOR.name, { fontWeight: "bold" })}">${escapeHtml(content.name)}</span>${pronouns}`
}

function row(cell: string, paddingTop = 0) {
  const padding = paddingTop ? `padding:${paddingTop}px 0 0 0;` : "padding:0;"
  return `<tr><td style="${padding}">${cell}</td></tr>`
}

/** The text column every layout shares: eyebrow, name, roles, organization, contacts. */
function details(content: SignatureContent, options: { nameSize: number; contactsInline: boolean }) {
  const rows: string[] = []
  if (content.eyebrow) {
    rows.push(
      row(
        `<span style="${text(11, COLOR.accent, { fontWeight: "bold", letterSpacing: "1px", textTransform: "uppercase" })}">${escapeHtml(content.eyebrow)}</span>`
      )
    )
  }
  rows.push(row(nameHtml(content, options.nameSize), content.eyebrow ? 2 : 0))
  for (const role of content.roles) {
    rows.push(row(`<span style="${text(13, COLOR.accent, { fontWeight: "bold" })}">${escapeHtml(role)}</span>`, 2))
  }
  rows.push(row(`<span style="${text(13, COLOR.text)}">${escapeHtml(content.organization)}</span>`, 2))
  const contacts = content.contacts.map((contact) => link(contact.href, contact.label))
  if (options.contactsInline) rows.push(row(contacts.join(SEPARATOR), 8))
  else contacts.forEach((contact, index) => rows.push(row(contact, index === 0 ? 8 : 0)))
  return table(rows.join(""))
}

function table(rows: string, style = "") {
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;${style}">${rows}</table>`
}

function logo(assets: SignatureAssets, size: number) {
  return `<img src="${escapeHtml(assets.logoUrl)}" width="${size}" height="${size}" alt="PoliNetwork" style="display:block;width:${size}px;height:${size}px;border:0;outline:none;text-decoration:none">`
}

/** The signature as HTML for a mail client's signature editor, or a `.htm` file for Outlook and Thunderbird. */
export function signatureHtml(content: SignatureContent, layout: Layout, assets: SignatureAssets) {
  if (layout === "side") {
    return table(
      `<tr><td valign="top" style="padding:2px 16px 0 0;vertical-align:top">${logo(assets, 72)}</td>` +
        `<td valign="top" style="padding:0 0 0 16px;vertical-align:top;border-left:2px solid ${COLOR.accent}">${details(content, { nameSize: 16, contactsInline: false })}</td></tr>`
    )
  }
  if (layout === "stacked") {
    return table(row(logo(assets, 48)) + row(details(content, { nameSize: 16, contactsInline: true }), 12))
  }
  return table(
    `<tr><td valign="top" style="padding:2px 12px 0 0;vertical-align:top">${logo(assets, 36)}</td>` +
      `<td valign="top" style="padding:0;vertical-align:top">${compactDetails(content)}</td></tr>`
  )
}

/** Compact: name and roles on one line, the organization and contacts on the next. */
function compactDetails(content: SignatureContent) {
  const roles = [content.eyebrow, ...content.roles].filter((role) => role !== null)
  const head =
    nameHtml(content, 14) +
    roles
      .map(
        (role) =>
          `${SEPARATOR}<span style="${text(13, COLOR.accent, { fontWeight: "bold", whiteSpace: "nowrap" })}">${escapeHtml(role)}</span>`
      )
      .join("")
  const contacts = [
    `<span style="${text(13, COLOR.text, { whiteSpace: "nowrap" })}">${escapeHtml(content.organization)}</span>`,
    ...content.contacts.map((contact) => link(contact.href, contact.label)),
  ].join(SEPARATOR)
  return table(row(head) + row(contacts, 2))
}

/** The signature for clients that only take plain text (the Gmail and Outlook mobile apps). */
export function signatureText(content: SignatureContent) {
  const name = content.pronouns ? `${content.name} (${content.pronouns})` : content.name
  const lines = [
    ...(content.eyebrow ? [content.eyebrow] : []),
    name,
    ...content.roles,
    content.organization,
    // "LinkedIn" says nothing without its link: plain text shows the profile's address instead.
    content.contacts
      .map((contact) => (contact.label === "LinkedIn" ? contact.href.replace(/^https:\/\/www\./, "") : contact.label))
      .join(" · "),
  ]
  return lines.join("\n")
}

/** A whole HTML document around the signature, for the `.htm` download. */
export function signatureDocument(html: string, title: string) {
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${html}</body></html>\n`
}
