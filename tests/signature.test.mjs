import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"

import {
  allContacts,
  applyForm,
  applyScope,
  checkLogoUrl,
  contrastOnWhite,
  iconUrl,
  initials,
  initialValues,
  LAYOUTS,
  linkedinUrl,
  logoDimensions,
  logoMediaType,
  MAX_ROLES,
  monogramText,
  nameColor,
  POLINETWORK_BLUE,
  POLINETWORK_LOGO,
  PRESET_GROUPS,
  presetBlocked,
  recheckErrors,
  ROLE_PRESETS,
  SCOPES,
  signatureContent,
  signatureHtml,
  signatureText,
  STAGES,
  stageOf,
  telegramHandle,
  togglePreset,
  validate,
  webUrl,
} from "../src/features/signature/signature.ts"

const user = { name: "Maria Rossi", email: "maria.rossi@polinetwork.org" }

function values(scope = "polinetwork", extra = {}) {
  return { ...applyScope(initialValues(user), scope), ...extra }
}

function pick(start, ...ids) {
  return ids.reduce((current, id) => togglePreset(current, id), start)
}

const presets = (signature) => signature.roles.map((line) => line.preset ?? line.title)
let lines = 0
const role = (title, detail = "", email = "") => ({ id: `line-${++lines}`, title, detail, email, preset: null })

void test("a first signature is PoliNetwork's, with the account's name and email and no role yet", () => {
  const start = initialValues(user)
  assert.equal(start.scope, "polinetwork")
  assert.equal(start.name, "Maria Rossi")
  assert.equal(start.email, "maria.rossi@polinetwork.org")
  assert.equal(start.logo, "polinetwork")
  assert.equal(start.organization, "PoliNetwork APS")
  assert.deepEqual(start.roles, [])
  assert.deepEqual(validate(start), {})
  assert.equal(initialValues({ name: "", email: "not an email" }).email, "")
})

void test("every role template belongs to a group of its scope and is valid on its own", () => {
  const groups = new Map(PRESET_GROUPS.map((group) => [group.id, group]))
  assert.equal(new Set(ROLE_PRESETS.map((preset) => preset.id)).size, ROLE_PRESETS.length, "ids are unique")
  for (const preset of ROLE_PRESETS) {
    assert.equal(groups.get(preset.group)?.scope, preset.scope, `${preset.id} sits in a group of its scope`)
    const picked = pick(values(preset.scope), preset.id)
    assert.equal(picked.roles.length, 1, `${preset.id} adds a line`)
    assert.deepEqual(validate(picked), {}, `${preset.id} is valid as it starts`)
  }
  for (const scope of SCOPES)
    assert.ok(
      PRESET_GROUPS.some((group) => group.scope === scope),
      `${scope} has templates`
    )
})

void test("the important offices carry their reference mailbox", () => {
  const mailboxOf = (id) => pick(values(), id).roles[0].email
  assert.equal(mailboxOf("presidente"), "direttivo@polinetwork.org")
  assert.equal(mailboxOf("tesoriere"), "direttivo@polinetwork.org")
  assert.equal(mailboxOf("consigliere"), "direttivo@polinetwork.org")
  assert.equal(mailboxOf("lead-it"), "it@polinetwork.org")
  assert.equal(mailboxOf("lead-hr"), "hr@polinetwork.org")
  assert.equal(mailboxOf("lead-events"), "events@polinetwork.org")
  assert.equal(mailboxOf("lead-design"), "social@polinetwork.org")
  assert.equal(mailboxOf("member-it"), "")
  assert.equal(mailboxOf("socio"), "")
})

void test("templates combine in order of importance, and picking one again removes it", () => {
  const combined = pick(values(), "socio", "member-it", "presidente")
  assert.deepEqual(presets(combined), ["presidente", "member-it", "socio"])
  assert.deepEqual(presets(pick(combined, "member-it")), ["presidente", "socio"])
  // A line typed by hand keeps its place among them, ranked in the middle.
  assert.deepEqual(presets(pick({ ...values(), roles: [role("Mentor")] }, "socio", "lead-hr")), [
    "lead-hr",
    "Mentor",
    "socio",
  ])
})

void test("exclusive templates take each other's place, and a fourth role is refused", () => {
  assert.deepEqual(presets(pick(values(), "member-it", "lead-it")), ["lead-it"])
  assert.deepEqual(presets(pick(values(), "consigliere", "vicepresidente")), ["vicepresidente"])
  assert.deepEqual(presets(pick(values(), "admin", "capo-admin")), ["capo-admin"])
  const full = pick(values(), "presidente", "lead-it", "socio")
  assert.equal(full.roles.length, MAX_ROLES)
  assert.equal(presetBlocked(full, "admin"), true)
  assert.equal(pick(full, "admin"), full)
  // Swapping within a set still works when full.
  assert.equal(presetBlocked(full, "member-it"), false)
  assert.deepEqual(presets(pick(full, "member-it")), ["presidente", "member-it", "socio"])
})

void test("the form switches the templates' titles, and leaves titles changed by hand", () => {
  const masculine = pick(values(), "segretario", "socio")
  const titles = (signature) => signature.roles.map((line) => line.title)
  assert.deepEqual(titles(applyForm(masculine, "f")), ["Segretaria", "Socia"])
  assert.equal(pick(applyForm(masculine, "f"), "lead-it").roles[1].title, "Lead del team IT")
  const edited = { ...masculine, roles: [{ ...masculine.roles[0], title: "Segretario generale" }, masculine.roles[1]] }
  assert.deepEqual(titles(applyForm(edited, "f")), ["Segretario generale", "Socia"])
  assert.equal(pick(applyForm(values(), "f"), "tesoriere").roles[0].title, "Tesoriera")
})

void test("switching scope keeps the person's details and hand-written roles, and drops other templates", () => {
  const mine = {
    ...values(),
    pronouns: "lei/sua",
    phone: "+39 333 123 4567",
    linkedin: "maria-rossi",
    roles: [...pick(values(), "lead-it").roles, role("Mentor")],
  }
  for (const scope of SCOPES) {
    const next = applyScope(mine, scope)
    for (const field of ["name", "pronouns", "email", "phone", "linkedin"]) assert.equal(next[field], mine[field])
    assert.ok(
      next.roles.some((line) => line.title === "Mentor"),
      `${scope} keeps the hand-written role`
    )
    assert.deepEqual(validate(next), {}, `${scope} is valid as it starts`)
  }
  const project = applyScope(mine, "project")
  assert.equal(project.organization, "")
  assert.equal(project.logo, "monogram")
  assert.deepEqual(presets(project), ["Mentor"])
  // A template's line the person changed stays when its scope goes, as a line of their own.
  const edited = { ...mine, roles: [{ ...mine.roles[0], title: "Lead del team IT e Web" }, mine.roles[1]] }
  const moved = applyScope(edited, "personal")
  assert.deepEqual(
    moved.roles.map((line) => [line.title, line.preset, line.id]),
    [
      ["Lead del team IT e Web", null, edited.roles[0].id],
      ["Mentor", null, edited.roles[1].id],
    ]
  )
  const responsabile = pick(values(), "responsabile")
  responsabile.roles[0].detail = "Progetti"
  const kept = JSON.parse(JSON.stringify(applyScope(responsabile, "personal")))
  assert.equal(signatureContent(kept).roles[0].label, "Responsabile Progetti", "it still reads the same")
  const withLogo = { ...mine, logo: "custom", logoUrl: "https://example.org/logo.png" }
  assert.equal(applyScope(withLogo, "personal").logo, "custom")
})

void test("each scope remembers its own settings across switches and draft reloads", () => {
  const settings = {
    organization: "Orari",
    website: "github.com/PoliNetworkOrg/orari",
    color: "#123456",
    layout: "compact",
    headline: true,
    logo: "custom",
    logoUrl: "https://example.org/orari.png",
    logoSize: "large",
  }
  const project = values("project", settings)
  const personal = {
    ...applyScope(project, "personal"),
    website: "maria.example.org",
    logoUrl: "https://example.org/maria.png",
    phone: "+39 333 123 4567",
  }
  const draft = JSON.parse(JSON.stringify(applyScope(personal, "polinetwork")))
  const restored = applyScope(draft, "project")
  for (const [key, value] of Object.entries(settings)) assert.equal(restored[key], value, key)
  assert.equal(restored.phone, personal.phone)
  const back = applyScope({ ...restored, organization: "Orari Plus" }, "personal")
  assert.equal(back.website, personal.website)
  assert.equal(back.logoUrl, personal.logoUrl)
  assert.equal(applyScope(back, "project").organization, "Orari Plus")
})

void test("two GitHub links show their distinct destinations with GitHub icons", () => {
  const website = "github.com/PoliNetworkOrg/orari"
  const personalLink = "github.com/mariarossi"
  const content = signatureContent(values("project", { website, personalLink }))
  assert.deepEqual(
    content.web.map(({ kind, label }) => [kind, label]),
    [
      ["github", website],
      ["github", personalLink],
    ]
  )
  const html = signatureHtml(content, "side")
  for (const link of [website, personalLink]) assert.ok(html.includes(">" + link + "</a>"))
  const same = signatureContent(values("project", { website, personalLink: website }))
  assert.deepEqual(
    same.web.map(({ label }) => label),
    ["GitHub"]
  )
})

void test("shown errors follow role ids through moves, corrections and removal", () => {
  const a = { ...role("First"), id: "a", email: "broken" }
  const b = { ...role("Second"), id: "b", email: "also broken" }
  const next = values("project", { roles: [b, a], name: "" })
  const shown = recheckErrors({ "role-0-email": "error", name: "error" }, [a, b], next)
  assert.deepEqual(Object.keys(shown), ["name", "role-1-email"])
  assert.deepEqual(recheckErrors(shown, next.roles, { ...values(), roles: [b] }), {})
  assert.deepEqual(recheckErrors(shown, next.roles, { ...values(), roles: [{ ...a, email: "" }, b] }), {})
})

void test("checks name each invalid field and accept empty optional ones", () => {
  const errors = validate(
    values("personal", {
      name: " ",
      email: "maria@",
      phone: "12",
      linkedin: "https://example.org/maria",
      telegram: "@ab",
      personalLink: "javascript:alert(1)",
      website: "not a url",
      logo: "custom",
      logoUrl: "http://example.org/logo.png",
      color: "blue",
      roles: [role("x".repeat(61), "", "it@")],
    })
  )
  assert.deepEqual(Object.keys(errors).sort(), [
    "color",
    "email",
    "linkedin",
    "logoUrl",
    "name",
    "personalLink",
    "phone",
    "role-0-email",
    "role-0-title",
    "telegram",
    "website",
  ])
  const custom = (logoUrl) => validate(values("personal", { logo: "custom", logoUrl })).logoUrl
  assert.match(custom("https://example.org/logo.svg"), /SVG/)
  assert.match(custom(""), /Initials/)
  assert.deepEqual(validate(values("personal", { logo: "none", roles: [role("")] })), {})
})

void test("every field belongs to a stage of the guided path", () => {
  assert.equal(stageOf("name"), "you")
  assert.equal(stageOf("role-0-title"), "you")
  assert.equal(stageOf("role-2-email"), "you")
  assert.equal(stageOf("organization"), "you")
  assert.equal(stageOf("telegram"), "contacts")
  assert.equal(stageOf("logoUrl"), "style")
  for (const field of ["name", "email", "website", "color", "role-1-detail"])
    assert.ok(STAGES.indexOf(stageOf(field)) < STAGES.indexOf("install"))
})

void test("links are normalized from what people paste", () => {
  assert.equal(linkedinUrl("linkedin.com/in/maria-rossi/"), "https://www.linkedin.com/in/maria-rossi")
  assert.equal(linkedinUrl("@maria-rossi"), "https://www.linkedin.com/in/maria-rossi")
  assert.equal(linkedinUrl("https://example.org"), null)
  assert.deepEqual(telegramHandle("https://t.me/maria_rossi"), {
    label: "@maria_rossi",
    url: "https://t.me/maria_rossi",
  })
  assert.equal(telegramHandle("@maria_rossi").url, "https://t.me/maria_rossi")
  assert.equal(webUrl("mariarossi.dev"), "https://mariarossi.dev/")
  assert.equal(webUrl("http://mariarossi.dev/blog"), "http://mariarossi.dev/blog")
  assert.equal(webUrl("javascript:alert(1)"), null)
  assert.equal(webUrl("mailto:maria@example.org"), null)
  assert.equal(webUrl("localhost"), null)
})

void test("bare hosts with ports work in contacts while logos still require HTTPS", () => {
  const address = "example.org:8080/path"
  const draft = values("project", {
    personalLink: address,
    website: "docs.example.org:8443",
    logo: "custom",
    logoUrl: "https://cdn.example.org:8443/logo.png",
  })
  assert.deepEqual(validate(draft), {})
  assert.ok(checkLogoUrl("cdn.example.org:8443/logo.png"))
  assert.equal(webUrl(address), "https://example.org:8080/path")
  assert.equal(webUrl("example.org:8080?x=1"), "https://example.org:8080/?x=1")
  assert.equal(webUrl("http://example.org:8080/path"), "http://example.org:8080/path")
  for (const invalid of [
    "example.org:65536",
    "example.org:abc",
    "ftp://example.org:8080",
    "javascript:123/example.org",
    "mailto:user@example.org:8080",
  ]) {
    assert.equal(webUrl(invalid), null, invalid)
  }
})

void test("the content lists the roles with their mailboxes, then the contacts in order", () => {
  const content = signatureContent(
    values("polinetwork", {
      pronouns: "lei/sua",
      roles: [role("Delegato", "Relazioni esterne", "it@polinetwork.org"), role(""), role("Admin")],
      phone: "+39 333 123 4567",
      linkedin: "maria-rossi",
      telegram: "@maria_rossi",
      personalLink: "https://www.mariarossi.dev/",
    })
  )
  assert.equal(content.eyebrow, null)
  assert.deepEqual(
    content.roles.map((item) => [item.label, item.mailbox?.label ?? null]),
    [
      ["Delegato, Relazioni esterne", "it@polinetwork.org"],
      ["Admin", null],
    ]
  )
  assert.deepEqual(
    allContacts(content).map((contact) => contact.label),
    ["maria.rossi@polinetwork.org", "+39 333 123 4567", "polinetwork.org", "mariarossi.dev", "LinkedIn", "@maria_rossi"]
  )
  assert.equal(content.direct[1].href, "tel:+393331234567")
  assert.equal(content.logo, POLINETWORK_LOGO)
})

void test("a mailbox shows once, and not when it's the person's own address", () => {
  const content = signatureContent(
    values("polinetwork", {
      email: "IT@polinetwork.org",
      roles: [
        role("Presidente", "", "direttivo@polinetwork.org"),
        role("Consigliere", "", "direttivo@polinetwork.org"),
        role("Team Lead", "IT", "it@polinetwork.org"),
      ],
    })
  )
  assert.deepEqual(
    content.roles.map((item) => item.mailbox?.label ?? null),
    ["direttivo@polinetwork.org", null, null]
  )
})

void test("mailto encodes URI delimiters without changing the visible address", () => {
  for (const [email, address] of [
    ["maria?team@example.org", "maria%3Fteam@example.org"],
    ["maria.rossi@example.org", "maria.rossi@example.org"],
  ]) {
    const content = signatureContent(values("polinetwork", { email }))
    assert.deepEqual(content.direct[0], { kind: "email", label: email, href: `mailto:${address}` })
  }
})

void test("plain text shows complete web destinations while HTML keeps shorter labels", () => {
  const personalLink = "http://www.example.org:8080/team#contact"
  const content = signatureContent(values("personal", { logo: "none", personalLink }))
  assert.match(signatureText(content), /http:\/\/www\.example\.org:8080\/team#contact/)
  assert.ok(signatureHtml(content, "compact").includes(`href="${personalLink}"`))
  assert.match(signatureHtml(content, "compact"), />example\.org\/team<\/a>/)
})

void test("an office above the name keeps its mailbox beside the organization", () => {
  const content = signatureContent({ ...pick(applyForm(values(), "f"), "segretario", "socio"), headline: true })
  assert.equal(content.eyebrow.label, "Segretaria")
  assert.equal(content.eyebrow.mailbox.label, "direttivo@polinetwork.org")
  assert.deepEqual(
    content.roles.map((item) => item.label),
    ["Socia"]
  )
  assert.match(
    signatureText(content),
    /^Segretaria\nMaria Rossi\nSocia\nPoliNetwork APS \(direttivo@polinetwork\.org\)\n/
  )
  for (const layout of LAYOUTS) {
    const html = signatureHtml({ ...content, logo: null }, layout)
    assert.equal(html.match(/Segretaria/g).length, 1, `${layout}: the office shows once`)
    assert.equal(html.match(/direttivo@polinetwork\.org</g).length, 1, `${layout}: so does its mailbox`)
    assert.ok(html.indexOf("Segretaria") < html.indexOf("Maria Rossi"), `${layout}: above the name`)
  }
})

void test("initials make the mark of a project or a person without a logo", () => {
  assert.equal(initials("Maria Rossi"), "MR")
  assert.equal(initials("maria de' rossi"), "MR")
  assert.equal(initials("Orari"), "O")
  assert.equal(initials("  "), "")
  assert.equal(monogramText({ scope: "project", organization: "Poli Orari", name: "Maria Rossi" }), "PO")
  assert.equal(monogramText({ scope: "personal", organization: "Poli Orari", name: "Maria Rossi" }), "MR")
  const personal = signatureContent(values("personal", { color: "#334155", icons: false }))
  assert.equal(personal.monogram, "MR")
  assert.equal(personal.logo, null)
  for (const layout of LAYOUTS) {
    const html = signatureHtml(personal, layout)
    assert.match(html, /bgcolor="#334155"[^>]*>MR<\/td>/, `${layout}: the initials on the accent`)
    assert.doesNotMatch(html, /<img/)
  }
})

void test("a project signature uses its own name, logo and color, and leaves out what's empty", () => {
  const project = values("project", {
    organization: "Poli Orari",
    logo: "custom",
    icons: false,
    logoUrl: "https://cdn.example.org/brand/logo.png",
    color: "#0F766E",
    roles: [role("Founder")],
  })
  const content = signatureContent(project, 3)
  assert.equal(content.organization, "Poli Orari")
  assert.deepEqual(content.colors, { accent: "#0f766e", name: nameColor("#0f766e") })
  assert.equal(content.logo.url, "https://cdn.example.org/brand/logo.png")
  assert.equal(content.logo.ratio, 3)
  for (const layout of LAYOUTS) {
    const html = signatureHtml(content, layout)
    assert.match(html, /src="https:\/\/cdn\.example\.org\/brand\/logo\.png"/)
    assert.doesNotMatch(html, /PoliNetwork/)
    assert.match(html, /#0f766e/)
  }
  assert.equal(signatureText(content), "Maria Rossi\nFounder\nPoli Orari\nmaria.rossi@polinetwork.org")
  // An invalid custom logo, or none, leaves the image out rather than a broken one.
  for (const logo of [{ logo: "none" }, { logoUrl: "http://insecure.example.org/logo.png" }]) {
    for (const layout of LAYOUTS)
      assert.doesNotMatch(signatureHtml(signatureContent({ ...project, ...logo }), layout), /<img/)
  }
})

void test("logo format verification uses the image bytes rather than the address", () => {
  assert.equal(checkLogoUrl("https://example.org/assets?id=brand"), null)
  assert.equal(checkLogoUrl("https://example.org/logo.png"), null)
  assert.match(checkLogoUrl("http://example.org/logo.png"), /https/)
  assert.match(checkLogoUrl("https://example.org/logo.svg"), /SVG/)
  assert.equal(logoMediaType(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "image/png")
  assert.equal(logoMediaType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg")
  assert.equal(logoMediaType(new TextEncoder().encode("<svg></svg>")), null)
  assert.equal(logoMediaType(new TextEncoder().encode("GIF89a")), null)
})

void test("logos keep their proportions: square at the layout's size, wide ones capped in width", () => {
  assert.deepEqual(logoDimensions({ ratio: 1 }, "side", "medium"), { width: 72, height: 72 })
  assert.deepEqual(logoDimensions({ ratio: 1 }, "side", "small"), { width: 54, height: 54 })
  assert.deepEqual(logoDimensions({ ratio: 1 }, "compact", "large"), { width: 50, height: 50 })
  assert.deepEqual(logoDimensions({ ratio: 2 }, "stacked", "medium"), { width: 88, height: 44 })
  assert.deepEqual(logoDimensions({ ratio: 0.001 }, "side", "medium"), { width: 1, height: 72 })
  assert.deepEqual(logoDimensions({ ratio: 6 }, "side", "medium"), { width: 160, height: 27 })
})

void test("the name's color is a darker shade of the accent, and light accents are flagged", () => {
  assert.equal(nameColor(POLINETWORK_BLUE), "#092f60")
  assert.ok(contrastOnWhite(POLINETWORK_BLUE) > 4.5)
  assert.ok(contrastOnWhite("#ffeb3b") < 3)
})

void test("the design is quiet: no rules, bars or separator glyphs, and roles read as words", () => {
  const signature = pick(values(), "vicepresidente", "lead-it", "admin")
  const content = signatureContent({ ...signature, phone: "+39 333 123 4567", linkedin: "maria-rossi" })
  assert.deepEqual(
    content.roles.map((item) => item.label),
    ["Vicepresidente", "Lead del team IT", "Admin dei gruppi Telegram"]
  )
  assert.equal(
    signatureContent(pick(values(), "responsabile")).roles[0]?.label,
    "Responsabile",
    "an empty detail adds nothing"
  )
  const responsabile = pick(values(), "responsabile")
  responsabile.roles[0].detail = "Progetti"
  assert.equal(signatureContent(responsabile).roles[0].label, "Responsabile Progetti")
  for (const layout of LAYOUTS) {
    const html = signatureHtml(content, layout)
    assert.doesNotMatch(html, /border-left|border-top|bgcolor="#1156ae"/, `${layout}: no rule or accent bar`)
    assert.doesNotMatch(html, /·|\||•/, `${layout}: items are set apart by space, not glyphs`)
  }
  assert.doesNotMatch(signatureText(content), /·/)
})

void test("the HTML is email-safe in every layout and scope", () => {
  for (const scope of SCOPES) {
    const content = signatureContent(
      values(scope, {
        name: 'Maria "<b>Rossi</b>" & co',
        pronouns: "lei/sua",
        phone: "+39 333 123 4567",
        linkedin: "maria-rossi",
        telegram: "maria_rossi",
        personalLink: "mariarossi.dev/?a=1&b=2",
        headline: true,
        roles: [role("Presidente", "", "direttivo@polinetwork.org"), role("Team <Lead>", "IT", "it@polinetwork.org")],
      })
    )
    for (const layout of LAYOUTS) {
      const html = signatureHtml(content, layout)
      const where = `${scope} ${layout}`
      assert.doesNotMatch(html, /<(?:style|script|div|svg|link)\b/i, `${where}: tables and spans only`)
      assert.doesNotMatch(html, /\bclass=|data:|display:\s*flex|var\(/i, `${where}: inline styles, no data URIs`)
      assert.doesNotMatch(html, /<b>Rossi|<Lead>/, `${where}: escapes what people type`)
      assert.match(html, /Maria &quot;&lt;b&gt;Rossi&lt;\/b&gt;&quot; &amp; co/)
      assert.match(html, /href="https:\/\/mariarossi\.dev\/\?a=1&amp;b=2"/)
      assert.match(html, /href="mailto:it@polinetwork\.org"/, `${where}: the role's mailbox is a link`)
      assert.match(html, /mso-line-height-rule:exactly/)
      for (const image of html.match(/<img [^>]+>/g) ?? []) {
        assert.match(image, /width="\d+" height="\d+"/)
        assert.match(image, /src="https:\/\//)
      }
      for (const [, href] of html.matchAll(/href="([^"]+)"/g)) assert.match(href, /^(?:https:|http:|mailto:|tel:)/)
    }
  }
})

void test("every contact, social or not, has the same quiet icon and its words", () => {
  const start = pick(
    values("polinetwork", {
      phone: "+39 333 123 4567",
      linkedin: "maria-rossi",
      telegram: "@maria_rossi",
      personalLink: "github.com/mariarossi",
    }),
    "lead-it"
  )
  const labels = [
    "maria.rossi@polinetwork.org",
    "+39 333 123 4567",
    "polinetwork.org",
    "GitHub",
    "LinkedIn",
    "@maria_rossi",
  ]
  for (const layout of LAYOUTS) {
    const html = signatureHtml(signatureContent(start), layout)
    const icons = ["mail", "phone", "web", "github", "linkedin", "telegram"]
    icons.forEach((icon, index) => {
      assert.ok(existsSync(new URL(`../src/features/signature/icons/${icon}.png`, import.meta.url)))
      assert.match(iconUrl(icon), /^https:\/\/raw\.githubusercontent\.com\/PoliNetworkOrg\/admin\/[0-9a-f]{40}\//)
      // The icon and its words are one run, so a line never ends on an icon.
      const run = html.split(`white-space:nowrap"><img src="${iconUrl(icon)}"`)
      assert.equal(run.length, 2, `${layout}: ${icon} shows once`)
      assert.equal(/^[^>]*>&nbsp;&nbsp;<a [^>]*>([^<]*)</.exec(run[1])?.[1], labels[index], `${layout}: ${icon}`)
      assert.match(run[1], /^ width="14" height="14" alt=""/)
    })
    // Hierarchy: the accent is the main role's alone, and the contacts come last.
    assert.equal(html.split(`color:${POLINETWORK_BLUE}`).length, 2, `${layout}: one thing in the accent`)
    assert.ok(html.indexOf("Lead del team IT") < html.indexOf(iconUrl("mail")), `${layout}: contacts last`)
    const text = signatureHtml(signatureContent({ ...start, icons: false, logo: "none" }), layout)
    assert.doesNotMatch(text, /<img/, `${layout}: text only has no images`)
    for (const label of labels) assert.ok(text.includes(`>${label}</a>`))
  }
})

void test("every line sets its cell's font, so the spaces between items don't follow the client's", () => {
  const signature = { ...pick(values(), "vicepresidente", "lead-it"), headline: true, phone: "+39 333 123 4567" }
  for (const layout of LAYOUTS) {
    const html = signatureHtml(signatureContent(signature), layout)
    for (const [, style, first] of html.matchAll(/<td style="([^"]*)">(<\w+)/g)) {
      const line = first !== "<img" && first !== "<table"
      assert.equal(style.includes("font-size:"), line, `${layout}: ${style}`)
    }
  }
})

void test("only the first role stands out", () => {
  const several = pick(values(), "vicepresidente", "lead-it", "admin")
  const bold = (html) =>
    [...html.matchAll(/<span style="[^"]*font-weight:bold[^"]*">([^<]*)</g)].map((found) => found[1])
  for (const layout of LAYOUTS) {
    assert.deepEqual(bold(signatureHtml(signatureContent(several), layout)), ["Maria Rossi", "Vicepresidente"])
    const headline = signatureHtml(signatureContent({ ...several, headline: true }), layout)
    assert.deepEqual(bold(headline), ["Vicepresidente", "Maria Rossi"], `${layout}: the one above the name`)
  }
})

void test("the fullest signature fits Gmail's 10,000 characters", () => {
  const full = {
    ...pick(values(), "vicepresidente", "lead-events", "member-design"),
    pronouns: "lei/sua",
    phone: "+39 333 123 4567",
    linkedin: "maria-rossi",
    telegram: "@maria_rossi",
    personalLink: "github.com/mariarossi",
  }
  for (const headline of [false, true])
    for (const layout of LAYOUTS)
      assert.ok(signatureHtml(signatureContent({ ...full, headline }), layout).length < 10_000, layout)
})
