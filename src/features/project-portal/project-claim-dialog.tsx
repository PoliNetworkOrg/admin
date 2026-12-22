import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useState } from "react"

import { FormDialog, RadioCard, RadioCardGroup } from "@/components/primitives"
import { appToast } from "@/components/shell"

import { mailtoHref, whatsappHref } from "../association-portal/portal-contacts"
import { TextField } from "../association-portal/portal-ui"
import { claimMessage } from "./project-message"
import { muted } from "./project-portal-ui"
import { type ProjectSupportContacts, projectVerificationSchema } from "./project-portal.contract"
import { claimProject } from "./project-portal.functions"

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
  const [choice, setChoice] = useState<string | null>(null)
  const [email, setEmail] = useState(accountEmail)
  const [phone, setPhone] = useState("")
  const [submitting, setSubmitting] = useState(false)
  // The contact detail is checked when sending, then again when leaving the field, never while typing.
  const [contactError, setContactError] = useState<string | null>(null)
  const message = claimMessage(project.title, accountEmail)
  const writeTo = [
    ...contacts.emails.map((to) => ({ key: `write-email:${to}`, channel: "email" as const, to })),
    ...contacts.whatsapp.map((to) => ({ key: `write-whatsapp:${to}`, channel: "whatsapp" as const, to })),
  ]
  const written = writeTo.find((item) => item.key === choice)
  const verify = () =>
    projectVerificationSchema.safeParse(
      written
        ? { method: "message", channel: written.channel, to: written.to }
        : choice === "email"
          ? { method: "email", email: email.trim() }
          : { method: "phone", phone }
    )
  const contactProblem =
    choice === "phone"
      ? "Controlla il numero di telefono: da 6 a 15 cifre, con il prefisso se è estero."
      : "Controlla l’email di contatto."
  const recheck = () => {
    if (contactError) setContactError(verify().success ? null : contactProblem)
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
      dirty={!!reason || choice !== null}
      submitLabel="Invia richiesta"
      canSubmit={!!reason.trim() && choice !== null}
      onSubmit={async () => {
        const verification = verify()
        if (!verification.success) {
          setContactError(contactProblem)
          return
        }
        setContactError(null)
        setSubmitting(true)
        try {
          await claim({ data: { projectId: project.id, message: reason.trim(), verification: verification.data } })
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
        <RadioCardGroup
          label="Come possiamo verificarlo?"
          value={choice}
          onValueChange={(value) => {
            setChoice(value)
            setContactError(null)
          }}
        >
          {writeTo.map((item) => (
            <RadioCard
              key={item.key}
              value={item.key}
              label={item.channel === "email" ? `Scrivo a ${item.to}` : `Scrivo su WhatsApp al ${item.to}`}
              description={
                item.channel === "email"
                  ? "Ti prepariamo un’email: scrivi chi sei e come possiamo verificare che il progetto è tuo."
                  : "Ti prepariamo un messaggio WhatsApp: scrivi chi sei e come possiamo verificare che il progetto è tuo."
              }
            />
          ))}
          <RadioCard
            value="email"
            label="Contattami via email"
            description="Ti scriviamo all’indirizzo che indichi per verificare la richiesta."
          />
          <RadioCard
            value="phone"
            label="Contattami al mio numero"
            description="Ti scriviamo al numero che indichi per verificare la richiesta."
          />
        </RadioCardGroup>
        {/* Outside the radio: a link inside it would navigate without selecting the option. */}
        {written && (
          <>
            <p className={muted}>
              Il messaggio da solo non basta: invia anche questa richiesta, altrimenti l’IT Lead non la trova. Dopo
              l’invio il link qui sotto resta nella pagina del progetto.
            </p>
            <a
              className="inline-block text-sm break-all underline"
              href={
                written.channel === "email"
                  ? mailtoHref(written.to, message.subject, message.text)
                  : whatsappHref(written.to, message.text)
              }
              {...(written.channel === "whatsapp" && { target: "_blank", rel: "noreferrer" })}
            >
              {written.channel === "email" ? `Apri l’email per ${written.to}` : `Apri WhatsApp per ${written.to}`}
            </a>
          </>
        )}
        {choice === "email" && (
          <TextField
            label="Email di contatto"
            type="email"
            value={email}
            onChange={setEmail}
            onBlur={recheck}
            error={contactError ?? undefined}
            maxLength={320}
          />
        )}
        {choice === "phone" && (
          <TextField
            label="Numero di telefono"
            type="tel"
            value={phone}
            onChange={setPhone}
            onBlur={recheck}
            error={contactError ?? undefined}
            maxLength={40}
          />
        )}
      </fieldset>
    </FormDialog>
  )
}
