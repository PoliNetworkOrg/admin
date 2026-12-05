import type { EsignDocumentMeta, EsignRequestDetail } from "@/lib/api/types"

import type { SignerDraft } from "./places"

/**
 * Leaves out the empty spots whose labels were removed by hand on an earlier document of the same kind, so the next
 * one doesn't ask for them again. A spot someone already fills stays.
 */
export function withoutDroppedSpots(rows: SignerDraft[], dropped: ReadonlySet<string>) {
  return rows.filter((r) => r.person !== null || r.spot === null || !dropped.has(r.spot.key))
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Whether the creator's turn comes first: first in an ordered request, anywhere in an unordered one. */
export function signsFirst(signers: string[], me: string, ordered: boolean) {
  const at = signers.indexOf(me)
  return at === 0 || (at > 0 && !ordered)
}

/**
 * The composer's primary action. A creator whose turn comes first signs in the same click that creates the request
 * ("Sign with CIE" alone, "Sign and send" with others), except where signing can't happen (a phone or tablet).
 */
export function composerPrimary(
  signers: string[],
  me: string,
  ordered: boolean,
  canSignHere: boolean
): "sign" | "signAndSend" | "send" {
  if (!canSignHere || !signsFirst(signers, me, ordered)) return "send"
  return signers.length === 1 ? "sign" : "signAndSend"
}

/** Where the signed PDF goes, in the request page's words: "Will be saved to OneDrive: Verbali/Verbale - firmato.pdf". */
export function savedToText(drive: string, folderPath: string, fileName: string) {
  return `Will be saved to ${drive}: ${folderPath ? `${folderPath}/` : "/"}${fileName}`
}

/** The addresses typed in the email field, separated by commas, semicolons or spaces. */
export function parseRecipients(text: string) {
  return text
    .split(/[\s,;]+/)
    .map((address) => address.trim())
    .filter(Boolean)
}

/** The first address that isn't one, for "“x” isn't an email address." */
export function invalidRecipient(recipients: string[]) {
  return recipients.find((address) => !EMAIL.test(address))
}

type SourceRequest = EsignRequestDetail["request"]

/** The request a new one starts from ("Send again"), with its PDF as it was first added. */
export type ComposerSource = { request: SourceRequest; original: EsignDocumentMeta }

/**
 * The composer filled in from an earlier request: its title, its signers in order with their roles and places, where
 * the signed PDF went and whom it was emailed to. The signers are free rows until the document is read and its spots
 * found. A folder on a drive that is no longer configured is asked for again.
 */
export function prefillDraft(request: SourceRequest, driveIds: string[]) {
  const { output, email } = request
  const rows: SignerDraft[] = [...request.signers]
    .sort((a, b) => a.position - b.position)
    .map((signer) => ({
      id: `person:${signer.sub}`,
      spot: null,
      person: { sub: signer.sub, name: signer.name },
      role: signer.role ?? "",
      places: signer.places.map(({ page, x, y, width, height, kind }) => ({ page, x, y, width, height, kind })),
    }))
  return {
    title: request.title,
    ordered: request.ordered,
    rows,
    saveToDrive: driveIds.length > 0 && output !== null,
    folder:
      output && driveIds.includes(output.driveId)
        ? { driveId: output.driveId, id: output.folderId, path: output.folderPath }
        : null,
    fileName: output?.fileName ?? "",
    emails: email?.to.join(", ") ?? "",
    message: email?.message ?? "",
  }
}

/** Who declined a declined request, and why ("Mario Rossi declined: “Wrong date.”"); null for any other request. */
export function declinedLine(request: Pick<SourceRequest, "status" | "signers">) {
  if (request.status !== "declined") return null
  const signer = request.signers.find((s) => s.status === "declined")
  if (!signer) return null
  const reason = signer.declineReason?.trim()
  return reason ? `${signer.name} declined: “${reason}”` : `${signer.name} declined.`
}

/**
 * The PDFs among files chosen or dropped together, sorted by name as a folder lists them ("Verbale 2" before
 * "Verbale 10"), and why the others were skipped. One file keeps the plain messages; several name the skipped ones.
 */
export function sortPdfs<F extends { name: string; size: number }>(files: F[], maxBytes: number) {
  const megabytes = Math.round(maxBytes / (1024 * 1024))
  const notPdf = files.filter((f) => !f.name.toLowerCase().endsWith(".pdf"))
  const tooLarge = files.filter((f) => !notPdf.includes(f) && f.size > maxBytes)
  const pdfs = files
    .filter((f) => !notPdf.includes(f) && !tooLarge.includes(f))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }))
  if (files.length === 1) {
    const skipped = notPdf.length
      ? "Choose a PDF file."
      : tooLarge.length
        ? `The PDF is larger than ${megabytes} MB.`
        : null
    return { pdfs, skipped }
  }
  const names = (list: F[]) => list.map((f) => f.name).join(", ")
  const lines = [
    notPdf.length > 0 && `Skipped ${names(notPdf)}: ${notPdf.length === 1 ? "not a PDF" : "not PDFs"}.`,
    tooLarge.length > 0 && `Skipped ${names(tooLarge)}: larger than ${megabytes} MB.`,
  ].filter(Boolean)
  return { pdfs, skipped: lines.length ? lines.join(" ") : null }
}

/** The documents New request takes in one go. Those the creator signs are signed ten at a time, in one window. */
export const MAX_DOCUMENTS = 100

/** The files that fit in a batch with `room` places left, and which were left out, of `max` documents at most. */
export function fitBatch<F extends { name: string }>(files: F[], room: number, max: number) {
  const kept = files.slice(0, Math.max(room, 0))
  const out = files.slice(kept.length)
  const left = out.length > 0 ? `Only ${max} documents at a time: left out ${out.map((f) => f.name).join(", ")}.` : null
  return { kept, left }
}

/** What the composer's primary does among several documents, its label, and how many requests its click signs. */
export type QueueStep = { action: "next" | "send" | "sign"; label: string; signs: number }

/**
 * The primary of a composer working through several documents. Before the last one it creates the request and opens
 * the next document with the same settings: a request the creator signs first waits, and the last document's click
 * signs all of them, ten at a time in one window. `toSign` counts the earlier requests waiting for that.
 */
export function queuePrimary(
  primary: ReturnType<typeof composerPrimary>,
  { more, toSign }: { more: number; toSign: number }
): QueueStep {
  const signsThis = primary === "send" ? 0 : 1
  if (more > 0) return { action: "next", label: signsThis ? "Confirm and next" : "Send and next", signs: 0 }
  const signs = toSign + signsThis
  if (toSign === 0)
    return {
      action: primary === "send" ? "send" : "sign",
      label: primary === "send" ? "Send request" : primary === "sign" ? "Sign with CIE" : "Sign and send",
      signs,
    }
  return { action: "sign", label: signsThis ? `Sign ${signs} with CIE` : `Send and sign ${signs} with CIE`, signs }
}
