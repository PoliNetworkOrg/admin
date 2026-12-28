import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { LogOut, Trash2, UserPlus } from "lucide-react"
import { type ReactNode, useState } from "react"

import {
  buttonMotion,
  ConfirmDialog,
  FormDialog,
  IconButton,
  InlineAlert,
  SectionCard,
  SectionEmpty,
  Sensitive,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"

import { TextField } from "../association-portal/portal-ui"
import { placesTaken } from "./project-claim-state"
import { InviteOwnerButton, PendingInvites } from "./project-invites"
import { formatDate, ownerSourceLabel } from "./project-portal-ui"
import { leaveProject } from "./project-portal.functions"
import { MAX_PROJECT_OWNERS, type ProjectInvite, type ProjectOwner } from "./project-portal.types"
import { addOwnerSchema } from "./project-portal.validation"
import { addProjectOwner, removeProjectOwner } from "./project-review.functions"

type Owner = ProjectOwner & { email?: string | null }

async function reload(router: ReturnType<typeof useRouter>, done: string) {
  try {
    await router.invalidate({ sync: true })
    appToast.success(done)
  } catch (error) {
    console.error(error)
    appToast.warning(`${done} Non è stato possibile aggiornare la pagina: ricaricala.`)
  }
}

function OwnerRow({ owner, you, action }: { owner: Owner; you: boolean; action?: ReactNode }) {
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-(--pn-line) px-4 py-2 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          <Sensitive>{owner.name}</Sensitive>
          {you && <span className="font-normal text-(--pn-fg-muted)"> (tu)</span>}
        </p>
        <p className="truncate text-xs text-(--pn-fg-muted)">
          {owner.email && (
            <>
              <Sensitive>{owner.email}</Sensitive> ·{" "}
            </>
          )}
          {ownerSourceLabel[owner.source]} · dal {formatDate(owner.since)}
        </p>
      </div>
      {action}
    </li>
  )
}

/** «Lascia il progetto»: the viewer stops managing it at once, even as its last owner. */
function LeaveButton({ project, last }: { project: { id: number; title: string }; last: boolean }) {
  const router = useRouter()
  const leave = useServerFn(leaveProject)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" className={buttonMotion} onClick={() => setOpen(true)}>
        <LogOut data-icon="inline-start" aria-hidden />
        Lascia il progetto
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Lasciare il progetto?"
        description={
          last
            ? `Sei l’unico owner: ${project.title} resta pubblicato, ma nessuno lo gestirà dal portale finché l’IT Lead non approva una nuova richiesta.`
            : `Non potrai più gestire ${project.title} dal portale. Per tornare a gestirlo dovrai inviare una nuova richiesta.`
        }
        confirmLabel="Lascia il progetto"
        cancelLabel="Annulla"
        onConfirm={async () => {
          await leave({ data: { projectId: project.id } })
          await reload(router, "Hai lasciato il progetto.")
        }}
      />
    </>
  )
}

const fullDescription = (invites: ProjectInvite[] | null) =>
  invites?.length
    ? `Owner e inviti in attesa sono già ${MAX_PROJECT_OWNERS}, il massimo.`
    : `Il progetto ha già ${MAX_PROJECT_OWNERS} owner, il massimo.`

/** What an owner sees: the other owners, the open invitations, «Invita un owner» and «Lascia il progetto». */
export function OwnersCard({
  project,
  owners,
  invites,
  viewerSub,
}: {
  project: { id: number; title: string }
  owners: ProjectOwner[]
  /** Null when they could not be read. */
  invites: ProjectInvite[] | null
  viewerSub: string
}) {
  const full = placesTaken(owners.length, invites) >= MAX_PROJECT_OWNERS
  return (
    <SectionCard
      title="Owner"
      count={owners.length}
      padding="flush"
      description={full ? fullDescription(invites) : undefined}
      action={
        <div className="flex flex-wrap gap-2">
          <LeaveButton project={project} last={owners.length <= 1} />
          <InviteOwnerButton project={project} disabled={full} />
        </div>
      }
    >
      <ul aria-label={`Owner di ${project.title}`}>
        {owners.map((owner) => (
          <OwnerRow key={owner.sub} owner={owner} you={owner.sub === viewerSub} />
        ))}
      </ul>
      <PendingInvites project={project} invites={invites} />
    </SectionCard>
  )
}

/**
 * The IT Lead's «Owner» card: every owner with the account's address, added by email or removed at once, and the open
 * invitations, sent or revoked. Adding an account approves its claim on the project, if one is waiting.
 */
export function ManagedOwnersCard({
  project,
  owners,
  invites,
  viewerSub,
  mine,
}: {
  /** `owners`: as the project itself says them to its owners and the IT Lead. */
  project: { id: number; title: string; owners: ProjectOwner[] | null }
  /** Null when they could not be read. */
  owners: Owner[] | null
  /** Null when they could not be read. */
  invites: ProjectInvite[] | null
  viewerSub: string
  mine: boolean
}) {
  const router = useRouter()
  const add = useServerFn(addProjectOwner)
  const remove = useServerFn(removeProjectOwner)
  const [adding, setAdding] = useState(false)
  const [email, setEmail] = useState("")
  const [emailError, setEmailError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<Owner | null>(null)
  const unlessPrivate = useUnlessPrivate()
  const full = placesTaken(owners?.length ?? 0, invites) >= MAX_PROJECT_OWNERS
  return (
    <>
      <SectionCard
        title="Owner"
        count={owners?.length}
        padding="flush"
        description={full ? fullDescription(invites) : undefined}
        action={
          <div className="flex flex-wrap gap-2">
            {mine && <LeaveButton project={project} last={project.owners?.length === 1} />}
            {owners && <InviteOwnerButton project={project} disabled={full} />}
            {owners && (
              <Button
                size="sm"
                className={buttonMotion}
                // Not `full`: someone invited may still be added, in the place their invitation holds.
                disabled={owners.length >= MAX_PROJECT_OWNERS}
                onClick={() => {
                  setEmail("")
                  setEmailError(null)
                  setAdding(true)
                }}
              >
                <UserPlus data-icon="inline-start" aria-hidden />
                Aggiungi owner
              </Button>
            )}
          </div>
        }
      >
        {owners === null ? (
          <div className="p-4">
            <InlineAlert tone="warning">Impossibile leggere gli owner del progetto. Ricarica la pagina.</InlineAlert>
          </div>
        ) : owners.length ? (
          <ul aria-label={`Owner di ${project.title}`}>
            {owners.map((owner) => (
              <OwnerRow
                key={owner.sub}
                owner={owner}
                you={owner.sub === viewerSub}
                action={
                  <IconButton
                    label={unlessPrivate(`Rimuovi ${owner.name}`, "Rimuovi owner")}
                    icon={Trash2}
                    tone="danger"
                    onClick={() => setRemoving(owner)}
                  />
                }
              />
            ))}
          </ul>
        ) : (
          <SectionEmpty
            title="Nessuno gestisce il progetto"
            hint="Aggiungi un owner con l’email del suo account, invitalo, o approva una richiesta di gestione."
          />
        )}
        <PendingInvites project={project} invites={invites} />
      </SectionCard>
      <FormDialog
        open={adding}
        onOpenChange={setAdding}
        title={`Aggiungi un owner a ${project.title}`}
        description="L’account che usa questo indirizzo gestisce subito il progetto. Se aveva chiesto di gestirlo, la sua richiesta viene approvata; un invito in attesa allo stesso indirizzo viene revocato."
        noun="owner"
        locale="it"
        dirty={email !== ""}
        submitLabel="Aggiungi owner"
        canSubmit={!!email.trim()}
        onSubmit={async () => {
          const parsed = addOwnerSchema.safeParse({ projectId: project.id, email: email.trim() })
          if (!parsed.success) {
            setEmailError("Controlla l’indirizzo email.")
            return
          }
          setEmailError(null)
          await add({ data: parsed.data })
          await reload(router, "Owner aggiunto.")
          setAdding(false)
        }}
      >
        <TextField
          label="Email dell’account"
          type="email"
          value={email}
          onChange={setEmail}
          error={emailError ?? undefined}
          maxLength={320}
        />
      </FormDialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title="Rimuovere l’owner?"
        description={
          removing ? (
            <>
              <Sensitive>{removing.name}</Sensitive> non potrà più gestire {project.title} dal portale. Per tornare a
              gestirlo dovrà inviare una nuova richiesta. Tutti gli inviti ancora aperti per il progetto vengono
              annullati: chi serve ancora va invitato di nuovo.
            </>
          ) : (
            ""
          )
        }
        confirmLabel="Rimuovi owner"
        cancelLabel="Annulla"
        onConfirm={async () => {
          if (!removing) return
          await remove({ data: { projectId: project.id, sub: removing.sub } })
          await reload(router, "Owner rimosso.")
        }}
      />
    </>
  )
}
