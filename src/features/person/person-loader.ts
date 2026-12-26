import { notFound } from "@tanstack/react-router"
import { z } from "zod"

import { getTeams } from "@/features/people/people-teams.functions"
import { getPeople } from "@/features/people/people.functions"
import { getSociList } from "@/features/soci/soci.functions"
import { hasPermission } from "@/server/permissions"

import { PERSON_TABS, type PersonTab, type PersonView } from "./person-view"

const tabs = z.enum(PERSON_TABS)

type PersonSearch = { tab?: PersonTab }

/** `?tab=`, shared by the three routes of a person. An unknown one opens the page as if it weren't there. */
export function personSearch(search: { tab?: unknown }): PersonSearch {
  return { tab: tabs.safeParse(search.tab).data }
}

/** A list around the person: `null` when it can't be read, so that what depends on it turns off and says so. */
async function orNull<T>(read: Promise<T[]>): Promise<T[] | null> {
  try {
    return await read
  } catch (error) {
    console.error(error)
    return null
  }
}

/**
 * The person, with the lists their dialogs and history need: every People record names who did what (the backend
 * records account IDs) and is what a merge picks from, the teams say which roles Auth binds, and the register is what
 * Edit checks codici fiscali against (`null` also for who can't edit, so that Edit never checks against nothing).
 */
export async function loadPersonPage(read: Promise<PersonView | null>, permissions: readonly string[]) {
  const readsPeople = hasPermission(permissions, "people:read")
  const [view, people, teams, register] = await Promise.all([
    read,
    readsPeople ? orNull(getPeople()) : [],
    readsPeople ? orNull(getTeams()) : [],
    hasPermission(permissions, "soci:write") ? orNull(getSociList().then((list) => list.members)) : null,
  ])
  if (!view) throw notFound()
  return { view, people, teams, register }
}

export type PersonPageData = Awaited<ReturnType<typeof loadPersonPage>>
