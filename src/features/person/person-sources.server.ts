import type { DirectoryContext } from "@/features/azure/azure.api.server"
import { peopleApi } from "@/features/people/people.api.server"
import { sociApi } from "@/features/soci/soci.api.server"
import { hasPermission } from "@/server/permissions"

import type { PersonSources } from "./person-view.server"

type PersonContext = Parameters<typeof peopleApi>[0] & Parameters<typeof sociApi>[0] & DirectoryContext

/** What the viewer may read beyond the record they opened. The backend checks every one of them again. */
export async function personSources(context: PersonContext): Promise<PersonSources> {
  const { permissions } = context
  const [people, soci] = await Promise.all([
    hasPermission(permissions, "people:read") ? peopleApi(context) : undefined,
    hasPermission(permissions, "soci:read") ? sociApi(context) : undefined,
  ])
  return { people, soci, linking: hasPermission(permissions, "people:link") }
}
