import { useId, useState } from "react"

import {
  ConfirmDialog,
  FormDialog,
  FormField,
  InlineAlert,
  RadioCard,
  RadioCardGroup,
  SelectField,
} from "@/components/primitives"

import {
  approvedContacts,
  CONTACT_FUNCTIONS,
  CONTACT_VISIBILITIES,
  contactFunctionLabel,
  contactLimit,
  contactRemovalText,
  contactRemovedMessage,
  PHONE_PATTERN,
  PRIVACY_POLICY_URL,
  visibilityDescription,
  visibilityLabel,
} from "./portal-association-contacts"
import { TextField } from "./portal-ui"
import { type Contact, contactSchema, type Detail, type Member } from "./portal.contract"

const functionOptions = CONTACT_FUNCTIONS.map((value) => ({ value, label: contactFunctionLabel[value] }))
const NOBODY = "none"

/**
 * Shown as soon as a name or a phone number is entered: both are another person's personal data. Draft copy, to be
 * checked by the Direttivo before release.
 */
export function ContactPrivacyNotice() {
  return (
    <InlineAlert tone="info">
      Stai inserendo dati personali di un’altra persona. Inseriscili solo con il suo consenso: con visibilità Pubblico
      saranno visibili a chiunque sul sito. Un contatto non pubblico si toglie subito; uno già sul sito ci resta finché
      il Direttivo non approva la modifica e, mentre una proposta è in revisione, non si può cambiare né togliere.{" "}
      <a href={PRIVACY_POLICY_URL} target="_blank" rel="noreferrer" className="font-medium underline">
        Informativa privacy
      </a>
    </InlineAlert>
  )
}

/**
 * Confirms the removal of `contact`, saying where a copy of it stays and whether it is the one for collaborations: the
 * same words from Contatti and from the handover. `onRemove` gets the message to confirm it and throws an Italian one.
 */
export function ContactRemovalDialog({
  association: a,
  contact,
  onClose,
  onRemove,
}: {
  association: Pick<Detail, "profile" | "publishedProfile" | "collaboration">
  contact: Contact | null
  onClose: () => void
  onRemove: (contact: Contact, done: string) => Promise<void>
}) {
  const online = new Set((a.publishedProfile?.contacts ?? []).map((c) => c.id))
  return (
    <ConfirmDialog
      open={!!contact}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Eliminare il contatto?"
      description={
        contact
          ? contactRemovalText(contact, {
              approved: new Set(approvedContacts(a).map((c) => c.id)),
              online,
              collaboration: a.collaboration.contactId === contact.id,
            })
          : ""
      }
      confirmLabel="Elimina contatto"
      cancelLabel="Annulla"
      onConfirm={async () => {
        if (!contact) return
        await onRemove(contact, contactRemovedMessage(contact, online))
        onClose()
      }}
    />
  )
}

const emptyContact = (): Contact => ({
  id: crypto.randomUUID(),
  function: "presidency",
  label: "",
  email: "",
  name: "",
  phone: "",
  visibility: "associations",
  linkedSub: null,
})

/**
 * Adds or edits one contact of an association. `contact` is the one to edit, null for a new one; `contacts` the
 * association's others, for the limits (10 public, 20 others); `members` its representatives, the active ones offered
 * for "Collegato a" (a link to someone who stopped representing it stays until changed). `publicLocked`: the profile
 * proposal is under review, so a contact cannot become public. `onSave` gets the contact to save and throws an
 * Italian message to show in the dialog.
 */
export function ContactDialog({
  contact,
  contacts,
  members,
  publicLocked = false,
  onClose,
  onSave,
}: {
  contact: Contact | null
  contacts: Contact[]
  members: Member[]
  publicLocked?: boolean
  onClose: () => void
  onSave: (contact: Contact) => Promise<void>
}) {
  const [initial] = useState(() => contact ?? emptyContact())
  const [value, setValue] = useState(initial)
  const [touched, setTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const set = <K extends keyof Contact>(key: K, next: Contact[K]) =>
    setValue((current) => ({ ...current, [key]: next }))
  const functionId = useId()
  const linkId = useId()
  const formerLink =
    value.linkedSub && !members.some((m) => m.active && m.sub === value.linkedSub)
      ? [
          {
            value: value.linkedSub,
            label: `${members.find((m) => m.sub === value.linkedSub)?.name ?? "Ex referente"} (non più referente)`,
            sensitive: true,
          },
        ]
      : []
  const linkOptions = [
    { value: NOBODY, label: "Nessuno" },
    ...members.filter((m) => m.active).map((m) => ({ value: m.sub, label: m.name, sensitive: true })),
    ...formerLink,
  ]
  const emailValid = contactSchema.shape.email.safeParse(value.email.trim()).success
  const phoneValid = PHONE_PATTERN.test(value.phone)
  const limit = contactLimit(contacts, value.visibility, value.id)
  const personal = !!value.name.trim() || !!value.phone.trim()
  const visibilities = CONTACT_VISIBILITIES.filter(
    (visibility) => !(publicLocked && visibility === "public" && initial.visibility !== "public")
  )
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={contact ? "Modifica contatto" : "Aggiungi contatto"}
      description="A chi scrivere per una funzione dell’associazione. La visibilità decide chi lo vede."
      noun="contatto"
      locale="it"
      dirty={JSON.stringify(value) !== JSON.stringify(initial)}
      submitLabel={contact ? "Salva contatto" : "Aggiungi contatto"}
      canSubmit={!!value.label.trim() && emailValid && phoneValid && !limit}
      onSubmit={async () => {
        const parsed = contactSchema.safeParse(value)
        if (!parsed.success) throw new Error("Controlla i dati del contatto.")
        setSubmitting(true)
        try {
          await onSave(parsed.data)
        } finally {
          setSubmitting(false)
        }
      }}
    >
      <fieldset disabled={submitting} className="contents">
        <FormField htmlFor={functionId} label="Funzione">
          <SelectField
            id={functionId}
            value={value.function}
            options={functionOptions}
            onChange={(next) => set("function", next)}
          />
        </FormField>
        <TextField
          label="Etichetta"
          value={value.label}
          onChange={(label) => set("label", label)}
          maxLength={80}
          hint="Come compare il contatto, ad esempio «Presidenza» o «Ufficio eventi»."
        />
        <TextField
          label="Email"
          type="email"
          value={value.email}
          onChange={(email) => set("email", email)}
          onBlur={() => setTouched(true)}
          maxLength={320}
          error={touched && value.email.trim() && !emailValid ? "Inserisci un indirizzo email valido." : undefined}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Nome (facoltativo)"
            value={value.name}
            onChange={(name) => set("name", name)}
            maxLength={120}
          />
          <TextField
            label="Telefono (facoltativo)"
            type="tel"
            value={value.phone}
            onChange={(phone) => set("phone", phone)}
            maxLength={32}
            error={phoneValid ? undefined : "Usa solo cifre, spazi e + ( ) -."}
          />
        </div>
        {personal && <ContactPrivacyNotice />}
        <RadioCardGroup
          label="Visibilità"
          value={value.visibility}
          disabled={submitting}
          onValueChange={(next) => set("visibility", next)}
        >
          {visibilities.map((visibility) => (
            <RadioCard
              key={visibility}
              value={visibility}
              label={visibilityLabel[visibility]}
              description={visibilityDescription[visibility]}
            />
          ))}
        </RadioCardGroup>
        {publicLocked && initial.visibility !== "public" && (
          <p className="text-[13px] text-(--pn-fg-muted)">
            La proposta di scheda è in revisione da PoliNetwork: per rendere pubblico un contatto, ritirala prima dalla
            scheda pubblica.
          </p>
        )}
        {limit && <InlineAlert tone="warning">{limit}</InlineAlert>}
        <FormField
          htmlFor={linkId}
          label="Collegato a"
          hint="Il referente a cui si riferisce il contatto: se smette di rappresentare l’associazione, il contatto viene segnalato da aggiornare."
        >
          <SelectField
            id={linkId}
            value={value.linkedSub ?? NOBODY}
            options={linkOptions}
            onChange={(sub) => set("linkedSub", sub === NOBODY ? null : sub)}
          />
        </FormField>
      </fieldset>
    </FormDialog>
  )
}
