import { fakeAssociationAccounts } from "@/features/people/people.fake.server"
import { fakeSociAccounts } from "@/features/soci/soci.fake.server"
import type { AzureMember } from "@/lib/api/types"

/**
 * Agent mode's Microsoft 365 directory: the sample soci's accounts, as Soci's fake has them now, and the other
 * PoliNetwork accounts the sample volunteers linked in PoliNetwork Auth. Reading it from both keeps a person the same
 * wherever their page is opened from.
 */
export function fakeDirectory(): AzureMember[] {
  const soci = fakeSociAccounts()
  const known = new Set(soci.map((account) => account.id))
  return [
    ...soci,
    ...fakeAssociationAccounts()
      .filter((account) => !known.has(account.id))
      .map(({ id, name, mail }) => {
        const [givenName = null, ...rest] = name.split(" ")
        return {
          id,
          displayName: name,
          mail,
          givenName,
          surname: rest.join(" ") || null,
          employeeId: null,
          isMember: false,
          assignedLicensesIds: [],
        }
      }),
  ]
}
