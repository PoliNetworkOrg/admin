import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useState } from "react"

import { FormDialog } from "@/components/primitives"
import { appToast } from "@/components/shell"

import { TextField } from "../association-portal/portal-ui"
import type { ProjectSupportContacts } from "./project-portal.types"
import { projectSupportContactsSchema } from "./project-portal.validation"
import { setProjectSupportContacts } from "./project-review.functions"

const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * The IT Lead's editor of the projects' Recapiti: one per line, empty for none. Apart from the associations' ones,
 * which the Direttivo sets.
 */
export function ProjectContactsDialog({
  contacts,
  onClose,
}: {
  contacts: ProjectSupportContacts
  onClose: () => void
}) {
  const router = useRouter()
  const save = useServerFn(setProjectSupportContacts)
  const [emails, setEmails] = useState(contacts.emails.join("\n"))
  const [whatsapp, setWhatsapp] = useState(contacts.whatsapp.join("\n"))
  const [saving, setSaving] = useState(false)
  // Checked when saving, then again when leaving a field that was wrong, never while typing.
  const [errors, setErrors] = useState<{ emails?: string; whatsapp?: string }>({})
  const check = () => ({
    emails: projectSupportContactsSchema.shape.emails.safeParse(lines(emails)).success
      ? undefined
      : "Email valide, al massimo 5, senza ripetizioni.",
    whatsapp: projectSupportContactsSchema.shape.whatsapp.safeParse(lines(whatsapp)).success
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
      title="Recapiti per i progetti"
      description="Chi chiede di gestire un progetto può scegliere di scriverci a uno di questi recapiti per farsi riconoscere. Sono separati da quelli delle associazioni."
      noun="recapiti"
      locale="it"
      dirty={dirty}
      submitLabel="Salva"
      canSubmit={dirty}
      onSubmit={async () => {
        const found = check()
        setErrors(found)
        if (found.emails || found.whatsapp) return
        // Locked until the dialog closes, reload included: an edit made meanwhile would be lost. A failed save keeps
        // the dialog open (the error propagates to FormDialog) and unlocks the fields.
        setSaving(true)
        try {
          await save({ data: { emails: lines(emails), whatsapp: lines(whatsapp) } })
          try {
            await router.invalidate({ sync: true })
            appToast.success("Recapiti salvati.")
          } catch (error) {
            console.error(error)
            appToast.warning("Recapiti salvati. Non è stato possibile aggiornare la pagina: ricaricala.")
          }
          onClose()
        } finally {
          setSaving(false)
        }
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
