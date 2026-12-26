/**
 * Email signatures: the templates, the values a person fills in, their checks, and the HTML and plain text a mail
 * client takes. Everything here is pure, so the page previews exactly what it copies and the tests check the markup the
 * clients receive.
 *
 * The HTML follows what Gmail, Outlook (desktop, web, mobile), Apple Mail and Thunderbird all render: nested tables,
 * inline styles only, no classes, web fonts, flexbox, SVG, background images or `data:` URIs, an absolute HTTPS logo
 * with its size in attributes, and explicit line heights (`mso-line-height-rule` keeps Outlook from stretching them).
 */

export const TEMPLATE_IDS = ["team", "admin", "direttivo", "carica", "socio", "personal"] as const
export type TemplateId = (typeof TEMPLATE_IDS)[number]

export const LAYOUTS = ["side", "stacked", "compact"] as const
export type Layout = (typeof LAYOUTS)[number]

export const LOGO_SOURCES = ["polinetwork", "custom", "none"] as const
export type LogoSource = (typeof LOGO_SOURCES)[number]

export const LOGO_SIZES = ["small", "medium", "large"] as const
export type LogoSize = (typeof LOGO_SIZES)[number]

/** One line under the name: "Team Lead · IT". The detail is optional. */
export type RoleLine = { title: string; detail: string }

/** Everything a signature is made of. Every field is the person's to change; a template only fills them in. */
export type SignatureValues = {
  template: TemplateId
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
  /** The organization's website: polinetwork.org in the PoliNetwork templates. */
  website: string
  logo: LogoSource
  /** The custom logo's address, used when `logo` is `custom`. */
  logoUrl: string
  logoSize: LogoSize
  /** The accent color, `#rrggbb`: roles, links and the side layout's rule. The name takes a darker shade of it. */
  color: string
}

/** The fields a template sets; choosing a template keeps the rest (name, contacts, the custom logo's address). */
type TemplateFields = Pick<
  SignatureValues,
  "layout" | "roles" | "headline" | "organization" | "website" | "logo" | "logoSize" | "color"
>

export const MAX_ROLES = 3

/** The PoliNetwork logo, 192px square (sharp on retina screens at the 72px it shows at most), on a public HTTPS host. */
export const POLINETWORK_LOGO = {
  url: "https://raw.githubusercontent.com/PoliNetworkOrg/backend/597155632582db2692fa3c97473a7483b93b20a1/src/emails/assets/logo.png",
  alt: "PoliNetwork",
  ratio: 1,
}

/** `--pn-brand-600`, the dashboard's PoliNetwork blue. Mail clients take no CSS variables. */
export const POLINETWORK_BLUE = "#1156ae"
const POLINETWORK = { organization: "PoliNetwork APS", website: "https://polinetwork.org" }

const polinetwork = (fields: Pick<TemplateFields, "layout" | "roles"> & Partial<TemplateFields>): TemplateFields => ({
  headline: false,
  logo: "polinetwork",
  logoSize: "medium",
  color: POLINETWORK_BLUE,
  ...POLINETWORK,
  ...fields,
})

export type Template = {
  label: string
  description: string
  fields: TemplateFields
  /** Suggested role titles and details, offered as the person types; anything else is fine too. */
  titles: readonly string[]
  details: readonly string[]
}

const TEAMS = ["IT", "HR", "Design & Marketing", "Events & Partnerships"]

export const TEMPLATES = {
  team: {
    label: "Team",
    description: "Team members and Leads.",
    fields: polinetwork({ layout: "stacked", roles: [{ title: "Membro del team", detail: "IT" }] }),
    titles: ["Membro del team", "Team Lead", "Team member"],
    details: TEAMS,
  },
  admin: {
    label: "Admin",
    description: "Admins and Capo Admins of the groups.",
    fields: polinetwork({ layout: "stacked", roles: [{ title: "Admin", detail: "Gruppi Telegram" }] }),
    titles: ["Admin", "Capo Admin"],
    details: ["Gruppi Telegram", "Telegram groups"],
  },
  direttivo: {
    label: "Direttivo",
    description: "Members of the Consiglio Direttivo.",
    fields: polinetwork({ layout: "side", roles: [{ title: "Consiglio Direttivo", detail: "" }] }),
    titles: ["Consiglio Direttivo", "Board of Directors"],
    details: [],
  },
  carica: {
    label: "Carica",
    description: "An office of the association, above your name.",
    fields: polinetwork({ layout: "side", headline: true, roles: [{ title: "Presidente", detail: "" }] }),
    titles: [
      "Presidente",
      "Vicepresidente",
      "Segretario",
      "Segretaria",
      "Tesoriere",
      "Tesoriera",
      "President",
      "Vice President",
      "Secretary",
      "Treasurer",
    ],
    details: [],
  },
  socio: {
    label: "Socio",
    description: "Soci of PoliNetwork APS.",
    fields: polinetwork({ layout: "compact", roles: [{ title: "Socio", detail: "" }] }),
    titles: ["Socio", "Socia", "Member"],
    details: [],
  },
  personal: {
    label: "Personal",
    description: "Your own signature, with your logo and color.",
    fields: {
      layout: "side",
      roles: [{ title: "", detail: "" }],
      headline: false,
      organization: "",
      website: "",
      logo: "custom",
      logoSize: "medium",
      color: "#334155",
    },
    titles: [],
    details: [],
  },
} satisfies Record<TemplateId, Template>

export const LAYOUT_LABELS = { side: "Side", stacked: "Stacked", compact: "Compact" } satisfies Record<Layout, string>

/** A template's fields over the current values; the person's own details stay. */
export function applyTemplate(values: SignatureValues, template: TemplateId): SignatureValues {
  const fields = TEMPLATES[template].fields
  return { ...values, ...fields, roles: fields.roles.map((role) => ({ ...role })), template }
}

/** A first signature: the Team template, with the account's name and email. */
export function initialValues(user: { name: string; email: string }): SignatureValues {
  const empty: SignatureValues = {
    ...TEMPLATES.team.fields,
    template: "team",
    name: user.name.trim(),
    pronouns: "",
    email: EMAIL.test(user.email.trim()) ? user.email.trim() : "",
    phone: "",
    linkedin: "",
    telegram: "",
    personalLink: "",
    logoUrl: "",
  }
  return applyTemplate(empty, "team")
}

export const LIMITS = { name: 80, pronouns: 24, role: 60, organization: 80, phone: 24, url: 300 }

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
  | `role-${number}-${keyof RoleLine}`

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
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`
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
  if (text === "") return "Paste the address of your logo, or choose No logo."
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
  })
  set("organization", tooLong(values.organization, LIMITS.organization))
  set("email", values.email.trim() && !EMAIL.test(values.email.trim()) ? "That isn't an email address." : null)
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

/** The order the page focuses the first invalid field in, top to bottom. */
export function fieldOrder(values: SignatureValues): FieldId[] {
  return [
    "name",
    "pronouns",
    ...values.roles.flatMap((_, index) => [`role-${index}-title`, `role-${index}-detail`] as const),
    "organization",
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

/** The guided path after the template, one stage at a time. */
export const STAGES = ["you", "contacts", "style", "install"] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS = {
  you: "Your info",
  contacts: "Contacts",
  style: "Customization",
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

/** The logo the signature shows; `ratio` is its width over its height, measured by the page once it loads. */
export type LogoImage = { url: string; alt: string; ratio: number }

export type Contact = { kind: "email" | "phone" | "linkedin" | "telegram" | "link"; label: string; href: string }

export type SignatureContent = {
  name: string
  pronouns: string | null
  /** Above the name instead of under it: the board offices. */
  eyebrow: string | null
  roles: string[]
  organization: string | null
  contacts: Contact[]
  logo: LogoImage | null
  logoSize: LogoSize
  colors: { accent: string; name: string }
}

/** The logo for these values, before its size is known: the custom one's ratio comes from the page. */
export function logoFor(values: Pick<SignatureValues, "logo" | "logoUrl">, ratio = 1): LogoImage | null {
  if (values.logo === "polinetwork") return POLINETWORK_LOGO
  if (values.logo === "none" || checkLogoUrl(values.logoUrl)) return null
  const url = webUrl(values.logoUrl)
  return url ? { url, alt: "Logo", ratio: Number.isFinite(ratio) && ratio > 0 ? ratio : 1 } : null
}

function phoneHref(phone: string) {
  const digits = phone.replace(/\D/g, "")
  return `tel:${phone.trim().startsWith("+") ? "+" : ""}${digits}`
}

function roleText(role: RoleLine) {
  const title = role.title.trim()
  const detail = role.detail.trim()
  return title && detail ? `${title} · ${detail}` : title || detail
}

/**
 * What the signature says, before any markup. Invalid optional values are left out rather than shown wrong; the page
 * blocks copying until they're fixed.
 */
export function signatureContent(values: SignatureValues, logoRatio = 1): SignatureContent {
  const lines = values.roles.map(roleText).filter((line) => line !== "")
  const eyebrow = values.headline && values.roles[0] && roleText(values.roles[0]) ? (lines.shift() ?? null) : null
  const contacts: Contact[] = []
  const email = values.email.trim()
  if (EMAIL.test(email)) {
    const address = email.split("@").map(encodeURIComponent).join("@")
    contacts.push({ kind: "email", label: email, href: `mailto:${address}` })
  }
  const phone = values.phone.trim()
  if (phone && checkPhone(phone) === null) contacts.push({ kind: "phone", label: phone, href: phoneHref(phone) })
  const linkedin = linkedinUrl(values.linkedin)
  if (values.linkedin.trim() && linkedin) contacts.push({ kind: "linkedin", label: "LinkedIn", href: linkedin })
  const telegram = telegramHandle(values.telegram)
  if (telegram) contacts.push({ kind: "telegram", label: telegram.label, href: telegram.url })
  for (const value of [values.personalLink, values.website]) {
    const href = webUrl(value)
    if (href && !contacts.some((contact) => contact.href === href))
      contacts.push({ kind: "link", label: linkLabel(href), href })
  }
  const pronouns = values.pronouns.trim()
  const accent = HEX.test(values.color) ? values.color.toLowerCase() : POLINETWORK_BLUE
  return {
    name: values.name.trim(),
    pronouns: pronouns && !/[<>]/.test(pronouns) ? pronouns : null,
    eyebrow,
    roles: lines,
    organization: values.organization.trim() || null,
    contacts,
    logo: logoFor(values, logoRatio),
    logoSize: values.logoSize,
    colors: { accent, name: nameColor(accent) },
  }
}

const FONT = "Arial, Helvetica, sans-serif"
const TEXT = "#3d4b5f"
const MUTED = "#6b7686"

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

function link(contact: Contact, color: string) {
  return `<a href="${escapeHtml(contact.href)}" style="${text(13, color, { textDecoration: "none", whiteSpace: "nowrap" })}">${escapeHtml(contact.label)}</a>`
}

/** The dot between inline items; the plain space after it is where a narrow screen breaks the line. */
const SEPARATOR = `<span style="${text(13, MUTED)}">&nbsp;&nbsp;·&nbsp; </span>`

function nameHtml(content: SignatureContent, size: number) {
  const pronouns = content.pronouns
    ? `<span style="${text(13, MUTED, { fontWeight: "normal" })}">&nbsp;(${escapeHtml(content.pronouns)})</span>`
    : ""
  return `<span style="${text(size, content.colors.name, { fontWeight: "bold" })}">${escapeHtml(content.name)}</span>${pronouns}`
}

function row(cell: string, paddingTop = 0) {
  const padding = paddingTop ? `padding:${paddingTop}px 0 0 0;` : "padding:0;"
  return `<tr><td style="${padding}">${cell}</td></tr>`
}

function table(rows: string, style = "") {
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;${style}">${rows}</table>`
}

function eyebrowRow(content: SignatureContent) {
  if (!content.eyebrow) return ""
  return row(
    `<span style="${text(11, content.colors.accent, { fontWeight: "bold", letterSpacing: "1px", textTransform: "uppercase" })}">${escapeHtml(content.eyebrow)}</span>`
  )
}

/** The text column the side and stacked layouts share: eyebrow, name, roles, organization, contacts. */
function details(content: SignatureContent, contactsInline: boolean) {
  const { accent } = content.colors
  const rows: string[] = []
  rows.push(eyebrowRow(content))
  rows.push(row(nameHtml(content, 16), content.eyebrow ? 2 : 0))
  for (const role of content.roles) {
    rows.push(row(`<span style="${text(13, accent, { fontWeight: "bold" })}">${escapeHtml(role)}</span>`, 2))
  }
  if (content.organization) {
    rows.push(row(`<span style="${text(13, TEXT)}">${escapeHtml(content.organization)}</span>`, 2))
  }
  const contacts = content.contacts.map((contact) => link(contact, accent))
  if (contactsInline) {
    if (contacts.length > 0) rows.push(row(contacts.join(SEPARATOR), 8))
  } else contacts.forEach((contact, index) => rows.push(row(contact, index === 0 ? 8 : 0)))
  return table(rows.join(""))
}

/** Compact: name and roles on one line, the organization and contacts on the next. */
function compactDetails(content: SignatureContent) {
  const { accent } = content.colors
  const head =
    nameHtml(content, 14) +
    content.roles
      .map(
        (role) =>
          `${SEPARATOR}<span style="${text(13, accent, { fontWeight: "bold", whiteSpace: "nowrap" })}">${escapeHtml(role)}</span>`
      )
      .join("")
  const second = [
    ...(content.organization
      ? [`<span style="${text(13, TEXT, { whiteSpace: "nowrap" })}">${escapeHtml(content.organization)}</span>`]
      : []),
    ...content.contacts.map((contact) => link(contact, accent)),
  ]
  return table(
    eyebrowRow(content) + row(head, content.eyebrow ? 2 : 0) + (second.length > 0 ? row(second.join(SEPARATOR), 2) : "")
  )
}

/** The logo's height in each layout at medium size, and the widest a wide logo may get. */
const LOGO_BOX = {
  side: { height: 72, maxWidth: 180 },
  stacked: { height: 48, maxWidth: 240 },
  compact: { height: 36, maxWidth: 120 },
} satisfies Record<Layout, { height: number; maxWidth: number }>
const LOGO_SCALE = { small: 0.75, medium: 1, large: 1.25 } satisfies Record<LogoSize, number>

/** The logo's size in pixels: its layout's height, scaled, and narrower for logos wider than the box allows. */
export function logoDimensions(logo: LogoImage, layout: Layout, size: LogoSize) {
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

function logoHtml(logo: LogoImage, layout: Layout, size: LogoSize) {
  const { width, height } = logoDimensions(logo, layout, size)
  return `<img src="${escapeHtml(logo.url)}" width="${width}" height="${height}" alt="${escapeHtml(logo.alt)}" style="display:block;width:${width}px;height:${height}px;border:0;outline:none;text-decoration:none">`
}

/** The signature as HTML for a mail client's signature editor, or a `.htm` file for Outlook and Thunderbird. */
export function signatureHtml(content: SignatureContent, layout: Layout) {
  const logo = content.logo ? logoHtml(content.logo, layout, content.logoSize) : null
  if (layout === "side") {
    if (!logo) return details(content, false)
    return table(
      `<tr><td valign="top" style="padding:2px 16px 0 0;vertical-align:top">${logo}</td>` +
        `<td valign="top" style="padding:0 0 0 16px;vertical-align:top;border-left:2px solid ${content.colors.accent}">${details(content, false)}</td></tr>`
    )
  }
  if (layout === "stacked") {
    return logo ? table(row(logo) + row(details(content, true), 12)) : details(content, true)
  }
  if (!logo) return compactDetails(content)
  return table(
    `<tr><td valign="top" style="padding:2px 12px 0 0;vertical-align:top">${logo}</td>` +
      `<td valign="top" style="padding:0;vertical-align:top">${compactDetails(content)}</td></tr>`
  )
}

/** The signature for clients that only take plain text (the Gmail and Outlook mobile apps). */
export function signatureText(content: SignatureContent) {
  const name = content.pronouns ? `${content.name} (${content.pronouns})` : content.name
  const contacts = content.contacts.map((contact) =>
    contact.kind === "email" || contact.kind === "phone" ? contact.label : contact.href
  )
  const lines = [
    ...(content.eyebrow ? [content.eyebrow] : []),
    name,
    ...content.roles,
    ...(content.organization ? [content.organization] : []),
    ...(contacts.length > 0 ? [contacts.join(" · ")] : []),
  ]
  return lines.join("\n")
}

/** A whole HTML document around the signature, for the `.htm` download. */
export function signatureDocument(html: string, title: string) {
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${html}</body></html>\n`
}
