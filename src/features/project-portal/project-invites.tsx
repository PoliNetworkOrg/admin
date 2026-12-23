import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { MailPlus, X } from "lucide-react"
import { type ReactNode, useState } from "react"

import {
  buttonMotion,
  ConfirmDialog,
  FormDialog,
  IconButton,
  InlineAlert,
  useFocusAfterRemoval,
  Sensitive,
  sensitive,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"

import { TextField } from "../association-portal/portal-ui"
import { formatDate } from "./project-portal-ui"
import { inviteProjectOwner, revokeProjectInvite } from "./project-portal.functions"
import { PROJECT_INVITE_DAYS, type ProjectInvite } from "./project-portal.types"
import { createInviteSchema } from "./project-portal.validation"

async function reload(router: ReturnType<typeof useRouter>, done: ReactNode) {
  try {
    await router.invalidate({ sync: true })
    appToast.success(done)
  } catch (error) {
    console.error(error)
    appToast.warning(<>{done} Non è stato possibile aggiornare la pagina: ricaricala.</>)
  }
}

/**
 * «Invita un owner»: the backend emails a link valid for 14 days. Accepted with the invited address it makes its account
 * an owner at once; accepted with another account it becomes a claim the IT Lead decides.
 */
export function InviteOwnerButton({
  project,
  disabled,
}: {
  project: { id: number; title: string }
  disabled: boolean
}) {
  const router = useRouter()
  const invite = useServerFn(inviteProjectOwner)
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [emailError, setEmailError] = useState<string | null>(null)
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className={buttonMotion}
        disabled={disabled}
        onClick={() => {
          setEmail("")
          setEmailError(null)
          setOpen(true)
        }}
      >
        <MailPlus data-icon="inline-start" aria-hidden />
        Invita un owner
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={`Invita un owner di ${project.title}`}
        description={`Mandiamo un’email con un link valido ${PROJECT_INVITE_DAYS} giorni. Chi accetta con l’account che usa questo indirizzo gestisce subito il progetto; con un altro account, l’IT Lead verifica la richiesta.`}
        noun="invito"
        locale="it"
        dirty={email !== ""}
        submitLabel="Invia invito"
        canSubmit={!!email.trim()}
        onSubmit={async () => {
          const parsed = createInviteSchema.safeParse({ projectId: project.id, email: email.trim() })
          if (!parsed.success) {
            setEmailError("Controlla l’indirizzo email.")
            return
          }
          setEmailError(null)
          await invite({ data: parsed.data })
          await reload(router, sensitive`Invito inviato a ${parsed.data.email}.`)
          setOpen(false)
        }}
      >
        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          error={emailError ?? undefined}
          hint="Serve solo a recapitare l’invito: la vedono gli owner del progetto e l’IT Lead."
          maxLength={320}
        />
      </FormDialog>
    </>
  )
}

/**
 * The project's open invitations, inside its Owner card: each holds one of the owners' places until it is accepted,
 * revoked or expires. Owners and the IT Lead revoke them.
 */
export function PendingInvites({
  project,
  invites,
}: {
  project: { id: number; title: string }
  /** Null when they could not be read. */
  invites: ProjectInvite[] | null
}) {
  const unlessPrivate = useUnlessPrivate()
  const router = useRouter()
  const revoke = useServerFn(revokeProjectInvite)
  const [revoking, setRevoking] = useState<ProjectInvite | null>(null)
  const focus = useFocusAfterRemoval<HTMLDivElement>("li")
  return (
    <>
      {/* Rendered without invitations too: it takes the focus when the last one is revoked. */}
      <div
        ref={focus.surfaceRef}
        tabIndex={-1}
        role="group"
        aria-label={invites?.length === 0 ? "Nessun invito in attesa" : "Inviti in attesa"}
        className="outline-none"
      >
        {invites === null ? (
          <div className="border-t border-(--pn-line) p-4">
            <InlineAlert tone="warning">Impossibile leggere gli inviti in attesa. Ricarica la pagina.</InlineAlert>
          </div>
        ) : invites.length ? (
          <div className="border-t border-(--pn-line)">
            <p className="px-4 pt-3 pb-1 text-[13px] font-medium text-(--pn-fg-muted)">
              Inviti in attesa ({invites.length})
            </p>
            <ul aria-label={`Inviti in attesa per ${project.title}`}>
              {invites.map((invite) => (
                <li
                  key={invite.id}
                  className="flex min-h-14 items-center gap-3 border-b border-(--pn-line) px-4 py-2 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      <Sensitive>{invite.email}</Sensitive>
                    </p>
                    <p className="truncate text-xs text-(--pn-fg-muted)">
                      Invitato da <Sensitive>{invite.invitedBy.name}</Sensitive> il {formatDate(invite.createdAt)} ·
                      scade il {formatDate(invite.expiresAt)}
                    </p>
                  </div>
                  <IconButton
                    label={unlessPrivate(`Revoca l’invito a ${invite.email}`, "Revoca l’invito")}
                    icon={X}
                    onClick={(event) => {
                      focus.capture(event.currentTarget)
                      setRevoking(invite)
                    }}
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null)
        }}
        finalFocus={focus.target}
        title="Revocare l’invito?"
        description={
          revoking
            ? sensitive`Il link inviato a ${revoking.email} smette subito di funzionare. Lo stesso indirizzo si può invitare di nuovo 24 ore dopo l’ultimo invito.`
            : ""
        }
        confirmLabel="Revoca invito"
        cancelLabel="Annulla"
        onConfirm={async () => {
          if (!revoking) return
          await revoke({ data: { id: revoking.id } })
          await reload(router, "Invito revocato.")
        }}
      />
    </>
  )
}
