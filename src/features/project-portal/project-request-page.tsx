import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ArrowRight, Check, X } from "lucide-react"
import { useState } from "react"

import {
  buttonMotion,
  ConfirmDialog,
  InlineAlert,
  KeyValueList,
  RecordHeader,
  SectionCard,
  SectionEmpty,
} from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { ReasonDialog } from "../association-portal/portal-ui"
import { VERIFICATION_DELETED, verificationDeleted } from "./project-message"
import {
  formatDate,
  ownerSourceLabel,
  ProjectMark,
  requestKindLabel,
  RequestStatusBadge,
  verificationItems,
} from "./project-portal-ui"
import { MAX_PROJECT_OWNERS, type ProjectReviewDetail } from "./project-portal.contract"
import { approveProjectRequest, rejectProjectRequest } from "./project-review.functions"

const label = "text-[13px] font-medium text-(--pn-fg-muted)"
const block = "rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap"

/** A request in the IT Lead's queue: who asks, why, how to verify it, the project's owners, and the decision. */
export function ProjectRequestPage({ request }: { request: ProjectReviewDetail }) {
  const router = useRouter()
  const approve = useServerFn(approveProjectRequest)
  const reject = useServerFn(rejectProjectRequest)
  const [approving, setApproving] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const title = request.projectTitle ?? request.project?.title ?? "Progetto eliminato"
  const owners = request.project?.owners ?? []
  const decidable = request.status === "submitted" && request.kind === "claim"
  const alreadyOwner = owners.some((owner) => owner.sub === request.requester.sub)
  const full = owners.length >= MAX_PROJECT_OWNERS && !alreadyOwner
  const identity = request.requester.identity
  const fullName = [identity?.givenName, identity?.familyName].filter(Boolean).join(" ")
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
        context={`${requestKindLabel[request.kind]} · ${title}`}
      />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={`${requestKindLabel[request.kind]} · ${title}`}
            avatar={
              request.project ? (
                <ProjectMark
                  title={request.project.title}
                  logo={request.project.logo}
                  className="size-14 rounded-(--pn-r-4)"
                />
              ) : undefined
            }
            badge={<RequestStatusBadge status={request.status} />}
            meta={`Inviata da ${request.requester.name} il ${formatDate(request.submittedAt ?? request.createdAt)}`}
            actions={
              decidable ? (
                <>
                  <Button variant="outline" className={buttonMotion} onClick={() => setRejecting(true)}>
                    <X data-icon="inline-start" aria-hidden />
                    Rifiuta
                  </Button>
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
              Il progetto ha già {MAX_PROJECT_OWNERS} owner, il massimo: rimuovine uno prima di approvare.
            </InlineAlert>
          )}
          {decidable && request.kind === "claim" && request.verification?.method === "message" && (
            <InlineAlert tone="info">
              Approva solo dopo aver ricevuto il messaggio del richiedente al recapito indicato.
            </InlineAlert>
          )}

          <SectionCard title="Richiedente">
            <div className="space-y-4">
              <KeyValueList
                items={[
                  { key: "Account", value: request.requester.name },
                  ...(fullName ? [{ key: "Nome e cognome", value: fullName }] : []),
                  ...(identity?.nameVerified === undefined
                    ? []
                    : [{ key: "Nome in Auth", value: identity.nameVerified ? "Verificato" : "Dichiarato" }]),
                  {
                    key: "Email dell’account",
                    value: request.requester.email ? (
                      <a className="break-all underline" href={`mailto:${encodeURIComponent(request.requester.email)}`}>
                        {request.requester.email}
                      </a>
                    ) : (
                      "Non disponibile"
                    ),
                  },
                  ...verificationItems(request.verification, title, null),
                  ...(verificationDeleted(request) ? [{ key: "Verifica", value: VERIFICATION_DELETED }] : []),
                  ...(request.decidedBy && request.decidedAt
                    ? [{ key: "Decisa da", value: `${request.decidedBy.name}, il ${formatDate(request.decidedAt)}` }]
                    : []),
                ]}
              />
              <div className="space-y-1.5">
                <p className={label}>Motivazione</p>
                <p className={block}>{request.message}</p>
              </div>
              {request.decisionReason && (
                <div className="space-y-1.5">
                  <p className={label}>
                    {request.status === "closed" ? "Perché è stata chiusa" : "Motivo del rifiuto"}
                  </p>
                  <p className={block}>{request.decisionReason}</p>
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard
            title="Owner del progetto"
            count={request.project ? owners.length : undefined}
            padding="flush"
            action={
              request.project ? (
                <Link
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), buttonMotion)}
                  to="/dashboard/projects/$projectId"
                  params={{ projectId: String(request.project.id) }}
                >
                  Apri progetto
                  <ArrowRight data-icon="inline-end" aria-hidden />
                </Link>
              ) : undefined
            }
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
                    <p className="truncate text-sm font-medium">{owner.name}</p>
                    <p className="truncate text-xs text-(--pn-fg-muted)">
                      {[owner.email, ownerSourceLabel[owner.source], `dal ${formatDate(owner.since)}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <SectionEmpty title="Nessuno gestisce ancora il progetto." />
            )}
          </SectionCard>
        </div>
      </PageContent>
      <ConfirmDialog
        open={approving}
        onOpenChange={setApproving}
        tone="primary"
        title="Approvare la richiesta?"
        description={
          alreadyOwner
            ? `${request.requester.name} gestisce già ${title}: la richiesta risulterà approvata.`
            : `${request.requester.name} diventa owner di ${title} e può gestirlo subito dal portale.`
        }
        confirmLabel="Approva"
        cancelLabel="Annulla"
        onConfirm={async () => {
          await approve({ data: { id: request.id, revision: request.revision } })
          await reload("Richiesta approvata.")
        }}
      />
      {rejecting && (
        <ReasonDialog
          title="Rifiuta la richiesta"
          description={`${request.requester.name} legge la motivazione nel portale.`}
          label="Rifiuta"
          danger
          onClose={() => setRejecting(false)}
          onSubmit={async (reason) => {
            await reject({ data: { id: request.id, revision: request.revision, reason: reason.trim() } })
            await reload("Richiesta rifiutata.")
          }}
        />
      )}
    </>
  )
}
