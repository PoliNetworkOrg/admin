import type { z } from "zod"

import { createBackendClient } from "@/server/backend.server"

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
import type { AcknowledgementsPageData } from "./types"

type Input<T extends z.ZodType> = z.output<T>
type Saved = { id: number }
type Done = { error: null }

/**
 * The backend's `web.acknowledgements.*` procedures, one method each. A procedure that answers `{ error }` throws an
 * `Error` with that code instead, so callers handle one failure path.
 */
export type AcknowledgementsApi = {
  list: () => Promise<AcknowledgementsPageData>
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

/** A procedure's `{ error }` answer becomes a thrown `Error` with that code. */
async function saved<T extends Saved>(answer: Promise<T | { error: string }>): Promise<T> {
  const result = await answer
  if ("error" in result) throw new Error(result.error)
  return result
}
async function done(answer: Promise<{ error: string | null }>): Promise<Done> {
  const { error } = await answer
  if (error) throw new Error(error)
  return { error: null }
}

function backendAcknowledgementsApi(accessToken: string | null): AcknowledgementsApi {
  const { projects, sections, credits, list } = createBackendClient(accessToken).web.acknowledgements

  return {
    list: () => list.query(),
    projects: {
      create: (input) => saved(projects.create.mutate(input)),
      update: (input) => saved(projects.update.mutate(input)),
      delete: (input) => done(projects.delete.mutate(input)),
      reorder: (input) => done(projects.reorder.mutate(input)),
    },
    sections: {
      create: (input) => saved(sections.create.mutate(input)),
      update: (input) => saved(sections.update.mutate(input)),
      delete: (input) => done(sections.delete.mutate(input)),
      reorder: (input) => done(sections.reorder.mutate(input)),
    },
    credits: {
      create: (input) => saved(credits.create.mutate(input)),
      update: (input) => saved(credits.update.mutate(input)),
      delete: (input) => done(credits.delete.mutate(input)),
      reorder: (input) => done(credits.reorder.mutate(input)),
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
