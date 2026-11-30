import assert from "node:assert/strict"
import test from "node:test"

import {
  availableTemplates,
  checkLinkedin,
  checkPhone,
  checkPronouns,
  LAYOUTS,
  linkedinUrl,
  signatureContent,
  signatureHtml,
  signatureRoles,
  signatureText,
  templateDefaults,
} from "../src/features/signature/signature.ts"

const LOGO = "https://example.org/logo.png"

const source = {
  name: "Maria Bianchi",
  email: "maria.bianchi@polinetwork.org",
  assignments: [
    { kind: "team", team: "hr", teamRole: "member", capoScope: null },
    { kind: "team", team: "it", teamRole: "lead", capoScope: null },
    { kind: "admin", team: null, teamRole: null, capoScope: null },
    { kind: "capo", team: null, teamRole: null, capoScope: "Ingegneria Informatica" },
  ],
  roles: ["direttivo", "segretario", "socio", "student"],
}

function options(template, extra = {}) {
  const roles = signatureRoles(source)
  return {
    ...templateDefaults(template, roles),
    language: "it",
    pronouns: "",
    phone: "",
    linkedin: "",
    ...extra,
  }
}

void test("roles come most senior first, from Auth and the People record", () => {
  const roles = signatureRoles(source)
  assert.deepEqual(
    roles.map((role) => role.id),
    ["office:segretario", "direttivo", "capo:Ingegneria Informatica", "admin", "team:it", "team:hr", "socio"]
  )
  assert.deepEqual(availableTemplates(roles), ["cariche", "direttivo", "admin", "team", "socio"])
})

void test("without Auth roles only the People record's templates are offered", () => {
  const roles = signatureRoles({ ...source, roles: null })
  assert.deepEqual(availableTemplates(roles), ["admin", "team"])
  assert.deepEqual(availableTemplates(signatureRoles({ assignments: [], roles: [] })), [])
})

void test("a board office heads the signature; the other roles follow the name", () => {
  const roles = signatureRoles(source)
  const content = signatureContent(source, roles, options("cariche", { roleIds: ["office:segretario", "team:it"] }))
  assert.equal(content.eyebrow, "Segretario")
  assert.deepEqual(content.roles, ["Team Lead · IT"])
  const english = signatureContent(source, roles, options("team", { language: "en" }))
  assert.equal(english.eyebrow, null)
  assert.deepEqual(english.roles, ["Team Lead · IT", "Team member · HR"])
})

void test("optional details are checked and normalized", () => {
  assert.equal(checkPhone(""), null)
  assert.equal(checkPhone("+39 333 123 4567"), null)
  assert.notEqual(checkPhone("call me"), null)
  assert.notEqual(checkPhone("+39 12"), null)
  assert.equal(checkPronouns("lei/sua"), null)
  assert.notEqual(checkPronouns("<b>x</b>"), null)
  assert.equal(
    linkedinUrl("https://it.linkedin.com/in/maria-bianchi/?trk=x"),
    "https://www.linkedin.com/in/maria-bianchi"
  )
  assert.equal(linkedinUrl("@maria-bianchi"), "https://www.linkedin.com/in/maria-bianchi")
  assert.equal(linkedinUrl("https://example.org/in/maria"), null)
  assert.notEqual(checkLinkedin("javascript:alert(1)"), null)
})

void test("contacts link the email, phone, LinkedIn and website", () => {
  const roles = signatureRoles(source)
  const content = signatureContent(
    source,
    roles,
    options("team", { phone: "+39 333 123 4567", linkedin: "maria-bianchi", pronouns: "lei/sua" })
  )
  assert.deepEqual(
    content.contacts.map((contact) => contact.href),
    [
      "mailto:maria.bianchi@polinetwork.org",
      "tel:+393331234567",
      "https://www.linkedin.com/in/maria-bianchi",
      "https://polinetwork.org",
    ]
  )
  assert.equal(
    signatureText(content),
    [
      "Maria Bianchi (lei/sua)",
      "Team Lead · IT",
      "Membro del team · HR",
      "PoliNetwork APS",
      "maria.bianchi@polinetwork.org · +39 333 123 4567 · linkedin.com/in/maria-bianchi · polinetwork.org",
    ].join("\n")
  )
})

void test("every layout is markup mail clients render: tables, inline styles, a sized HTTPS logo", () => {
  const roles = signatureRoles(source)
  const content = signatureContent(source, roles, options("cariche", { phone: "+39 333 123 4567" }))
  for (const layout of LAYOUTS) {
    const html = signatureHtml(content, layout, { logoUrl: LOGO })
    assert.match(html, /^<table cellpadding="0" cellspacing="0" border="0" role="presentation"/, layout)
    assert.doesNotMatch(html, /<(?:style|script|div|svg|link)\b|class=|display:\s*flex|data:/i, layout)
    assert.match(html, /<img src="https:\/\/example\.org\/logo\.png" width="(\d+)" height="\1" alt="PoliNetwork"/)
    // Every text element carries its own font, size and exact line height.
    for (const span of html.match(/<(?:span|a) [^>]*>/g) ?? []) {
      assert.match(
        span,
        /font-family:Arial, Helvetica, sans-serif;font-size:\d+px;line-height:\d+px;mso-line-height-rule:exactly/
      )
    }
  }
})

void test("what the person typed is escaped in the markup", () => {
  const roles = signatureRoles(source)
  const content = signatureContent(
    { ...source, name: `Maria "<img src=x onerror=alert(1)>" Bianchi` },
    roles,
    options("socio")
  )
  const html = signatureHtml(content, "side", { logoUrl: LOGO })
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /Maria &quot;&lt;img src=x onerror=alert\(1\)&gt;&quot; Bianchi/)
})
