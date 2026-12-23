import type { ApiInput, ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

import type { UserMatch } from "./regulations.types"
import type { CreateDocumentInput } from "./regulations.validation"

type In = ApiInput["regulations"]
type Out = ApiOutput["regulations"]
type DraftRef = In["drafts"]["get"]
type DocumentRef = In["documents"]["get"]

/** Who is asking, for agent mode's fake: their account and permissions. */
export type RegulationsViewer = { user: UserMatch; permissions: readonly string[] }

/**
 * The `regulations.*` procedures (docs/regulations/README.md), one method each, typed from the backend's `AppRouter`.
 * Mutations whose answer no page reads resolve to nothing.
 */
export type RegulationsApi = {
  getMe: () => Promise<Out["me"]["get"]>
  listDocuments: () => Promise<Out["documents"]["list"]>
  getDocument: (input: DocumentRef) => Promise<Out["documents"]["get"]>
  syncDocuments: () => Promise<Out["documents"]["sync"]>
  listTemplates: () => Promise<Out["templates"]["list"]>
  createDocument: (input: CreateDocumentInput) => Promise<Out["documents"]["create"]>
  /** A private, read-only document from a PDF. */
  uploadDocument: (input: { key: string; title: string; file: File }) => Promise<Out["documents"]["upload"]>
  listVersions: (input: In["versions"]["list"]) => Promise<Out["versions"]["list"]>
  versionPdf: (input: In["versions"]["pdf"]) => Promise<Out["versions"]["pdf"]>
  /** A new version of an uploaded document. */
  uploadVersion: (input: { documentKey: string; file: File }) => Promise<Out["versions"]["upload"]>
  listDrafts: (input: In["drafts"]["list"]) => Promise<Out["drafts"]["list"]>
  /** How many of the open drafts `listDrafts` returns are in each state. */
  countDrafts: () => Promise<Out["drafts"]["counts"]>
  getDraft: (input: DraftRef) => Promise<Out["drafts"]["get"]>
  draftFiles: (input: DraftRef) => Promise<Out["drafts"]["files"]>
  createDraft: (input: In["drafts"]["create"]) => Promise<{ id: string }>
  renameDraft: (input: In["drafts"]["rename"]) => Promise<void>
  deleteDraft: (input: DraftRef) => Promise<void>
  /** A secret draft becomes visible to `regulations:read`, for good: its creator only. */
  revealDraft: (input: DraftRef) => Promise<void>
  transition: (input: In["drafts"]["transition"]) => Promise<void>
  listAssignments: (input: DraftRef) => Promise<Out["assignments"]["list"]>
  setAssignment: (input: In["assignments"]["set"]) => Promise<void>
  removeAssignment: (input: In["assignments"]["remove"]) => Promise<void>
  searchUsers: (input: In["users"]["search"]) => Promise<Out["users"]["search"]>
  collabTicket: (input: DraftRef) => Promise<Out["collabTicket"]>
  compileStatus: (input: DraftRef) => Promise<Out["compile"]["status"]>
  compilePdf: (input: In["compile"]["pdf"]) => Promise<Out["compile"]["pdf"]>
  listSnapshots: (input: DraftRef) => Promise<Out["snapshots"]["list"]>
  getSnapshot: (input: In["snapshots"]["get"]) => Promise<Out["snapshots"]["get"]>
  createSnapshot: (input: In["snapshots"]["create"]) => Promise<void>
  restoreSnapshot: (input: In["snapshots"]["restore"]) => Promise<void>
  listComments: (input: DraftRef) => Promise<Out["comments"]["list"]>
  createComment: (input: In["comments"]["create"]) => Promise<void>
  replyComment: (input: In["comments"]["reply"]) => Promise<void>
  resolveComment: (input: In["comments"]["resolve"]) => Promise<void>
  reopenComment: (input: In["comments"]["reopen"]) => Promise<void>
  deleteComment: (input: In["comments"]["delete"]) => Promise<void>
  previewMerge: (input: In["merge"]["preview"]) => Promise<Out["merge"]["preview"]>
  applyMerge: (input: In["merge"]["execute"]) => Promise<void>
  getDiff: (input: DraftRef) => Promise<Out["diff"]["get"]>
  regenerateDiff: (input: DraftRef) => Promise<void>
  diffPdf: (input: DraftRef) => Promise<Out["diff"]["pdf"]>
  /** The draft's emanation; the backend answers `NOT_FOUND` before one starts. */
  getEmanation: (input: DraftRef) => Promise<Out["emanation"]["get"]>
  startEmanation: (input: DraftRef) => Promise<void>
  retryEmanation: (input: DraftRef) => Promise<void>
  listDeleghe: () => Promise<Out["deleghe"]["list"]>
  createDelega: (input: In["deleghe"]["create"]) => Promise<void>
  revokeDelega: (input: In["deleghe"]["revoke"]) => Promise<void>
}

/** Waits for a mutation and drops its answer. */
async function done(answer: Promise<unknown>) {
  await answer
}

/** The backend's `regulations.*` procedures, through the typed client. */
export function backendRegulationsApi(accessToken: string | null): RegulationsApi {
  const r = createBackendClient(accessToken).regulations

  return {
    getMe: () => r.me.get.query(),
    listDocuments: () => r.documents.list.query(),
    getDocument: (input) => r.documents.get.query(input),
    syncDocuments: () => r.documents.sync.mutate(),
    listTemplates: () => r.templates.list.query(),
    createDocument: (input) => r.documents.create.mutate(input),
    // A FormData body travels on its own request (`httpLink`), as the backend's upload inputs parse it.
    uploadDocument: (input) => {
      const form = new FormData()
      form.set("key", input.key)
      form.set("title", input.title)
      form.set("file", input.file)
      return r.documents.upload.mutate(form)
    },
    listVersions: (input) => r.versions.list.query(input),
    versionPdf: (input) => r.versions.pdf.query(input),
    uploadVersion: (input) => {
      const form = new FormData()
      form.set("documentKey", input.documentKey)
      form.set("file", input.file)
      return r.versions.upload.mutate(form)
    },
    listDrafts: (input) => r.drafts.list.query(input),
    countDrafts: () => r.drafts.counts.query(),
    getDraft: (input) => r.drafts.get.query(input),
    draftFiles: (input) => r.drafts.files.query(input),
    createDraft: async (input) => ({ id: (await r.drafts.create.mutate(input)).id }),
    renameDraft: (input) => done(r.drafts.rename.mutate(input)),
    deleteDraft: (input) => done(r.drafts.delete.mutate(input)),
    revealDraft: (input) => done(r.drafts.reveal.mutate(input)),
    transition: (input) => done(r.drafts.transition.mutate(input)),
    listAssignments: (input) => r.assignments.list.query(input),
    setAssignment: (input) => done(r.assignments.set.mutate(input)),
    removeAssignment: (input) => done(r.assignments.remove.mutate(input)),
    searchUsers: (input) => r.users.search.query(input),
    collabTicket: (input) => r.collabTicket.mutate(input),
    compileStatus: (input) => r.compile.status.query(input),
    compilePdf: (input) => r.compile.pdf.query(input),
    listSnapshots: (input) => r.snapshots.list.query(input),
    getSnapshot: (input) => r.snapshots.get.query(input),
    createSnapshot: (input) => done(r.snapshots.create.mutate(input)),
    restoreSnapshot: (input) => done(r.snapshots.restore.mutate(input)),
    listComments: (input) => r.comments.list.query(input),
    createComment: (input) => done(r.comments.create.mutate(input)),
    replyComment: (input) => done(r.comments.reply.mutate(input)),
    resolveComment: (input) => done(r.comments.resolve.mutate(input)),
    reopenComment: (input) => done(r.comments.reopen.mutate(input)),
    deleteComment: (input) => done(r.comments.delete.mutate(input)),
    previewMerge: (input) => r.merge.preview.query(input),
    applyMerge: (input) => done(r.merge.execute.mutate(input)),
    getDiff: (input) => r.diff.get.query(input),
    regenerateDiff: (input) => done(r.diff.regenerate.mutate(input)),
    diffPdf: (input) => r.diff.pdf.query(input),
    getEmanation: (input) => r.emanation.get.query(input),
    startEmanation: (input) => done(r.emanation.start.mutate(input)),
    retryEmanation: (input) => done(r.emanation.retry.mutate(input)),
    listDeleghe: () => r.deleghe.list.query(),
    createDelega: (input) => done(r.deleghe.create.mutate(input)),
    revokeDelega: (input) => done(r.deleghe.revoke.mutate(input)),
  }
}

type RegulationsContext = {
  agentMode: boolean
  session: { accessToken: string | null; user: { sub: string; name: string; email: string } }
  permissions: readonly string[]
}

/**
 * The Regolamenti API for this request: the in-memory fake in agent mode without a token, the backend otherwise. The fake (with the
 * collab server and compiler it runs) exists only in development builds.
 */
export async function regulationsApi(context: RegulationsContext): Promise<RegulationsApi> {
  // Agent mode with `AGENT_BACKEND_TOKEN` talks to a real (local) backend instead.
  if (import.meta.env.DEV && context.agentMode && context.session.accessToken === null) {
    const { fakeRegulationsApi } = await import("./regulations.fake.server")
    const { sub, name, email } = context.session.user
    return fakeRegulationsApi({ user: { id: sub, name, email }, permissions: context.permissions })
  }
  return backendRegulationsApi(context.session.accessToken)
}
