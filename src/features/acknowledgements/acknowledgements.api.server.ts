import type { z } from "zod"

import { createUntypedBackendClient } from "@/server/backend.server"

import {
  type AcknowledgementsPageData,
  doneResultSchema,
  pageSchema,
  savedCreditResultSchema,
  savedProjectResultSchema,
  savedSectionResultSchema,
} from "./acknowledgements.contract"
import type {
  acknowledgementCreditInput,
  acknowledgementIdInput,
  acknowledgementProjectInput,
  acknowledgementSectionInput,
  reorderAcknowledgementCreditsInput,
  reorderAcknowledgementProjectsInput,
  reorderAcknowledgementSectionsInput,
  updateAcknowledgementCreditInput,
  updateAcknowledgementProjectInput,
  updateAcknowledgementSectionInput,
} from "./acknowledgements.validation"

type Input<T extends z.ZodType> = z.output<T>
type Saved = { id: number }
type Done = { error: null }

/**
 * The backend's `web.acknowledgements.*` procedures, one method each. A procedure that answers `{ error }` throws an
 * `Error` with that code instead, so callers handle one failure path.
 */
export type AcknowledgementsApi = {
  manage: () => Promise<AcknowledgementsPageData>
  projects: {
    create: (input: Input<typeof acknowledgementProjectInput>) => Promise<Saved>
    update: (input: Input<typeof updateAcknowledgementProjectInput>) => Promise<Saved>
    delete: (input: Input<typeof acknowledgementIdInput>) => Promise<Done>
    reorder: (input: Input<typeof reorderAcknowledgementProjectsInput>) => Promise<Done>
  }
  sections: {
    create: (input: Input<typeof acknowledgementSectionInput>) => Promise<Saved>
    update: (input: Input<typeof updateAcknowledgementSectionInput>) => Promise<Saved>
    delete: (input: Input<typeof acknowledgementIdInput>) => Promise<Done>
    reorder: (input: Input<typeof reorderAcknowledgementSectionsInput>) => Promise<Done>
  }
  credits: {
    create: (input: Input<typeof acknowledgementCreditInput>) => Promise<Saved>
    update: (input: Input<typeof updateAcknowledgementCreditInput>) => Promise<Saved>
    delete: (input: Input<typeof acknowledgementIdInput>) => Promise<Done>
    reorder: (input: Input<typeof reorderAcknowledgementCreditsInput>) => Promise<Done>
  }
}

function backendAcknowledgementsApi(accessToken: string | null): AcknowledgementsApi {
  const client = createUntypedBackendClient(accessToken)
  // A procedure's `{ error }` answer becomes a thrown `Error` with that code.
  const call = async <I>(path: string, input: I, schema: z.ZodType<Saved | { error: string }>) => {
    const result = schema.parse(await client.mutation(`web.acknowledgements.${path}`, input))
    if ("error" in result) throw new Error(result.error)
    return result
  }
  const done = async <I>(path: string, input: I): Promise<Done> => {
    const result = doneResultSchema.parse(await client.mutation(`web.acknowledgements.${path}`, input))
    if (result.error) throw new Error(result.error)
    return { error: null }
  }

  return {
    manage: async () => pageSchema.parse(await client.query("web.acknowledgements.manage", undefined)),
    projects: {
      create: (input) => call("projects.create", input, savedProjectResultSchema),
      update: (input) => call("projects.update", input, savedProjectResultSchema),
      delete: (input) => done("projects.delete", input),
      reorder: (input) => done("projects.reorder", input),
    },
    sections: {
      create: (input) => call("sections.create", input, savedSectionResultSchema),
      update: (input) => call("sections.update", input, savedSectionResultSchema),
      delete: (input) => done("sections.delete", input),
      reorder: (input) => done("sections.reorder", input),
    },
    credits: {
      create: (input) => call("credits.create", input, savedCreditResultSchema),
      update: (input) => call("credits.update", input, savedCreditResultSchema),
      delete: (input) => done("credits.delete", input),
      reorder: (input) => done("credits.reorder", input),
    },
  }
}

type AcknowledgementsContext = {
  agentMode: boolean
  session: { accessToken: string | null }
  permissions: readonly string[]
}

/**
 * The Ringraziamenti API for this request: the in-memory sample page in agent mode without a token, the backend
 * otherwise (agent mode with `AGENT_BACKEND_TOKEN` included).
 */
export async function acknowledgementsApi(context: AcknowledgementsContext): Promise<AcknowledgementsApi> {
  if (import.meta.env.DEV && context.agentMode && context.session.accessToken === null) {
    const { fakeAcknowledgementsApi } = await import("./acknowledgements.fake.server")
    return fakeAcknowledgementsApi(context)
  }
  return backendAcknowledgementsApi(context.session.accessToken)
}
