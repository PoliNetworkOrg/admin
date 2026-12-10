import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"

import type { DraftKind, StateKey } from "./regulations.types"

/**
 * What the dashboard's Regolamenti server functions (and their MCP operations) accept, checked before calling the
 * backend, which validates again. Each schema `satisfies` the procedure's input in `@polinetwork/backend`, so a
 * change there that the dashboard would send wrongly fails to compile.
 */

type Input = ApiInput["regulations"]

export const draftIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/)
export const documentKeySchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/)

export const stateKeySchema = z.enum([
  "bozza",
  "in_approvazione",
  "approvata",
  "emanata",
  "pubblicata",
]) satisfies z.ZodType<StateKey>
export const draftKindSchema = z.enum(["modifica", "rettifica"]) satisfies z.ZodType<DraftKind>

const title = z.string().trim().min(1).max(120)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const draftRefInputSchema = z.object({ draftId: draftIdSchema }) satisfies z.ZodType<Input["drafts"]["get"]>

export const userSearchInputSchema = z.object({ q: z.string().trim().min(2).max(80) }) satisfies z.ZodType<
  Input["users"]["search"]
>

/**
 * `documents.create` (`regulations:manage`): a new document from a template, in the repository (a pull request; the
 * document is `creating` until it merges) or private (kept only in the backend). The key is unique across both.
 */
export const createDocumentInputSchema = z.object({
  key: documentKeySchema,
  title,
  template: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  storage: z.enum(["repo", "private"]),
}) satisfies z.ZodType<Input["documents"]["create"]>
export type CreateDocumentInput = z.output<typeof createDocumentInputSchema>

/**
 * `documents.upload` (`regulations:manage`), sent as `FormData` with `file` (a PDF up to `MAX_UPLOAD_BYTES`): a
 * private, read-only document (origin `upload`) with the file as its first version.
 */
export const uploadDocumentFieldsSchema = z.object({ key: documentKeySchema, title })
/** `versions.upload` (`regulations:manage`), sent as `FormData` with `file`: a new version of an uploaded document. */
export const uploadVersionFieldsSchema = z.object({ documentKey: documentKeySchema })

export const createDraftInputSchema = z.object({
  documentKey: documentKeySchema,
  title,
  from: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("version"), id: z.string().min(1) }),
    z.object({ kind: z.literal("draft"), id: draftIdSchema }),
  ]),
  kind: draftKindSchema.default("modifica"),
  /** Start it secret. A draft from a secret draft is always secret. */
  secret: z.boolean().default(false),
}) satisfies z.ZodType<Input["drafts"]["create"]>
export const renameDraftInputSchema = z.object({ draftId: draftIdSchema, title }) satisfies z.ZodType<
  Input["drafts"]["rename"]
>
export const listDraftsInputSchema = z.object({
  documentKey: documentKeySchema.optional(),
  /** Include emanated and published drafts. */
  includeClosed: z.boolean().default(false),
}) satisfies z.ZodType<Input["drafts"]["list"]>

export const transitionInputSchema = z.object({
  draftId: draftIdSchema,
  to: stateKeySchema,
  /** Required for `approvata`. */
  delibera: z
    .object({
      body: z.enum(["consiglio_direttivo", "assemblea"]),
      date: isoDate,
      verbaleUrl: z.url().max(500).nullish(),
    })
    .optional(),
}) satisfies z.ZodType<Input["drafts"]["transition"]>

export const setAssignmentInputSchema = z.object({
  draftId: draftIdSchema,
  userId: z.string().min(1),
  role: z.enum(["editor", "commenter", "viewer"]),
}) satisfies z.ZodType<Input["assignments"]["set"]>
export const removeAssignmentInputSchema = z.object({
  draftId: draftIdSchema,
  userId: z.string().min(1),
}) satisfies z.ZodType<Input["assignments"]["remove"]>

export const compilePdfInputSchema = z.object({
  draftId: draftIdSchema,
  hash: z.string().regex(/^[a-f0-9]{64}$/),
}) satisfies z.ZodType<Input["compile"]["pdf"]>

export const createSnapshotInputSchema = z.object({ draftId: draftIdSchema, name: title }) satisfies z.ZodType<
  Input["snapshots"]["create"]
>
export const snapshotRefInputSchema = z.object({ snapshotId: z.string().min(1) }) satisfies z.ZodType<
  Input["snapshots"]["get"]
>

/** Base64 of `Y.encodeRelativePosition` for `start` and `end` in the file's `Y.Text`. */
const anchorSchema = z.object({
  file: z.string().min(1).max(200),
  start: z.string().min(1).max(500),
  end: z.string().min(1).max(500),
})
export const createCommentInputSchema = z.object({
  draftId: draftIdSchema,
  anchor: anchorSchema,
  quote: z.string().max(2000),
  body: z.string().trim().min(1).max(5000),
}) satisfies z.ZodType<Input["comments"]["create"]>
export const replyCommentInputSchema = z.object({
  commentId: z.string().min(1),
  body: z.string().trim().min(1).max(5000),
}) satisfies z.ZodType<Input["comments"]["reply"]>
export const commentRefInputSchema = z.object({ commentId: z.string().min(1) }) satisfies z.ZodType<
  Input["comments"]["resolve"]
>

export const mergeInputSchema = z.object({
  targetDraftId: draftIdSchema,
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("draft"), id: draftIdSchema }),
    z.object({ kind: z.literal("version"), id: z.string().min(1) }),
  ]),
}) satisfies z.ZodType<Input["merge"]["preview"]>
export const applyMergeInputSchema = mergeInputSchema.extend({
  /** One per conflict, by `nodeId`. */
  resolutions: z.record(
    z.string(),
    z.union([z.literal("ours"), z.literal("theirs"), z.object({ text: z.string().max(100_000) })])
  ),
}) satisfies z.ZodType<Input["merge"]["execute"]>

export const createDelegaInputSchema = z.object({
  userId: z.string().min(1),
  /** An `rri` procedure document, or none for all of them. */
  documentKey: documentKeySchema.nullish(),
  expiresAt: z.iso.datetime({ offset: true }).nullish(),
  note: z.string().trim().max(500).nullish(),
}) satisfies z.ZodType<Input["deleghe"]["create"]>
export const delegaRefInputSchema = z.object({ delegaId: z.string().min(1) }) satisfies z.ZodType<
  Input["deleghe"]["revoke"]
>
