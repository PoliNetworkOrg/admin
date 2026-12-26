import { TRPCClientError } from "@trpc/client"

import { env } from "@/env"
import type { ApiInput, ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

import type {
  AdmitExistingInput,
  AdmitInput,
  CompleteDetailsInput,
  FindAccountInput,
  MarkPaidInput,
  NumberInput,
  RegisterInput,
  RejectInput,
  ReviewInput,
  SendGreetingsInput,
  SetNumberInput,
  UpdateInput,
} from "./soci.validation"
import type {
  AccountCandidate,
  AdmitExistingResult,
  AdmitResult,
  FeeFile,
  FeesList,
  Me,
  SeasonGreetings,
  SetNumberResult,
  SociList,
  SocioDetail,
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
  fees: {
    list: (input: FeesListInput) => Promise<FeesList>
    /** The current fee year's totals, without its fees. */
    totals: () => Promise<ApiOutput["soci"]["fees"]["totals"]>
    file: (input: { fileId: string }) => Promise<FeeFile>
    confirm: (input: ReviewInput) => Promise<void>
    reject: (input: RejectInput) => Promise<void>
    markPaid: (input: MarkPaidInput) => Promise<void>
  }
  greetings: {
    /** `null` outside the season. */
    get: () => Promise<SeasonGreetings | null>
    send: (input: SendGreetingsInput) => Promise<SeasonGreetings>
  }
  me: {
    /** The signed-in account's socio record, or `null` when it isn't a socio's. */
    get: () => Promise<Me | null>
    uploadReceipt: (input: ReceiptUpload) => Promise<void>
    completeDetails: (input: CompleteDetailsInput) => Promise<void>
  }
}

/** The backend's `soci.*` procedures. */
function backendSociApi(accessToken: string | null): SociApi {
  const { members, fees, greetings, me } = createBackendClient(accessToken).soci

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
    fees: {
      list: (input) => fees.list.query(input),
      totals: () => fees.totals.query(),
      file: (input) => fees.file.query(input),
      confirm: (input) => fees.confirm.mutate(input),
      reject: (input) => fees.reject.mutate(input),
      markPaid: (input) => fees.markPaid.mutate(input),
    },
    greetings: {
      get: () => greetings.get.query(),
      send: (input) => greetings.send.mutate(input),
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
