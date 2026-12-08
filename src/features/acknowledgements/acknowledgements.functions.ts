import { createServerFn } from "@tanstack/react-start"

import { peopleApi } from "@/features/people/people.api.server"
import { adminMiddleware, peopleReadMiddleware, webContentWriteMiddleware } from "@/server/auth.middleware"

import { acknowledgementsApi } from "./acknowledgements.api.server"
import {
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

/** Every project of the Ringraziamenti page in display order, with its sections and people and their People links. */
export const getAcknowledgements = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await acknowledgementsApi(context)).manage())

/** The People records a person can be linked to, by name, for "Aggiungi persona". */
export const getAcknowledgementPeople = createServerFn()
  .middleware([peopleReadMiddleware])
  .handler(async ({ context }) => {
    // Match the credits adapter so preview never sends fixture IDs to a real backend.
    const agentMode = context.agentMode && context.session.accessToken === null
    const people = await (await peopleApi({ ...context, agentMode })).listPeople()
    return people
      .map((person) => ({ id: person.id, name: `${person.firstName} ${person.lastName}`.trim() }))
      .sort((a, b) => a.name.localeCompare(b.name, "it"))
  })

export const createAcknowledgementProject = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(acknowledgementProjectInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).projects.create(data))

export const updateAcknowledgementProject = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(updateAcknowledgementProjectInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).projects.update(data))

export const deleteAcknowledgementProject = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(acknowledgementIdInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).projects.delete(data))

export const reorderAcknowledgementProjects = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(reorderAcknowledgementProjectsInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).projects.reorder(data))

export const createAcknowledgementSection = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(acknowledgementSectionInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).sections.create(data))

export const updateAcknowledgementSection = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(updateAcknowledgementSectionInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).sections.update(data))

export const deleteAcknowledgementSection = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(acknowledgementIdInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).sections.delete(data))

export const reorderAcknowledgementSections = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(reorderAcknowledgementSectionsInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).sections.reorder(data))

export const createAcknowledgementCredit = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(acknowledgementCreditInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).credits.create(data))

export const updateAcknowledgementCredit = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(updateAcknowledgementCreditInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).credits.update(data))

export const deleteAcknowledgementCredit = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(acknowledgementIdInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).credits.delete(data))

export const reorderAcknowledgementCredits = createServerFn({ method: "POST" })
  .middleware([webContentWriteMiddleware])
  .validator(reorderAcknowledgementCreditsInput)
  .handler(async ({ data, context }) => (await acknowledgementsApi(context)).credits.reorder(data))
