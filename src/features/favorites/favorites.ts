import { type Section, type Service, type ServiceId, serviceById } from "@/components/shell/nav"

/** One page of the navigation, as a favorite shows it. */
export type Favorite = { key: string; service: Service; section: Section }

/** A section as it is saved with the account: `telegram/users`. */
export function favoriteKey(service: ServiceId, section: string) {
  return `${service}/${section}`
}

export function favoriteOf(service: Service, section: Section): Favorite {
  return { key: favoriteKey(service.id, section.id), service, section }
}

/**
 * Whether the area is one page (WhatsApp), which then goes by the area's name alone. Read from the whole navigation, not
 * from what the user may open, so a page has the same name for everyone.
 */
export function isSinglePage(service: Service) {
  return serviceById(service.id).sections.length === 1
}

/**
 * What can be a favorite: every section the user may open, under its area. The page Home opens is left out, since Home
 * heads the favorites already.
 */
export function favoriteServices(visible: readonly Service[], homePath: string): Service[] {
  return visible.flatMap((service) => {
    const sections = service.sections.filter((section) => section.path !== homePath)
    return sections.length > 0 ? [{ ...service, sections }] : []
  })
}

/**
 * The saved favorites, in the order they were added. One the user can no longer open, or that a newer dashboard saved,
 * is left out but stays saved: it shows again with the permission.
 */
export function visibleFavorites(keys: readonly string[], available: readonly Service[]): Favorite[] {
  const pages = new Map(
    available.flatMap((service) =>
      service.sections.map((section): [string, Favorite] => {
        const favorite = favoriteOf(service, section)
        return [favorite.key, favorite]
      })
    )
  )
  return keys.flatMap((key) => pages.get(key) ?? [])
}

/** "Telegram / Users", or the area alone when it is one page. */
export function favoriteLabel({ service, section }: Favorite) {
  return isSinglePage(service) ? service.title : `${service.title} / ${section.title}`
}
