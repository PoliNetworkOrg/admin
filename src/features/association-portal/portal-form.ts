import { z } from "zod"

import type { Command, Detail, Profile, refSchema } from "./portal.contract"

const keptLink = (link: Profile["links"][number]) => !!(link.label.trim() || link.url.trim())

/** Drops link rows the user added but left empty, so they don't fail validation. */
export function cleanProfile(profile: Profile): Profile {
  return { ...profile, links: profile.links.filter(keptLink) }
}

/**
 * The number each link `cleanProfile` keeps has in the form (from 1), for `parseForm`: an error then names the row the
 * user sees, not its position once the empty rows are dropped.
 */
export function linkNumbers(profile: Profile) {
  return profile.links.flatMap((link, index) => (keptLink(link) ? [index + 1] : []))
}

const associationEmailSchema = z.email().max(320)
const associationEmailPrefix = "Email sul dominio dell’associazione: "

export function validAssociationEmail(value: string) {
  const email = value.trim()
  return !email || associationEmailSchema.safeParse(email).success
}

/** The backend keeps verification evidence in the private explanation for registration and access requests. */
export function withAssociationEmail(explanation: string, value: string) {
  const email = value.trim()
  if (!email) return explanation
  if (!validAssociationEmail(email)) throw new Error("Inserisci un indirizzo email valido.")
  const evidence = `${associationEmailPrefix}${email}\n\n${explanation.trim()}`
  if (evidence.length > 4000) throw new Error("Accorcia la motivazione per includere l’email dell’associazione.")
  return evidence
}

export function readAssociationEmail(explanation: string) {
  if (explanation.startsWith(associationEmailPrefix)) {
    const end = explanation.indexOf("\n\n", associationEmailPrefix.length)
    const email = end === -1 ? "" : explanation.slice(associationEmailPrefix.length, end)
    if (email && validAssociationEmail(email)) return { email, explanation: explanation.slice(end + 2) }
  }
  return { email: "", explanation }
}

/** A name as typed to confirm it: Unicode-normalized, typographic quotes as ASCII, spaces collapsed, any case. */
const typedName = (name: string) =>
  name
    // Before NFKC, which would split an acute accent (´) into a space and a combining mark.
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u02B9\u02BB\u02BC\u02BD\u0060\u00B4]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u00AB\u00BB]/g, '"')
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("it")

/** Whether `typed` names `name`, however the keyboard wrote its apostrophes, spaces and capitals. */
export function sameTypedName(typed: string, name: string) {
  return typedName(typed) === typedName(name)
}

export type ProfileSubmission = {
  save: Extract<Command, { action: "save" }>
  submitId: string
  saved: boolean
  submit?: Extract<Command, { action: "submit" }>
}

/** The saved draft changed before it was sent: retrying would always conflict, so the user must review it first. */
export class StaleProfileSubmission extends Error {
  constructor() {
    super("The association changed. Reload before continuing.")
  }
}

/** Whether a retry may reuse `attempt`: the same unsaved command, or the saved one that only needs sending. */
export function reusableProfileAttempt(attempt: ProfileSubmission | null, save: ProfileSubmission["save"]) {
  if (!attempt) return null
  if (attempt.saved) return attempt
  const { commandId: _, ...previous } = attempt.save
  const { commandId: __, ...next } = save
  return JSON.stringify(previous) === JSON.stringify(next) ? attempt : null
}

/**
 * Retain both commands across retries. A newly created proposal has no request ID until the save succeeds. A retried
 * submit first checks that the draft is still the one saved: the backend replays a submit that already landed, but
 * one at an out-of-date revision would conflict on every retry.
 */
export async function submitProfile(
  attempt: ProfileSubmission,
  change: (command: Command) => Promise<z.output<typeof refSchema>>,
  load: (id: string) => Promise<Detail>
) {
  if (!attempt.saved) {
    await change(attempt.save)
    attempt.saved = true
  }
  if (!attempt.submit) {
    const { id, requestId, revision } = attempt.save
    const savedRevision = revision + 1
    let savedRequestId = requestId
    if (!savedRequestId) {
      const current = await load(id)
      if (current.revision !== savedRevision) throw new StaleProfileSubmission()
      savedRequestId =
        current.requests.find((request) => request.kind === "content" && request.status === "draft")?.id ?? null
    }
    if (!savedRequestId) throw new Error("Request not found")
    attempt.submit = {
      action: "submit",
      id,
      revision: savedRevision,
      requestId: savedRequestId,
      commandId: attempt.submitId,
    }
  } else {
    const { id, requestId, revision } = attempt.submit
    const current = await load(id)
    const draft = current.requests.find((request) => request.id === requestId)
    if (draft && ["draft", "changes"].includes(draft.status) && current.revision !== revision)
      throw new StaleProfileSubmission()
  }
  await change(attempt.submit)
}

const fieldLabel = new Map([
  ["name", "Nome ufficiale"],
  ["descriptionIt", "Descrizione italiana"],
  ["descriptionEn", "Descrizione inglese"],
  ["email", "Email"],
  ["logo", "URL del logo"],
  ["label", "Etichetta"],
  ["url", "Indirizzo"],
  ["platform", "Piattaforma"],
  ["explanation", "Motivazione"],
  ["reason", "Motivazione"],
  ["note", "Note"],
  ["token", "Invito"],
  ["title", "Titolo"],
  ["startsAt", "Inizio"],
  ["endsAt", "Fine"],
  ["venue", "Luogo"],
  ["link", "Link"],
  ["poster", "Locandina"],
  ["coOrganizerIds", "Co-organizzatori"],
  ["text", "Testo"],
  ["targets", "Destinatari"],
  ["description", "Descrizione del destinatario"],
  ["desiredAt", "Data desiderata"],
  ["deadlineAt", "Scadenza"],
  ["noteForReviewers", "Note per PoliNetwork"],
])

/**
 * Parses user input and throws an Italian message naming the field, never the raw Zod issue list. `links` numbers the
 * profile's links as the form shows them (`linkNumbers`), when empty rows were dropped.
 */
export function parseForm<T extends z.ZodType>(schema: T, value: z.input<T>, links?: number[]): z.output<T> {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  const path = issue?.path ?? []
  const linkAt = path.indexOf("links")
  const linkIndex = linkAt >= 0 ? Number(path[linkAt + 1]) : Number.NaN
  const linkNumber = links?.[linkIndex] ?? linkIndex + 1
  const key = String(path.at(-1) ?? "")
  // The lists of courses and campuses: too many, or one listed twice.
  if (key === "courses" || key === "campuses") {
    const what = key === "courses" ? "corsi di studio" : "sedi"
    throw new Error(
      issue?.code === "too_big"
        ? `Scegli al massimo ${String(issue.maximum)} ${what}.`
        : `Indica ogni voce di ${what} una volta sola.`
    )
  }
  const label = fieldLabel.get(key)
  const where = Number.isInteger(linkIndex)
    ? `Collegamento ${linkNumber}${label ? ` · ${label}` : ""}`
    : (label ?? "Dati inseriti")
  const problem =
    issue?.code === "too_big"
      ? "è troppo lungo"
      : issue?.code === "too_small"
        ? "è obbligatorio"
        : key === "email"
          ? "non è un indirizzo email valido"
          : key === "url" || key === "logo" || key === "link" || key === "poster"
            ? "deve essere un indirizzo HTTP o HTTPS valido"
            : "non è valido"
  throw new Error(`${where} ${problem}.`)
}
