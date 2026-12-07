/** Characters OneDrive and SharePoint refuse in a name. */
const INVALID_CHARACTERS = /["*:<>?/\\|]/
/** Names OneDrive and SharePoint reserve, whatever the case. */
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d|\.lock|desktop\.ini)$/i

export const MAX_FOLDER_NAME = 250

/**
 * Why OneDrive would refuse a new folder named `name` (trimmed) among `siblings`, or null when it takes it. Names differ
 * by more than their case, as in OneDrive. The backend checks the same rules, and a name taken by a file the browser
 * doesn't list.
 */
export function folderNameError(name: string, siblings: readonly string[] = []): string | null {
  const trimmed = name.trim()
  if (trimmed === "") return "Name the folder."
  if (trimmed.length > MAX_FOLDER_NAME) return `The name is longer than ${MAX_FOLDER_NAME} characters.`
  if (INVALID_CHARACTERS.test(trimmed)) return "A folder name can't contain \" * : < > ? / \\ |"
  if (trimmed.endsWith(".")) return "A folder name can't end with a dot."
  if (RESERVED.test(trimmed) || trimmed.includes("_vti_")) return "OneDrive reserves this name."
  const lower = trimmed.toLowerCase()
  if (siblings.some((sibling) => sibling.toLowerCase() === lower)) return `There's already "${trimmed}" here.`
  return null
}
