import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useState } from "react"

import { FormDialog } from "@/components/primitives"
import { appToast } from "@/components/shell"

import { TextField } from "../association-portal/portal-ui"
import { claimMessage } from "./project-message"
import type { ProjectSupportContacts } from "./project-portal.contract"
import { claimProject } from "./project-portal.functions"
import { VerificationFields, verificationOf, verificationState } from "./project-verification"

/** The backend's limit for a claim's motivation. */
const MESSAGE_MAX_LENGTH = 1000

/**
 * «Gestisci questo progetto»: a private motivation and how the IT Lead can verify it, as for an association's access
 * request: write to one of the projects' Recapiti (offered only when there are some), or be contacted by email or phone.
 */
export function ClaimDialog({
  project,
  accountEmail,
  contacts,
  onClose,
}: {
  project: { id: number; title: string; hasOwners: boolean }
  accountEmail: string
  contacts: ProjectSupportContacts
  onClose: () => void
}) {
  const router = useRouter()
  const claim = useServerFn(claimProject)
  const [reason, setReason] = useState("")
  const [verifying, setVerifying] = useState(() => verificationState(null, contacts, accountEmail))
  const [submitting, setSubmitting] = useState(false)
  // The contact detail is checked when sending, then again when leaving the field, never while typing.
  const [contactError, setContactError] = useState<string | null>(null)
  const recheck = () => {
    if (contactError) setContactError(verificationOf(verifying, contacts).problem)
  }
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Gestisci ${project.title}`}
      description={
        project.hasOwners
          ? "Il progetto ha già degli owner: l’IT Lead verifica che anche tu ne faccia parte. Puoi seguire la richiesta nel portale."
          : "Spiega chi sei e perché il progetto è tuo, poi scegli come verificarlo. L’IT Lead valuta la richiesta."
      }
      noun="richiesta"
      locale="it"
      dirty={!!reason || verifying.choice !== null}
      submitLabel="Invia richiesta"
      canSubmit={!!reason.trim() && verifying.choice !== null}
      onSubmit={async () => {
        const { verification, problem } = verificationOf(verifying, contacts)
        if (!verification) {
          setContactError(problem)
          return
        }
        setContactError(null)
        setSubmitting(true)
        try {
          await claim({ data: { projectId: project.id, message: reason.trim(), verification } })
        } finally {
          setSubmitting(false)
        }
        try {
          await router.invalidate({ sync: true })
          appToast.success("Richiesta inviata.")
        } catch (error) {
          console.error(error)
          appToast.warning("Richiesta inviata. Non è stato possibile aggiornare la pagina: ricaricala.")
        }
        onClose()
      }}
    >
      <fieldset disabled={submitting} className="space-y-4">
        <TextField
          label="Chi sei e che ruolo hai nel progetto?"
          hint="La legge solo l’IT Lead. Se una pagina del progetto ti nomina (un repository, un sito), inserisci il link."
          value={reason}
          onChange={setReason}
          multiline
          maxLength={MESSAGE_MAX_LENGTH}
        />
        <VerificationFields
          state={verifying}
          onChange={(next) => {
            if (next.choice !== verifying.choice) setContactError(null)
            setVerifying(next)
          }}
          contacts={contacts}
          message={claimMessage(project.title, accountEmail)}
          error={contactError}
          onBlur={recheck}
        />
      </fieldset>
    </FormDialog>
  )
}
