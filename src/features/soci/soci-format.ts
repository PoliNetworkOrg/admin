import type { StatusTone } from "@/components/primitives"

import type { AccountState, EndReason, FeeStatus, PaymentMethod, SocioRow } from "./types"

type Tone = { label: string; tone: StatusTone }

/** "0344": member numbers as the payment reference writes them. */
export function formatMemberNumber(number: number) {
  return String(number).padStart(4, "0")
}

/** The legal name. The alias, when there is one, is its secondary line. */
export function socioName(socio: Pick<SocioRow, "firstName" | "lastName">) {
  return `${socio.firstName} ${socio.lastName}`
}

export const SOCIO_STATUS = {
  active: { label: "Active", tone: "success" },
  ended: { label: "Ended", tone: "neutral" },
} satisfies Record<string, Tone>

export function socioStatus(socio: Pick<SocioRow, "endedOn">) {
  return socio.endedOn ? SOCIO_STATUS.ended : SOCIO_STATUS.active
}

export const END_REASON = {
  lapsed: "Lapsed",
  resigned: "Resigned",
  expelled: "Expelled",
  deceased: "Deceased",
  other: "Other",
} satisfies Record<EndReason, string>

export const ACCOUNT_STATE = {
  active: { label: "Active", tone: "success" },
  pending_deletion: { label: "Pending deletion", tone: "warning" },
  deleted: { label: "Deleted", tone: "neutral" },
} satisfies Record<AccountState, Tone>

export const FEE_STATUS = {
  due: { label: "Due", tone: "warning" },
  uploaded: { label: "To review", tone: "brand" },
  paid: { label: "Paid", tone: "success" },
  exempt: { label: "Exempt", tone: "neutral" },
} satisfies Record<FeeStatus, Tone>

export const PAYMENT_METHOD = {
  transfer: "Bank transfer",
  admission: "Paid at admission",
  other: "Other",
} satisfies Record<PaymentMethod, string>

export const MISMATCH = {
  not_in_soci: "Active, but not in the Soci group",
  still_in_soci: "Ended, but still in the Soci group",
} satisfies Record<NonNullable<SocioRow["mismatch"]>, string>

/** The bookkeeping fields still empty on a record registered from Microsoft 365. */
export function missingDetails(socio: {
  codiceFiscale: string | null
  birthDate: string | null
  birthPlace: string | null
  residence: string | null
}) {
  const missing: string[] = []
  if (!socio.codiceFiscale) missing.push("codice fiscale")
  if (!socio.birthDate || !socio.birthPlace) missing.push("birth data")
  if (!socio.residence) missing.push("residence")
  return missing
}
