import type { z } from "zod"

import type { ApiOutput, FAQItem } from "@/lib/api/types"

import type { freshmanCardInput, updateFreshmanTelegramCardInput } from "./freshman.validation"

export type FreshmanIcon = FreshmanCard["icon"]
export type FreshmanCard = FreshmanContent["resources"][number]
export type FreshmanCardInput = z.infer<typeof freshmanCardInput>
export type FreshmanTelegramCard = FreshmanContent["telegram"][number]
export type FreshmanTelegramCardInput = z.infer<typeof updateFreshmanTelegramCardInput>
export type FreshmanContent = ApiOutput["web"]["freshman"]["getContent"]
export type FreshmanFaq = FAQItem
export type FreshmanCardErrors = Partial<Record<keyof FreshmanCardInput, string>>
