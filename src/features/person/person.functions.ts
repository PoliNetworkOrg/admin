import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { listDirectory } from "@/features/azure/azure.api.server"
import { getPersonInput } from "@/features/people/people.functions"
import { numberInputSchema } from "@/features/soci/soci.validation"
import { azureMembersReadMiddleware, peopleReadMiddleware, sociReadMiddleware } from "@/server/auth.middleware"

import { personSources } from "./person-sources.server"
import { personByMember, personByRecord, personBySocio } from "./person-view.server"

/** One person, opened from People: the record, with their Libro Soci entry for `soci:read`. */
export const getPersonByRecord = createServerFn({ method: "GET" })
  .middleware([peopleReadMiddleware])
  .validator(getPersonInput)
  .handler(async ({ data, context }) => personByRecord(await personSources(context), data.id))

/** One person, opened from the Libro Soci: the entry, with their People record for `people:read`. */
export const getPersonBySocio = createServerFn({ method: "GET" })
  .middleware([sociReadMiddleware])
  .validator(numberInputSchema)
  .handler(async ({ data, context }) => personBySocio(await personSources(context), data.number))

const memberIdSchema = z.string().min(1).max(100)

/** One person, opened from Microsoft 365: the account, with their other records for whoever may read them. */
export const getPersonByMember = createServerFn({ method: "GET" })
  .middleware([azureMembersReadMiddleware])
  .validator(z.object({ memberId: memberIdSchema }))
  .handler(async ({ data, context }) => {
    const [from, directory] = await Promise.all([personSources(context), listDirectory(context)])
    return personByMember(from, directory, data.memberId)
  })

/**
 * A person's account in the Microsoft 365 directory, by its object ID or its address; `null` when the directory lists
 * none. The page reads it on its own once open, since it takes the whole directory.
 */
export const getDirectoryAccount = createServerFn({ method: "GET" })
  .middleware([azureMembersReadMiddleware])
  .validator(z.union([z.object({ id: memberIdSchema }), z.object({ mail: z.email() })]))
  .handler(async ({ data, context }) => {
    const directory = await listDirectory(context)
    const mail = "mail" in data ? data.mail.toLowerCase() : null
    return (
      directory.find((member) =>
        "id" in data ? member.id === data.id : mail !== null && member.mail?.toLowerCase() === mail
      ) ?? null
    )
  })
