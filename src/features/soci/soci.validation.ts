import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"

import { codiceFiscaleProblem, matchesBirthDate, normalizeCodiceFiscale } from "./codice-fiscale.ts"
import { MAIL_DOMAIN } from "./mailbox.ts"
import { SELF_FIELDS } from "./types.ts"

type Input = ApiInput["soci"]

/**
 * The inputs of the `soci.*` procedures, as the dashboard's server functions and forms validate them before the backend
 * validates them again: each is checked against the backend's input type at compile time (`ApiInput`). The responses'
 * types are in `types.ts`.
 */

/** The part before `@polinetwork.org`: lowercase letters, digits, and single dots or hyphens between them. */
const localPartSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(64)
  .regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, "Only lowercase letters, digits, dots and hyphens")

/** The new account's address: `firstname.lastname`, or a custom part before `@polinetwork.org`. */
const mailboxSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("standard") }),
  z.object({ kind: z.literal("custom"), localPart: localPartSchema }),
])

export const memberNumberSchema = z.number().int().positive().max(999_999)

const CODICE_FISCALE_MESSAGES = {
  format: "Not a codice fiscale: 16 letters and digits in the official pattern.",
  check: "The codice fiscale's last character doesn't match: check it for typos.",
  date: "The codice fiscale encodes a birth date that doesn't exist.",
} as const

/** Upper-cased and without spaces; format, omocodia and check character validated. */
export const codiceFiscaleSchema = z
  .string()
  .transform(normalizeCodiceFiscale)
  .superRefine((code, ctx) => {
    const problem = codiceFiscaleProblem(code)
    if (problem) ctx.addIssue({ code: "custom", message: CODICE_FISCALE_MESSAGES[problem] })
  })

const dateSchema = z.iso.date()
const text = (max: number) => z.string().trim().min(1).max(max)
/** A name as written on an identity document. */
const legalName = text(80)
/** International format: `+`, the country code and the number, e.g. `+393331234567`. */
export const phoneSchema = z
  .string()
  .transform((value) => value.replace(/[\s().-]/g, ""))
  .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, "A phone number in international format, e.g. +39 333 123 4567"))

/** A PoliNetwork address, written whole or as the part before `@polinetwork.org`. */
export const accountMailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((mail) => (mail.endsWith(`@${MAIL_DOMAIN}`) ? mail.slice(0, -MAIL_DOMAIN.length - 1) : mail))
  .pipe(localPartSchema)
  .transform((localPart) => `${localPart}@${MAIL_DOMAIN}`)

export const findAccountInputSchema = z.object({ mail: accountMailSchema }) satisfies z.ZodType<
  Input["members"]["findAccount"]
>
export type FindAccountInput = z.output<typeof findAccountInputSchema>

const blankToNull = (value: string | null | undefined) => (value === undefined || value === "" ? null : value)
const optional = <T extends z.ZodType<string, string>>(schema: T) =>
  z
    .union([z.literal(""), schema])
    .nullish()
    .transform(blankToNull)

function detailsInput<R extends boolean>(required: R) {
  const field = (schema: z.ZodType<string, string>) => (required ? schema : optional(schema))
  return z
    .object({
      firstName: legalName,
      lastName: legalName,
      alias: optional(text(80)),
      codiceFiscale: required ? codiceFiscaleSchema : optional(codiceFiscaleSchema),
      birthDate: field(dateSchema),
      birthPlace: field(text(120)),
      // Fits the longest line migration 0034 could assemble from the old parts (200 + 16 + 120 + province + country).
      residence: field(text(350)),
      phone: optional(phoneSchema),
    })
    .superRefine((d, ctx) => {
      if (d.codiceFiscale && d.birthDate && !matchesBirthDate(d.codiceFiscale, d.birthDate))
        ctx.addIssue({
          code: "custom",
          path: ["birthDate"],
          message: "The birth date doesn't match the codice fiscale.",
        })
    })
}

/** Everything required but the alias and the phone: for admitting a new socio. */
export const requiredDetailsSchema = detailsInput(true)
/** Only the legal name required: for a socio registered afterwards, and for edits. Empty strings mean unknown. */
export const optionalDetailsSchema = detailsInput(false)

// Becomes the Entra display name and mail nickname.
const accountName = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[\p{L}\p{M}' -]+$/u, "Only letters, spaces, apostrophes and hyphens")

export const admitInputSchema = z.object({
  /** The Microsoft 365 account to create, as in today's form. */
  account: z.object({
    firstName: accountName,
    lastName: accountName,
    mailbox: mailboxSchema.default({ kind: "standard" }),
    /** Where the credentials go. Not stored. */
    sendEmailTo: z.email(),
  }),
  number: memberNumberSchema,
  details: requiredDetailsSchema,
  admittedOn: dateSchema,
}) satisfies z.ZodType<Input["members"]["admit"]>
export type AdmitInput = z.output<typeof admitInputSchema>

export const registerInputSchema = z.object({
  /** An account already in the Soci group, without a record. */
  entraObjectId: z.string().min(1).max(128),
  /**
   * Required only when the account has no member number in Microsoft 365, which then gets this one. Otherwise it
   * may be left out, and must match the account's.
   */
  number: memberNumberSchema.optional(),
  details: optionalDetailsSchema,
  admittedOn: dateSchema,
}) satisfies z.ZodType<Input["members"]["register"]>
export type RegisterInput = z.output<typeof registerInputSchema>

/** Admits someone who already has a PoliNetwork account: the account joins Soci, nothing is created. */
export const admitExistingInputSchema = z.object({
  /** A PoliNetwork account outside the Soci group, without a record. */
  entraObjectId: z.string().min(1).max(128),
  /** As in `register`: required only when the account has no member number in Microsoft 365. */
  number: memberNumberSchema.optional(),
  details: requiredDetailsSchema,
  admittedOn: dateSchema,
}) satisfies z.ZodType<Input["members"]["admitExisting"]>
export type AdmitExistingInput = z.output<typeof admitExistingInputSchema>

export const numberInputSchema = z.object({ number: memberNumberSchema }) satisfies z.ZodType<Input["members"]["get"]>
export type NumberInput = z.output<typeof numberInputSchema>

export const updateInputSchema = z.object({
  number: memberNumberSchema,
  details: optionalDetailsSchema,
  admittedOn: dateSchema,
}) satisfies z.ZodType<Input["members"]["update"]>
export type UpdateInput = z.output<typeof updateInputSchema>

export const setNumberInputSchema = z.object({
  number: memberNumberSchema,
  newNumber: memberNumberSchema,
  /** Emails the new number there, as Microsoft 365 › Members did. */
  notifyEmail: z.email().optional(),
}) satisfies z.ZodType<Input["members"]["setNumber"]>
export type SetNumberInput = z.output<typeof setNumberInputSchema>

// Ending a membership. Not checked against `ApiInput`: `@polinetwork/backend` doesn't have these procedures yet
// (PoliNetworkOrg/backend#124). The dialogs show these messages as they are.

export const deleteAccountInputSchema = z.object({ entraObjectId: z.string().min(1).max(128) })
export type DeleteAccountInput = z.output<typeof deleteAccountInputSchema>

/** Ends membership immediately; `endedOn` is the date recorded in the Libro Soci. */
export const endInputSchema = z.object({
  number: memberNumberSchema,
  endedOn: z.iso.date("Choose the end date."),
  endReason: z.enum(["resigned", "expelled", "deceased", "other"], "Choose a reason."),
  endNote: optional(z.string().trim().max(500)),
})
export type EndInput = z.output<typeof endInputSchema>

/** Corrects a mistaken end while the Microsoft 365 account still exists. */
export const restoreInputSchema = z.object({
  number: memberNumberSchema,
  reason: z.string().trim().min(1, "Say why the end was a mistake.").max(500),
})
export type RestoreInput = z.output<typeof restoreInputSchema>

// Fees.

export const feeYearSchema = z.number().int().min(2000).max(2100)

export const feeRefInputSchema = z.object({ number: memberNumberSchema, year: feeYearSchema })
export type FeeRefInput = z.output<typeof feeRefInputSchema>

/** The receipt the Direttivo reviewed: a newer upload in the meantime makes the review fail rather than apply to it. */
export const reviewInputSchema = feeRefInputSchema.extend({ fileId: z.uuid() }) satisfies z.ZodType<
  Input["fees"]["confirm"]
>
export type ReviewInput = z.output<typeof reviewInputSchema>

export const rejectInputSchema = reviewInputSchema.extend({ reason: text(500) }) satisfies z.ZodType<
  Input["fees"]["reject"]
>
export type RejectInput = z.output<typeof rejectInputSchema>

export const markPaidInputSchema = feeRefInputSchema.extend({
  paidOn: dateSchema,
  method: z.enum(["transfer", "other"]),
  note: optional(text(500)),
}) satisfies z.ZodType<Input["fees"]["markPaid"]>
export type MarkPaidInput = z.output<typeof markPaidInputSchema>

export const fileInputSchema = z.object({ fileId: z.uuid() }) satisfies z.ZodType<Input["fees"]["file"]>

// My area.

export const receiptInputSchema = z.object({
  /** The day of the transfer, not after today. */
  transferDate: dateSchema,
  declaredCents: z.coerce.number().int().positive().max(100_000),
})
export type ReceiptInput = z.output<typeof receiptInputSchema>

export const completeDetailsInputSchema = z
  .object({
    codiceFiscale: optional(codiceFiscaleSchema),
    birthDate: optional(dateSchema),
    birthPlace: optional(text(120)),
    residence: optional(text(350)),
    phone: optional(phoneSchema),
  })
  .refine((d) => SELF_FIELDS.some((key) => d[key] !== null), "Fill in at least one field.") satisfies z.ZodType<
  Input["me"]["completeDetails"]
>
export type CompleteDetailsInput = z.output<typeof completeDetailsInputSchema>
