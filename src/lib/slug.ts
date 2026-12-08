/** The backend's slug rule for the website's documents and projects: lowercase kebab-case. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Lowercase kebab-case from any text, at most `maxLength` characters: "Statuto dell'Associazione 2024" →
 * "statuto-dell-associazione-2024". Accents are dropped ("è" → "e"); empty when the text has no letter or digit.
 */
export function slugify(text: string, maxLength: number) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/, "")
}
