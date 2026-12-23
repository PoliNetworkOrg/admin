import { Link, useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ArrowRight, Check, Copy, X } from "lucide-react"
import { useId, useState } from "react"
import type { z } from "zod"

import {
  buttonMotion,
  ConfirmDialog,
  fieldControl,
  fieldHintId,
  FormDialog,
  FormField,
  InlineAlert,
  KeyValueList,
  RecordHeader,
  SectionCard,
  SectionEmpty,
  SelectField,
  Sensitive,
  sensitive,
} from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { ReasonDialog } from "../association-portal/portal-ui"
import { projectSlugFromTitle, projectWebsiteUrl } from "../projects/projects.validation"
import { placesTaken } from "./project-claim-state"
import { ProjectComparison, ProjectPreview } from "./project-comparison"
import { comparedContent, slugError } from "./project-content"
import { VERIFICATION_DELETED, verificationDeleted } from "./project-message"
import {
  formatDate,
  ownerSourceLabel,
  ProjectMark,
  RequestStatusBadge,
  requestTitle,
  verificationItems,
} from "./project-portal-ui"
import {
  MAX_PROJECT_OWNERS,
  type ProjectInvite,
  type ProjectDirectory,
  type ProjectReviewDetail,
} from "./project-portal.types"
import type { approveSchema } from "./project-portal.validation"
import { approveProjectRequest, markProjectDuplicate, rejectProjectRequest } from "./project-review.functions"

type ApproveInput = z.input<typeof approveSchema>

const label = "text-[13px] font-medium text-(--pn-fg-muted)"
const block = "rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap"
const outlineLink = cn(buttonVariants({ variant: "outline", size: "sm" }), buttonMotion)

function ProjectLink({ projectId, children = "Apri progetto" }: { projectId: number; children?: string }) {
  return (
    <Link className={outlineLink} to="/dashboard/projects/$projectId" params={{ projectId: String(projectId) }}>
      {children}
      <ArrowRight data-icon="inline-end" aria-hidden />
    </Link>
  )
}

/**
 * A request in the IT Lead's queue: who asks, why, how to verify it, and the decision. A claim shows the project's
 * owners; a new project what it would put online; a change what it changes, field by field, against the version it
 * was sent against, and whether Web › Projects changed the project since.
 */
export function ProjectRequestPage({
  request,
  directory,
  invites,
}: {
  request: ProjectReviewDetail
  /** The published projects, to mark a new project as a duplicate of one; null when not needed or not read. */
  directory: ProjectDirectory | null
  /** The open invitations of a waiting claim's project, which hold owner places; null when not needed or not read. */
  invites: ProjectInvite[] | null
}) {
  const router = useRouter()
  const navigate = useNavigate()
  const approve = useServerFn(approveProjectRequest)
  const reject = useServerFn(rejectProjectRequest)
  const [approving, setApproving] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const title = requestTitle(request)
  const projectName =
    request.kind === "creation"
      ? (request.content?.title ?? "il progetto")
      : (request.projectTitle ?? request.project?.title ?? "il progetto")
  /** What a change is compared with: the version it was sent against. */
  const before = request.base ?? request.published ?? request.content
  const owners = request.project?.owners ?? []
  const decidable = request.status === "submitted"
  const alreadyOwner = owners.some((owner) => owner.sub === request.requester.sub)
  const full =
    request.kind === "claim" &&
    placesTaken(owners.length, invites, request.requester.email) >= MAX_PROJECT_OWNERS &&
    !alreadyOwner
  const identity = request.requester.identity
  const fullName = [identity?.givenName, identity?.familyName].filter(Boolean).join(" ")
  const logo = request.kind === "creation" ? (request.content?.logo ?? null) : (request.project?.logo ?? null)
  async function reload(done: string) {
    try {
      await router.invalidate({ sync: true })
      appToast.success(done)
    } catch (error) {
      console.error(error)
      appToast.warning(`${done} Non è stato possibile aggiornare la pagina: ricaricala.`)
    }
  }
  return (
    <>
      <PageBar
        width="record"
        back={{ label: "Richieste", link: { to: "/dashboard/projects/requests" } }}
        context={title}
      />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={title}
            avatar={<ProjectMark title={projectName} logo={logo} className="size-14 rounded-(--pn-r-4)" />}
            badge={<RequestStatusBadge status={request.status} />}
            meta={
              <>
                Inviata da <Sensitive>{request.requester.name}</Sensitive> il{" "}
                {formatDate(request.submittedAt ?? request.createdAt)}
              </>
            }
            actions={
              decidable ? (
                <>
                  <Button variant="outline" className={buttonMotion} onClick={() => setRejecting(true)}>
                    <X data-icon="inline-start" aria-hidden />
                    Rifiuta
                  </Button>
                  {request.kind === "creation" && (
                    <Button
                      variant="outline"
                      className={buttonMotion}
                      onClick={() =>
                        directory
                          ? setDuplicating(true)
                          : appToast.error("Impossibile leggere i progetti pubblicati. Ricarica la pagina e riprova.")
                      }
                    >
                      <Copy data-icon="inline-start" aria-hidden />
                      Duplicato di…
                    </Button>
                  )}
                  <Button className={buttonMotion} disabled={full} onClick={() => setApproving(true)}>
                    <Check data-icon="inline-start" aria-hidden />
                    Approva
                  </Button>
                </>
              ) : undefined
            }
          />
          {decidable && full && (
            <InlineAlert tone="warning">
              {invites?.length
                ? `Owner e inviti in attesa sono già ${MAX_PROJECT_OWNERS}, il massimo: rimuovi un owner o revoca un invito prima di approvare.`
                : `Il progetto ha già ${MAX_PROJECT_OWNERS} owner, il massimo: rimuovine uno prima di approvare.`}
            </InlineAlert>
          )}
          {decidable && request.kind !== "change" && request.verification?.method === "message" && (
            <InlineAlert tone="info">
              Approva solo dopo aver ricevuto il messaggio del richiedente al recapito indicato.
            </InlineAlert>
          )}
          {decidable && request.invite && (
            <InlineAlert tone="warning">
              <Sensitive>{request.requester.name}</Sensitive> ha accettato l’invito inviato a{" "}
              <Sensitive>{request.invite.email}</Sensitive>
              {request.invite.removedOwner
                ? " con un account tolto dagli owner di questo progetto dopo l’invio: approvando torna a gestirlo."
                : " con un account che non usa quell’indirizzo: verifica che sia la stessa persona prima di approvare."}
            </InlineAlert>
          )}
          {request.kind === "creation" && request.status === "approved" && request.projectId !== null && (
            <InlineAlert tone="success" action={<ProjectLink projectId={request.projectId} />}>
              Il progetto è online e <Sensitive>{request.requester.name}</Sensitive> lo gestisce dal portale.
            </InlineAlert>
          )}
          {request.duplicateOf !== null && (
            <InlineAlert tone="info" action={<ProjectLink projectId={request.duplicateOf} />}>
              Segnata come duplicato: è diventata una richiesta di gestione del progetto esistente.
            </InlineAlert>
          )}

          {request.kind === "creation" && request.content && (
            <SectionCard title="Progetto proposto">
              <div className="space-y-4">
                <ProjectPreview content={request.content} />
                {decidable && (
                  <p className="text-sm text-(--pn-fg-muted)">
                    {request.content.slug
                      ? "L’indirizzo è quello suggerito dal richiedente: puoi cambiarlo approvando."
                      : "Nessun indirizzo suggerito: approvando puoi sceglierlo, o viene generato dal titolo."}
                  </p>
                )}
                {request.status === "approved" && request.content.slug && (
                  <p className="text-sm text-(--pn-fg-muted)">
                    L’indirizzo è quello suggerito dal richiedente: quello scelto approvando è nella pagina del
                    progetto.
                  </p>
                )}
              </div>
            </SectionCard>
          )}
          {request.kind === "change" && request.content && before && (
            <SectionCard title="Modifiche proposte">
              <ProjectComparison
                before={before}
                after={comparedContent(request.status, request.content, before)}
                current={request.status === "submitted" ? request.published : undefined}
                sentBase={request.base !== null}
                heading="Cosa cambia sul sito"
              />
            </SectionCard>
          )}

          <SectionCard title="Richiedente">
            <div className="space-y-4">
              <KeyValueList
                items={[
                  { key: "Account", value: <Sensitive>{request.requester.name}</Sensitive> },
                  ...(fullName ? [{ key: "Nome e cognome", value: <Sensitive>{fullName}</Sensitive> }] : []),
                  ...(identity?.nameVerified === undefined
                    ? []
                    : [{ key: "Nome in Auth", value: identity.nameVerified ? "Verificato" : "Dichiarato" }]),
                  {
                    key: "Email dell’account",
                    value: request.requester.email ? (
                      <a className="break-all underline" href={`mailto:${encodeURIComponent(request.requester.email)}`}>
                        <Sensitive>{request.requester.email}</Sensitive>
                      </a>
                    ) : (
                      "Non disponibile"
                    ),
                  },
                  ...(request.invite
                    ? [
                        {
                          key: "Invito",
                          value: (
                            <>
                              A <Sensitive>{request.invite.email}</Sensitive>, da{" "}
                              <Sensitive>{request.invite.invitedBy.name}</Sensitive> il{" "}
                              {formatDate(request.invite.createdAt)}
                            </>
                          ),
                        },
                      ]
                    : []),
                  ...verificationItems(request.verification, projectName, null, request.kind),
                  ...(verificationDeleted(request) ? [{ key: "Verifica", value: VERIFICATION_DELETED }] : []),
                  ...(request.decidedBy && request.decidedAt
                    ? [
                        {
                          key: "Decisa da",
                          value: (
                            <>
                              <Sensitive>{request.decidedBy.name}</Sensitive>, il {formatDate(request.decidedAt)}
                            </>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
              {request.message && (
                <div className="space-y-1.5">
                  <p className={label}>{request.kind === "claim" ? "Motivazione" : "Messaggio"}</p>
                  <p className={block}>
                    <Sensitive>{request.message}</Sensitive>
                  </p>
                </div>
              )}
              {request.kind === "change" && (
                <p className="text-sm text-(--pn-fg-muted)">
                  Owner del progetto: una proposta di modifica non chiede verifica.
                </p>
              )}
              {request.decisionReason && (
                <div className="space-y-1.5">
                  <p className={label}>
                    {request.status === "closed" ? "Perché è stata chiusa" : "Motivo del rifiuto"}
                  </p>
                  <p className={block}>
                    <Sensitive>{request.decisionReason}</Sensitive>
                  </p>
                </div>
              )}
            </div>
          </SectionCard>

          {request.kind !== "creation" && (
            <SectionCard
              title="Owner del progetto"
              count={request.project ? owners.length : undefined}
              padding="flush"
              action={request.project ? <ProjectLink projectId={request.project.id} /> : undefined}
            >
              {!request.project ? (
                <SectionEmpty title="Il progetto è stato eliminato." />
              ) : owners.length ? (
                <ul aria-label={`Owner di ${request.project.title}`}>
                  {owners.map((owner) => (
                    <li
                      key={owner.sub}
                      className="flex min-h-14 flex-col justify-center border-b border-(--pn-line) px-4 py-2 last:border-b-0"
                    >
                      <p className="truncate text-sm font-medium">
                        <Sensitive>{owner.name}</Sensitive>
                      </p>
                      <p className="truncate text-xs text-(--pn-fg-muted)">
                        {owner.email && (
                          <>
                            <Sensitive>{owner.email}</Sensitive> ·{" "}
                          </>
                        )}
                        {ownerSourceLabel[owner.source]} · dal {formatDate(owner.since)}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <SectionEmpty title="Nessuno gestisce ancora il progetto." />
              )}
            </SectionCard>
          )}
        </div>
      </PageContent>
      {request.kind === "creation" ? (
        approving &&
        request.content && (
          <ApproveCreationDialog
            request={request}
            title={request.content.title}
            suggested={request.content.slug ?? ""}
            onClose={() => setApproving(false)}
            onApprove={async (slug) => {
              const data: ApproveInput = { id: request.id, revision: request.revision }
              if (slug) data.slug = slug
              await approve({ data })
              await reload("Progetto approvato e pubblicato.")
            }}
          />
        )
      ) : (
        <ConfirmDialog
          open={approving}
          onOpenChange={setApproving}
          tone="primary"
          title={request.kind === "change" ? "Approvare le modifiche?" : "Approvare la richiesta?"}
          description={
            request.kind === "change"
              ? "Le modifiche vanno subito sul sito. Categoria, indirizzo e ordine restano quelli di Web › Projects."
              : alreadyOwner
                ? sensitive`${request.requester.name} gestisce già ${projectName}: la richiesta risulterà approvata.`
                : sensitive`${request.requester.name} diventa owner di ${projectName} e può gestirlo subito dal portale.`
          }
          confirmLabel="Approva"
          cancelLabel="Annulla"
          onConfirm={async () => {
            await approve({ data: { id: request.id, revision: request.revision } })
            await reload(request.kind === "change" ? "Modifiche approvate e pubblicate." : "Richiesta approvata.")
          }}
        />
      )}
      {rejecting && (
        <ReasonDialog
          title={request.kind === "claim" ? "Rifiuta la richiesta" : "Rifiuta la proposta"}
          description={
            request.kind === "change"
              ? "La proposta torna in bozza agli owner, che leggono la motivazione nella pagina del progetto e possono correggerla."
              : sensitive`${request.requester.name} legge la motivazione nel portale.`
          }
          label="Rifiuta"
          danger
          onClose={() => setRejecting(false)}
          onSubmit={async (reason) => {
            await reject({ data: { id: request.id, revision: request.revision, reason: reason.trim() } })
            if (request.kind === "change") {
              // Back in draft, it leaves the queue.
              await navigate({ to: "/dashboard/projects/requests" })
              await reload("Proposta rifiutata: è tornata in bozza agli owner.")
            } else await reload("Richiesta rifiutata.")
          }}
        />
      )}
      {duplicating && directory && (
        <DuplicateDialog request={request} directory={directory} onClose={() => setDuplicating(false)} />
      )}
    </>
  )
}

/** Approving a new project: the address it gets on the website, the requester's suggestion or one of the IT Lead's. */
function ApproveCreationDialog({
  request,
  title,
  suggested,
  onClose,
  onApprove,
}: {
  request: ProjectReviewDetail
  title: string
  suggested: string
  onClose: () => void
  onApprove: (slug: string | null) => Promise<void>
}) {
  const id = useId()
  const [slug, setSlug] = useState(suggested)
  const [error, setError] = useState<string | null>(null)
  const generated = projectSlugFromTitle(title)
  const chosen = slug.trim()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      locale="it"
      title={`Approva ${title}`}
      description={sensitive`Il progetto va online subito, in News e per ultimo, con ${request.requester.name} come owner. Categoria e ordine si cambiano da Web › Projects.`}
      noun="approvazione"
      dirty={slug !== suggested}
      submitLabel="Approva e pubblica"
      onSubmit={async () => {
        const problem = slugError(slug)
        if (problem) {
          setError(problem)
          return
        }
        // Empty or unchanged: the backend keeps the requester's suggestion, or generates a free one from the title.
        await onApprove(chosen && chosen !== suggested ? chosen : null)
        onClose()
      }}
    >
      <FormField
        label="Indirizzo sul sito"
        htmlFor={id}
        error={error ?? undefined}
        hint={
          chosen
            ? projectWebsiteUrl(chosen)
            : suggested
              ? `Vuoto: resta quello proposto, ${projectWebsiteUrl(suggested)}.`
              : `Vuoto: viene generato dal titolo, ${projectWebsiteUrl(generated)} o simile se è già usato.`
        }
      >
        <Input
          id={id}
          value={slug}
          maxLength={100}
          placeholder={generated}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldHintId(id)}
          className={fieldControl}
          onChange={(event) => {
            setSlug(event.target.value.toLowerCase())
            setError(null)
          }}
        />
      </FormField>
    </FormDialog>
  )
}

/** «Duplicato di…»: the new project already exists; the request becomes a claim on it, in the queue. */
function DuplicateDialog({
  request,
  directory,
  onClose,
}: {
  request: ProjectReviewDetail
  directory: ProjectDirectory
  onClose: () => void
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const mark = useServerFn(markProjectDuplicate)
  const id = useId()
  const [projectId, setProjectId] = useState<string | null>(null)
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      locale="it"
      title="Segna come duplicato"
      description={sensitive`La proposta si chiude e diventa una richiesta di gestione del progetto scelto, con lo stesso messaggio e la stessa verifica di ${request.requester.name}.`}
      noun="scelta"
      dirty={projectId !== null}
      submitLabel="Segna come duplicato"
      canSubmit={projectId !== null}
      onSubmit={async () => {
        if (projectId === null) return
        const result = await mark({
          data: { id: request.id, revision: request.revision, projectId: Number(projectId) },
        })
        onClose()
        try {
          if (result.claim)
            await navigate({ to: "/dashboard/projects/requests/$requestId", params: { requestId: result.claim.id } })
          else await navigate({ to: "/dashboard/projects/requests" })
          // The queue and its pending count, read before the proposal closed.
          await router.invalidate({ sync: true })
          appToast.success(
            result.claim
              ? "Segnata come duplicato: ecco la richiesta di gestione."
              : "Segnata come duplicato: il richiedente gestisce già il progetto."
          )
        } catch (error) {
          console.error(error)
          appToast.warning("Segnata come duplicato. Non è stato possibile aggiornare la pagina: ricaricala.")
        }
      }}
    >
      <FormField label="Progetto esistente" htmlFor={id}>
        <SelectField
          id={id}
          value={projectId}
          placeholder="Scegli un progetto"
          options={directory.map((project) => ({ value: String(project.id), label: project.title }))}
          onChange={setProjectId}
        />
      </FormField>
    </FormDialog>
  )
}
