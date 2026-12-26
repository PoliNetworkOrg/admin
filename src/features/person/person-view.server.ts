import type { PeopleApi } from "@/features/people/people.api.server"
import type { PersonDetail } from "@/features/people/types"
import type { SociApi } from "@/features/soci/soci.api.server"
import type { SocioDetail } from "@/features/soci/types"
import type { AzureMember } from "@/lib/api/types"

import type { Facet, PersonView } from "./person-view"

/**
 * Where a person's records are read from: each only when the viewer holds its permission, so a missing one is never
 * asked for. `linking` also needs `people:link`.
 */
export type PersonSources = {
  /** `people:read`. */
  people?: PeopleApi
  /** Whether `people` may search PoliNetwork Auth's accounts (`people:link`). */
  linking: boolean
  /** `soci:read`. */
  soci?: SociApi
}

const none = { status: "none" } as const
const unmatched = { status: "unmatched" } as const
const failed = { status: "failed" } as const

/** A record that can't be read says so in its tab: the others still show. */
async function facet<T>(read: Promise<T>): Promise<Facet<T>> {
  try {
    return { status: "found", data: await read }
  } catch (error) {
    console.error(error)
    return failed
  }
}

/**
 * The joins are the backend's own, all through the Microsoft 365 account someone linked in PoliNetwork Auth: a record
 * carries its socio, a socio their record. Nobody is ever matched by name or by a contact address.
 */
export async function personByRecord({ people, soci }: PersonSources, id: string): Promise<PersonView | null> {
  if (!people) return null
  const record = await people.getPerson(id)
  return { record: { status: "found", data: record }, ...(soci && { socio: await socioOfRecord(soci, record) }) }
}

export async function personBySocio({ people, soci }: PersonSources, number: number): Promise<PersonView | null> {
  if (!soci) return null
  const socio = await soci.get({ number })
  return { socio: { status: "found", data: socio }, ...(people && { record: await recordOfSocio(people, socio) }) }
}

/**
 * `null` when the directory has no such account. Its People record is found only through its register entry: nothing
 * else says which Microsoft 365 account a record's is, so one with the same address is a suggestion, never the person.
 */
export async function personByMember(
  sources: PersonSources,
  directory: readonly AzureMember[],
  memberId: string
): Promise<PersonView | null> {
  const member = directory.find((candidate) => candidate.id === memberId)
  if (!member) return null
  const { people, linking, soci } = sources
  const socio = soci && (await socioOfAccount(soci, member.id))
  const view: PersonView = { member }
  if (socio) view.socio = socio
  if (people) {
    view.record = await recordOfMember(people, socio)
    if (linking && member.mail && (view.record.status === "none" || view.record.status === "unmatched"))
      view.suggested = await recordWithAddress(people, member.mail)
  }
  return view
}

async function recordOfMember(people: PeopleApi, socio: Facet<SocioDetail> | undefined): Promise<Facet<PersonDetail>> {
  if (socio?.status === "found") return recordOfSocio(people, socio.data)
  return socio?.status === "failed" ? failed : unmatched
}

/**
 * Each record is read on its own, and an account may be linked elsewhere in between: the two are one person only while
 * both still say so. Otherwise reading them again tells.
 */
function agreed<T>(second: Facet<T>, agrees: (data: T) => boolean): Facet<T> {
  return second.status === "found" && !agrees(second.data) ? failed : second
}

async function socioOfRecord(soci: SociApi, record: PersonDetail): Promise<Facet<SocioDetail>> {
  // Absent when the backend couldn't read the register.
  if (record.socio === undefined) return failed
  if (record.socio)
    return agreed(
      await facet(soci.get({ number: record.socio.number })),
      ({ person }) => person === undefined || person?.id === record.id
    )
  return record.identity?.microsoft365Linked ? none : unmatched
}

async function recordOfSocio(people: PeopleApi, socio: SocioDetail): Promise<Facet<PersonDetail>> {
  if (socio.person === undefined) return failed
  // Not proof that they aren't a volunteer: they may sign in with another account, or hold no role in Auth yet.
  if (!socio.person) return none
  return agreed(
    await facet(people.getPerson(socio.person.id)),
    (record) => record.socio === undefined || record.socio?.number === socio.number
  )
}

/** The register entry of a Microsoft 365 account, by its object ID. */
async function socioOfAccount(soci: SociApi, accountId: string): Promise<Facet<SocioDetail>> {
  const register = await facet(soci.list())
  if (register.status !== "found") return failed
  const entry = register.data.members.find((row) => row.entraObjectId === accountId)
  return entry ? facet(soci.get({ number: entry.number })) : none
}

/**
 * The record whose sign-in account has this address, for `people:link`. An address can pass from one person to another
 * and Auth keeps the one it last saw, so it is no proof that the account is theirs.
 */
async function recordWithAddress(people: PeopleApi, mail: string): Promise<PersonView["suggested"]> {
  const address = mail.toLowerCase()
  const accounts = await facet(people.searchAccounts({ query: address }))
  if (accounts.status !== "found") return "failed"
  const match = accounts.data.find((account) => account.linkedTo && account.email.toLowerCase() === address)
  return match?.linkedTo ?? undefined
}
