import { Link, useBlocker, useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ArrowRight, Save, Send } from "lucide-react"
import { useRef, useState } from "react"
import type { z } from "zod"

import {
  buttonMotion,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  LoadingButton,
  RecordHeader,
  SectionCard,
} from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { TextField } from "../association-portal/portal-ui"
import {
  contentOf,
  EMPTY_CONTENT,
  type EditorErrors,
  type EditorValues,
  editorValues,
  lengthErrors,
  PROPOSAL_LIMITS,
  proposesNothing,
  publishedContent,
} from "./project-content"
import { ProjectEditor } from "./project-editor"
import { claimMessage } from "./project-message"
import { isStaleError, PROJECT_PORTAL_ERRORS } from "./project-portal-errors"
import { muted, ProjectMark, RequestStatusBadge, StaleNotice } from "./project-portal-ui"
import {
  saveProjectChange,
  saveProjectCreation,
  submitProjectRequest,
  uploadProjectLogo,
  withdrawProjectRequest,
} from "./project-portal.functions"
import type { ProjectDetail, ProjectRequestDetail, ProjectSupportContacts } from "./project-portal.types"
import type { ProjectContent, saveChangeSchema, saveCreationSchema } from "./project-portal.validation"
import { VerificationFields, type VerificationState, verificationOf, verificationState } from "./project-verification"

type SaveCreationInput = z.input<typeof saveCreationSchema>
type SaveChangeInput = z.input<typeof saveChangeSchema>

/** What the editor holds, without the rows' ids: two equal snapshots mean nothing to save. */
function snapshot(values: EditorValues, extra: { message?: string; verifying?: VerificationState } = {}) {
  return JSON.stringify({
    ...values,
    resources: values.resources.map(({ id: _id, ...resource }) => resource),
    ...extra,
  })
}

function focusFirstError() {
  requestAnimationFrame(() => {
    const invalid = document.querySelector<HTMLElement>("[aria-invalid=true]")
    // A radio group takes no focus itself: its first option does.
    const target = invalid?.matches("[role=radiogroup]") ? invalid.querySelector<HTMLElement>("[role=radio]") : invalid
    target?.focus()
  })
}

/**
 * Asks before leaving with unsaved edits; `leaving` lets a page move on after sending. The saved draft stays either
 * way.
 */
function useLeaveGuard(dirty: boolean) {
  const leaving = useRef(false)
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !leaving.current,
    enableBeforeUnload: () => dirty && !leaving.current,
    withResolver: true,
  })
  const dialog = (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.()
      }}
      title="Uscire senza salvare?"
      description="Le modifiche non salvate vanno perse. L’ultima bozza salvata resta."
      confirmLabel="Esci senza salvare"
      cancelLabel="Continua a modificare"
      onConfirm={async () => blocker.proceed?.()}
    />
  )
  return { leaving, dialog }
}

type Saved = { requestId: string; revision: number }

/**
 * The logo goes into the saved draft at once: a draft never saved is saved first. The draft's revision moves on, and
 * so does what counts as saved.
 *
 * The upload names the draft's revision, so one saved by someone else since is refused with its logo intact. A backend
 * older than that ignores it, and any result but the next revision means the same: taking it would let the next save
 * overwrite theirs, so it is stale instead.
 */
async function uploadInto(upload: ReturnType<typeof useServerFn<typeof uploadProjectLogo>>, draft: Saved, file: File) {
  const form = new FormData()
  form.set("requestId", draft.requestId)
  form.set("revision", String(draft.revision))
  form.set("file", file)
  const result = await upload({ data: form })
  if (result.revision !== draft.revision + 1) throw new Error(PROJECT_PORTAL_ERRORS.STALE_REVISION)
  return result
}

/** What the page is doing: while it saves, sends or uploads the logo, nothing else may change or save the draft. */
type Pending = "save" | "submit" | "logo" | null

/**
 * `/dashboard/projects/new`: «Proponi un nuovo progetto». The request id is generated when the page opens (it is in
 * the address), so a retry after an error, or a reload, finds the same draft. The draft may be saved without the
 * message and the verification; sending it to the IT Lead needs both.
 */
export function ProjectNewPage({
  requestId,
  draft,
  contacts,
  accountEmail,
  onReload,
}: {
  requestId: string
  /** The draft saved under this id, if any. */
  draft: ProjectRequestDetail | null
  contacts: ProjectSupportContacts
  accountEmail: string
  onReload: () => Promise<void>
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const save = useServerFn(saveProjectCreation)
  const submit = useServerFn(submitProjectRequest)
  const upload = useServerFn(uploadProjectLogo)
  const [values, setValues] = useState(() => editorValues(draft?.content ?? EMPTY_CONTENT))
  const [message, setMessage] = useState(draft?.message ?? "")
  const [verifying, setVerifying] = useState<VerificationState>(() =>
    verificationState(draft?.verification ?? null, contacts, accountEmail)
  )
  const [revision, setRevision] = useState<number | undefined>(draft?.revision)
  const current = snapshot(values, { message, verifying })
  const [saved, setSaved] = useState(current)
  const [errors, setErrors] = useState<EditorErrors>(() => lengthErrors(values))
  const [messageError, setMessageError] = useState<string | null>(null)
  const [contactError, setContactError] = useState<string | null>(null)
  const [choiceError, setChoiceError] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const [stale, setStale] = useState(false)
  const dirty = current !== saved
  const { leaving, dialog } = useLeaveGuard(dirty)
  const title = values.title.trim() || "Nuovo progetto"

  /** Saves the draft as it is now; null when a field needs fixing first (each says why). */
  async function persist(complete: boolean, state = { values, message, verifying }): Promise<Saved | null> {
    const parsed = contentOf(state.values, { creation: true, complete })
    const verification = verificationOf(state.verifying, contacts)
    const missingMessage = complete && !state.message.trim()
    const missingChoice = complete && verification.verification === null
    setErrors(parsed.errors ?? {})
    setContactError(verification.problem)
    setMessageError(missingMessage ? "Scrivi chi sei e perché il progetto è tuo." : null)
    setChoiceError(missingChoice ? "Scegli come l’IT Lead può verificarlo." : null)
    if (!parsed.content || verification.verification === undefined || missingMessage || missingChoice) {
      focusFirstError()
      return null
    }
    const data: SaveCreationInput = {
      id: requestId,
      content: parsed.content,
      message: state.message.trim(),
      verification: verification.verification,
    }
    if (revision !== undefined) data.revision = revision
    const result = await save({ data })
    setRevision(result.revision)
    setSaved(snapshot(state.values, { message: state.message, verifying: state.verifying }))
    return { requestId, revision: result.revision }
  }

  async function run(kind: "save" | "submit", action: () => Promise<void>) {
    setPending(kind)
    try {
      await action()
    } catch (error) {
      console.error(error)
      if (isStaleError(error)) setStale(true)
      else appToast.error(error instanceof Error ? error.message : "Non è stato possibile salvare. Riprova.")
    } finally {
      setPending(null)
    }
  }

  async function uploadLogo(file: File) {
    if (stale) throw new Error(PROJECT_PORTAL_ERRORS.STALE_REVISION)
    setPending("logo")
    try {
      const target = revision === undefined ? await persist(false) : { requestId, revision }
      if (!target) throw new Error("Correggi prima i campi segnalati: il logo si carica nella bozza salvata.")
      const result = await uploadInto(upload, target, file)
      setRevision(result.revision)
      const next = { ...values, logo: result.url }
      setValues((latest) => ({ ...latest, logo: result.url }))
      // The logo is saved; the rest of the editor counts as saved only if it already was.
      if (!dirty || revision === undefined) setSaved(snapshot(next, { message, verifying }))
    } catch (error) {
      console.error(error)
      if (isStaleError(error)) setStale(true)
      throw error
    } finally {
      setPending(null)
    }
  }

  return (
    <>
      <PageBar
        width="record"
        back={{ label: "Progetti", link: { to: "/dashboard/projects", search: { view: "requests" } } }}
        context="Proponi un nuovo progetto"
        right={
          <>
            <LoadingButton
              variant="outline"
              size="default"
              icon={Save}
              pending={pending === "save"}
              disabled={pending !== null || stale}
              onClick={() =>
                run("save", async () => {
                  if (await persist(false)) appToast.success("Bozza salvata.")
                })
              }
            >
              Salva bozza
            </LoadingButton>
            <LoadingButton
              size="default"
              icon={Send}
              pending={pending === "submit"}
              disabled={pending !== null || stale}
              onClick={() =>
                run("submit", async () => {
                  const done = await persist(true)
                  if (!done) return
                  await submit({ data: { id: done.requestId, revision: done.revision } })
                  leaving.current = true
                  await navigate({ to: "/dashboard/projects", search: { view: "requests" } })
                  try {
                    await router.invalidate({ sync: true })
                  } catch (error) {
                    console.error(error)
                  }
                  appToast.success("Proposta inviata all’IT Lead.")
                })
              }
            >
              Invia all’IT Lead
            </LoadingButton>
          </>
        }
      />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title="Proponi un nuovo progetto"
            avatar={<ProjectMark title={title} logo={values.logo} className="size-14 rounded-(--pn-r-4)" />}
            badge={draft || revision !== undefined ? <RequestStatusBadge status="draft" /> : undefined}
            meta="Il progetto va online solo quando l’IT Lead approva la proposta; da allora lo gestisci dal portale."
          />
          {stale && <StaleNotice onReload={onReload} unsaved={dirty} />}
          <ProjectEditor
            values={values}
            onChange={setValues}
            errors={errors}
            creation
            disabled={pending !== null}
            uploading={pending === "logo"}
            onUploadLogo={uploadLogo}
          />
          <SectionCard title="Per l’IT Lead">
            <fieldset disabled={pending !== null} className="space-y-4">
              <p className={muted}>
                Li legge solo l’IT Lead. Servono per inviare la proposta, non per salvare la bozza.
              </p>
              <TextField
                label="Chi sei e che ruolo hai nel progetto?"
                hint="Se una pagina del progetto ti nomina (un repository, un sito), inserisci il link."
                value={message}
                onChange={(next) => {
                  setMessage(next)
                  if (next.trim()) setMessageError(null)
                }}
                multiline
                maxLength={PROPOSAL_LIMITS.message}
                error={messageError ?? undefined}
              />
              <VerificationFields
                state={verifying}
                onChange={(next) => {
                  if (next.choice !== verifying.choice) {
                    setContactError(null)
                    setChoiceError(null)
                  }
                  setVerifying(next)
                }}
                contacts={contacts}
                message={claimMessage(title, accountEmail, "creation")}
                error={contactError}
                choiceError={choiceError}
                onBlur={() => {
                  if (contactError) setContactError(verificationOf(verifying, contacts).problem)
                }}
              />
            </fieldset>
          </SectionCard>
        </div>
      </PageContent>
      {dialog}
    </>
  )
}

/** A request id that is not a new project's draft: sent, decided, or another kind. */
export function ProjectProposalClosed({ request }: { request: ProjectRequestDetail }) {
  return (
    <>
      <PageBar
        width="record"
        back={{ label: "Progetti", link: { to: "/dashboard/projects", search: { view: "requests" } } }}
        context={request.proposedTitle ?? "Proposta"}
      />
      <PageContent width="record">
        <EmptyState
          icon={Send}
          title={request.status === "submitted" ? "Proposta inviata" : "Proposta chiusa"}
          text={
            request.status === "submitted"
              ? "L’IT Lead la sta valutando: non si può più modificare. Seguila tra le tue richieste."
              : "Questa proposta non è più una bozza. Trovi com’è andata tra le tue richieste."
          }
          action={
            <Link
              className={cn(buttonVariants({ variant: "outline" }), buttonMotion)}
              to="/dashboard/projects"
              search={{ view: "requests" }}
            >
              Le mie richieste
              <ArrowRight data-icon="inline-end" aria-hidden />
            </Link>
          }
        />
      </PageContent>
    </>
  )
}

/**
 * `/dashboard/projects/$projectId/edit`: the project's single open proposal, shared by its owners. It starts from the
 * draft, or from what the website shows; the website keeps the published version until the IT Lead approves.
 */
export function ProjectChangePage({
  project,
  change,
  onReload,
}: {
  project: ProjectDetail
  /** The open proposal, a draft (a sent one is withdrawn first). */
  change: ProjectRequestDetail | null
  onReload: () => Promise<void>
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const save = useServerFn(saveProjectChange)
  const submit = useServerFn(submitProjectRequest)
  const upload = useServerFn(uploadProjectLogo)
  const withdraw = useServerFn(withdrawProjectRequest)
  // What the website showed when the editor opened: the fields still equal to it are not proposed. A draft read from a
  // backend that doesn't say it leaves that to the backend.
  const [startedFrom] = useState(() => (change ? (change.published ?? undefined) : publishedContent(project)))
  const [values, setValues] = useState(() => editorValues(change?.content ?? publishedContent(project)))
  const [saved, setSaved] = useState(() => snapshot(values))
  const [proposal, setProposal] = useState<Saved | null>(
    change ? { requestId: change.id, revision: change.revision } : null
  )
  const [errors, setErrors] = useState<EditorErrors>(() => lengthErrors(values))
  const [pending, setPending] = useState<Pending>(null)
  const [stale, setStale] = useState(false)
  const dirty = snapshot(values) !== saved
  const { leaving, dialog } = useLeaveGuard(dirty)

  async function persist(complete: boolean): Promise<Saved | null> {
    const parsed = contentOf(values, { creation: false, complete })
    setErrors(parsed.errors ?? {})
    if (!parsed.content) {
      focusFirstError()
      return null
    }
    const { slug: _slug, ...content }: ProjectContent = parsed.content
    const data: SaveChangeInput = { projectId: project.id, content }
    if (startedFrom) data.startedFrom = startedFrom
    if (proposal) data.revision = proposal.revision
    const result = await save({ data })
    const next = { requestId: result.id, revision: result.revision }
    setProposal(next)
    setSaved(snapshot(values))
    return next
  }

  /** With no draft yet, saving the project as it is would leave its owners a proposal that changes nothing. */
  function nothingToPropose() {
    if (proposal) return false
    const { content } = contentOf(values, { creation: false, complete: false })
    if (!content || !proposesNothing(content, publishedContent(project))) return false
    appToast.error(PROJECT_PORTAL_ERRORS.NO_CHANGES)
    return true
  }

  async function run(kind: "save" | "submit", action: () => Promise<void>) {
    if (nothingToPropose()) return
    setPending(kind)
    try {
      await action()
    } catch (error) {
      console.error(error)
      if (isStaleError(error)) setStale(true)
      else appToast.error(error instanceof Error ? error.message : "Non è stato possibile salvare. Riprova.")
    } finally {
      setPending(null)
    }
  }

  /**
   * Discards a draft saved only to hold a logo that was then refused: it changes nothing, and every owner would find
   * it open. Its revision keeps it if the logo was saved after all, or another owner saved it meanwhile.
   */
  async function discardEmpty(draft: Saved) {
    const { content } = contentOf(values, { creation: false, complete: false })
    if (!content || !proposesNothing(content, publishedContent(project))) return
    try {
      await withdraw({ data: { id: draft.requestId, revision: draft.revision } })
      setProposal(null)
    } catch (error) {
      console.error(error)
    }
  }

  async function uploadLogo(file: File) {
    if (stale) throw new Error(PROJECT_PORTAL_ERRORS.STALE_REVISION)
    setPending("logo")
    let created: Saved | null = null
    try {
      if (!proposal) created = await persist(false)
      const target = proposal ?? created
      if (!target) throw new Error("Correggi prima i campi segnalati: il logo si carica nella bozza salvata.")
      const result = await uploadInto(upload, target, file)
      setProposal({ requestId: target.requestId, revision: result.revision })
      const next = { ...values, logo: result.url }
      setValues((latest) => ({ ...latest, logo: result.url }))
      if (!dirty || !proposal) setSaved(snapshot(next))
    } catch (error) {
      console.error(error)
      if (isStaleError(error)) setStale(true)
      else if (created) await discardEmpty(created)
      throw error
    } finally {
      setPending(null)
    }
  }

  async function backToProject() {
    leaving.current = true
    // Richieste holds the proposal.
    await navigate({
      to: "/dashboard/projects/$projectId",
      params: { projectId: String(project.id) },
      search: { tab: "requests" },
    })
  }

  return (
    <>
      <PageBar
        width="record"
        back={{
          label: project.title,
          link: {
            to: "/dashboard/projects/$projectId",
            params: { projectId: String(project.id) },
            search: { tab: "requests" },
          },
        }}
        context="Proponi una modifica"
        right={
          <>
            <LoadingButton
              variant="outline"
              size="default"
              icon={Save}
              pending={pending === "save"}
              disabled={pending !== null || stale}
              onClick={() =>
                run("save", async () => {
                  if (await persist(false)) appToast.success("Bozza salvata.")
                })
              }
            >
              Salva bozza
            </LoadingButton>
            <LoadingButton
              size="default"
              icon={Send}
              pending={pending === "submit"}
              disabled={pending !== null || stale}
              onClick={() =>
                run("submit", async () => {
                  const done = await persist(true)
                  if (!done) return
                  await submit({ data: { id: done.requestId, revision: done.revision } })
                  await backToProject()
                  try {
                    await router.invalidate({ sync: true })
                  } catch (error) {
                    console.error(error)
                  }
                  appToast.success("Proposta inviata all’IT Lead.")
                })
              }
            >
              Invia per la revisione
            </LoadingButton>
          </>
        }
      />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={`Modifica ${project.title}`}
            avatar={<ProjectMark title={project.title} logo={values.logo} className="size-14 rounded-(--pn-r-4)" />}
            badge={proposal ? <RequestStatusBadge status="draft" /> : undefined}
            meta="Il sito mostra la versione pubblicata finché l’IT Lead non approva la proposta. Gli altri owner vedono e possono modificare la stessa bozza."
          />
          {stale && <StaleNotice onReload={onReload} unsaved={dirty} />}
          {change?.decisionReason && (
            <InlineAlert tone="warning">
              <p className="font-medium">L’IT Lead ha rifiutato la proposta</p>
              <p className="whitespace-pre-wrap">{change.decisionReason}</p>
            </InlineAlert>
          )}
          <ProjectEditor
            values={values}
            onChange={setValues}
            errors={errors}
            creation={false}
            disabled={pending !== null}
            uploading={pending === "logo"}
            onUploadLogo={uploadLogo}
          />
        </div>
      </PageContent>
      {dialog}
    </>
  )
}
