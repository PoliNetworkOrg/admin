import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useState } from "react"

import { FormDialog } from "@/components/primitives"
import { appToast } from "@/components/shell"

import { setPortalSupportContacts } from "./portal-review.functions"
import { TextField } from "./portal-ui"
import { type SupportContacts, supportContactsSchema } from "./portal.contract"

/** Opens a WhatsApp chat with the number, the message already typed. */
export const whatsappHref = (number: string, text: string) =>
  `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`
export const mailtoHref = (email: string, subject: string) =>
  `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}`

/** What an applicant writes to PoliNetwork about an access request. */
export const accessMessage = (associationName: string) => ({
  subject: `Richiesta di accesso a ${associationName}`,
  text: `Ciao PoliNetwork, ho chiesto di diventare referente di ${associationName}.`,
})

const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)

/** The Direttivo's editor of the contacts applicants see: one per line, empty for none. */
export function SupportContactsDialog({ contacts, onClose }: { contacts: SupportContacts; onClose: () => void }) {
  const router = useRouter()
  const save = useServerFn(setPortalSupportContacts)
  const [emails, setEmails] = useState(contacts.emails.join("\n"))
  const [whatsapp, setWhatsapp] = useState(contacts.whatsapp.join("\n"))
  // Checked when saving, never while typing.
  const [attempted, setAttempted] = useState(false)
  const parsed = supportContactsSchema.safeParse({ emails: lines(emails), whatsapp: lines(whatsapp) })
  const dirty = emails !== contacts.emails.join("\n") || whatsapp !== contacts.whatsapp.join("\n")
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Recapiti per le associazioni"
      description="Chi chiede di diventare referente può scegliere di scriverci a uno di questi recapiti. Compaiono anche come contatti per l’assistenza."
      noun="recapiti"
      locale="it"
      dirty={dirty}
      submitLabel="Salva"
      canSubmit={dirty}
      error={
        attempted && !parsed.success
          ? "Controlla i recapiti: email valide, al massimo 5 per tipo, senza ripetizioni, e i numeri con il prefisso internazionale (+39…)."
          : undefined
      }
      onSubmit={async () => {
        if (!parsed.success) {
          setAttempted(true)
          return
        }
        await save({ data: parsed.data })
        try {
          await router.invalidate({ sync: true })
          appToast.success("Recapiti salvati")
        } catch (error) {
          console.error(error)
          appToast.warning("Salvato. Non è stato possibile aggiornare la pagina: ricaricala.")
        }
        onClose()
      }}
    >
      <div className="space-y-4">
        <TextField label="Email" hint="Una per riga." value={emails} onChange={setEmails} multiline maxLength={2000} />
        <TextField
          label="Numeri WhatsApp"
          hint="Uno per riga, con il prefisso internazionale, per esempio +39 300 000 0000."
          value={whatsapp}
          onChange={setWhatsapp}
          multiline
          maxLength={300}
        />
      </div>
    </FormDialog>
  )
}

/** "Per assistenza scrivi a …": every contact, as a link that opens the email or the chat. Nothing if there are none. */
export function SupportContactsLine({
  contacts,
  associationName,
}: {
  contacts: SupportContacts
  associationName: string
}) {
  const message = accessMessage(associationName)
  const links = [
    ...contacts.emails.map((email) => (
      <a key={email} className="break-all underline" href={mailtoHref(email, message.subject)}>
        {email}
      </a>
    )),
    ...contacts.whatsapp.map((number) => (
      <span key={number}>
        su WhatsApp al{" "}
        <a className="underline" href={whatsappHref(number, message.text)} target="_blank" rel="noreferrer">
          {number}
        </a>
      </span>
    )),
  ]
  if (!links.length) return null
  return (
    <p className="text-sm text-(--pn-fg-muted)">
      Per assistenza scrivi a{" "}
      {links.map((link, index) => (
        <span key={link.key}>
          {index > 0 && (index === links.length - 1 ? " o " : ", ")}
          {link}
        </span>
      ))}{" "}
      e indica il nome dell’associazione.
    </p>
  )
}
