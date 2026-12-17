import { z } from "zod"

import { FRESHMAN_ICON_NAMES } from "./freshman.constants.ts"

const destination = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (value === "") return true
    if (value.startsWith("/") && !value.startsWith("//") && !/[\\\s]/.test(value)) return true
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
  }, "Enter a site path or a full HTTP or HTTPS URL.")

export const freshmanIconInput = z.enum(FRESHMAN_ICON_NAMES)

/** `title` and `description` are Italian; the English ones, left out, stay as they are. */
export const freshmanCardInput = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(120),
  description: z.string().trim().max(1000),
  titleEn: z.string().trim().max(120).optional(),
  descriptionEn: z.string().trim().max(1000).optional(),
  icon: freshmanIconInput,
  href: destination,
})

const freshmanSlotId = z
  .string()
  .regex(/^(?:featured-[12]|guides-[1-5]|materials-1|tools-[12]|telegram-[1-8])$/, "Unknown website slot.")

/** Resource slots only: a Telegram slot links a group (`updateFreshmanTelegramCardInput`). */
export const updateFreshmanCardInput = freshmanCardInput
  .extend({ id: z.string().regex(/^(?:featured-[12]|guides-[1-5]|materials-1|tools-[12])$/, "Unknown resource slot.") })
  .strict()

export const updateFreshmanTelegramCardInput = z
  .object({
    id: z.string().regex(/^telegram-[1-8]$/, "Unknown Telegram slot."),
    /** Empty shows the group's own title. */
    title: z.string().trim().max(120),
    /** The English name; empty shows the Italian one. Left out, it stays as it is. */
    titleEn: z.string().trim().max(120).optional(),
    icon: freshmanIconInput,
    telegramGroupId: z.number({ error: "Choose a group." }).int(),
  })
  .strict()

export const moveFreshmanCardInput = z
  .object({
    id: freshmanSlotId,
    direction: z.union([z.literal(-1), z.literal(1)]),
  })
  .strict()

export const selectFreshmanFaqInput = z
  .object({
    position: z.number().int().min(0).max(4),
    faqId: z.number().int().positive(),
  })
  .strict()
