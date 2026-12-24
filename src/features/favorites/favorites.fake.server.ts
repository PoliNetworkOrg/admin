import type { FavoritesApi } from "./favorites.api.server"

/** Agent mode's favorites: none at first, kept for the dev server's lifetime. */
let sections: string[] = []

export const fakeFavoritesApi: FavoritesApi = {
  list: async () => ({ sections }),
  set: async ({ section, favorite }) => {
    if (!favorite) sections = sections.filter((saved) => saved !== section)
    else if (!sections.includes(section)) sections = [...sections, section]
    return { sections }
  },
}
