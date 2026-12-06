import type { EsignRequest } from "@/lib/api/types"

/** A completed request, as Signed files lists it. */
export type SignedFile = Pick<
  EsignRequest,
  "id" | "title" | "output" | "delivery" | "outputDriveLabel" | "completedAt" | "signers" | "createdByName"
>

export type SavedTone = "neutral" | "brand" | "success" | "warning" | "danger"

/** Where the signed PDF went, as the Saved column's badge. */
export type SavedState = {
  kind: "dashboard" | "saving" | "saved" | "deleted" | "unsaved"
  tone: SavedTone
  label: string
}

export function savedState(file: SignedFile): SavedState {
  const delivery = file.delivery
  if (!file.output) return { kind: "dashboard", tone: "neutral", label: "Dashboard only" }
  if (delivery?.fileDeleted) return { kind: "deleted", tone: "neutral", label: "Deleted" }
  if (delivery?.driveItem)
    return delivery.status === "failed"
      ? // Saved, then the email failed.
        { kind: "saved", tone: "warning", label: "Email failed" }
      : { kind: "saved", tone: "success", label: "Saved" }
  if (!delivery || delivery.status === "pending") return { kind: "saving", tone: "brand", label: "Saving…" }
  return { kind: "unsaved", tone: "danger", label: "Not saved" }
}

/** "Verbali/Verbale CD.pdf", the name as the drive gave it once saved; the bare name at the drive's root. */
export function savedPath(file: SignedFile): string | null {
  if (!file.output) return null
  const name = file.delivery?.driveItem?.name ?? file.output.fileName
  return file.output.folderPath ? `${file.output.folderPath}/${name}` : name
}

/** The saved copy can be found in, or deleted from, its drive. */
export function isInDrive(file: SignedFile) {
  return Boolean(file.delivery?.driveItem && !file.delivery.fileDeleted)
}

const PERIODS = ["all", "30d", "year"] as const

/** The Signed toolbar filter: any time, the last 30 days, or since 1 January. */
export type Period = (typeof PERIODS)[number]

/** The `?period=` search param; an unknown value falls back to the default. */
export function parsePeriod(value: string | undefined): Period | undefined {
  return PERIODS.find((period) => period === value)
}

export function inPeriod(file: SignedFile, period: Period, now: Date) {
  if (period === "all") return true
  if (!file.completedAt) return false
  const at = new Date(file.completedAt)
  if (period === "year") return at.getFullYear() === now.getFullYear()
  return now.getTime() - at.getTime() <= 30 * 24 * 60 * 60 * 1000
}

/** The text the search matches: title, saved path, drive, signers and requester. */
export function searchText(file: SignedFile) {
  return [
    file.title,
    savedPath(file) ?? "",
    file.outputDriveLabel ?? "",
    file.createdByName,
    ...file.signers.map((s) => s.name),
  ]
    .join(" ")
    .toLocaleLowerCase()
}

/** Newest completion first. */
export function byCompletion(a: SignedFile, b: SignedFile) {
  return new Date(b.completedAt ?? 0).getTime() - new Date(a.completedAt ?? 0).getTime()
}

/** The drives files are saved to, for the drive filter, with how many each holds. */
export function driveOptions(files: SignedFile[]) {
  const counts = new Map<string, { label: string; count: number }>()
  for (const file of files) {
    if (!file.output) continue
    const entry = counts.get(file.output.driveId) ?? { label: file.outputDriveLabel ?? file.output.driveId, count: 0 }
    entry.count += 1
    counts.set(file.output.driveId, entry)
  }
  return [...counts].map(([value, { label, count }]) => ({ value, label, count }))
}

/** What Delete removes: the copy in the drive (to its recycle bin), the request in the dashboard, or both. */
export type DeleteChoice = "file" | "request" | "both"
