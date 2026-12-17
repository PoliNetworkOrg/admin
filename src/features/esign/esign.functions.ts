import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { esignReadMiddleware, esignSignWriteMiddleware } from "@/server/auth.middleware"
import type { BackendClient } from "@/server/backend.server"

import { MAX_BATCH } from "./agent"

/** The audit payloads the backend writes; anything else is dropped. */
const eventData = z
  .object({
    sub: z.string(),
    name: z.string(),
    path: z.string(),
    drive: z.string(),
    to: z.array(z.string()),
    error: z.string(),
    reason: z.string().nullable(),
  })
  .partial()

const placement = z.object({
  page: z.number().int().min(0),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().gt(0).max(1),
  height: z.number().gt(0).max(1),
})

export const esignHomeInput = z.object({ scope: z.enum(["inbox", "mine", "all"]) })

/**
 * Everything the signature pages need first: the configuration and the caller's requests. Also refreshes the
 * caller's signer profile (name and email from the ID token), so managers can pick them as signers.
 */
export const getEsignHome = createServerFn()
  .middleware([esignReadMiddleware])
  .validator(esignHomeInput)
  .handler(async ({ data, context }) => {
    await context.backend.esign.profile.sync.mutate({ name: context.user.name, email: context.user.email || null })
    const [config, requests] = await Promise.all([
      context.backend.esign.config.query(),
      context.backend.esign.requests.list.query({ scope: data.scope }),
    ])
    return { config, requests }
  })

export const esignSignedFilesInput = z.object({ scope: z.enum(["mine", "all"]) })

/**
 * Signed files: the completed requests the caller created or signs ("mine") or, for managers, every one they can see
 * ("all"), with where each signed PDF was saved.
 */
export const getEsignSignedFiles = createServerFn()
  .middleware([esignReadMiddleware])
  .validator(esignSignedFilesInput)
  .handler(async ({ data, context }) => ({
    files: await context.backend.esign.requests.list.query({ scope: data.scope, status: ["completed"] }),
  }))

/** How many requests wait for the caller's signature, for the navigation badge. */
export const getEsignPendingCount = createServerFn()
  .middleware([esignReadMiddleware])
  .handler(async ({ context }) => (await context.backend.esign.requests.list.query({ scope: "inbox" })).length)

/** A request with its audit trail and the pages and signatures of its current PDF. */
async function requestDetail(backend: BackendClient, id: string) {
  const detail = await backend.esign.requests.get.query({ id })
  const document = detail.currentDocumentId
    ? await backend.esign.documents.get.query({ documentId: detail.currentDocumentId })
    : null
  const events = detail.events.map((event) => {
    const parsed = eventData.safeParse(event.data ?? {})
    return { ...event, data: parsed.success ? parsed.data : {} }
  })
  return { ...detail, events, pdf: document?.pdf ?? null }
}

export const esignRequestIdInput = z.object({ id: z.uuid() })

export const getEsignRequest = createServerFn()
  .middleware([esignReadMiddleware])
  .validator(esignRequestIdInput)
  .handler(async ({ data, context }) => {
    const [config, detail, inbox] = await Promise.all([
      context.backend.esign.config.query(),
      requestDetail(context.backend, data.id),
      context.backend.esign.requests.list.query({ scope: "inbox" }),
    ])
    // Other documents waiting for the caller: signed together with this one, or the next to open after it.
    const others = inbox.filter((r) => r.myTurn && r.id !== data.id)
    const next = others[0] ? { id: others[0].id, title: others[0].title } : null
    return { config, ...detail, me: context.user.sub, waiting: { count: others.length, next } }
  })

export const esignBatchInput = z.object({ first: z.uuid().optional() })

/**
 * The documents waiting for the caller's signature, in inbox order, for signing them together; `first` (the request
 * the caller came from) leads, so it is always among them.
 */
export const getEsignBatch = createServerFn()
  .middleware([esignReadMiddleware])
  .validator(esignBatchInput)
  .handler(async ({ data, context }) => {
    const inbox = await context.backend.esign.requests.list.query({ scope: "inbox" })
    const mine = inbox.filter((r) => r.myTurn)
    const waiting = [...mine.filter((r) => r.id === data.first), ...mine.filter((r) => r.id !== data.first)]
    const items = await Promise.all(waiting.slice(0, MAX_BATCH).map((r) => requestDetail(context.backend, r.id)))
    return { items, more: Math.max(waiting.length - MAX_BATCH, 0), me: context.user.sub }
  })

export const esignDocumentIdInput = z.object({ documentId: z.uuid() })

/** The PDF bytes of a document version, base64-encoded, for the viewer and downloads. */
export const getEsignDocumentContent = createServerFn()
  .middleware([esignReadMiddleware])
  .validator(esignDocumentIdInput)
  .handler(({ data, context }) => context.backend.esign.documents.content.query(data))

/** A request's current PDF (the signed one, once it is completed), base64-encoded, for downloads. */
export const getEsignSignedPdf = createServerFn()
  .middleware([esignReadMiddleware])
  .validator(esignRequestIdInput)
  .handler(async ({ data, context }) => {
    const { currentDocumentId } = await context.backend.esign.requests.get.query({ id: data.id })
    if (!currentDocumentId) throw new Error("This request has no PDF.")
    return context.backend.esign.documents.content.query({ documentId: currentDocumentId })
  })

export const esignJobIdsInput = z.object({ jobIds: z.array(z.uuid()).min(1).max(MAX_BATCH) })

export const getEsignJobStatus = createServerFn()
  .middleware([esignReadMiddleware])
  .validator(esignJobIdsInput)
  .handler(({ data, context }) => context.backend.esign.jobs.statuses.query(data))

export const startEsignSignatureInput = z.object({
  items: z
    .array(z.object({ requestId: z.uuid(), places: z.array(placement).max(20).optional() }))
    .min(1)
    .max(MAX_BATCH),
})

/**
 * Starts the caller's signatures of one or more requests: returns a single-use ticket per request, all opened in one
 * agent window. `places` are the caller's boxes as they dragged them, one per place, in order.
 */
export const startEsignSignature = createServerFn({ method: "POST" })
  .middleware([esignSignWriteMiddleware])
  .validator(startEsignSignatureInput)
  .handler(({ data, context }) => context.backend.esign.jobs.create.mutate(data))

export const cancelEsignSignature = createServerFn({ method: "POST" })
  .middleware([esignSignWriteMiddleware])
  .validator(esignJobIdsInput)
  .handler(({ data, context }) => context.backend.esign.jobs.cancel.mutate(data))

export const declineEsignRequestInput = z.object({ id: z.uuid(), reason: z.string().trim().max(500).nullable() })

export const declineEsignRequest = createServerFn({ method: "POST" })
  .middleware([esignSignWriteMiddleware])
  .validator(declineEsignRequestInput)
  .handler(({ data, context }) => context.backend.esign.requests.decline.mutate(data))
