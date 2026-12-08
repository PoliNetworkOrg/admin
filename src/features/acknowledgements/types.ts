export type {
  AcknowledgementIconName,
  AcknowledgementsPageData,
  Credit,
  Project,
  Section,
} from "./acknowledgements.contract"

/** Where a person is listed: a section of a project, or directly under it (`sectionId` null). */
export type CreditList = { projectId: number; sectionId: number | null }
