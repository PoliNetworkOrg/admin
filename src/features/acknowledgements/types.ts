import type { ApiInput, ApiOutput } from "@/lib/api/types"

import { everyMember } from "../../lib/api/every-member.ts"

type Acknowledgements = ApiOutput["web"]["acknowledgements"]

/** `web.acknowledgements.list`: every project of the website's Ringraziamenti page, in display order. */
export type AcknowledgementsPageData = Acknowledgements["list"]
/** `credits` are the people listed directly under the project, outside its sections. */
export type Project = AcknowledgementsPageData["projects"][number]
export type Section = Project["sections"][number]
/** A credited person: the name the website shows, as typed in, and the optional tag under it. */
export type Credit = Project["credits"][number]
export type AcknowledgementIconName = ApiInput["web"]["acknowledgements"]["sections"]["create"]["icon"]

/** The backend's icons for a section, in the picker's order; `acknowledgement-icon.tsx` draws each one. */
export const ACKNOWLEDGEMENT_ICONS = everyMember<AcknowledgementIconName>()([
  "settings",
  "palette",
  "code",
  "smile",
  "users",
  "megaphone",
  "server",
  "shield",
  "book",
  "camera",
  "heart",
  "star",
])

/** Where a person is listed: a section of a project, or directly under it (`sectionId` null). */
export type CreditList = { projectId: number; sectionId: number | null }
