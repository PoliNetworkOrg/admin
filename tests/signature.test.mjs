import assert from "node:assert/strict"
import test from "node:test"

import {
  applyTemplate,
  contrastOnWhite,
  initialValues,
  LAYOUTS,
  linkedinUrl,
  logoDimensions,
  nameColor,
  POLINETWORK_BLUE,
  POLINETWORK_LOGO,
  signatureContent,
  signatureHtml,
  signatureText,
  STAGES,
  stageOf,
  telegramHandle,
  TEMPLATE_IDS,
  validate,
  webUrl,
} from "../src/features/signature/signature.ts"

const user = { name: "Maria Rossi", email: "maria.rossi@polinetwork.org" }

function values(template = "team", extra = {}) {
  return { ...applyTemplate(initialValues(user), template), ...extra }
}

void test("a first signature starts from the Team template with the account's name and email", () => {
  const start = initialValues(user)
  assert.equal(start.template, "team")
  assert.equal(start.name, "Maria Rossi")
  assert.equal(start.email, "maria.rossi@polinetwork.org")
  assert.equal(start.logo, "polinetwork")
  assert.equal(start.organization, "PoliNetwork APS")
  assert.deepEqual(validate(start), {})
  assert.equal(initialValues({ name: "", email: "not an email" }).email, "")
})

void test("every template is a valid starting point, and switching keeps the person's own details", () => {
  const mine = values("team", {
    pronouns: "lei/sua",
    phone: "+39 333 123 4567",
    linkedin: "maria-rossi",
    personalLink: "mariarossi.dev",
    logoUrl: "https://example.org/logo.png",
  })
  for (const template of TEMPLATE_IDS) {
    const next = applyTemplate(mine, template)
    assert.equal(next.template, template)
    for (const field of ["name", "pronouns", "email", "phone", "linkedin", "personalLink", "logoUrl"]) {
      assert.equal(next[field], mine[field], `${template} keeps ${field}`)
    }
    assert.deepEqual(validate(next), {}, `${template} is valid as it starts`)
  }
  const carica = applyTemplate(mine, "carica")
  assert.equal(carica.headline, true)
  assert.equal(carica.roles[0].title, "Presidente")
  const personal = applyTemplate(mine, "personal")
  assert.equal(personal.logo, "custom")
  assert.equal(personal.organization, "")
  assert.equal(personal.website, "")
})

void test("a template's roles are copied, so editing them doesn't change the template", () => {
  const first = values("admin")
  first.roles[0].title = "Capo Admin"
  assert.equal(values("admin").roles[0].title, "Admin")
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
      logoUrl: "http://example.org/logo.png",
      color: "blue",
      roles: [{ title: "x".repeat(61), detail: "" }],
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
    "role-0-title",
    "telegram",
    "website",
  ])
  assert.match(validate(values("personal", { logoUrl: "https://example.org/logo.svg" })).logoUrl, /SVG/)
  assert.match(validate(values("personal", { logoUrl: "" })).logoUrl, /No logo/)
  assert.deepEqual(validate(values("personal", { logo: "none", roles: [{ title: "", detail: "" }] })), {})
})

void test("every field belongs to a stage of the guided path, in the order the path asks for them", () => {
  const fields = Object.keys(
    validate(
      values("personal", {
        name: "",
        email: "x",
        phone: "1",
        linkedin: "https://example.org",
        telegram: "@a",
        personalLink: "x",
        website: "x",
        logoUrl: "",
        color: "x",
        roles: [{ title: "x".repeat(61), detail: "" }],
      })
    )
  )
  assert.equal(stageOf("name"), "you")
  assert.equal(stageOf("role-0-title"), "you")
  assert.equal(stageOf("organization"), "you")
  assert.equal(stageOf("telegram"), "contacts")
  assert.equal(stageOf("logoUrl"), "style")
  const order = fields.map((field) => STAGES.indexOf(stageOf(field)))
  assert.ok(order.every((stage) => stage >= 0 && stage < STAGES.indexOf("install")))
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

void test("the content lists the filled-in lines and contacts in order", () => {
  const content = signatureContent(
    values("team", {
      pronouns: "lei/sua",
      roles: [
        { title: "Team Lead", detail: "IT" },
        { title: "", detail: "" },
        { title: "Admin", detail: "" },
      ],
      phone: "+39 333 123 4567",
      linkedin: "maria-rossi",
      telegram: "@maria_rossi",
      personalLink: "https://www.mariarossi.dev/",
    })
  )
  assert.equal(content.eyebrow, null)
  assert.deepEqual(content.roles, ["Team Lead · IT", "Admin"])
  assert.deepEqual(
    content.contacts.map((contact) => contact.label),
    ["maria.rossi@polinetwork.org", "+39 333 123 4567", "LinkedIn", "@maria_rossi", "mariarossi.dev", "polinetwork.org"]
  )
  assert.equal(content.contacts[1].href, "tel:+393331234567")
  assert.equal(content.logo, POLINETWORK_LOGO)
})

void test("the Carica template puts the office above the name", () => {
  const content = signatureContent(
    values("carica", {
      roles: [
        { title: "Segretaria", detail: "" },
        { title: "Socia", detail: "" },
      ],
    })
  )
  assert.equal(content.eyebrow, "Segretaria")
  assert.deepEqual(content.roles, ["Socia"])
  assert.match(signatureText(content), /^Segretaria\nMaria Rossi\nSocia\nPoliNetwork APS\n/)
})

void test("a personal signature uses its own logo and color, and leaves out what's empty", () => {
  const personal = values("personal", {
    logoUrl: "https://cdn.example.org/brand/logo.png",
    color: "#0F766E",
    roles: [{ title: "Freelance designer", detail: "" }],
  })
  const content = signatureContent(personal, 3)
  assert.equal(content.organization, null)
  assert.deepEqual(content.colors, { accent: "#0f766e", name: nameColor("#0f766e") })
  assert.equal(content.logo.url, "https://cdn.example.org/brand/logo.png")
  assert.equal(content.logo.ratio, 3)
  for (const layout of LAYOUTS) {
    const html = signatureHtml(content, layout)
    assert.match(html, /src="https:\/\/cdn\.example\.org\/brand\/logo\.png"/)
    assert.doesNotMatch(html, /PoliNetwork/)
    assert.match(html, /#0f766e/)
  }
  assert.equal(signatureText(content), "Maria Rossi\nFreelance designer\nmaria.rossi@polinetwork.org")
  // An invalid custom logo, or none, leaves the image out rather than a broken one.
  for (const logo of [{ logo: "none" }, { logoUrl: "http://insecure.example.org/logo.png" }]) {
    for (const layout of LAYOUTS)
      assert.doesNotMatch(signatureHtml(signatureContent({ ...personal, ...logo }), layout), /<img/)
  }
})

void test("logos keep their proportions: square at the layout's size, wide ones capped in width", () => {
  assert.deepEqual(logoDimensions({ ratio: 1 }, "side", "medium"), { width: 72, height: 72 })
  assert.deepEqual(logoDimensions({ ratio: 1 }, "side", "small"), { width: 54, height: 54 })
  assert.deepEqual(logoDimensions({ ratio: 1 }, "compact", "large"), { width: 45, height: 45 })
  assert.deepEqual(logoDimensions({ ratio: 2 }, "stacked", "medium"), { width: 96, height: 48 })
  assert.deepEqual(logoDimensions({ ratio: 6 }, "side", "medium"), { width: 180, height: 30 })
})

void test("the name's color is a darker shade of the accent, and light accents are flagged", () => {
  assert.equal(nameColor(POLINETWORK_BLUE), "#092f60")
  assert.ok(contrastOnWhite(POLINETWORK_BLUE) > 4.5)
  assert.ok(contrastOnWhite("#ffeb3b") < 3)
})

void test("the HTML is email-safe in every layout", () => {
  const content = signatureContent(
    values("carica", {
      name: 'Maria "<b>Rossi</b>" & co',
      pronouns: "lei/sua",
      phone: "+39 333 123 4567",
      linkedin: "maria-rossi",
      telegram: "maria_rossi",
      personalLink: "mariarossi.dev/?a=1&b=2",
    })
  )
  for (const layout of LAYOUTS) {
    const html = signatureHtml(content, layout)
    assert.doesNotMatch(html, /<(?:style|script|div|svg|link)\b/i, `${layout}: tables and spans only`)
    assert.doesNotMatch(html, /\bclass=|data:|display:\s*flex|var\(/i, `${layout}: inline styles, no data URIs`)
    assert.doesNotMatch(html, /<b>Rossi/, `${layout}: escapes what people type`)
    assert.match(html, /Maria &quot;&lt;b&gt;Rossi&lt;\/b&gt;&quot; &amp; co/)
    assert.match(html, /href="https:\/\/mariarossi\.dev\/\?a=1&amp;b=2"/)
    assert.match(html, /mso-line-height-rule:exactly/)
    // Every image has its size in attributes, which Outlook needs.
    for (const image of html.match(/<img [^>]+>/g) ?? []) {
      assert.match(image, /width="\d+" height="\d+"/)
      assert.match(image, /src="https:\/\//)
    }
    // Every link is a web, mail or phone link.
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) assert.match(href, /^(?:https:|http:|mailto:|tel:)/)
  }
})
