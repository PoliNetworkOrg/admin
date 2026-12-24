import type {
  SociAccountSocio,
  SociAdmitResult,
  SocioActivity as BackendSocioActivity,
  SocioDetails as BackendSocioDetails,
  SociList as BackendSociList,
  SociMemberDetail,
  SocioRecord as BackendSocioRecord,
  SocioRow as BackendSocioRow,
  SociSetNumberResult,
  SociUnregistered,
} from "@polinetwork/backend"

import type { ApiOutput } from "@/lib/api/types"

import { everyMember } from "../../lib/api/every-member.ts"

/**
 * The `soci.*` procedures' shapes, from `@polinetwork/backend` (the backend's `src/soci/contract.ts`). Inputs the
 * dashboard validates itself are in `soci.validation.ts`.
 */

type Soci = ApiOutput["soci"]

/** `soci.members.list`: the register; `inSoci` and `mismatch` are unknown while `directoryAvailable` is false. */
export type SociList = BackendSociList
/** One row of the register. */
export type SocioRow = BackendSocioRow
/** A register entry with its bookkeeping data, activity (newest first) and fees (newest year first). */
export type SocioRecord = BackendSocioRecord
export type SocioActivity = BackendSocioActivity
/**
 * `soci.members.get`: a register entry and, for viewers with `people:read`, the socio's People record, `null` when none
 * is linked to their account; absent without `people:read`.
 */
export type SocioDetail = SociMemberDetail
/** The bookkeeping data of `members.register` and `members.update`; `null` means unknown. */
export type SocioDetails = BackendSocioDetails
/** One socio's fee for one fee year. Amounts are in cents. */
export type Fee = SocioRecord["fees"][number]
/** A member of the Soci group in Microsoft 365 without a record. */
export type Unregistered = SociUnregistered
/** `soci.members.findAccount`: one PoliNetwork account by address, and whether `members.admitExisting` can take it. */
export type AccountCandidate = Soci["members"]["findAccount"]
export type AdmitResult = SociAdmitResult
export type AdmitExistingResult = Soci["members"]["admitExisting"]
export type SetNumberResult = SociSetNumberResult
export type FeesList = Soci["fees"]["list"]
export type FeeFile = Soci["fees"]["file"]
/** `soci.me.get`: the signed-in account's socio record. */
export type Me = Soci["me"]["get"]
/**
 * `soci.lapse.preview`: who would lapse for an unpaid fee. Declared here until `@polinetwork/backend` has the procedure
 * (PoliNetworkOrg/backend#124).
 */
export type LapsePreview = {
  enabled: boolean
  /** Today, or 1 January during December's advance warning. */
  evaluatedOn: string
  members: (Pick<SocioRow, "number" | "firstName" | "lastName" | "alias" | "mailbox"> & {
    year: number
    endedOn: string
  })[]
}

/** The register entry of a PoliNetwork account, as People's person page shows it. Only for viewers with `soci:read`. */
export type AccountSocio = SociAccountSocio

/** How a socio's status ended. `lapsed` is set only by the automatic lapse. */
export type EndReason = NonNullable<SocioRow["endReason"]>
/** The Microsoft 365 account behind the record. */
export type AccountState = SocioRow["accountState"]
/** A fee year's state for one socio. `uploaded` is "To review" in the dashboard. */
export type FeeStatus = Fee["status"]
/** How a fee was paid. `admission` is set only by admitting or registering a socio. */
export type PaymentMethod = NonNullable<Fee["payment"]>["method"]
/** A field a socio may fill in themselves, while it is empty. */
export type SelfField = Me["missing"][number]

/** The fields a socio may fill in themselves, in the form's order. */
export const SELF_FIELDS = everyMember<SelfField>()(["codiceFiscale", "birthDate", "birthPlace", "residence", "phone"])
