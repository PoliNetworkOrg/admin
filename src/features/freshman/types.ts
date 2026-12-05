import type { z } from "zod"

import type { ApiOutput, FAQItem } from "@/lib/api/types"

import type { FRESHMAN_ICON_NAMES } from "./freshman.constants"
import type { freshmanCardInput, updateFreshmanTelegramCardInput } from "./freshman.validation"

export type FreshmanIcon = (typeof FRESHMAN_ICON_NAMES)[number]
export type FreshmanCard = FreshmanContent["resources"][number]
export type FreshmanCardInput = z.infer<typeof freshmanCardInput>
export type FreshmanTelegramCard = FreshmanContent["telegram"][number]
export type FreshmanTelegramCardInput = z.infer<typeof updateFreshmanTelegramCardInput>
export type FreshmanContent = ApiOutput["web"]["freshman"]["getContent"]
export type FreshmanFaq = FAQItem
export type FreshmanCardErrors = Partial<Record<keyof FreshmanCardInput, string>>

/**
 * A card's English title and description, empty until translated. Read loosely, as the published SDK predates them:
 * absent means none.
 */
export function englishOf(card: FreshmanCard & { titleEn?: string; descriptionEn?: string }) {
  return { titleEn: card.titleEn ?? "", descriptionEn: card.descriptionEn ?? "" }
}
