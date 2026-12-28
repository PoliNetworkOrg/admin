import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useState } from "react"

import { FormDialog, Sensitive, SensitiveLink } from "@/components/primitives"
import { appToast } from "@/components/shell"

import { setPortalSupportContacts } from "./portal-review.functions"
import { TextField } from "./portal-ui"
import { type SupportContacts, supportContactsSchema } from "./portal.contract"

/** Opens a WhatsApp chat with the number, the message already typed. */
export const whatsappHref = (number: string, text: string) =>
  `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`
export const mailtoHref = (email: string, subject: string, body?: string) =>
  `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`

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
  const [saving, setSaving] = useState(false)
  // Checked when saving, then again when leaving a field that was wrong, never while typing.
  const [errors, setErrors] = useState<{ emails?: string; whatsapp?: string }>({})
  const check = () => ({
    emails: supportContactsSchema.shape.emails.safeParse(lines(emails)).success
      ? undefined
      : "Email valide, al massimo 5, senza ripetizioni.",
    whatsapp: supportContactsSchema.shape.whatsapp.safeParse(lines(whatsapp)).success
      ? undefined
      : "Al massimo 5 numeri, senza ripetizioni, ciascuno con il prefisso internazionale (+39…).",
  })
  const recheck = (field: "emails" | "whatsapp") => {
    if (errors[field]) setErrors((current) => ({ ...current, [field]: check()[field] }))
  }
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
      onSubmit={async () => {
        const found = check()
        setErrors(found)
        if (found.emails || found.whatsapp) return
        setSaving(true)
        try {
          await save({ data: { emails: lines(emails), whatsapp: lines(whatsapp) } })
        } finally {
          setSaving(false)
        }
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
      {/* Locked while saving: an edit made meanwhile would be lost when the dialog closes. */}
      <fieldset disabled={saving} className="space-y-4">
        <TextField
          label="Email"
          hint="Una per riga."
          value={emails}
          onChange={setEmails}
          onBlur={() => recheck("emails")}
          error={errors.emails}
          multiline
          maxLength={2000}
        />
        <TextField
          label="Numeri WhatsApp"
          hint="Uno per riga, con il prefisso internazionale, per esempio +39 300 000 0000."
          value={whatsapp}
          onChange={setWhatsapp}
          onBlur={() => recheck("whatsapp")}
          error={errors.whatsapp}
          multiline
          maxLength={300}
        />
      </fieldset>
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
      <SensitiveLink key={email} className="break-all underline" href={mailtoHref(email, message.subject)}>
        <Sensitive>{email}</Sensitive>
      </SensitiveLink>
    )),
    ...contacts.whatsapp.map((number) => (
      <span key={number}>
        su WhatsApp al{" "}
        <SensitiveLink className="underline" href={whatsappHref(number, message.text)} target="_blank" rel="noreferrer">
          <Sensitive>{number}</Sensitive>
        </SensitiveLink>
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
