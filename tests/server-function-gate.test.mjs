import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import test from "node:test"

import { isRedirect } from "@tanstack/react-router"
import ts from "@typescript/typescript6"

import { gateServerFunctionPost } from "../src/server/server-function-gate.ts"

const root = new URL("../", import.meta.url)
const LIMIT = { bytes: 6, message: "Troppo grande" }

/** A POST whose body, sent in chunks without a `Content-Length`, counts how often it is pulled. */
function countedRequest(...chunks) {
  const pulls = { count: 0 }
  let next = 0
  const body = new ReadableStream(
    {
      pull(controller) {
        pulls.count++
        if (next < chunks.length) controller.enqueue(new TextEncoder().encode(chunks[next++]))
        else controller.close()
      },
    },
    // Pulled only when something reads it.
    { highWaterMark: 0 }
  )
  const request = new Request("https://admin.example.org/_serverFn/abc", { method: "POST", body, duplex: "half" })
  return { request, pulls }
}

const signedIn = async () => ({
  user: { sub: "user", name: "User", email: "user@example.org" },
  accessToken: "token",
  key: "key",
})

void test("a server function call without a session is sent to sign-in before its body is read", async () => {
  const { request, pulls } = countedRequest("abc", "defghijk")
  const response = await gateServerFunctionPost(request, async () => null, LIMIT)
  assert.ok(isRedirect(response))
  assert.equal(response.options.href, "/auth/login")
  assert.equal(request.bodyUsed, false)
  assert.equal(pulls.count, 0)
})

void test("a server function call answers 503 when the session cannot be read", async () => {
  const { request, pulls } = countedRequest("abc")
  const errors = []
  const log = console.error
  console.error = (error) => errors.push(error)
  try {
    const response = await gateServerFunctionPost(
      request,
      async () => {
        throw new Error("Redis is down")
      },
      LIMIT
    )
    assert.equal(response.status, 503)
    assert.equal(response.headers.get("cache-control"), "private, no-store")
  } finally {
    console.error = log
  }
  assert.equal(errors.length, 1)
  assert.equal(pulls.count, 0)
})

void test("a call the account may not make is refused before its body is read", async () => {
  const { request, pulls } = countedRequest("abc", "defghijk")
  const asked = []
  const allowed = async (session) => {
    asked.push(session.key)
    return false
  }
  const response = await gateServerFunctionPost(request, signedIn, { ...LIMIT, allowed })
  assert.equal(response.status, 403)
  assert.deepEqual(asked, ["key"])
  assert.equal(pulls.count, 0)

  const sent = countedRequest("abc")
  assert.equal(await gateServerFunctionPost(sent.request, signedIn, { ...LIMIT, allowed: async () => true }), undefined)
})

void test("a signed-in call over its limit is refused by the bytes it sends, without a Content-Length", async () => {
  const { request } = countedRequest("abc", "defg")
  assert.equal(request.headers.get("content-length"), null)
  const response = await gateServerFunctionPost(request, signedIn, LIMIT)
  assert.equal(response.status, 413)
  assert.equal(await response.text(), "Troppo grande")
  assert.match(response.headers.get("content-type"), /^text\/plain/)
})

void test("a signed-in call over its declared Content-Length limit is refused", async () => {
  const request = new Request("https://admin.example.org/_serverFn/abc", {
    method: "POST",
    body: "abcdefg",
    headers: { "content-length": "7" },
  })
  const response = await gateServerFunctionPost(request, signedIn, LIMIT)
  assert.equal(response.status, 413)
})

void test("a signed-in call within its limit goes on with its body intact", async () => {
  const { request } = countedRequest("abc", "def")
  assert.equal(await gateServerFunctionPost(request, signedIn, LIMIT), undefined)
  assert.equal(await request.text(), "abcdef")
})

void test("start.ts gates every POST server function call before the framework reads it", async () => {
  const source = await readFile(new URL("src/start.ts", root), "utf8")
  const branch = source.match(
    /if \(request\.method === "POST" && pathname\.startsWith\(process\.env\.TSS_SERVER_FN_BASE \|\| "\/_serverFn\/"\)\) \{([\s\S]*?)\n {2}\}/
  )
  assert.ok(branch, "start.ts keeps one branch for POST server function calls")
  assert.match(
    branch[1],
    /return \(await gateServerFunctionPost\(request, readRequestSession, serverFunctionBodyLimit\(pathname\)\)\) \?\? next\(\)/
  )
  assert.doesNotMatch(source, /upload\w+\.url/, "size limits for server functions live in the limits table")
})

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = `${directory}/${entry.name}`
      return entry.isDirectory() ? sourceFiles(path) : [path]
    })
  )
  return files.flat()
}

const parsed = new Map()
async function parse(file) {
  if (!parsed.has(file)) {
    const source = await readFile(new URL(file, root), "utf8")
    parsed.set(file, ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true))
  }
  return parsed.get(file)
}

/** `./x`, `../x` or `@/x` imported from `from`, as a path from the repository root. */
function resolveModule(specifier, from) {
  let base
  if (specifier.startsWith("@/")) base = `src/${specifier.slice(2)}`
  else if (specifier.startsWith(".")) base = new URL(specifier, new URL(from, "file:///")).pathname.slice(1)
  else return null
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`]) {
    if (/\.tsx?$/.test(candidate) && existsSync(new URL(candidate, root))) return candidate
  }
  return null
}

/** Where `name` is declared, following one import: `{ file, node }`. */
async function declarationOf(name, file) {
  const sourceFile = await parse(file)
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return { file, node: statement }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return { file, node: declaration }
      }
    }
    if (ts.isImportDeclaration(statement) && statement.importClause?.namedBindings) {
      const bindings = statement.importClause.namedBindings
      if (!ts.isNamedImports(bindings)) continue
      const element = bindings.elements.find((binding) => binding.name.text === name)
      if (!element) continue
      const target = resolveModule(statement.moduleSpecifier.text, file)
      return target ? declarationOf((element.propertyName ?? element.name).text, target) : null
    }
  }
  return null
}

/** The name `const x = name.a(...).b(...)` starts from, or null. */
function schemaBase(node) {
  let expression = node.initializer
  while (expression && (ts.isCallExpression(expression) || ts.isPropertyAccessExpression(expression)))
    expression = expression.expression
  return expression && ts.isIdentifier(expression) && expression !== node.initializer ? expression.text : null
}

/** Each POST server function whose validator takes `FormData`, as `file#name`. */
async function formDataServerFunctions() {
  const files = (await sourceFiles(new URL("src", root).pathname))
    .map((path) => path.slice(new URL(root).pathname.length))
    .filter((path) => path.endsWith(".functions.ts"))
  const found = []
  for (const file of files) {
    const sourceFile = await parse(file)
    for (const statement of sourceFile.statements) {
      if (!ts.isVariableStatement(statement)) continue
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue
        let validator = null
        let expression = declaration.initializer
        while (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression)) {
          if (["validator", "inputValidator"].includes(expression.expression.name.text))
            validator = expression.arguments[0]
          expression = expression.expression.expression
        }
        if (!ts.isCallExpression(expression) || expression.expression.getText() !== "createServerFn") continue
        if (!/method:\s*"POST"/.test(expression.arguments[0]?.getText() ?? "") || !validator) continue
        let text = validator.getText()
        if (ts.isIdentifier(validator)) {
          let declared = await declarationOf(validator.text, file)
          assert.ok(declared, `${file}: cannot find the validator ${validator.text}`)
          text = declared.node.getText()
          // A schema derived from another one of ours (`posterFormSchema.refine(...)`): read that one too.
          for (let base; declared && (base = schemaBase(declared.node));) {
            declared = await declarationOf(base, declared.file)
            if (declared) text += declared.node.getText()
          }
        }
        if (/\bFormData\b/.test(text)) found.push(`${file}#${declaration.name.text}`)
      }
    }
  }
  return found.sort()
}

/** The server functions `BODY_LIMITS` names, as `file#name`. */
async function limitedServerFunctions() {
  const file = "src/server/server-function-limits.server.ts"
  const limits = await declarationOf("BODY_LIMITS", file)
  assert.ok(limits && ts.isArrayLiteralExpression(limits.node.initializer), "BODY_LIMITS is an array of entries")
  const names = []
  for (const entry of limits.node.initializer.elements) {
    assert.ok(ts.isArrayLiteralExpression(entry) && ts.isIdentifier(entry.elements[0]), entry.getText())
    const declared = await declarationOf(entry.elements[0].text, file)
    assert.ok(declared, `cannot find ${entry.elements[0].text}`)
    names.push(`${declared.file}#${entry.elements[0].text}`)
  }
  return names.sort()
}

/** Functions whose JSON can pass the default limit. */
const LARGE_JSON = ["src/features/regulations/regulations-write.functions.ts#applyMerge"]

void test("every POST server function taking FormData or large JSON has its own body limit, and only those", async () => {
  const formData = await formDataServerFunctions()
  assert.ok(formData.includes("src/features/esign/requests.functions.ts#uploadEsignDocument"), formData.join("\n"))
  assert.ok(formData.includes("src/features/association-portal/portal.functions.ts#uploadPortalLogo"))
  assert.deepEqual(
    await limitedServerFunctions(),
    [...formData, ...LARGE_JSON].sort(),
    "Add each POST server function that takes FormData to BODY_LIMITS in src/server/server-function-limits.server.ts, " +
      "with the most its form may send; any other gets the 1 MiB default"
  )
})
