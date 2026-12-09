import type { Profile } from "./portal.contract"

const profileFields = [
  ["name", "Nome ufficiale"],
  ["acronym", "Acronimo"],
  ["descriptionIt", "Descrizione in italiano"],
  ["descriptionEn", "Descrizione in inglese"],
  ["email", "Email pubblica"],
  ["logo", "Logo"],
] as const satisfies readonly [Exclude<keyof Profile, "links">, string][]

type ProfileLink = Profile["links"][number]

function sameLink(a: ProfileLink, b: ProfileLink) {
  return a.platform === b.platform && a.label === b.label && a.url === b.url
}

function unmatchedLinks(from: ProfileLink[], other: ProfileLink[]) {
  // Match each occurrence once, since a profile may list the same link more than once.
  const remaining = [...other]
  return from.filter((link) => {
    const index = remaining.findIndex((candidate) => sameLink(link, candidate))
    if (index === -1) return true
    remaining.splice(index, 1)
    return false
  })
}

export function compareProfiles(published: Profile, proposed: Profile) {
  const fields = profileFields.flatMap(([field, label]) => {
    const before = published[field]
    const after = proposed[field]
    return before === after ? [] : [{ field, label, before, after }]
  })
  const before = unmatchedLinks(published.links, proposed.links)
  const after = unmatchedLinks(proposed.links, published.links)
  // The links both versions keep, in each version's order: moving one is a change even alongside additions.
  const keptBefore = unmatchedLinks(published.links, before)
  const keptAfter = unmatchedLinks(proposed.links, after)
  const reordered = keptBefore.some((link, index) => !sameLink(link, keptAfter[index]))
  const counts = { removed: before.length, added: after.length }
  const links = reordered
    ? { before: published.links, after: proposed.links, reordered, ...counts }
    : before.length || after.length
      ? { before, after, reordered, ...counts }
      : null
  return { fields, links }
}
