import { TRPCClientError } from "@trpc/client"

import { env } from "@/env"
import type { ApiInput, ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

import type {
  AdmitExistingInput,
  AdmitInput,
  CompleteDetailsInput,
  DeleteAccountInput,
  EndInput,
  FindAccountInput,
  MarkPaidInput,
  NumberInput,
  RegisterInput,
  RejectInput,
  RestoreInput,
  ReviewInput,
  SetNumberInput,
  UpdateInput,
} from "./soci.validation"
import type {
  AccountCandidate,
  AdmitExistingResult,
  AdmitResult,
  FeeFile,
  FeesList,
  LapsePreview,
  Me,
  SetNumberResult,
  SociList,
  SocioDetail,
  SocioRow,
  Unregistered,
} from "./types"

type FeesListInput = ApiInput["soci"]["fees"]["list"]

/** The receipt as `soci.me.uploadReceipt` takes it: the file and the declared transfer. */
export type ReceiptUpload = { file: File; transferDate: string; declaredCents: number }

/** The backend's `soci.*` procedures, one method each. */
export type SociApi = {
  list: () => Promise<SociList>
  /** How many socio records are active. */
  countActive: () => Promise<number>
  /** The register entry and, for viewers with `people:read`, the socio's People record. */
  get: (input: NumberInput) => Promise<SocioDetail>
  unregistered: () => Promise<Unregistered[]>
  admit: (input: AdmitInput) => Promise<AdmitResult>
  /** One PoliNetwork account by address, and whether `admitExisting` can take it. */
  findAccount: (input: FindAccountInput) => Promise<AccountCandidate>
  admitExisting: (input: AdmitExistingInput) => Promise<AdmitExistingResult>
  register: (input: RegisterInput) => Promise<NumberInput>
  update: (input: UpdateInput) => Promise<void>
  setNumber: (input: SetNumberInput) => Promise<SetNumberResult>
  end: (input: EndInput) => Promise<void>
  restore: (input: RestoreInput) => Promise<void>
  lapsePreview: () => Promise<LapsePreview>
  pendingDeletion: () => Promise<SocioRow[]>
  deleteAccount: (input: DeleteAccountInput) => Promise<void>
  fees: {
    list: (input: FeesListInput) => Promise<FeesList>
    /** The current fee year's totals, without its fees. */
    totals: () => Promise<ApiOutput["soci"]["fees"]["totals"]>
    file: (input: { fileId: string }) => Promise<FeeFile>
    confirm: (input: ReviewInput) => Promise<void>
    reject: (input: RejectInput) => Promise<void>
    markPaid: (input: MarkPaidInput) => Promise<void>
  }
  me: {
    /** The signed-in account's socio record, or `null` when it isn't a socio's. */
    get: () => Promise<Me | null>
    uploadReceipt: (input: ReceiptUpload) => Promise<void>
    completeDetails: (input: CompleteDetailsInput) => Promise<void>
  }
}

/**
 * The lifecycle procedures (PoliNetworkOrg/backend#124), which no published `@polinetwork/backend` declares yet: a
 * backend without them answers NOT_FOUND. Drop this type, and read the shapes from the package, once it has them.
 */
type LifecycleClient = {
  members: {
    end: { mutate: (input: EndInput) => Promise<void> }
    restore: { mutate: (input: RestoreInput) => Promise<void> }
  }
  lapse: { preview: { query: () => Promise<LapsePreview> } }
  accounts: {
    pendingDeletion: { query: () => Promise<SocioRow[]> }
    delete: { mutate: (input: DeleteAccountInput) => Promise<void> }
  }
}

/** The backend's `soci.*` procedures. */
function backendSociApi(accessToken: string | null): SociApi {
  const soci = createBackendClient(accessToken).soci
  const { members, fees, me } = soci
  // SAFETY: the client is a proxy that calls any path; the backend's reply to these is typed by hand above.
  const lifecycle = soci as typeof soci & LifecycleClient

  return {
    list: () => members.list.query(),
    countActive: async () => (await members.activeCount.query()).count,
    get: (input) => members.get.query(input),
    unregistered: () => members.unregistered.query(),
    admit: (input) => members.admit.mutate(input),
    findAccount: (input) => members.findAccount.query(input),
    admitExisting: (input) => members.admitExisting.mutate(input),
    register: (input) => members.register.mutate(input),
    update: (input) => members.update.mutate(input),
    setNumber: (input) => members.setNumber.mutate(input),
    end: (input) => lifecycle.members.end.mutate(input),
    restore: (input) => lifecycle.members.restore.mutate(input),
    lapsePreview: () => lifecycle.lapse.preview.query(),
    pendingDeletion: () => lifecycle.accounts.pendingDeletion.query(),
    deleteAccount: (input) => lifecycle.accounts.delete.mutate(input),
    fees: {
      list: (input) => fees.list.query(input),
      totals: () => fees.totals.query(),
      file: (input) => fees.file.query(input),
      confirm: (input) => fees.confirm.mutate(input),
      reject: (input) => fees.reject.mutate(input),
      markPaid: (input) => fees.markPaid.mutate(input),
    },
    me: {
      get: async () => {
        try {
          return await me.get.query()
        } catch (error) {
          console.error(error)
          // No record for this account (NOT_FOUND), or an account without a Microsoft 365 identity (FORBIDDEN): not a
          // socio. Anything else is a failure the page reports.
          if (error instanceof TRPCClientError && ["NOT_FOUND", "FORBIDDEN"].includes(error.data?.code)) return null
          throw error
        }
      },
      // A FormData body travels on its own request (`httpLink`), as the backend's `receipt` input parses it.
      uploadReceipt: (input) => {
        const form = new FormData()
        form.set("file", input.file)
        form.set("transferDate", input.transferDate)
        form.set("declaredCents", String(input.declaredCents))
        return me.uploadReceipt.mutate(form)
      },
      completeDetails: (input) => me.completeDetails.mutate(input),
    },
  }
}

type SociContext = {
  agentMode: boolean
  session: { accessToken: string | null }
  permissions: readonly string[]
}

/** The Soci API for this request: the sample register in agent mode, the backend otherwise. */
export async function sociApi(context: SociContext): Promise<SociApi> {
  if (context.agentMode) {
    const { fakeSociApi } = await import("./soci.fake.server")
    return fakeSociApi({ socio: env.AGENT_SOCIO, permissions: context.permissions })
  }
  return backendSociApi(context.session.accessToken)
}
