import type { Section, Service, ServiceId } from "@/components/shell"

import { OVERVIEW_AREAS, type OverviewArea } from "./overview-areas"

type CardDefinition = {
  service: ServiceId
  /** People has two cards, one per group of sections. */
  group?: string
  title?: string
  /** On phones, half a row with the number alone. */
  compact?: true
}

const CARDS: Record<OverviewArea, CardDefinition> = {
  people: { service: "people", group: "Volunteers" },
  soci: { service: "people", group: "Soci", title: "Soci" },
  associations: { service: "associations" },
  projects: { service: "projects" },
  telegram: { service: "telegram" },
  esign: { service: "esign" },
  regulations: { service: "regulations" },
  reports: { service: "reports" },
  whatsapp: { service: "whatsapp", compact: true },
  web: { service: "web", compact: true },
  m365: { service: "m365", compact: true },
  audit: { service: "audit", compact: true },
}

export type OverviewCard = {
  area: OverviewArea
  title: string
  service: Service
  sections: Section[]
  compact: boolean
}

/** The cards for the services the user can open, in `OVERVIEW_AREAS` order. */
export function overviewCards(visible: readonly Service[]): OverviewCard[] {
  return OVERVIEW_AREAS.flatMap((area) => {
    const { service: id, group, title, compact = false } = CARDS[area]
    const service = visible.find((candidate) => candidate.id === id)
    const sections = service?.sections.filter((section) => group === undefined || section.group === group) ?? []
    return service && sections.length > 0 ? [{ area, title: title ?? service.title, service, sections, compact }] : []
  })
}
