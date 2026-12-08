import { fakePeopleApi } from "@/features/people/people.fake.server"

import type { AcknowledgementsApi } from "./acknowledgements.api.server"
import type { AcknowledgementIconName, Credit, Project } from "./acknowledgements.contract"

/**
 * Agent mode's stand-in for the backend's `web.acknowledgements.*` procedures. State lives for the dev server's
 * lifetime, so changes show up on reload. It follows the backend's rules where the page depends on them: every list
 * keeps its own order, a reorder must list every id of its list once, a moved person goes last in the new list, and a
 * person linked to a People record shows the record's name (from the People sample data). The sample page is the one of
 * the design: the website redesign with three sections, then smaller projects with their people directly under them,
 * plus one person linked to People.
 */

type StoredProject = { id: number; name: string; nameEn: string; url: string | null; position: number }
type StoredSection = {
  id: number
  projectId: number
  name: string
  nameEn: string
  icon: AcknowledgementIconName
  position: number
}
type StoredCredit = {
  id: number
  projectId: number
  sectionId: number | null
  personId: string | null
  name: string
  tag: string | null
  tagEn: string | null
  position: number
}
type State = { projects: StoredProject[]; sections: StoredSection[]; credits: StoredCredit[]; nextId: number }

type SampleCredit = [name: string, tag?: string] | { personId: string; name: string; tag?: string }
type SampleProject = {
  name: string
  nameEn?: string
  url?: string
  sections?: { name: string; nameEn?: string; icon: AcknowledgementIconName; credits: SampleCredit[] }[]
  credits?: SampleCredit[]
}

const SAMPLE: SampleProject[] = [
  {
    name: "Redesign Sito Web",
    nameEn: "Website redesign",
    url: "/progetti",
    sections: [
      {
        name: "Design",
        icon: "palette",
        credits: [
          ["Caterina Viola", "Design system"],
          ["Simone Re", "Main designer"],
          ["Enrico Zoia", "Main designer"],
          ["Elios Speroni", "Main designer"],
          ["Daria Bila"],
          ["Giulia Romano"],
        ],
      },
      {
        name: "IT",
        icon: "code",
        credits: [
          ["Bianca Roberta Ianosel", "Main dev"],
          ["Lorenzo Corallo", "Dev & reviewer"],
          ["Tommaso Morganti", "Glass & reviewer"],
          ["Marco Sollo"],
          ["Simone Palermo"],
        ],
      },
      { name: "Project Manager", icon: "users", credits: [["Gabriele Viganò", "UI/UX lead"]] },
    ],
  },
  {
    name: "Webeepsync",
    credits: [["Tommaso Morganti"], ["Dario Crosa"], ["Elia Pontiggia"], ["Gilberto Brambilla"], ["Federico Grandi"]],
  },
  {
    name: "PoliNetwork Auth",
    credits: [["Tommaso Morganti"], ["Bianca Roberta Ianosel"], ["Gabriele Viganò"], ["Alessandro Gioia"]],
  },
  {
    name: "Infrastruttura",
    nameEn: "Infrastructure",
    credits: [["Tommaso Morganti"], ["Lorenzo Corallo"], ["Federico Grandi"], ["Elia Maggioni"]],
  },
  // A person linked to a People record: the page shows the record's name.
  { name: "Bot Telegram", nameEn: "Telegram bot", credits: [{ personId: "P-0003", name: "Sara", tag: "Maintainer" }] },
]

function buildState(): State {
  const state: State = { projects: [], sections: [], credits: [], nextId: 1 }
  const id = () => state.nextId++
  const addCredits = (projectId: number, sectionId: number | null, credits: SampleCredit[]) =>
    credits.forEach((credit, position) => {
      const { personId = null, name, tag = null } = Array.isArray(credit) ? { name: credit[0], tag: credit[1] } : credit
      state.credits.push({ id: id(), projectId, sectionId, personId, name, tag, tagEn: tag, position })
    })
  SAMPLE.forEach((sample, position) => {
    const projectId = id()
    state.projects.push({
      id: projectId,
      name: sample.name,
      nameEn: sample.nameEn ?? "",
      url: sample.url ?? null,
      position,
    })
    addCredits(projectId, null, sample.credits ?? [])
    sample.sections?.forEach((section, sectionPosition) => {
      const sectionId = id()
      state.sections.push({
        id: sectionId,
        projectId,
        name: section.name,
        nameEn: section.nameEn ?? "",
        icon: section.icon,
        position: sectionPosition,
      })
      addCredits(projectId, sectionId, section.credits)
    })
  })
  return state
}

let state: State | null = null
const data = () => {
  state ??= buildState()
  return state
}

const byPosition = <T extends { position: number; id: number }>(rows: T[]) =>
  [...rows].sort((a, b) => a.position - b.position || a.id - b.id)
const nextPosition = (rows: { position: number }[]) => Math.max(-1, ...rows.map((row) => row.position)) + 1
const fail = (code: string): never => {
  throw new Error(code)
}
const requirePermission = (permissions: readonly string[], permission: string) => {
  if (!permissions.includes(permission)) fail("UNAUTHORIZED")
}

/** The People sample records' names, read as a viewer with `people:read` whatever the agent's own permissions. */
async function peopleNames() {
  const people = await fakePeopleApi({ permissions: ["people:read"], personId: null }).listPeople()
  return new Map(people.map((person) => [person.id, `${person.firstName} ${person.lastName}`]))
}

function saveOrder<T extends { id: number; position: number }>(rows: T[], ids: number[]) {
  if (rows.length !== ids.length || !rows.every((row) => ids.includes(row.id))) fail("INVALID_ORDER")
  for (const row of rows) row.position = ids.indexOf(row.id)
  return { error: null }
}

export function fakeAcknowledgementsApi(viewer: { permissions: readonly string[] }): AcknowledgementsApi {
  const write = () => requirePermission(viewer.permissions, "web:content:write")
  const project = (id: number) => data().projects.find((row) => row.id === id)
  const sectionIn = (projectId: number, sectionId: number) =>
    data().sections.some((row) => row.id === sectionId && row.projectId === projectId)
  const list = (projectId: number, sectionId: number | null) =>
    data().credits.filter((row) => row.projectId === projectId && row.sectionId === sectionId)

  async function linkedName(personId: string | null | undefined) {
    if (!personId) return null
    return (await peopleNames()).get(personId) ?? fail("PERSON_NOT_FOUND")
  }

  return {
    manage: async () => {
      const names = await peopleNames()
      const credit = (row: StoredCredit): Credit => ({
        id: row.id,
        name: (row.personId && names.get(row.personId)) || row.name,
        tag: row.tag,
        tagEn: row.tagEn,
        personId: row.personId,
        typedName: row.name,
      })
      const projects: Project[] = byPosition(data().projects).map((row) => ({
        id: row.id,
        name: row.name,
        nameEn: row.nameEn,
        url: row.url,
        credits: byPosition(list(row.id, null)).map(credit),
        sections: byPosition(data().sections.filter((section) => section.projectId === row.id)).map((section) => ({
          id: section.id,
          name: section.name,
          nameEn: section.nameEn,
          icon: section.icon,
          credits: byPosition(list(row.id, section.id)).map(credit),
        })),
      }))
      return { projects }
    },
    projects: {
      create: async (input) => {
        write()
        const row = {
          id: data().nextId++,
          name: input.name,
          nameEn: input.nameEn ?? "",
          url: input.url || null,
          position: nextPosition(data().projects),
        }
        data().projects.push(row)
        return row
      },
      update: async ({ id, name, nameEn, url }) => {
        write()
        const row = project(id) ?? fail("NOT_FOUND")
        if (name !== undefined) row.name = name
        if (url !== undefined) row.url = url || null
        if (nameEn !== undefined) row.nameEn = nameEn
        return row
      },
      delete: async ({ id }) => {
        write()
        if (!project(id)) fail("NOT_FOUND")
        const current = data()
        current.projects = current.projects.filter((row) => row.id !== id)
        current.sections = current.sections.filter((row) => row.projectId !== id)
        current.credits = current.credits.filter((row) => row.projectId !== id)
        return { error: null }
      },
      reorder: async ({ ids }) => {
        write()
        return saveOrder(data().projects, ids)
      },
    },
    sections: {
      create: async (input) => {
        write()
        if (!project(input.projectId)) fail("PROJECT_NOT_FOUND")
        const row = {
          id: data().nextId++,
          projectId: input.projectId,
          name: input.name,
          nameEn: input.nameEn ?? "",
          icon: input.icon,
          position: nextPosition(data().sections.filter((section) => section.projectId === input.projectId)),
        }
        data().sections.push(row)
        return row
      },
      update: async ({ id, name, nameEn, icon }) => {
        write()
        const row = data().sections.find((section) => section.id === id) ?? fail("NOT_FOUND")
        if (name !== undefined) row.name = name
        if (icon !== undefined) row.icon = icon
        if (nameEn !== undefined) row.nameEn = nameEn
        return row
      },
      delete: async ({ id }) => {
        write()
        if (!data().sections.some((row) => row.id === id)) fail("NOT_FOUND")
        const current = data()
        current.sections = current.sections.filter((row) => row.id !== id)
        current.credits = current.credits.filter((row) => row.sectionId !== id)
        return { error: null }
      },
      reorder: async ({ projectId, ids }) => {
        write()
        if (!project(projectId)) fail("INVALID_ORDER")
        return saveOrder(
          data().sections.filter((row) => row.projectId === projectId),
          ids
        )
      },
    },
    credits: {
      create: async (input) => {
        write()
        const name = (await linkedName(input.personId)) ?? input.name ?? fail("NAME_REQUIRED")
        if (!project(input.projectId)) fail("PROJECT_NOT_FOUND")
        if (input.sectionId !== null && !sectionIn(input.projectId, input.sectionId)) fail("SECTION_NOT_FOUND")
        const row: StoredCredit = {
          id: data().nextId++,
          projectId: input.projectId,
          sectionId: input.sectionId,
          personId: input.personId,
          name,
          tag: input.tag || null,
          tagEn: input.tagEn || null,
          position: nextPosition(list(input.projectId, input.sectionId)),
        }
        data().credits.push(row)
        return row
      },
      update: async (input) => {
        write()
        const name = (await linkedName(input.personId)) ?? input.name
        const row = data().credits.find((credit) => credit.id === input.id) ?? fail("NOT_FOUND")
        const projectId = input.projectId ?? row.projectId
        const sectionId =
          input.sectionId === undefined ? (projectId === row.projectId ? row.sectionId : null) : input.sectionId
        if (!project(projectId)) fail("PROJECT_NOT_FOUND")
        if (sectionId !== null && !sectionIn(projectId, sectionId)) fail("SECTION_NOT_FOUND")
        if (projectId !== row.projectId || sectionId !== row.sectionId) {
          row.position = nextPosition(list(projectId, sectionId))
          row.projectId = projectId
          row.sectionId = sectionId
        }
        if (input.personId !== undefined) row.personId = input.personId
        if (name !== undefined) row.name = name
        if (input.tag !== undefined) row.tag = input.tag || null
        if (input.tagEn !== undefined) row.tagEn = input.tagEn || null
        return row
      },
      delete: async ({ id }) => {
        write()
        if (!data().credits.some((row) => row.id === id)) fail("NOT_FOUND")
        data().credits = data().credits.filter((row) => row.id !== id)
        return { error: null }
      },
      reorder: async ({ projectId, sectionId, ids }) => {
        write()
        if (!project(projectId)) fail("INVALID_ORDER")
        return saveOrder(list(projectId, sectionId), ids)
      },
    },
  }
}
