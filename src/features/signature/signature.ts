/**
 * Email signatures: the template library, the values a person fills in, their checks, and the HTML and plain text a
 * mail client takes. Everything here is pure, so the page previews exactly what it copies and the tests check the
 * markup the clients receive.
 *
 * A signature is made for PoliNetwork, for a project or for oneself (`scope`). Its roles come from a library of role
 * templates (Presidente, Team Lead · IT, Admin, Socio, a delega…), which combine: each one picked adds a line, in order
 * of importance, with the reference mailbox of the office or team it belongs to. Every line stays editable.
 *
 * The HTML follows what Gmail, Outlook (desktop, web, mobile), Apple Mail and Thunderbird all render: nested tables,
 * inline styles only, no classes, web fonts, flexbox, SVG, background images or `data:` URIs, an absolute HTTPS logo
 * with its size in attributes, and explicit line heights (`mso-line-height-rule` keeps Outlook from stretching them).
 */

/** Who the signature speaks for: PoliNetwork, a project of the person's, or the person alone. */
export const SCOPES = ["polinetwork", "project", "personal"] as const
export type Scope = (typeof SCOPES)[number]

export const LAYOUTS = ["side", "stacked", "compact"] as const
export type Layout = (typeof LAYOUTS)[number]

/** `monogram` draws the initials in a colored square: a mark for a project or a person without a logo to host. */
export const LOGO_SOURCES = ["polinetwork", "monogram", "custom", "none"] as const
export type LogoSource = (typeof LOGO_SOURCES)[number]

export const LOGO_SIZES = ["small", "medium", "large"] as const
export type LogoSize = (typeof LOGO_SIZES)[number]

/** The grammatical form of the role templates' titles: Segretario or Segretaria, Socio or Socia. */
export const FORMS = ["m", "f"] as const
export type Form = (typeof FORMS)[number]

/** One line under the name: "Lead del team IT", with its reference mailbox. The detail and the mailbox are optional. */
export type RoleLine = {
  /** Who the line is while it moves: the editor keys its row on it. Never shown. */
  id: string
  title: string
  detail: string
  /** The mailbox of the office or team, like it@polinetwork.org: where to write about this role. */
  email: string
  /** The role template the line came from, so picking it again removes it; `null` for a line typed by hand. */
  preset: string | null
  /** How the detail follows the title, kept from a template the line no longer belongs to. */
  joiner?: string
}

/** Everything a signature is made of. Every field is the person's to change; a template only fills them in. */
export type SignatureValues = {
  scope: Scope
  savedScopes?: Partial<Record<Scope, ScopeFields & { logoUrl: string }>>
  form: Form
  layout: Layout
  name: string
  pronouns: string
  roles: RoleLine[]
  /** The first role above the name, small and in capitals, instead of under it: how a board office reads. */
  headline: boolean
  organization: string
  email: string
  phone: string
  linkedin: string
  telegram: string
  /** A personal website, portfolio or GitHub. */
  personalLink: string
  /** The organization's website: polinetwork.org for PoliNetwork, the project's site for a project. */
  website: string
  logo: LogoSource
  /** The custom logo's address, used when `logo` is `custom`. */
  logoUrl: string
  logoSize: LogoSize
  /** A small icon before each contact; without them, the contacts are text alone. */
  icons: boolean
  /** The accent color, `#rrggbb`: the main role and the monogram. The name takes a darker shade of it. */
  color: string
}

/** A clear signature shows few roles: three lines under the name at most. */
export const MAX_ROLES = 3

/** The PoliNetwork logo, 192px square (sharp on retina screens at the 72px it shows at most), on a public HTTPS host. */
export const POLINETWORK_LOGO = {
  url: "https://raw.githubusercontent.com/PoliNetworkOrg/backend/597155632582db2692fa3c97473a7483b93b20a1/src/emails/assets/logo.png",
  alt: "PoliNetwork",
  ratio: 1,
}

/** `--pn-brand-600`, the dashboard's PoliNetwork blue. Mail clients take no CSS variables. */
export const POLINETWORK_BLUE = "#1156ae"

/** Colors that read well on a white message; the first is PoliNetwork's. */
export const SIGNATURE_COLORS = [
  { hex: POLINETWORK_BLUE, label: "PoliNetwork blue" },
  { hex: "#0a2953", label: "Navy" },
  { hex: "#334155", label: "Slate" },
  { hex: "#0f766e", label: "Teal" },
  { hex: "#047857", label: "Green" },
  { hex: "#6d28d9", label: "Purple" },
  { hex: "#be123c", label: "Red" },
  { hex: "#c2410c", label: "Orange" },
] as const

/**
 * The commit of this repository the icons are linked at (scripts/build-signature-icons.mjs draws them). A fixed one:
 * a signature stays in people's mail for years, and must keep showing what it was made with.
 */
const ICONS_COMMIT = "98ade67927476dc0f485d783fb86b1710fe7d195"

type IconName = "mail" | "phone" | "web" | "linkedin" | "telegram" | "github"

export function iconUrl(name: IconName) {
  return `https://raw.githubusercontent.com/PoliNetworkOrg/admin/${ICONS_COMMIT}/src/features/signature/icons/${name}.png`
}

/** PoliNetwork's shared mailboxes, offered as a role's reference mailbox. */
export const MAILBOXES = [
  { email: "direttivo@polinetwork.org", label: "Consiglio Direttivo" },
  { email: "it@polinetwork.org", label: "IT" },
  { email: "hr@polinetwork.org", label: "HR" },
  { email: "events@polinetwork.org", label: "Events & Partnerships" },
  { email: "social@polinetwork.org", label: "Design & Marketing" },
  { email: "soci@polinetwork.org", label: "Soci" },
  { email: "progetti@polinetwork.org", label: "Progetti" },
] as const

const mailbox = (label: (typeof MAILBOXES)[number]["label"]) =>
  MAILBOXES.find((entry) => entry.label === label)?.email ?? ""

/** PoliNetwork's teams, each with its mailbox, in the order People lists them. */
export const TEAMS = [
  { id: "it", name: "IT", email: mailbox("IT") },
  { id: "hr", name: "HR", email: mailbox("HR") },
  { id: "design", name: "Design & Marketing", email: mailbox("Design & Marketing") },
  { id: "events", name: "Events & Partnerships", email: mailbox("Events & Partnerships") },
] as const

export type RolePreset = {
  id: string
  scope: Scope
  group: string
  /** The title, masculine where it has two forms. */
  title: string
  /** The feminine form, for a title that has one (Segretaria, Socia). */
  feminine?: string
  detail: string
  /** The reference mailbox the line starts with; empty for a role without one. */
  email: string
  /** Lower comes first: the board offices, then leads and delegations, then members. Lines typed by hand count as 50. */
  rank: number
  /** Presets of one set exclude each other: one office of the board, Lead or member of a team, Admin or Capo Admin. */
  exclusive?: string
  /** The detail is the person's to write, like the area of a delega: the page asks for it. */
  askDetail?: string
  /** Shown on the template's button instead of the title, where the group already says the rest. */
  short?: string
  /** How the detail follows the title: ", " unless set ("Responsabile Progetti"). */
  joiner?: string
}

export type PresetGroup = { id: string; scope: Scope; label: string; description: string }

const DIRETTIVO = mailbox("Consiglio Direttivo")

/** How the library groups its role templates, in the order the page shows them. */
export const PRESET_GROUPS: PresetGroup[] = [
  {
    id: "direttivo",
    scope: "polinetwork",
    label: "Consiglio Direttivo",
    description: "Offices of the board, with direttivo@polinetwork.org.",
  },
  {
    id: "teams",
    scope: "polinetwork",
    label: "Teams",
    description: "Only leads include the team’s mailbox by default.",
  },
  { id: "groups", scope: "polinetwork", label: "Telegram groups", description: "Admins of PoliNetwork's groups." },
  {
    id: "association",
    scope: "polinetwork",
    label: "Association",
    description: "Soci, delegations and other appointments.",
  },
  { id: "project", scope: "project", label: "Your role", description: "What you do in the project." },
  { id: "personal", scope: "personal", label: "Starting points", description: "A first line, to change as you like." },
]

const board = (id: string, [title, feminine]: [string, string?], rank: number, detail = ""): RolePreset => ({
  id,
  scope: "polinetwork",
  group: "direttivo",
  title,
  feminine,
  detail,
  email: DIRETTIVO,
  rank,
  exclusive: "direttivo",
})

export const ROLE_PRESETS: RolePreset[] = [
  board("presidente", ["Presidente"], 10),
  board("vicepresidente", ["Vicepresidente"], 11),
  board("segretario", ["Segretario", "Segretaria"], 12),
  board("tesoriere", ["Tesoriere", "Tesoriera"], 13),
  {
    ...board("consigliere", ["Consigliere", "Consigliera"], 14),
    short: "Consigliere/a",
  },
  ...TEAMS.flatMap((team): RolePreset[] => [
    {
      id: `lead-${team.id}`,
      scope: "polinetwork",
      group: "teams",
      title: `Lead del team ${team.name}`,
      detail: "",
      email: team.email,
      rank: 20,
      exclusive: `team-${team.id}`,
      short: "Lead",
    },
    {
      id: `member-${team.id}`,
      scope: "polinetwork",
      group: "teams",
      title: `Membro del team ${team.name}`,
      detail: "",
      email: "",
      rank: 40,
      exclusive: `team-${team.id}`,
      short: "Member",
    },
  ]),
  {
    id: "capo-admin",
    scope: "polinetwork",
    group: "groups",
    title: "Capo Admin dei gruppi Telegram",
    detail: "",
    email: "",
    rank: 30,
    exclusive: "admin",
    short: "Capo Admin",
  },
  {
    id: "admin",
    scope: "polinetwork",
    group: "groups",
    title: "Admin dei gruppi Telegram",
    detail: "",
    email: "",
    rank: 45,
    exclusive: "admin",
    short: "Admin",
  },
  {
    id: "delega",
    scope: "polinetwork",
    group: "association",
    title: "Delegato",
    feminine: "Delegata",
    detail: "",
    email: "",
    rank: 22,
    askDetail: "Write what the delega is for, like Relazioni esterne.",
    short: "Delega",
  },
  {
    id: "responsabile",
    scope: "polinetwork",
    group: "association",
    title: "Responsabile",
    detail: "",
    email: "",
    rank: 24,
    joiner: " ",
    askDetail: "Write what you're responsible for, like Progetti.",
  },
  {
    id: "socio",
    scope: "polinetwork",
    group: "association",
    title: "Socio",
    feminine: "Socia",
    detail: "",
    email: "",
    rank: 60,
    short: "Socio/a",
  },
  ...(
    [
      ["founder", "Founder", 10],
      ["cofounder", "Co-founder", 11],
      ["project-lead", "Project Lead", 12],
      ["maintainer", "Maintainer", 20],
      ["designer", "Designer", 30],
      ["contributor", "Contributor", 40],
    ] as const
  ).map(([id, title, rank]): RolePreset => ({
    id,
    scope: "project",
    group: "project",
    title,
    detail: "",
    email: "",
    rank,
  })),
  {
    id: "student",
    scope: "personal",
    group: "personal",
    title: "Studente",
    feminine: "Studentessa",
    detail: "Politecnico di Milano",
    email: "",
    rank: 30,
    short: "Studente/ssa",
  },
  {
    id: "developer",
    scope: "personal",
    group: "personal",
    title: "Software Developer",
    detail: "",
    email: "",
    rank: 20,
  },
  { id: "freelance", scope: "personal", group: "personal", title: "Freelance", detail: "", email: "", rank: 20 },
  {
    id: "rappresentante",
    scope: "personal",
    group: "personal",
    title: "Rappresentante degli studenti",
    detail: "",
    email: "",
    rank: 10,
    askDetail: "Write where you sit, like Senato Accademico.",
    short: "Rappresentante",
  },
]

/** A new line's `id`. */
export function newRoleId() {
  return crypto.randomUUID()
}

const PRESETS = new Map(ROLE_PRESETS.map((preset) => [preset.id, preset]))

export function presetById(id: string | null) {
  return id === null ? undefined : PRESETS.get(id)
}

export function presetTitle(preset: RolePreset, form: Form) {
  return form === "f" && preset.feminine ? preset.feminine : preset.title
}

/** The label of a preset's button: its short name, or its title in the signature's form. */
export function presetLabel(preset: RolePreset, form: Form) {
  return preset.short ?? presetTitle(preset, form)
}

function rankOf(line: RoleLine) {
  return presetById(line.preset)?.rank ?? 50
}

export function isPicked(values: Pick<SignatureValues, "roles">, id: string) {
  return values.roles.some((line) => line.preset === id)
}

/**
 * Picks a role template, or removes it when it's already in the signature. A template excluding one already picked
 * (Lead and member of the same team, two offices of the board) takes its place. Lines are ordered by importance; one
 * typed by hand keeps its place among them. Past `MAX_ROLES`, nothing changes: the page says so.
 */
export function togglePreset(values: SignatureValues, id: string): SignatureValues {
  const preset = PRESETS.get(id)
  if (!preset) return values
  if (isPicked(values, id)) return { ...values, roles: values.roles.filter((line) => line.preset !== id) }
  const kept = values.roles.filter(
    (line) => !preset.exclusive || presetById(line.preset)?.exclusive !== preset.exclusive
  )
  if (kept.length >= MAX_ROLES) return values
  const line: RoleLine = {
    id: newRoleId(),
    title: presetTitle(preset, values.form),
    detail: preset.detail,
    email: preset.email,
    preset: id,
  }
  const at = kept.findIndex((existing) => rankOf(existing) > preset.rank)
  const roles = at === -1 ? [...kept, line] : [...kept.slice(0, at), line, ...kept.slice(at)]
  return { ...values, roles }
}

/** Whether picking this template would go past `MAX_ROLES`. */
export function presetBlocked(values: SignatureValues, id: string) {
  const preset = PRESETS.get(id)
  if (!preset || isPicked(values, id)) return false
  const replaces = values.roles.some(
    (line) => preset.exclusive && presetById(line.preset)?.exclusive === preset.exclusive
  )
  return !replaces && values.roles.length >= MAX_ROLES
}

/** Switches the titles from templates to the other form; a title changed by hand stays as it is. */
export function applyForm(values: SignatureValues, form: Form): SignatureValues {
  const roles = values.roles.map((line) => {
    const preset = presetById(line.preset)
    if (!preset?.feminine || line.title !== presetTitle(preset, values.form)) return line
    return { ...line, title: presetTitle(preset, form) }
  })
  return { ...values, form, roles }
}

/** The fields a scope sets; choosing one keeps the person's own details (name, contacts, the custom logo's address). */
type ScopeFields = Pick<
  SignatureValues,
  "layout" | "headline" | "organization" | "website" | "logo" | "logoSize" | "color"
>

export const SCOPE_DETAILS = {
  polinetwork: {
    label: "PoliNetwork",
    description: "With PoliNetwork's logo and blue, and the roles you hold.",
    fields: {
      layout: "side",
      headline: false,
      organization: "PoliNetwork APS",
      website: "https://polinetwork.org",
      logo: "polinetwork",
      logoSize: "medium",
      color: POLINETWORK_BLUE,
    },
  },
  project: {
    label: "Project",
    description: "For a project of yours: its name, site, logo and color.",
    fields: {
      layout: "stacked",
      headline: false,
      organization: "",
      website: "",
      logo: "monogram",
      logoSize: "medium",
      color: "#0f766e",
    },
  },
  personal: {
    label: "Personal",
    description: "Just you: your initials or logo, in your color.",
    fields: {
      layout: "side",
      headline: false,
      organization: "",
      website: "",
      logo: "monogram",
      logoSize: "medium",
      color: "#334155",
    },
  },
} satisfies Record<Scope, { label: string; description: string; fields: ScopeFields }>

export const LAYOUT_LABELS = { side: "Side", stacked: "Stacked", compact: "Compact" } satisfies Record<Layout, string>

/**
 * Restore each scope's last settings, using its defaults on the first visit. The person's own details stay, and so do the lines typed by hand. A line
 * from another scope's template goes, unless the person changed it: then it stays, as a line of their own. A custom
 * logo already given is kept for a project or a personal signature.
 */
export function applyScope(values: SignatureValues, scope: Scope): SignatureValues {
  if (scope === values.scope) return values
  const { layout, headline, organization, website, logo, logoUrl, logoSize, color } = values
  const savedScopes = {
    ...values.savedScopes,
    [values.scope]: { layout, headline, organization, website, logo, logoUrl, logoSize, color },
  }
  const defaults = SCOPE_DETAILS[scope].fields
  const fields = savedScopes[scope] ?? {
    ...defaults,
    logo: scope !== "polinetwork" && logo === "custom" && logoUrl.trim() ? "custom" : defaults.logo,
    logoUrl,
  }
  const roles = values.roles.flatMap((line): RoleLine[] => {
    const preset = presetById(line.preset)
    if (!preset || preset.scope === scope) return [line]
    const edited =
      line.title !== presetTitle(preset, values.form) || line.detail !== preset.detail || line.email !== preset.email
    return edited ? [{ ...line, preset: null, joiner: preset.joiner }] : []
  })
  return { ...values, ...fields, savedScopes, roles, scope }
}

/** A first signature: PoliNetwork's style, with the account's name and email and no role yet. */
export function initialValues(user: { name: string; email: string }): SignatureValues {
  return {
    ...SCOPE_DETAILS.polinetwork.fields,
    scope: "polinetwork",
    form: "m",
    roles: [],
    name: user.name.trim(),
    pronouns: "",
    email: EMAIL.test(user.email.trim()) ? user.email.trim() : "",
    phone: "",
    linkedin: "",
    telegram: "",
    personalLink: "",
    logoUrl: "",
    icons: true,
  }
}

export const LIMITS = { name: 80, pronouns: 24, role: 60, organization: 80, phone: 24, url: 300, email: 120 }

/** The fields a check can fail on; `role-1-title` is the second role's title. */
export type FieldId =
  | "name"
  | "pronouns"
  | "organization"
  | "email"
  | "phone"
  | "linkedin"
  | "telegram"
  | "personalLink"
  | "website"
  | "logoUrl"
  | "color"
  | `role-${number}-${"title" | "detail" | "email"}`

export type SignatureErrors = Partial<Record<FieldId, string>>

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const HEX = /^#[0-9a-f]{6}$/i

function tooLong(value: string, limit: number) {
  return value.trim().length > limit ? `Keep it under ${limit} characters.` : null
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

const TELEGRAM = /^(?:(?:https?:\/\/)?(?:t\.me|telegram\.me)\/|@)?([A-Za-z][A-Za-z0-9_]{4,31})\/?$/i

/** `@handle` and its `t.me` link from a handle or a link; `null` when it isn't a Telegram username. */
export function telegramHandle(value: string) {
  const handle = TELEGRAM.exec(value.trim())?.[1]
  return handle ? { label: `@${handle}`, url: `https://t.me/${handle}` } : null
}

/**
 * A web address as a link: `https://` is added when missing, and only `http` and `https` are links. `null` when it
 * isn't a web address.
 */
export function webUrl(value: string) {
  const text = value.trim()
  if (text === "" || /\s/.test(text) || text.length > LIMITS.url) return null
  // A dotted host followed by a port also matches the URI scheme syntax.
  const hasPort = /^[a-z\d.-]+\.[a-z\d-]+:\d+(?:[/?#]|$)/i.test(text)
  const withScheme = !hasPort && /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`
  if (!URL.canParse(withScheme)) return null
  const url = new URL(withScheme)
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".")) return null
  return url.href
}

/** How a link reads in the signature: "mariorossi.dev/blog", without the scheme, `www.` or a trailing slash. */
export function linkLabel(href: string) {
  const url = new URL(href)
  const path = `${url.pathname}${url.search}`.replace(/\/$/, "")
  return `${url.hostname.replace(/^www\./, "")}${path}`
}

/** Checks the address only. The page must verify the downloaded image before including it in HTML. */
export function checkLogoUrl(value: string) {
  const text = value.trim()
  if (text === "") return "Paste the address of your logo, or choose Initials."
  const url = webUrl(text)
  if (!url || !/^https:/i.test(text)) return "Use a public https:// address of a PNG or JPG image."
  if (/\.svg(?:[?#]|$)/i.test(new URL(url).pathname)) return "Mail clients don't show SVG: use a PNG or JPG version."
  return null
}

/** Identify the supported formats from the downloaded bytes, even when the URL has no extension. */
export function logoMediaType(bytes: Uint8Array) {
  const startsWith = (header: number[]) => header.every((byte, index) => bytes[index] === byte)
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png"
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg"
  return null
}

function checkEmail(value: string) {
  const text = value.trim()
  if (text === "") return null
  return text.length > LIMITS.email || !EMAIL.test(text) ? "That isn't an email address." : null
}

/** Every check, keyed by field. Empty optional fields are valid: they leave the line out. */
export function validate(values: SignatureValues): SignatureErrors {
  const errors: SignatureErrors = {}
  const set = (field: FieldId, error: string | null) => {
    if (error) errors[field] = error
  }
  set("name", values.name.trim() === "" ? "Your name is what the signature is for." : tooLong(values.name, LIMITS.name))
  set(
    "pronouns",
    tooLong(values.pronouns, LIMITS.pronouns) ??
      (/[<>]/.test(values.pronouns) ? "Use letters and slashes, like “lei/sua” or “they/them”." : null)
  )
  values.roles.forEach((role, index) => {
    set(`role-${index}-title`, tooLong(role.title, LIMITS.role))
    set(`role-${index}-detail`, tooLong(role.detail, LIMITS.role))
    set(`role-${index}-email`, checkEmail(role.email))
  })
  set("organization", tooLong(values.organization, LIMITS.organization))
  set("email", checkEmail(values.email))
  set("phone", checkPhone(values.phone))
  set(
    "linkedin",
    values.linkedin.trim() && !linkedinUrl(values.linkedin)
      ? "Paste your profile link (linkedin.com/in/…) or just its handle."
      : null
  )
  set(
    "telegram",
    values.telegram.trim() && !telegramHandle(values.telegram) ? "Use your username, like @mariorossi." : null
  )
  set("personalLink", values.personalLink.trim() && !webUrl(values.personalLink) ? "Use a web address." : null)
  set("website", values.website.trim() && !webUrl(values.website) ? "Use a web address." : null)
  if (values.logo === "custom") set("logoUrl", checkLogoUrl(values.logoUrl))
  set("color", HEX.test(values.color) ? null : "Use a color like #1156ae.")
  return errors
}

/** Keep shown errors with their role when lines move, without revealing errors on untouched fields. */
export function recheckErrors(found: SignatureErrors, before: RoleLine[], values: SignatureValues): SignatureErrors {
  if (Object.keys(found).length === 0) return found
  const now = validate(values)
  const next: SignatureErrors = {}
  for (const field of fieldOrder(values)) {
    if (!field.startsWith("role-") && found[field] && now[field]) next[field] = now[field]
  }
  values.roles.forEach((role, index) => {
    const previous = before.findIndex((line) => line.id === role.id)
    if (previous < 0) return
    for (const part of ["title", "detail", "email"] as const) {
      const field = `role-${index}-${part}` as const
      if (found[`role-${previous}-${part}`] && now[field]) next[field] = now[field]
    }
  })
  return next
}

/** The order the page focuses the first invalid field in, top to bottom. */
export function fieldOrder(values: SignatureValues): FieldId[] {
  return [
    "name",
    "pronouns",
    "organization",
    ...values.roles.flatMap(
      (_, index) => [`role-${index}-title`, `role-${index}-detail`, `role-${index}-email`] as const
    ),
    "email",
    "phone",
    "linkedin",
    "telegram",
    "personalLink",
    "website",
    "logoUrl",
    "color",
  ]
}

/** The guided path beside the templates, one stage at a time. */
export const STAGES = ["you", "contacts", "style", "install"] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS = {
  you: "You and your roles",
  contacts: "Contacts",
  style: "Look",
  install: "Add to your mail",
} satisfies Record<Stage, string>

/** The stage a field is filled in at, so an invalid one can be shown wherever the person is. */
export function stageOf(field: FieldId): Stage {
  switch (field) {
    case "email":
    case "phone":
    case "linkedin":
    case "telegram":
    case "personalLink":
    case "website":
      return "contacts"
    case "logoUrl":
    case "color":
      return "style"
    default:
      return "you"
  }
}

function channels(hex: string) {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))
}

function toHex(values: number[]) {
  return `#${values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`
}

/** The name's color: the accent darkened toward black, so it reads as the same brand. PoliNetwork blue → navy. */
export function nameColor(accent: string) {
  return toHex(channels(accent).map((channel) => channel * 0.55))
}

/** WCAG contrast of a color on white; under 3 the accent is too light to read as text in a white message. */
export function contrastOnWhite(hex: string) {
  const [r = 0, g = 0, b = 0] = channels(hex).map((channel) => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
}

/** Up to two initials: the first and last word's first letter. "Maria Rossi" → "MR", "Orari" → "O". */
export function initials(text: string) {
  const words = text
    .trim()
    .split(/[\s\-_.]+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
  const first = (word: string | undefined) => (word ? (/[\p{L}\p{N}]/u.exec(word)?.[0] ?? "") : "")
  const letters = words.length > 1 ? first(words[0]) + first(words.at(-1)) : first(words[0])
  return letters.toLocaleUpperCase("it")
}

/** The monogram's letters: the project's for a project with a name, the person's otherwise. */
export function monogramText(values: Pick<SignatureValues, "scope" | "organization" | "name">) {
  const source = values.scope === "project" && values.organization.trim() ? values.organization : values.name
  return initials(source)
}

/** The logo the signature shows; `ratio` is its width over its height, measured by the page once it loads. */
export type LogoImage = { url: string; alt: string; ratio: number }

export type Contact = {
  kind: "email" | "phone" | "linkedin" | "telegram" | "github" | "link" | "mailbox"
  label: string
  href: string
}

/** A role as the signature shows it, with the mailbox to write to about it (left out when shown elsewhere). */
export type RoleItem = { label: string; mailbox: Contact | null }

export type SignatureContent = {
  name: string
  pronouns: string | null
  /** Above the name instead of under it: the board offices. */
  eyebrow: RoleItem | null
  roles: RoleItem[]
  organization: string | null
  /** Email and phone. */
  direct: Contact[]
  /** The website, the personal link, LinkedIn and Telegram. */
  web: Contact[]
  logo: LogoImage | null
  /** Initials in a square of the accent color, when there is no logo image. */
  monogram: string | null
  logoSize: LogoSize
  icons: boolean
  colors: { accent: string; name: string }
}

/** The logo for these values, before its size is known: the custom one's ratio comes from the page. */
export function logoFor(values: Pick<SignatureValues, "logo" | "logoUrl">, ratio = 1): LogoImage | null {
  if (values.logo === "polinetwork") return POLINETWORK_LOGO
  if (values.logo !== "custom" || checkLogoUrl(values.logoUrl)) return null
  const url = webUrl(values.logoUrl)
  return url ? { url, alt: "Logo", ratio: Number.isFinite(ratio) && ratio > 0 ? ratio : 1 } : null
}

function phoneHref(phone: string) {
  const digits = phone.replace(/\D/g, "")
  return `tel:${phone.trim().startsWith("+") ? "+" : ""}${digits}`
}

function mailto(email: string) {
  return `mailto:${email.split("@").map(encodeURIComponent).join("@")}`
}

function isGitHub(href: string) {
  return new URL(href).hostname.replace(/^www\./, "") === "github.com"
}

/** "Delegato, Relazioni esterne"; a preset may join its detail with a space instead ("Responsabile Progetti"). */
export function roleText(role: RoleLine) {
  const title = role.title.trim()
  const detail = role.detail.trim()
  return title && detail
    ? `${title}${role.joiner ?? presetById(role.preset)?.joiner ?? ", "}${detail}`
    : title || detail
}

/**
 * What the signature says, before any markup. Invalid optional values are left out rather than shown wrong; the page
 * blocks copying until they're fixed. A reference mailbox shows once, beside its first role, and not at all when it's
 * the person's own address.
 */
export function signatureContent(values: SignatureValues, logoRatio = 1): SignatureContent {
  const email = values.email.trim()
  const shown = new Set(EMAIL.test(email) ? [email.toLowerCase()] : [])
  const items = values.roles.flatMap((role): RoleItem[] => {
    const label = roleText(role)
    if (label === "") return []
    const address = role.email.trim()
    if (!EMAIL.test(address) || shown.has(address.toLowerCase())) return [{ label, mailbox: null }]
    shown.add(address.toLowerCase())
    return [{ label, mailbox: { kind: "mailbox", label: address, href: mailto(address) } }]
  })
  const eyebrow = values.headline && values.roles[0] && roleText(values.roles[0]) ? (items.shift() ?? null) : null

  const direct: Contact[] = []
  if (EMAIL.test(email)) direct.push({ kind: "email", label: email, href: mailto(email) })
  const phone = values.phone.trim()
  if (phone && checkPhone(phone) === null) direct.push({ kind: "phone", label: phone, href: phoneHref(phone) })

  const web: Contact[] = []
  for (const value of [values.website, values.personalLink]) {
    const href = webUrl(value)
    if (href && !web.some((contact) => contact.href === href))
      web.push(
        isGitHub(href) ? { kind: "github", label: "GitHub", href } : { kind: "link", label: linkLabel(href), href }
      )
  }
  if (web.length === 2 && web.every((contact) => contact.kind === "github")) {
    for (const contact of web) contact.label = linkLabel(contact.href)
  }
  const linkedin = linkedinUrl(values.linkedin)
  if (values.linkedin.trim() && linkedin) web.push({ kind: "linkedin", label: "LinkedIn", href: linkedin })
  const telegram = telegramHandle(values.telegram)
  if (telegram) web.push({ kind: "telegram", label: telegram.label, href: telegram.url })

  const pronouns = values.pronouns.trim()
  const accent = HEX.test(values.color) ? values.color.toLowerCase() : POLINETWORK_BLUE
  const monogram = values.logo === "monogram" ? monogramText(values) || null : null
  return {
    name: values.name.trim(),
    pronouns: pronouns && !/[<>]/.test(pronouns) ? pronouns : null,
    eyebrow,
    roles: items,
    organization: values.organization.trim() || null,
    direct,
    web,
    logo: logoFor(values, logoRatio),
    monogram,
    logoSize: values.logoSize,
    icons: values.icons,
    colors: { accent, name: nameColor(accent) },
  }
}

/** Every contact of the signature, in the order it shows them. */
export function allContacts(content: SignatureContent) {
  return [...content.direct, ...content.web]
}

const FONT = "Arial, Helvetica, sans-serif"
/** Organization and contacts: quieter than the name and the roles, still dark enough to read at 12px. */
const TEXT = "#4b5563"
/** Pronouns, the reference mailboxes and the icons: the quietest gray that still reads (4.8:1 on white). */
export const MUTED = "#6b7280"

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

/** Type sizes and their line heights: tight, so the signature stays a few lines tall. */
const TYPE = {
  name: { size: 18, line: 24 },
  compactName: { size: 15, line: 20 },
  role: { size: 13, line: 18 },
  small: { size: 12, line: 18 },
  eyebrow: { size: 10, line: 14 },
} satisfies Record<string, { size: number; line: number }>

type LineType = { size: number; line: number }

function text(type: LineType, color: string, extra: Record<string, string | number> = {}) {
  return css({
    fontFamily: FONT,
    fontSize: `${type.size}px`,
    lineHeight: `${type.line}px`,
    msoLineHeightRule: "exactly",
    color,
    ...extra,
  })
}

function span(content: string, style: string) {
  return `<span style="${style}">${content}</span>`
}

function link(contact: Contact, color: string) {
  return `<a href="${escapeHtml(contact.href)}" style="${text(TYPE.small, color, { textDecoration: "none", whiteSpace: "nowrap" })}">${escapeHtml(contact.label)}</a>`
}

/**
 * Space between items on one line, in place of a separator glyph. The plain space at the end is where a narrow
 * screen breaks the line.
 */
const GAP = "&nbsp;&nbsp;&nbsp;&nbsp; "
/** A mailbox stands closer to the role or organization it belongs to. */
const MAILBOX_GAP = "&nbsp;&nbsp; "

function inline(items: string[]) {
  return items.join(GAP)
}

function nameHtml(content: SignatureContent, type: { size: number; line: number }) {
  const pronouns = content.pronouns ? `&nbsp;&nbsp;${span(escapeHtml(content.pronouns), text(TYPE.small, MUTED))}` : ""
  return span(escapeHtml(content.name), text(type, content.colors.name, { fontWeight: "bold" })) + pronouns
}

/** The first role under the name is the main one, bold in the accent; the others are plain text. */
function roleLabel(role: RoleItem, content: SignatureContent) {
  const main = !content.eyebrow && role === content.roles[0]
  const style = main ? text(TYPE.role, content.colors.accent, { fontWeight: "bold" }) : text(TYPE.role, TEXT)
  return span(escapeHtml(role.label), style)
}

/** A role, with its mailbox beside it in a smaller, quieter type. */
function roleHtml(role: RoleItem, content: SignatureContent) {
  const label = roleLabel(role, content)
  return role.mailbox ? `${label}${MAILBOX_GAP}${link(role.mailbox, MUTED)}` : label
}

/**
 * A row. A line of text gives its `type`, which the cell carries too: the spaces between items belong to the cell, and
 * would otherwise be as wide as the client's own font makes them. A row holding an image or a table gives none, or
 * Outlook would cut it to the line's height.
 */
function row(cell: string, paddingTop = 0, type?: LineType) {
  const padding = paddingTop ? `padding:${paddingTop}px 0 0 0` : "padding:0"
  return `<tr><td style="${type ? `${padding};${text(type, TEXT)}` : padding}">${cell}</td></tr>`
}

function table(rows: string, style = "") {
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;${style}">${rows}</table>`
}

/** The first office above the name, in small capitals: how an office of the board reads best. */
function eyebrowRow(content: SignatureContent) {
  if (!content.eyebrow) return ""
  return row(
    span(
      escapeHtml(content.eyebrow.label),
      text(TYPE.eyebrow, content.colors.accent, {
        fontWeight: "bold",
        letterSpacing: "1px",
        textTransform: "uppercase",
      })
    ),
    0,
    TYPE.eyebrow
  )
}

/** The organization, with the eyebrow's mailbox beside it: the office above the name writes from there. */
function organizationLine(content: SignatureContent) {
  return [
    ...(content.organization ? [span(escapeHtml(content.organization), text(TYPE.role, TEXT))] : []),
    ...(content.eyebrow?.mailbox ? [link(content.eyebrow.mailbox, MUTED)] : []),
  ].join(MAILBOX_GAP)
}

const ICONS = new Map<Contact["kind"], IconName>([
  ["email", "mail"],
  ["phone", "phone"],
  ["link", "web"],
  ["linkedin", "linkedin"],
  ["telegram", "telegram"],
  ["github", "github"],
])

/** Icons show at 14px, within the line's height: Outlook crops an image taller than its line. */
const ICON = 14

/**
 * A contact with its icon before it. The icon says nothing the text doesn't, so its `alt` is empty. The two are one
 * unbreakable run: on a narrow screen the icon moves to the next line with its text. `nobr` says so to the clients that
 * ignore `white-space` (Outlook on Windows, Samsung Email, Gmail's apps with other accounts).
 */
function contactHtml(contact: Contact, content: SignatureContent) {
  const label = link(contact, TEXT)
  const icon = content.icons ? ICONS.get(contact.kind) : undefined
  if (!icon) return label
  const image = `<img src="${iconUrl(icon)}" width="${ICON}" height="${ICON}" alt="" style="vertical-align:middle;width:${ICON}px;height:${ICON}px;border:0">`
  return `<nobr style="white-space:nowrap">${image}&nbsp;&nbsp;${label}</nobr>`
}

/**
 * The contacts, last and quietest: how to write or call on one line, where to find the person on the next, all alike.
 * Up to three share a line.
 */
function contactLines(content: SignatureContent) {
  const groups = allContacts(content).length <= 3 ? [allContacts(content)] : [content.direct, content.web]
  return groups
    .filter((group) => group.length > 0)
    .map((group) => inline(group.map((contact) => contactHtml(contact, content))))
}

/** A little air under several roles, so the organization doesn't read as one more. */
function organizationGap(content: SignatureContent) {
  if (content.roles.length > 1) return 4
  return content.roles.length === 1 ? 0 : 2
}

/** The text column the side and stacked layouts share: eyebrow, name, roles, organization, contacts. */
function details(content: SignatureContent) {
  const rows = [eyebrowRow(content), row(nameHtml(content, TYPE.name), content.eyebrow ? 2 : 0, TYPE.name)]
  content.roles.forEach((role, index) => rows.push(row(roleHtml(role, content), index === 0 ? 2 : 0, TYPE.role)))
  const organization = organizationLine(content)
  if (organization) rows.push(row(organization, organizationGap(content), TYPE.role))
  contactLines(content).forEach((line, index) => rows.push(row(line, index === 0 ? 12 : 2, TYPE.small)))
  return table(rows.join(""))
}

/**
 * Compact: the name and the roles on one line, the organization and the mailboxes on the next, then every contact on
 * one line.
 */
function compactDetails(content: SignatureContent) {
  const roles = content.roles.map((role) => roleLabel(role, content)).join(span(", ", text(TYPE.role, TEXT)))
  const name = nameHtml(content, TYPE.compactName)
  const head = roles ? `${name}&nbsp;&nbsp;&nbsp; ${roles}` : name
  const mailboxes = [content.eyebrow, ...content.roles].flatMap((role) => (role?.mailbox ? [role.mailbox] : []))
  const where = inline([
    ...(content.organization ? [span(escapeHtml(content.organization), text(TYPE.small, TEXT))] : []),
    ...mailboxes.map((contact) => link(contact, MUTED)),
  ])
  const contacts = inline(allContacts(content).map((contact) => contactHtml(contact, content)))
  return table(
    eyebrowRow(content) +
      row(head, content.eyebrow ? 2 : 0, TYPE.compactName) +
      (where ? row(where, 1, TYPE.small) : "") +
      (contacts ? row(contacts, 4, TYPE.small) : "")
  )
}

/** The logo's height in each layout at medium size, and the widest a wide logo may get. */
const LOGO_BOX = {
  side: { height: 72, maxWidth: 160 },
  stacked: { height: 44, maxWidth: 180 },
  compact: { height: 40, maxWidth: 100 },
} satisfies Record<Layout, { height: number; maxWidth: number }>
const LOGO_SCALE = { small: 0.75, medium: 1, large: 1.25 } satisfies Record<LogoSize, number>

/** The logo's size in pixels: its layout's height, scaled, and narrower for logos wider than the box allows. */
export function logoDimensions(logo: Pick<LogoImage, "ratio">, layout: Layout, size: LogoSize) {
  const box = LOGO_BOX[layout]
  const scale = LOGO_SCALE[size]
  let height = Math.round(box.height * scale)
  let width = Math.max(1, Math.round(height * logo.ratio))
  const maxWidth = Math.round(box.maxWidth * scale)
  if (width > maxWidth) {
    width = maxWidth
    height = Math.max(1, Math.round(width / logo.ratio))
  }
  return { width, height }
}

/** The monogram is a little smaller than a logo: a solid square weighs more than a drawing. */
export function monogramSize(layout: Layout, size: LogoSize) {
  return Math.round(LOGO_BOX[layout].height * LOGO_SCALE[size] * 0.86)
}

/** The type is for the `alt`, where images are blocked. */
function logoHtml(logo: LogoImage, layout: Layout, size: LogoSize) {
  const { width, height } = logoDimensions(logo, layout, size)
  return `<img src="${escapeHtml(logo.url)}" width="${width}" height="${height}" alt="${escapeHtml(logo.alt)}" style="display:block;width:${width}px;height:${height}px;border:0;outline:none;text-decoration:none;${text(TYPE.small, TEXT)}">`
}

/**
 * Initials on the accent color, as a table cell: every client paints a cell's background, where Outlook ignores
 * rounded corners and gets a square.
 */
function monogramHtml(letters: string, color: string, layout: Layout, size: LogoSize) {
  const side = monogramSize(layout, size)
  const font = Math.round(side * (letters.length > 1 ? 0.36 : 0.44))
  const style = text({ size: font, line: side }, "#ffffff", { fontWeight: "bold", letterSpacing: "0.5px" })
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:separate"><tr><td width="${side}" height="${side}" align="center" valign="middle" bgcolor="${color}" style="width:${side}px;min-width:${side}px;height:${side}px;background-color:${color};border-radius:${Math.round(side * 0.24)}px;text-align:center;vertical-align:middle;${style}">${escapeHtml(letters)}</td></tr></table>`
}

function markHtml(content: SignatureContent, layout: Layout) {
  if (content.logo) return logoHtml(content.logo, layout, content.logoSize)
  if (content.monogram) return monogramHtml(content.monogram, content.colors.accent, layout, content.logoSize)
  return null
}

/** The logo beside the text. Both cells have one top padding: Outlook on Windows gives a row's cells the largest. */
function besideMark(mark: string, column: string, gap: number) {
  return table(
    `<tr><td valign="top" style="padding:2px ${gap}px 0 0;vertical-align:top">${mark}</td>` +
      `<td valign="top" style="padding:2px 0 0 0;vertical-align:top">${column}</td></tr>`
  )
}

/** The signature as HTML for a mail client's signature editor, or a `.htm` file for Outlook and Thunderbird. */
export function signatureHtml(content: SignatureContent, layout: Layout) {
  const mark = markHtml(content, layout)
  if (layout === "side") return mark ? besideMark(mark, details(content), 18) : details(content)
  if (layout === "stacked") return mark ? table(row(mark) + row(details(content), 12)) : details(content)
  return mark ? besideMark(mark, compactDetails(content), 12) : compactDetails(content)
}

/** The signature for clients that only take plain text (the Gmail and Outlook mobile apps). */
export function signatureText(content: SignatureContent) {
  const name = content.pronouns ? `${content.name} (${content.pronouns})` : content.name
  const role = (item: RoleItem) => (item.mailbox ? `${item.label} (${item.mailbox.label})` : item.label)
  const organization = content.eyebrow?.mailbox
    ? [content.organization, `(${content.eyebrow.mailbox.label})`].filter(Boolean).join(" ")
    : content.organization
  const contact = (item: Contact) => (item.kind === "email" || item.kind === "phone" ? item.label : item.href)
  const lines = [
    ...(content.eyebrow ? [content.eyebrow.label] : []),
    name,
    ...content.roles.map(role),
    ...(organization ? [organization] : []),
    ...allContacts(content).map(contact),
  ]
  return lines.join("\n")
}

/** A whole HTML document around the signature, for the `.htm` download. */
export function signatureDocument(html: string, title: string) {
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${html}</body></html>\n`
}
