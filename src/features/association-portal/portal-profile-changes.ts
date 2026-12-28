import { compareContacts } from "./portal-association-contacts.ts"
import { setChange } from "./portal-courses.ts"
import type { Profile } from "./portal.contract"

const profileFields = [
  ["name", "Nome ufficiale"],
  ["descriptionIt", "Descrizione in italiano"],
  ["descriptionEn", "Descrizione in inglese"],
  ["email", "Email pubblica"],
  ["logo", "Logo"],
] as const satisfies readonly [
  Exclude<keyof Profile, "links" | "courses" | "crossProgramme" | "campuses" | "contacts">,
  string,
][]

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

function longestCommonLinks(a: ProfileLink[], b: ProfileLink[]) {
  let previous = Array.from({ length: b.length + 1 }, () => 0)
  for (const link of a) {
    const row = [0]
    b.forEach((other, j) => {
      row.push(sameLink(link, other) ? previous[j] + 1 : Math.max(previous[j + 1], row[j]))
    })
    previous = row
  }
  return previous[b.length]
}

export function compareProfiles(published: Profile, proposed: Profile) {
  const fields = profileFields.flatMap(([field, label]) => {
    const before = published[field]
    const after = proposed[field]
    return before === after ? [] : [{ field, label, before, after }]
  })
  const before = unmatchedLinks(published.links, proposed.links)
  const after = unmatchedLinks(proposed.links, published.links)
  // A move among the links both versions keep, even alongside additions: when the longest common subsequence covers
  // fewer links than they share, some kept link changed position. It aligns repeated links occurrence by occurrence.
  const reordered = longestCommonLinks(published.links, proposed.links) < published.links.length - before.length
  const counts = { removed: before.length, added: after.length }
  const links = reordered
    ? { before: published.links, after: proposed.links, reordered, ...counts }
    : before.length || after.length
      ? { before, after, reordered, ...counts }
      : null
  // Courses and campuses are sets: what the proposal adds and removes, never their order.
  const courses = setChange(published.courses, proposed.courses)
  const crossProgramme =
    published.crossProgramme === proposed.crossProgramme
      ? null
      : { before: published.crossProgramme, after: proposed.crossProgramme }
  const campuses = setChange(published.campuses, proposed.campuses)
  // Public contacts by `id`: added, removed, and the fields of those changed.
  const contacts = compareContacts(published.contacts, proposed.contacts)
  return { fields, links, courses, crossProgramme, campuses, contacts }
}
