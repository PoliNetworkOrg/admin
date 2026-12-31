import assert from "node:assert/strict"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"

import ts from "@typescript/typescript6"

import { agentUserAgent } from "../src/features/esign/agent.ts"
import { isValidLabelSegment } from "../src/features/group-labels/label-tree.ts"
import { parseGuideForm } from "../src/features/guides/guides.validation.ts"
import { parseProjectForm, projectSaveErrorMessage } from "../src/features/projects/projects.validation.ts"
import { isSameWhatsappInvite, isValidWhatsappInviteLink } from "../src/features/whatsapp/whatsapp.validation.ts"
import { isCsrfExemptPath, isTrustedRequest } from "../src/server/csrf.ts"
import { agentPermissions, isAgentModeEnabled } from "../src/server/permissions.ts"
import { resolveBackendUrl } from "../src/server/runtime-env.ts"

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = `${directory}/${entry.name}`
      if (entry.isDirectory()) return sourceFiles(path)
      return /\.[cm]?tsx?$/.test(entry.name) ? [path] : []
    })
  )
  return files.flat()
}

function referencesSymbol(node, symbol, checker) {
  let found = false

  function visit(current) {
    if (ts.isIdentifier(current) && checker.getSymbolAtLocation(current) === symbol) {
      found = true
      return
    }
    if (!found) ts.forEachChild(current, visit)
  }

  visit(node)
  return found
}

function handlerLogsError(root, errorParameter, checker) {
  const errorSymbol = checker.getSymbolAtLocation(errorParameter)
  if (!errorSymbol) return false

  let found = false

  function visit(node) {
    if (node !== root && (ts.isFunctionLike(node) || ts.isCatchClause(node))) return
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "console" &&
      node.expression.name.text === "error" &&
      node.arguments.some((argument) => referencesSymbol(argument, errorSymbol, checker))
    ) {
      found = true
      return
    }
    if (!found) ts.forEachChild(node, visit)
  }

  visit(root)
  return found
}

function exportedServerFunctions(source, file) {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const serverFunctions = []

  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue
    const isExported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false

    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue

      const chain = []
      let expression = declaration.initializer
      while (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression)) {
        chain.push({ name: expression.expression.name.text, arguments: expression.arguments })
        expression = expression.expression.expression
      }

      if (
        !ts.isCallExpression(expression) ||
        !ts.isIdentifier(expression.expression) ||
        expression.expression.text !== "createServerFn"
      ) {
        continue
      }

      const method = expression.arguments[0]
      const isPost =
        method &&
        ts.isObjectLiteralExpression(method) &&
        method.properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            ts.isIdentifier(property.name) &&
            property.name.text === "method" &&
            ts.isStringLiteral(property.initializer) &&
            property.initializer.text === "POST"
        )
      const middleware = chain
        .filter((call) => call.name === "middleware")
        .flatMap((call) => {
          const argument = call.arguments[0]
          return argument && ts.isArrayLiteralExpression(argument)
            ? argument.elements.filter(ts.isIdentifier).map((element) => element.text)
            : []
        })

      serverFunctions.push({ name: declaration.name.text, isExported, isPost, middleware })
    }
  }

  return serverFunctions
}

test("agent mode is limited to development", () => {
  assert.equal(isAgentModeEnabled("development", true), true)
  assert.equal(isAgentModeEnabled("test", true), false)
  assert.equal(isAgentModeEnabled("production", true), false)
  assert.equal(isAgentModeEnabled("development", false), false)
})

test("agent mode leaves out what only the Master Admin may do unless it is listed", () => {
  assert.equal(agentPermissions(undefined).includes("associations:override"), false)
  assert.equal(agentPermissions(undefined).includes("associations:review"), true)
  assert.deepEqual(agentPermissions("admin:access, associations:override, unknown"), [
    "admin:access",
    "associations:override",
  ])
  assert.equal(agentPermissions(undefined).includes("switches:manage"), false)
  assert.deepEqual(agentPermissions("switches:manage"), ["switches:manage"])
})

test("only the sign agent's ticket proxy skips the Origin check", async () => {
  assert.equal(isCsrfExemptPath("/api/esign/agent/jobs/abc/prepare"), true)
  assert.equal(isCsrfExemptPath("/api/esign/agentx"), false)
  assert.equal(isCsrfExemptPath("/_serverFn/abc"), false)
  assert.equal(isCsrfExemptPath("/auth/logout"), false)
  assert.equal(isTrustedRequest("POST", null, "https://admin.polinetwork.org"), false)
  const proxy = await readFile(new URL("../src/routes/api/esign/agent/$.ts", import.meta.url), "utf8")
  // The proxy forwards only ticket paths, and nothing from the browser session.
  assert.match(proxy, /const AGENT_PATH = \/\^jobs\\\/\[A-Za-z0-9_-\]\{43\}/)
  assert.doesNotMatch(proxy, /cookie|authorization|readRequestSession|sessionMiddleware/i)
  assert.match(proxy, /agentUserAgent\(request\.headers\.get\("user-agent"\)\)/)
})

void test("the sign agent's proxy forwards only the agent's own User-Agent", () => {
  for (const userAgent of [
    "PoliNetwork-eSign/0.3.1",
    "PoliNetwork-eSign/0.4.0-rc.1+darwin",
    "PoliNetwork-eSign/dev",
    // Released before the rename, and too old to sign: the backend tells them to update before the PIN.
    "PoliNetwork-Sign-Agent/v0.1.1",
  ])
    assert.equal(agentUserAgent(userAgent), userAgent)
  for (const userAgent of [
    null,
    "",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    "PoliNetwork-eSign/",
    "PoliNetwork-eSign/0.4.0 extra",
    "PoliNetwork-eSign/0.4.0\r\nx-forwarded-for: 1.2.3.4",
    `PoliNetwork-eSign/${"1".repeat(33)}`,
    "poliNetwork-esign/0.4.0",
    "PoliNetwork Sign Agent/0.1.1",
    "PoliNetwork-Sign-Agent/",
  ])
    assert.equal(agentUserAgent(userAgent), null, String(userAgent))
})

test("the backend URL only falls back during development or compilation", () => {
  assert.equal(resolveBackendUrl("https://backend.example", "production", "start"), "https://backend.example")
  assert.equal(resolveBackendUrl(undefined, "development", "dev"), "http://localhost:3000")
  assert.equal(resolveBackendUrl(undefined, "production", "build"), "http://build.invalid")
  assert.equal(resolveBackendUrl(undefined, "production", "start"), undefined)
  assert.equal(resolveBackendUrl(undefined, undefined, undefined), undefined)
})

test("group label paths reject URL separators", async () => {
  assert.equal(isValidLabelSegment("machine/learning"), false)
  assert.equal(isValidLabelSegment("machine?learning"), false)
  assert.equal(isValidLabelSegment("machine-learning"), true)
  const validationSource = await readFile(
    new URL("../src/features/group-labels/group-labels.validation.ts", import.meta.url),
    "utf8"
  )
  assert.match(validationSource, /segments\.some\(\(segment\) => !isValidLabelSegment\(segment\)\)/)
})

test("WhatsApp group links require a real HTTPS invite code", () => {
  assert.equal(isValidWhatsappInviteLink("https://chat.whatsapp.com/AbCdEf123456"), true)
  assert.equal(isValidWhatsappInviteLink("https://chat.whatsapp.com/AbCdEf123456?mode=ems_copy_t"), true)
  assert.equal(isValidWhatsappInviteLink("https://chat.whatsapp.com/"), false)
  assert.equal(isValidWhatsappInviteLink("https://chat.whatsapp.com/two/segments"), false)
  assert.equal(isValidWhatsappInviteLink("http://chat.whatsapp.com/AbCdEf123456"), false)
  assert.equal(isValidWhatsappInviteLink("https://example.com/AbCdEf123456"), false)
  assert.equal(isValidWhatsappInviteLink("not a URL"), false)
})

test("a WhatsApp link is the same invite whatever its query or trailing slash", () => {
  const link = "https://chat.whatsapp.com/AbCdEf123456"
  assert.equal(isSameWhatsappInvite(link, `${link}/?mode=ems_copy_t`), true)
  assert.equal(isSameWhatsappInvite(link, "https://chat.whatsapp.com/abcdef123456"), false)
  assert.equal(isSameWhatsappInvite(link, "not a URL"), false)
})

test("dashboard server functions attach their scoped authorization middleware", async () => {
  const adminFunctionFiles = [
    "src/features/association-portal/portal.functions.ts",
    "src/features/association-portal/event.functions.ts",
    "src/features/association-portal/portal-review.functions.ts",
    "src/features/association-portal/promotion.functions.ts",
    "src/features/association-portal/promotion-review.functions.ts",
    "src/features/association-portal/credit.functions.ts",
    "src/features/project-portal/project-portal.functions.ts",
    "src/features/project-portal/project-invitation.functions.ts",
    "src/features/project-portal/project-review.functions.ts",
    "src/features/dashboard/overview.functions.ts",
    "src/features/audit-log/audit-log.functions.ts",
    "src/features/switches/switches.functions.ts",
    "src/features/azure/azure.functions.ts",
    "src/features/azure/groups.functions.ts",
    "src/features/esign/esign.functions.ts",
    "src/features/esign/requests.functions.ts",
    "src/features/esign/drives.functions.ts",
    "src/features/guides/guides.functions.ts",
    "src/features/documents/documents.functions.ts",
    "src/features/acknowledgements/acknowledgements.functions.ts",
    "src/features/freshman/freshman.functions.ts",
    "src/features/projects/projects.functions.ts",
    "src/features/group-labels/group-labels.functions.ts",
    "src/features/group-suggestions/group-suggestions.functions.ts",
    "src/features/group-suggestions/exam-links.functions.ts",
    "src/features/faqs/faqs.functions.ts",
    "src/features/telegram/grants.functions.ts",
    "src/features/telegram/groups.functions.ts",
    "src/features/telegram/moderation/moderation.functions.ts",
    "src/features/telegram/users.functions.ts",
    "src/features/whatsapp/groups.functions.ts",
    "src/features/people/people.functions.ts",
    "src/features/people/people-write.functions.ts",
    "src/features/people/people-appoint.functions.ts",
    "src/features/people/people-teams.functions.ts",
    "src/features/people/people-capo.functions.ts",
    "src/features/people/people-self.functions.ts",
    "src/features/people/people-invites.functions.ts",
    "src/features/people/people-link.functions.ts",
    "src/features/people/people-delete.functions.ts",
    "src/features/people/people-approvals.functions.ts",
    "src/features/people/people-invite-landing.functions.ts",
    "src/features/soci/soci.functions.ts",
    "src/features/soci/soci-write.functions.ts",
    "src/features/soci/soci-self.functions.ts",
    "src/features/regulations/regulations.functions.ts",
    "src/features/regulations/regulations-draft.functions.ts",
    "src/features/regulations/regulations-editor.functions.ts",
    "src/features/regulations/regulations-write.functions.ts",
    "src/features/regulations/regulations-manage.functions.ts",
    "src/features/regulations/regulations-rectify.functions.ts",
    "src/features/search/search.functions.ts",
    "src/features/favorites/favorites.functions.ts",
    "src/features/blog/blog.functions.ts",
    "src/features/blog/publication.functions.ts",
    "src/features/blog/tags.functions.ts",
  ]

  for (const file of adminFunctionFiles) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8")
    const serverFunctions = exportedServerFunctions(source, file)
    assert.ok(serverFunctions.length > 0, `${file} must export server functions`)
    for (const serverFunction of serverFunctions) {
      assert.ok(serverFunction.isExported, `${file}:${serverFunction.name} must be exported`)
      assert.ok(
        serverFunction.middleware.includes("adminMiddleware") ||
          serverFunction.middleware.some((name) =>
            /(?:Read|Write|Manage|Create|Self|Appoint|Link|Delete|Invite|Sign|Assignee|Rectify|Review)Middleware$/.test(
              name
            )
          ),
        `${file}:${serverFunction.name} must authorize access`
      )
    }
  }
})

test("dashboard mutations enforce their exact write scope", async () => {
  // Mutations that join two domains list every middleware they need.
  const combinedScopes = {}
  const entries = [
    [
      "associationSelfMiddleware",
      [
        "src/features/association-portal/portal.functions.ts",
        "src/features/association-portal/event.functions.ts",
        "src/features/association-portal/promotion.functions.ts",
      ],
    ],
    ["associationReviewMiddleware", ["src/features/association-portal/portal-review.functions.ts"]],
    ["associationPromotionReviewMiddleware", ["src/features/association-portal/promotion-review.functions.ts"]],
    ["associationCreditsManageMiddleware", ["src/features/association-portal/credit.functions.ts"]],
    // Progetti: claims and invitations for every signed-in account (owners hold no permission, and `/projects/invite`
    // is outside the dashboard: the token in its sealed cookie is the proof), decisions for the IT Lead.
    [
      "projectSelfMiddleware",
      [
        "src/features/project-portal/project-portal.functions.ts",
        "src/features/project-portal/project-invitation.functions.ts",
      ],
    ],
    ["projectReviewMiddleware", ["src/features/project-portal/project-review.functions.ts"]],
    ["esignSignWriteMiddleware", ["src/features/esign/esign.functions.ts"]],
    ["esignRequestsManageMiddleware", ["src/features/esign/requests.functions.ts"]],
    ["esignDrivesManageMiddleware", ["src/features/esign/drives.functions.ts"]],
    ["grantsWriteMiddleware", ["src/features/telegram/grants.functions.ts"]],
    ["telegramGroupsWriteMiddleware", ["src/features/telegram/groups.functions.ts"]],
    ["telegramModerationManageMiddleware", ["src/features/telegram/moderation/moderation.functions.ts"]],
    ["whatsappGroupsWriteMiddleware", ["src/features/whatsapp/groups.functions.ts"]],
    [
      "labelsWriteMiddleware",
      [
        "src/features/group-labels/group-labels.functions.ts",
        "src/features/group-suggestions/group-suggestions.functions.ts#runSuggestions",
        "src/features/group-suggestions/exam-links.functions.ts",
      ],
    ],
    // Labels and exam links need `groups:labels:write`, hiding each platform's own: the backend checks each row.
    [
      "groupSuggestionsReviewMiddleware",
      [
        "src/features/group-suggestions/group-suggestions.functions.ts#acceptSuggestions",
        "src/features/group-suggestions/group-suggestions.functions.ts#rejectSuggestions",
      ],
    ],
    [
      "webContentWriteMiddleware",
      [
        "src/features/guides/guides.functions.ts",
        "src/features/documents/documents.functions.ts",
        "src/features/acknowledgements/acknowledgements.functions.ts",
        "src/features/projects/projects.functions.ts",
        "src/features/faqs/faqs.functions.ts",
        "src/features/freshman/freshman.functions.ts",
      ],
    ],
    [
      "postsWriteMiddleware",
      [
        "src/features/blog/blog.functions.ts#createPost",
        "src/features/blog/blog.functions.ts#savePostDraft",
        "src/features/blog/blog.functions.ts#uploadPostImage",
        "src/features/blog/publication.functions.ts#requestPostReview",
        "src/features/blog/publication.functions.ts#withdrawPostReview",
        // Anyone's post only with web:posts:manage, one's own only until it is published: the backend checks each.
        "src/features/blog/publication.functions.ts#deletePost",
      ],
    ],
    [
      "postsReviewMiddleware",
      [
        "src/features/blog/publication.functions.ts#sendBackPost",
        "src/features/blog/publication.functions.ts#publishPost",
        "src/features/blog/publication.functions.ts#unpublishPost",
      ],
    ],
    ["postsManageMiddleware", ["src/features/blog/tags.functions.ts"]],
    [
      "postsReadMiddleware",
      [
        // Whoever writes a post sets its address, and whoever publishes after that: the backend checks each post.
        "src/features/blog/blog.functions.ts#setPostSlug",
        // Whoever can open a post can show its draft.
        "src/features/blog/publication.functions.ts#createPostPreviewLink",
        "src/features/blog/publication.functions.ts#revokePostPreviewLinks",
      ],
    ],
    ["reportsManageMiddleware", ["src/features/group-link-reports/reports.functions.ts"]],
    [
      "peopleWriteMiddleware",
      ["src/features/people/people-write.functions.ts", "src/features/people/people-approvals.functions.ts"],
    ],
    ["peopleAppointMiddleware", ["src/features/people/people-appoint.functions.ts"]],
    [
      "peopleTeamWriteMiddleware",
      ["src/features/people/people-teams.functions.ts", "src/features/people/people-invites.functions.ts"],
    ],
    ["peopleLinkMiddleware", ["src/features/people/people-link.functions.ts"]],
    ["peopleDeleteMiddleware", ["src/features/people/people-delete.functions.ts"]],
    ["peopleInviteMiddleware", ["src/features/people/people-invite-landing.functions.ts"]],
    ["sociWriteMiddleware", ["src/features/soci/soci-write.functions.ts"]],
    // A socio's own fee and details, and My area's checklist: `people:self`, no `admin:access`.
    [
      "peopleSelfMiddleware",
      ["src/features/soci/soci-self.functions.ts", "src/features/people/people-self.functions.ts"],
    ],
    // Each account's own favorite pages: no permission beyond the dashboard's.
    ["favoritesSelfMiddleware", ["src/features/favorites/favorites.functions.ts"]],
    // Per-draft access (assignments, deleghe) is backend data: the backend authorizes each of these.
    [
      "regulationsAssigneeMiddleware",
      [
        "src/features/regulations/regulations-draft.functions.ts",
        "src/features/regulations/regulations-editor.functions.ts",
      ],
    ],
    ["regulationsWriteMiddleware", ["src/features/regulations/regulations-write.functions.ts"]],
    ["regulationsManageMiddleware", ["src/features/regulations/regulations-manage.functions.ts"]],
    ["switchesManageMiddleware", ["src/features/switches/switches.functions.ts"]],
    ["regulationsRectifyMiddleware", ["src/features/regulations/regulations-rectify.functions.ts"]],
  ].map(([expectedMiddleware, files]) => ({ expectedMiddleware, files }))

  // "file#name" scopes an entry to one mutation, for files whose mutations need different permissions.
  const scoped = new Map()
  const mutationsOf = async (file) => {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8")
    return exportedServerFunctions(source, file).filter((serverFunction) => serverFunction.isPost)
  }
  for (const { expectedMiddleware, files } of entries) {
    for (const entry of files) {
      const [file, name] = entry.split("#")
      const mutations = (await mutationsOf(file)).filter((mutation) => name === undefined || mutation.name === name)
      assert.ok(mutations.length > 0, `${entry} must export at least one mutation`)
      if (name !== undefined) scoped.set(file, [...(scoped.get(file) ?? []), name])
      for (const mutation of mutations) {
        assert.deepEqual(
          mutation.middleware,
          combinedScopes[`${file}:${mutation.name}`] ?? [expectedMiddleware],
          `${file}:${mutation.name} must use its dedicated middleware`
        )
      }
    }
  }
  for (const [file, names] of scoped) {
    for (const mutation of await mutationsOf(file))
      assert.ok(names.includes(mutation.name), `${file}:${mutation.name} needs a write-scope entry`)
  }
})

test("dashboard mutation controls use their server's write scope", async () => {
  const scopes = {
    "src/features/association-portal/portal-credits-page.tsx": [
      "associations:review",
      "associations:promotions:review",
      // The link to Switches: nothing here changes the switch.
      "audit:read",
      "switches:manage",
    ],
    "src/features/association-portal/portal-promotion-page.tsx": "associations:promotions:review",
    "src/features/azure/members-page.tsx": "soci:read",
    "src/features/dashboard/overview-page.tsx": ["soci:read", "people:read", "associations:review"],
    "src/features/esign/requests-page.tsx": "esign:requests:manage",
    "src/features/esign/request-page.tsx": "esign:requests:manage",
    "src/features/esign/files-page.tsx": "esign:requests:manage",
    "src/features/esign/drives-page.tsx": "esign:drives:manage",
    "src/features/telegram/grants-page.tsx": "tg:grants:manage",
    "src/features/telegram/user-detail/profile.tsx": "tg:grants:manage",
    "src/features/telegram/groups-page.tsx": ["tg:groups:manage", "groups:labels:write"],
    "src/features/telegram/moderation/person-link.tsx": "tg:users:read",
    "src/features/whatsapp/whatsapp-groups-page.tsx": ["wa:groups:manage", "groups:labels:write"],
    "src/features/faqs/faqs-page.tsx": "web:content:write",
    "src/features/blog/blog-page.tsx": ["web:posts:write", "web:posts:publish", "web:posts:manage"],
    "src/features/blog/post-actions.tsx": "web:posts:manage",
    "src/features/group-labels/group-labels-page.tsx": "groups:labels:write",
    "src/features/group-suggestions/course-exams-page.tsx": "groups:labels:write",
    "src/features/group-suggestions/group-suggestions-page.tsx": "groups:labels:write",
    "src/features/groups-by-label/categories-page.tsx": "groups:labels:write",
    "src/features/groups-by-label/category-page.tsx": "groups:labels:write",
    "src/features/groups-by-label/tag-groups-page.tsx": ["groups:labels:write", "tg:groups:manage", "wa:groups:manage"],
    "src/features/groups/group-row-actions.tsx": ["groups:labels:write", "tg:groups:manage", "wa:groups:manage"],
    "src/features/groups-by-label/combined-groups-table.tsx": ["tg:groups:manage", "wa:groups:manage"],
    "src/features/groups-by-label/add-group-to-label-dialog.tsx": "wa:groups:manage",
    "src/features/group-link-reports/reports-page.tsx": ["web:reports:manage", "wa:groups:manage"],
    "src/features/guides/guides-page.tsx": "web:content:write",
    "src/features/documents/documents-page.tsx": "web:content:write",
    "src/features/acknowledgements/acknowledgements-page.tsx": "web:content:write",
    "src/features/acknowledgements/acknowledgement-dialogs.tsx": "people:read",
    "src/features/freshman/freshman-page.tsx": "web:content:write",
    "src/features/projects/projects-page.tsx": "web:content:write",
    "src/features/projects/project-page.tsx": "web:content:write",
    "src/features/people/overview-page.tsx": [
      "people:write",
      "people:link",
      "people:appoint",
      "people:delete",
      "soci:read",
    ],
    "src/features/people/person-page.tsx": [
      "people:write",
      "people:read",
      "people:appoint",
      "people:link",
      "people:delete",
      "soci:read",
    ],
    "src/features/people/person-dialog.tsx": ["people:appoint", "people:read"],
    "src/features/people/admins-page.tsx": ["people:write", "people:appoint", "soci:read"],
    "src/features/people/teams-page.tsx": ["people:read", "people:write", "people:appoint"],
    "src/features/people/linking-page.tsx": ["people:write", "people:link"],
    "src/features/soci/register-page.tsx": "soci:write",
    "src/features/soci/socio-page.tsx": "soci:write",
    "src/features/soci/fees-page.tsx": "soci:write",
    "src/features/regulations/documents-page.tsx": "regulations:manage",
    "src/features/regulations/document-page.tsx": ["regulations:write", "regulations:rectify", "regulations:manage"],
    "src/features/regulations/drafts-page.tsx": "regulations:write",
    "src/features/regulations/deleghe-page.tsx": "regulations:rectify",
    "src/features/audit-log/event-dialog.tsx": ["tg:users:read", "people:read", "soci:read"],
    "src/features/switches/switches-page.tsx": "switches:manage",
    "src/features/project-portal/project-portal-detail.tsx": "projects:review",
    "src/features/project-portal/project-requests-page.tsx": "projects:review",
  }
  const directory = new URL("../src", import.meta.url).pathname
  const checked = new Set()
  for (const file of await sourceFiles(directory)) {
    const relativeFile = file.replace(`${directory}/`, "src/")
    const source = ts.createSourceFile(file, await readFile(file, "utf8"), ts.ScriptTarget.Latest, true)
    function visit(node) {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "useCan") {
        assert.ok(Object.hasOwn(scopes, relativeFile), `${relativeFile} needs a write-scope entry`)
        const expected = scopes[relativeFile]
        assert.equal(node.arguments.length, expected === undefined ? 0 : 1, relativeFile)
        if (expected !== undefined) {
          assert.ok(ts.isStringLiteral(node.arguments[0]), `${relativeFile} must declare its write scope`)
          assert.ok([expected].flat().includes(node.arguments[0].text), relativeFile)
        }
        checked.add(relativeFile)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  const compare = (a, b) => a.localeCompare(b)
  assert.deepEqual([...checked].sort(compare), Object.keys(scopes).sort(compare))
})

test("session middleware marks identity-dependent responses private", async () => {
  const source = await readFile(new URL("../src/server/auth.middleware.ts", import.meta.url), "utf8")
  assert.match(source, /setResponseHeader\("Cache-Control", "private, no-store"\)/)
  assert.match(source, /setResponseHeader\("Vary", "Cookie"\)/)
  assert.match(source, /if \(!hasPermission\(permissions, permission\)\) throw new Error\("UNAUTHORIZED"\)/)
  assert.doesNotMatch(source, /new Error\("TELEGRAM_NOT_LINKED"\)/)
})

test("event handlers integrate protected server-function redirects with the router", async () => {
  const consumers = {
    "src/features/favorites/favorites-provider.tsx": ["setFavorite"],
    "src/components/telegram/create-grant-dialog.tsx": ["createTelegramGrant", "findTelegramUser"],
    "src/features/telegram/moderation/open-items.tsx": ["actOnModerationItem"],
    "src/features/association-portal/portal-ui.tsx": ["uploadPortalLogo"],
    "src/features/association-portal/portal-index.tsx": ["createPortalAssociation", "changePortalAssociation"],
    "src/features/association-portal/portal-contacts.tsx": ["setPortalSupportContacts"],
    "src/features/association-portal/portal-detail.tsx": ["changePortalAssociation", "reviewPortalAssociation"],
    "src/features/association-portal/portal-calendar.tsx": [
      "createPortalEvent",
      "changePortalEvent",
      "reviewPortalEvent",
      "uploadPortalPoster",
      "createPoliNetworkEvent",
    ],
    "src/features/association-portal/portal-promotion-form.tsx": [
      "createPortalPromotion",
      "changePortalPromotion",
      "uploadPromotionPoster",
    ],
    "src/features/association-portal/portal-promotion-page.tsx": ["changePortalPromotion", "reviewPortalPromotion"],
    "src/features/association-portal/portal-credits-page.tsx": [
      "saveCreditRules",
      "openCreditPeriod",
      "adjustCredits",
      "sanctionCredits",
    ],
    "src/routes/associations/invite.tsx": ["acceptPortalInvitation"],
    "src/routes/projects/invite.tsx": ["acceptProjectInvitation"],
    "src/features/project-portal/project-invites.tsx": ["inviteProjectOwner", "revokeProjectInvite"],
    "src/features/project-portal/project-portal-ui.tsx": ["withdrawProjectRequest"],
    "src/features/project-portal/project-claim-dialog.tsx": ["claimProject"],
    "src/features/project-portal/project-proposal-pages.tsx": [
      "saveProjectCreation",
      "saveProjectChange",
      "submitProjectRequest",
      "uploadProjectLogo",
      "withdrawProjectRequest",
    ],
    "src/features/project-portal/project-portal-detail.tsx": ["submitProjectRequest"],
    "src/features/project-portal/project-owners-card.tsx": ["leaveProject", "addProjectOwner", "removeProjectOwner"],
    "src/features/project-portal/project-contacts.tsx": ["setProjectSupportContacts"],
    "src/features/project-portal/project-request-page.tsx": [
      "approveProjectRequest",
      "rejectProjectRequest",
      "markProjectDuplicate",
    ],
    "src/features/soci/socio-dialogs.tsx": [
      "admitSocio",
      "findSociAccount",
      "admitExistingSocio",
      "registerSocio",
      "updateSocio",
      "setSocioNumber",
    ],
    "src/features/soci/fee-dialogs.tsx": ["confirmFee", "rejectFee", "markFeePaid"],
    "src/features/soci/season-greetings.tsx": ["sendSeasonGreetings"],
    "src/features/switches/switch-dialog.tsx": ["setSwitch"],
    "src/features/soci/my-socio-dialogs.tsx": ["uploadMyReceipt", "completeMyDetails"],
    "src/features/people/person-dialog.tsx": ["createPerson", "updatePerson"],
    "src/features/people/notes-dialog.tsx": ["setPersonNote"],
    "src/features/people/account-action-dialog.tsx": ["sendPersonInvite", "revokePersonInvite"],
    "src/features/people/bulk-action-dialog.tsx": [
      "sendPersonInvites",
      "revokePersonInvites",
      "assignAdmins",
      "addTeamMembers",
    ],
    "src/features/people/add-people-dialog.tsx": ["createPeople", "assignAdmins", "sendPersonInvites"],
    "src/features/people/link-account-dialog.tsx": ["linkPersonAccount", "unlinkPersonAccount"],
    "src/features/people/delete-person-dialog.tsx": ["deletePerson"],
    "src/features/people/merge-records-dialog.tsx": ["mergePersons"],
    "src/features/people/invite-landing-page.tsx": ["acceptPeopleInvite"],
    "src/features/people/setup-checklist.tsx": ["updateMyChecklist"],
    "src/features/account/link-return.ts": ["refreshMyAccess"],
    "src/features/people/role-review.tsx": ["approveRoles", "adoptRoles"],
    "src/features/people/team-dialogs.tsx": ["addTeamMember", "updateTeamFields", "endTeamMembership"],
    "src/features/people/admin-dialogs.tsx": [
      "assignAdmin",
      "endAdminRole",
      "setCapoOfReference",
      "appointCapo",
      "setCapoScope",
      "endCapo",
    ],
    "src/features/esign/new-request-page.tsx": [
      "uploadEsignDocument",
      "importEsignDriveDocument",
      "createEsignRequest",
    ],
    "src/features/esign/request-page.tsx": [
      "declineEsignRequest",
      "cancelEsignRequest",
      "deleteEsignRequest",
      "retryEsignDelivery",
    ],
    "src/features/esign/files-page.tsx": ["deleteEsignFile", "deleteEsignRequest"],
    "src/features/esign/sign-with-cie.tsx": ["startEsignSignature", "cancelEsignSignature"],
    "src/features/esign/drives-page.tsx": ["setEsignDriveAccess"],
    "src/features/esign/drive-browser.tsx": ["createEsignDriveFolder"],
    "src/features/blog/blog-page.tsx": ["createPost"],
    "src/features/blog/post-page.tsx": ["setPostSlug"],
    "src/features/blog/use-autosave.ts": ["savePostDraft"],
    "src/features/blog/use-post-images.ts": ["uploadPostImage"],
    "src/features/blog/post-actions.tsx": [
      "requestPostReview",
      "withdrawPostReview",
      "sendBackPost",
      "publishPost",
      "unpublishPost",
      "deletePost",
      "createPostPreviewLink",
    ],
    "src/features/blog/preview-link-dialog.tsx": ["revokePostPreviewLinks"],
    "src/features/blog/tags-dialog.tsx": ["createPostTag", "updatePostTag", "deletePostTag"],
    "src/features/faqs/faqs-page.tsx": [
      "addFAQ",
      "editFAQ",
      "deleteFAQ",
      "reorderFAQs",
      "deleteFAQCategory",
      "reorderFAQCategories",
    ],
    "src/features/faqs/faq-category-dialog.tsx": ["addFAQCategory", "editFAQCategory"],
    "src/features/group-labels/add-category-dialog.tsx": ["createGroupLabel"],
    "src/features/group-labels/add-tag-dialog.tsx": ["createGroupLabel", "createReleaseLabel"],
    "src/features/group-labels/group-labels-dialog.tsx": ["untagGroup", "linkExam", "unlinkExam"],
    "src/features/group-labels/group-labels-page.tsx": ["editGroupLabel", "deleteGroupLabel"],
    "src/features/group-labels/rename-label-dialog.tsx": ["renameGroupLabel"],
    "src/features/group-suggestions/bulk-decision-dialog.tsx": ["acceptSuggestions", "rejectSuggestions"],
    "src/features/group-suggestions/course-exams-page.tsx": ["unlinkExam"],
    "src/features/group-suggestions/group-suggestions-page.tsx": [
      "acceptSuggestions",
      "rejectSuggestions",
      "runSuggestions",
    ],
    "src/features/group-suggestions/link-groups-dialog.tsx": ["linkExam"],
    "src/features/group-suggestions/use-label-groups-call.ts": ["acceptSuggestions", "tagGroup"],
    "src/features/group-link-reports/reports-page.tsx": ["resolveGroupLinkReport", "dismissGroupLinkReport"],
    "src/features/group-link-reports/resolve-whatsapp-report-dialog.tsx": ["editWhatsappGroup"],
    "src/features/groups/group-row-actions.tsx": ["setGroupVisibility", "setWhatsappGroupVisibility"],
    "src/features/groups-by-label/add-child-label-dialog.tsx": ["createGroupLabel"],
    "src/features/groups-by-label/add-group-to-label-dialog.tsx": [
      "createGroupLabel",
      "createWhatsappGroup",
      "tagGroup",
    ],
    "src/features/groups-by-label/publish-tag-groups-dialog.tsx": [
      "setGroupVisibility",
      "setWhatsappGroupVisibility",
      "untagGroup",
    ],
    "src/features/guides/guide-dialogs.tsx": ["createGuide"],
    "src/features/freshman/freshman-card-dialog.tsx": ["updateFreshmanCard"],
    "src/features/freshman/freshman-faq-dialog.tsx": ["selectFreshmanFaq"],
    "src/features/freshman/freshman-telegram-dialog.tsx": ["updateFreshmanTelegramCard"],
    "src/features/freshman/freshman-page.tsx": ["moveFreshmanCard"],
    "src/features/guides/guides-page.tsx": ["deleteGuide"],
    "src/features/documents/document-dialogs.tsx": [
      "createDocumentCategory",
      "updateDocumentCategory",
      "createDocument",
      "updateDocument",
      "addDocumentVersion",
    ],
    "src/features/documents/documents-page.tsx": [
      "deleteDocumentCategory",
      "reorderDocumentCategories",
      "deleteDocument",
      "reorderDocuments",
      "deleteDocumentVersion",
    ],
    "src/features/acknowledgements/acknowledgement-dialogs.tsx": [
      "createAcknowledgementProject",
      "updateAcknowledgementProject",
      "createAcknowledgementSection",
      "updateAcknowledgementSection",
      "createAcknowledgementCredit",
      "updateAcknowledgementCredit",
    ],
    "src/features/acknowledgements/acknowledgements-page.tsx": [
      "deleteAcknowledgementProject",
      "reorderAcknowledgementProjects",
      "deleteAcknowledgementSection",
      "reorderAcknowledgementSections",
      "deleteAcknowledgementCredit",
      "reorderAcknowledgementCredits",
    ],
    "src/features/projects/projects-page.tsx": ["createProject", "deleteProject", "editProject", "reorderProjects"],
    "src/features/projects/project-page.tsx": ["deleteProjectResource", "reorderProjectResources"],
    "src/features/projects/project-resource-dialog.tsx": ["addProjectResource", "editProjectResource"],
    "src/features/telegram/leave-group-dialog.tsx": ["leaveTelegramGroup"],
    "src/features/telegram/user-detail/grant-dialogs.tsx": ["interruptTelegramGrant"],
    "src/features/whatsapp/delete-group-dialog.tsx": ["deleteWhatsappGroup"],
    "src/features/whatsapp/whatsapp-group-dialog.tsx": ["createWhatsappGroup", "editWhatsappGroup"],
    "src/features/regulations/documents-page.tsx": ["syncRegulationDocuments", "createRegulationDocument"],
    "src/features/regulations/new-document-dialog.tsx": ["createRegulationDocument", "uploadRegulationDocument"],
    "src/features/regulations/upload-version-dialog.tsx": ["uploadRegulationVersion"],
    "src/features/regulations/new-draft-dialog.tsx": ["createDraft", "createRectification"],
    "src/features/regulations/delega-dialog.tsx": ["createDelega"],
    "src/features/regulations/deleghe-page.tsx": ["revokeDelega"],
    "src/features/regulations/editor/use-collab.ts": ["issueCollabTicket"],
    "src/features/regulations/editor/comments-panel.tsx": [
      "createComment",
      "replyComment",
      "resolveComment",
      "reopenComment",
      "deleteComment",
    ],
    "src/features/regulations/editor/history-panel.tsx": ["createSnapshot", "restoreSnapshot"],
    "src/features/regulations/draft-actions.tsx": ["renameDraft", "deleteDraft"],
    "src/features/regulations/members-dialog.tsx": ["setDraftAssignment", "removeDraftAssignment"],
    "src/features/regulations/procedure-page.tsx": [
      "transitionDraft",
      "withdrawApproval",
      "emanateDraft",
      "emanateRectification",
      "retryEmanation",
      "revealDraft",
    ],
    "src/features/regulations/approve-dialog.tsx": ["approveDraft"],
    "src/features/regulations/diff-page.tsx": ["regenerateDiff"],
    "src/features/regulations/merge-page.tsx": ["applyMerge"],
  }

  for (const [file, serverFunctions] of Object.entries(consumers)) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8")
    for (const serverFunction of serverFunctions) {
      assert.match(source, new RegExp(`useServerFn\\(${serverFunction}\\)`), `${file} must wrap ${serverFunction}`)
    }
  }

  const srcDirectory = new URL("../src", import.meta.url).pathname
  const wrapped = new Set(Object.values(consumers).flat())
  for (const file of (await sourceFiles(srcDirectory)).filter((path) => path.endsWith(".functions.ts"))) {
    const source = await readFile(file, "utf8")
    for (const mutation of exportedServerFunctions(source, file).filter((serverFunction) => serverFunction.isPost)) {
      assert.ok(
        wrapped.has(mutation.name),
        `${file.replace(`${srcDirectory}/`, "src/")}:${mutation.name} needs a useServerFn consumer entry`
      )
    }
  }
})

test("the backend adapter cannot cache request headers at module scope", async () => {
  const source = await readFile(new URL("../src/server/backend.server.ts", import.meta.url), "utf8")
  assert.match(source, /createBackendClient\(accessToken: string \| null\)/)
  assert.doesNotMatch(source, /getRequestHeaders|getRequestHeader/)
  assert.doesNotMatch(source, /const\s+\w*backend\w*\s*=\s*createBackendClient/i)
})

test("guide validation accepts only strict dated PDF uploads", () => {
  const valid = new FormData()
  valid.set("version", " 2.0 ")
  valid.set("date", "2026-08-18T00:00:00.000Z")
  valid.set("file", new File([new Uint8Array(8)], "guide.pdf", { type: "application/pdf" }))
  assert.equal(parseGuideForm(valid).version, "2.0")

  const invalidDate = new FormData()
  invalidDate.set("version", "2.0")
  invalidDate.set("date", "1")
  invalidDate.set("file", new File([new Uint8Array(8)], "guide.pdf", { type: "application/pdf" }))
  assert.throws(() => parseGuideForm(invalidDate), /INVALID_DATE/)

  const wrongType = new FormData()
  wrongType.set("version", "2.0")
  wrongType.set("date", "2026-08-18T00:00:00.000Z")
  wrongType.set("file", new File([new Uint8Array(8)], "guide.txt", { type: "text/plain" }))
  assert.throws(() => parseGuideForm(wrongType), /INVALID_FILE_TYPE/)
})

test("project validation accepts safe fields and supported logos", () => {
  function validProjectForm() {
    const data = new FormData()
    data.set("title", " Project Atlas ")
    data.set("descriptionIt", "Descrizione")
    data.set("descriptionEn", "Description")
    data.set("link", "https://example.com/project")
    data.set("category", "general")
    data.set("logoFile", new File([new Uint8Array(8)], "logo.png", { type: "image/png" }))
    return data
  }

  const valid = validProjectForm()
  assert.equal(parseProjectForm(valid).title, "Project Atlas")

  const invalidLink = validProjectForm()
  invalidLink.set("link", "javascript:alert(1)")
  assert.throws(() => parseProjectForm(invalidLink), /INVALID_LINK/)

  const wrongType = validProjectForm()
  wrongType.set("logoFile", new File([new Uint8Array(8)], "logo.gif", { type: "image/gif" }))
  assert.throws(() => parseProjectForm(wrongType), /INVALID_LOGO_TYPE/)

  const oversized = validProjectForm()
  oversized.set("logoFile", new File([new Uint8Array(1024 * 1024 + 1)], "logo.png", { type: "image/png" }))
  assert.throws(() => parseProjectForm(oversized), /LOGO_TOO_LARGE/)
})

test("web content save errors explain actionable validation failures", () => {
  assert.equal(projectSaveErrorMessage(new Error("INVALID_LINK")), "Enter a valid HTTP or HTTPS project URL.")
  assert.equal(projectSaveErrorMessage("INVALID_LINK"), "Enter a valid HTTP or HTTPS project URL.")
  assert.equal(
    projectSaveErrorMessage({ error: { message: "INVALID_LINK" } }),
    "Enter a valid HTTP or HTTPS project URL."
  )
  assert.equal(
    projectSaveErrorMessage(new Error("NOT_INVALID_LINKED")),
    "The project could not be saved. Check your permissions and try again."
  )
  assert.equal(projectSaveErrorMessage(new Error("LOGO_TOO_LARGE")), "The logo must be no larger than 1 MB.")
})

test("project mutations forward FormData to the backend", async () => {
  const projectsSource = await readFile(
    new URL("../src/features/projects/projects.functions.ts", import.meta.url),
    "utf8"
  )

  assert.match(projectsSource, /new FormData\(\)/)
  assert.doesNotMatch(projectsSource, /Buffer\.from/)
  assert.match(projectsSource, /addProject\.mutate\(formData/)
  assert.match(projectsSource, /editProject\.mutate\(formData/)
})

test("every caught runtime error is written to the console", async () => {
  const srcDirectory = new URL("../src", import.meta.url).pathname
  const failures = []
  const files = await sourceFiles(srcDirectory)
  const program = ts.createProgram(files, {
    allowJs: true,
    jsx: ts.JsxEmit.Preserve,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noEmit: true,
    target: ts.ScriptTarget.Latest,
  })
  const checker = program.getTypeChecker()

  for (const file of files) {
    const sourceFile = program.getSourceFile(file)
    assert.ok(sourceFile, `TypeScript must load ${file}`)

    function visit(node) {
      if (ts.isCatchClause(node)) {
        const errorParameter = node.variableDeclaration?.name
        const logsCaughtError =
          errorParameter && ts.isIdentifier(errorParameter)
            ? handlerLogsError(node.block, errorParameter, checker)
            : false

        if (!logsCaughtError) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          failures.push(`${file.replace(`${srcDirectory}/`, "src/")}:${line + 1}`)
        }
      }

      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "catch"
      ) {
        const handler = node.arguments[0]
        const errorParameter =
          handler && (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))
            ? handler.parameters[0]?.name
            : undefined
        const logsCaughtError =
          errorParameter &&
          ts.isIdentifier(errorParameter) &&
          handler &&
          (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))
            ? handlerLogsError(handler.body, errorParameter, checker)
            : false

        if (!logsCaughtError) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          failures.push(`${file.replace(`${srcDirectory}/`, "src/")}:${line + 1}`)
        }
      }
      ts.forEachChild(node, visit)
    }

    visit(sourceFile)
  }

  assert.deepEqual(failures, [], `Caught errors must be logged at: ${failures.join(", ")}`)
})

void test("the Azure directory is read-only, behind its own permission", async () => {
  const source = await readFile(new URL("../src/features/azure/azure.functions.ts", import.meta.url), "utf8")
  const read = exportedServerFunctions(source, "azure.functions.ts").find((fn) => fn.name === "getAzureMembers")
  assert.ok(read)
  assert.equal(read.isPost, false)
  assert.deepEqual(read.middleware, ["azureMembersReadMiddleware"])
  const middleware = await readFile(new URL("../src/server/auth.middleware.ts", import.meta.url), "utf8")
  const readMiddleware = middleware.slice(
    middleware.indexOf("export const azureMembersReadMiddleware"),
    middleware.indexOf("export const azureGroupsReadMiddleware")
  )
  assert.match(readMiddleware, /middleware\(\[adminMiddleware\]\)/)
  assert.match(readMiddleware, /requirePermission\(context.permissions, "azure:members:read"\)/)
  // Admitting and renumbering soci moved to People › Soci: nothing in the dashboard writes to the directory.
  assert.deepEqual(
    exportedServerFunctions(source, "azure.functions.ts").filter((fn) => fn.isPost),
    []
  )
  assert.doesNotMatch(middleware, /azureMembers(Create|Write)Middleware/)
})
