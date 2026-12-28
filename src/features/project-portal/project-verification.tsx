import { useId } from "react"

import { RadioCard, RadioCardGroup, sensitive, SensitiveLink } from "@/components/primitives"

import { mailtoHref, whatsappHref } from "../association-portal/portal-contacts"
import { TextField } from "../association-portal/portal-ui"
import { muted } from "./project-portal-ui"
import type { ProjectSupportContacts } from "./project-portal.types"
import { type ProjectVerification, projectVerificationSchema } from "./project-portal.validation"

/** The choice as typed: a Recapito to write to (`write-email:<to>`), or `email`/`phone` to be contacted at. */
export type VerificationState = { choice: string | null; email: string; phone: string }

function recapiti(contacts: ProjectSupportContacts) {
  return [
    ...contacts.emails.map((to) => ({ key: `write-email:${to}`, channel: "email" as const, to })),
    ...contacts.whatsapp.map((to) => ({ key: `write-whatsapp:${to}`, channel: "whatsapp" as const, to })),
  ]
}

/** The choice a saved verification makes; one naming a Recapito no longer listed is no choice. */
export function verificationState(
  saved: ProjectVerification | null,
  contacts: ProjectSupportContacts,
  accountEmail: string
): VerificationState {
  const email = saved?.method === "email" ? saved.email : accountEmail
  const phone = saved?.method === "phone" ? saved.phone : ""
  if (saved?.method !== "message") return { choice: saved?.method ?? null, email, phone }
  const listed = recapiti(contacts).find((item) => item.channel === saved.channel && item.to === saved.to)
  return { choice: listed?.key ?? null, email, phone }
}

/**
 * The verification the state says: null when none is chosen, `undefined` (with the problem to show) when the contact
 * detail typed is not valid.
 */
export function verificationOf(
  state: VerificationState,
  contacts: ProjectSupportContacts
): { verification: ProjectVerification | null; problem: null } | { verification: undefined; problem: string } {
  if (state.choice === null) return { verification: null, problem: null }
  const written = recapiti(contacts).find((item) => item.key === state.choice)
  const parsed = projectVerificationSchema.safeParse(
    written
      ? { method: "message", channel: written.channel, to: written.to }
      : state.choice === "email"
        ? { method: "email", email: state.email.trim() }
        : { method: "phone", phone: state.phone }
  )
  if (parsed.success) return { verification: parsed.data, problem: null }
  return {
    verification: undefined,
    problem:
      state.choice === "phone"
        ? "Controlla il numero di telefono: da 6 a 15 cifre, con il prefisso se è estero."
        : "Controlla l’email di contatto.",
  }
}

/**
 * «Come possiamo verificarlo?»: write to one of the projects' Recapiti (offered only when there are some), or be
 * contacted by email or phone, as for an association's access request.
 */
export function VerificationFields({
  state,
  onChange,
  contacts,
  message,
  error,
  choiceError,
  onBlur,
  label = "Come possiamo verificarlo?",
}: {
  state: VerificationState
  onChange: (state: VerificationState) => void
  contacts: ProjectSupportContacts
  /** What the prepared email or WhatsApp message says. */
  message: { subject: string; text: string }
  /** The contact detail's problem, shown under its field. */
  error?: string | null
  /** Why a choice is needed, when none was made. */
  choiceError?: string | null
  onBlur?: () => void
  label?: string
}) {
  const choiceErrorId = useId()
  const writeTo = recapiti(contacts)
  const written = writeTo.find((item) => item.key === state.choice)
  return (
    <>
      <RadioCardGroup
        label={label}
        value={state.choice}
        onValueChange={(choice) => onChange({ ...state, choice })}
        invalid={!!choiceError}
        describedBy={choiceError ? choiceErrorId : undefined}
      >
        {writeTo.map((item) => (
          <RadioCard
            key={item.key}
            value={item.key}
            label={
              item.channel === "email" ? sensitive`Scrivo a ${item.to}` : sensitive`Scrivo su WhatsApp al ${item.to}`
            }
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
      {choiceError && (
        <p id={choiceErrorId} role="alert" className="text-xs text-(--pn-danger-fg)">
          {choiceError}
        </p>
      )}
      {/* Outside the radio: a link inside it would navigate without selecting the option. */}
      {written && (
        <>
          <p className={muted}>
            Il messaggio da solo non basta: invia anche questa richiesta, altrimenti l’IT Lead non la trova. Dopo
            l’invio il link qui sotto resta tra le tue richieste.
          </p>
          <SensitiveLink
            className="inline-block text-sm break-all underline"
            href={
              written.channel === "email"
                ? mailtoHref(written.to, message.subject, message.text)
                : whatsappHref(written.to, message.text)
            }
            {...(written.channel === "whatsapp" && { target: "_blank", rel: "noreferrer" })}
          >
            {written.channel === "email"
              ? sensitive`Apri l’email per ${written.to}`
              : sensitive`Apri WhatsApp per ${written.to}`}
          </SensitiveLink>
        </>
      )}
      {state.choice === "email" && (
        <TextField
          label="Email di contatto"
          type="email"
          value={state.email}
          onChange={(email) => onChange({ ...state, email })}
          onBlur={onBlur}
          error={error ?? undefined}
          maxLength={320}
        />
      )}
      {state.choice === "phone" && (
        <TextField
          label="Numero di telefono"
          type="tel"
          value={state.phone}
          onChange={(phone) => onChange({ ...state, phone })}
          onBlur={onBlur}
          error={error ?? undefined}
          maxLength={40}
        />
      )}
    </>
  )
}
