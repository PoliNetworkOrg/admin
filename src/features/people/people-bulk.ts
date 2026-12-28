import { BULK_MAX, createPersonInputSchema } from "./people.validation"
import { CAMPUSES, CAMPUS_IDS, type CampusId, type Course, type Invite, type PersonRow } from "./types"

/**
 * People's bulk work (#190): what each selection action applies to, how long the invite emails take, and Add people's
 * paste and CSV parsing. Pure functions, so `tests/people-bulk.test.mjs` covers them.
 */

/** The actions of People's selection bar. */
export const BULK_ACTIONS = ["invite", "resend", "revoke", "admin", "team"] as const
export type BulkAction = (typeof BULK_ACTIONS)[number]

/** The invite of each record not linked yet, open or expired, by person ID (`linking.invites`). */
export type InvitesById = ReadonlyMap<string, Pick<Invite, "status" | "mail">>

/**
 * Whether a selection action applies to a record, for the counts on its button. The backend's dry run has the last
 * word: a record without a contact email still counts for Send invites, and the dry run says why it is skipped.
 */
export function appliesTo(action: BulkAction, person: PersonRow, invites: InvitesById): boolean {
  const invite = invites.get(person.id)
  const expired = person.account.status === "none" && invite?.status === "expired"
  switch (action) {
    case "invite":
      return person.account.status === "none" && !expired
    case "resend":
      return expired || (person.account.status === "invite" && person.account.mail.status === "failed")
    case "revoke":
      return person.account.status === "invite" || expired
    case "admin":
      return !person.assignments.some((a) => a.kind === "admin" && a.endedOn === null)
    case "team":
      return true
  }
}

/** The records of `people` each action applies to. */
export function bulkTargets(people: readonly PersonRow[], invites: InvitesById) {
  const targets: Record<BulkAction, PersonRow[]> = { invite: [], resend: [], revoke: [], admin: [], team: [] }
  for (const person of people)
    for (const action of BULK_ACTIONS) if (appliesTo(action, person, invites)) targets[action].push(person)
  return targets
}

export function countRows(rows: readonly { status: string }[]) {
  return {
    done: rows.filter((row) => row.status === "done").length,
    skipped: rows.filter((row) => row.status === "skipped").length,
    failed: rows.filter((row) => row.status === "failed").length,
  }
}

/** "about 6 minutes" for the outbox's estimate (`estimatedSeconds`), an upper bound. */
export function sendingTimeText(seconds: number) {
  if (seconds <= 60) return "within a minute"
  const minutes = Math.ceil(seconds / 60)
  return `about ${minutes} minutes`
}

// Add people

/** What a column of pasted rows holds. */
export const IMPORT_FIELDS = ["firstName", "lastName", "contactEmail", "phone", "course", "campus"] as const
export type ImportField = (typeof IMPORT_FIELDS)[number]
export type ColumnMapping = (ImportField | null)[]

export const IMPORT_FIELD_LABEL = {
  firstName: "First name",
  lastName: "Last name",
  contactEmail: "Contact email",
  phone: "Phone",
  course: "Course",
  campus: "Campus",
} satisfies Record<ImportField, string>

/** At most this many rows in one Add people: one `createMany` call. */
export const IMPORT_MAX = BULK_MAX

/** Lower case, without accents, punctuation or repeated spaces: for matching headers, courses and campuses. */
export function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@.+]+/g, " ")
    .trim()
}

/** Header names HR's spreadsheets use, in English and Italian. */
const HEADERS = {
  firstName: ["first name", "firstname", "given name", "nome"],
  lastName: ["last name", "lastname", "surname", "family name", "cognome"],
  contactEmail: ["email", "e mail", "contact email", "mail", "indirizzo email", "indirizzo e mail", "email address"],
  phone: ["phone", "phone number", "mobile", "telefono", "cellulare", "numero di telefono", "cell"],
  course: ["course", "degree", "corso", "corso di studi", "corso di laurea"],
  campus: ["campus", "sede"],
} satisfies Record<ImportField, string[]>

function headerField(cell: string): ImportField | null {
  const name = fold(cell)
  return IMPORT_FIELDS.find((field) => HEADERS[field].includes(name)) ?? null
}

/**
 * The delimiter of pasted or CSV text, from its first line that isn't blank: a tab (pasted from a spreadsheet),
 * otherwise `;` or `,`, whichever is more common outside quoted fields.
 */
function delimiterOf(text: string) {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== "") ?? ""
  if (firstLine.includes("\t")) return "\t"
  const unquoted = firstLine.replace(/"(?:[^"]|"")*"/g, "")
  const count = (char: string) => unquoted.split(char).length - 1
  return count(";") > count(",") ? ";" : ","
}

/** Rows of cells from pasted spreadsheet rows or a CSV file, quotes included; blank lines are dropped. */
export function parseTable(text: string): string[][] {
  const delimiter = delimiterOf(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const input = text.replace(/^﻿/, "")
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"' && cell.trim() === "") {
      // A quoted field, also after the space some exports put behind the delimiter.
      cell = ""
      quoted = true
    } else if (char === delimiter) {
      row.push(cell)
      cell = ""
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else cell += char
  }
  row.push(cell)
  rows.push(row)
  return rows.map((cells) => cells.map((value) => value.trim())).filter((cells) => cells.some((value) => value !== ""))
}

/**
 * Whether the first row names the columns, and the mapping it suggests: by header names, otherwise in the usual order
 * (first name, last name, contact email, phone, course, campus).
 */
export function guessColumns(rows: readonly string[][]) {
  const width = Math.max(0, ...rows.map((row) => row.length))
  const fromHeader = Array.from({ length: width }, (_, index) => headerField(rows[0]?.[index] ?? ""))
  const named = fromHeader.filter((field) => field !== null)
  if (named.length >= 2 && new Set(named).size === named.length) return { header: true, mapping: fromHeader }
  // A column of addresses is the contact email wherever it is; the others follow the usual order around it. A first
  // row with a label there ("Indirizzo") names the columns; an empty or mistyped address is still someone's row.
  const isEmail = (value: string | undefined) => /^[^\s@]+@[^\s@]+$/.test(value ?? "")
  const sample = rows.length > 1 ? rows.slice(1, 6) : rows
  const emailColumn = Array.from({ length: width }, (_, index) => index).find((index) =>
    sample.every((row) => isEmail(row[index]))
  )
  const label = emailColumn === undefined ? "" : (rows[0]?.[emailColumn] ?? "")
  const header = rows.length > 1 && label !== "" && !label.includes("@")
  const others = IMPORT_FIELDS.filter((field) => emailColumn === undefined || field !== "contactEmail")
  let next = 0
  const ordered: ColumnMapping = Array.from({ length: width }, (_, index) =>
    index === emailColumn ? "contactEmail" : (others[next++] ?? null)
  )
  return { header, mapping: ordered }
}

/** What is wrong with a mapping: names needed, and each field once. */
export function mappingProblem(mapping: ColumnMapping): string | null {
  const fields = mapping.filter((field) => field !== null)
  const twice = IMPORT_FIELDS.find((field) => fields.filter((other) => other === field).length > 1)
  if (twice) return `Two columns are ${IMPORT_FIELD_LABEL[twice]}: choose one.`
  if (!fields.includes("firstName") || !fields.includes("lastName"))
    return "Choose the columns with the first and last names."
  return null
}

/** A campus as HR writes it: its ID or name ("Leonardo", "Milano Leonardo", "Esterno", "External"). */
export function campusOf(value: string): CampusId | null {
  const name = fold(value).replace(/^milano /, "")
  if (name === "external") return "external"
  return CAMPUS_IDS.find((campus) => campus === name || fold(CAMPUSES[campus]) === name) ?? null
}

/**
 * A course as HR writes it: Polimi's course code, or its name. An active course only; when the same name is offered
 * under both regulations, the current one (96/23).
 */
export function courseOf(value: string, courses: readonly Course[]): { code: number } | { problem: string } {
  const active = courses.filter((course) => course.active)
  if (/^\d+$/.test(value)) {
    const course = active.find((candidate) => candidate.code === Number(value))
    return course ? { code: course.code } : { problem: `No active course has code ${value}.` }
  }
  const matches = active.filter((course) => fold(course.name) === fold(value))
  const current = matches.filter((course) => course.regulation !== "270")
  const [course, ...others] = current.length ? current : matches
  if (!course) return { problem: `No active course is called “${value}”: use its exact name or its code.` }
  if (others.length) return { problem: `Several courses are called “${value}”: use the course code instead.` }
  return { code: course.code }
}

/** One pasted row, ready for `createMany`, or why it can't be sent. `line` is its number in what was pasted. */
export type ImportRow =
  | { line: number; name: string; ok: true; person: ReturnType<typeof createPersonInputSchema.parse> }
  | { line: number; name: string; ok: false; problem: string }

/** The pasted rows as new records, each checked as the dashboard's Add person checks one. */
export function importRows(
  rows: readonly string[][],
  header: boolean,
  mapping: ColumnMapping,
  courses: readonly Course[]
): ImportRow[] {
  return rows.slice(header ? 1 : 0).map((cells, index): ImportRow => {
    const line = index + (header ? 2 : 1)
    const value = (field: ImportField) => {
      const column = mapping.indexOf(field)
      return column === -1 ? "" : (cells[column] ?? "").trim()
    }
    const name = `${value("firstName")} ${value("lastName")}`.trim() || `Row ${line}`
    const course = value("course") ? courseOf(value("course"), courses) : null
    if (course && "problem" in course) return { line, name, ok: false, problem: course.problem }
    const campus = value("campus") ? campusOf(value("campus")) : null
    if (value("campus") && !campus)
      return {
        line,
        name,
        ok: false,
        problem: `Unknown campus “${value("campus")}”: use ${CAMPUS_IDS.map((id) => CAMPUSES[id]).join(", ")}.`,
      }
    const parsed = createPersonInputSchema.safeParse({
      firstName: value("firstName"),
      lastName: value("lastName"),
      contactEmail: value("contactEmail"),
      phone: value("phone"),
      courseCode: course?.code,
      campus: campus ?? undefined,
    })
    if (!parsed.success) {
      const [issue] = parsed.error.issues
      const field = issue?.path[0]
      const known = IMPORT_FIELDS.find((candidate) => candidate === field)
      const label = known ? IMPORT_FIELD_LABEL[known] : null
      const problem =
        field === "firstName" || field === "lastName"
          ? `${label} is missing or too long.`
          : field === "contactEmail"
            ? `“${value("contactEmail")}” isn't an email address.`
            : `${label ?? "A value"}: ${issue?.message ?? "not valid."}`
      return { line, name, ok: false, problem }
    }
    return { line, name, ok: true, person: parsed.data }
  })
}
