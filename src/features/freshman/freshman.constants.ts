import { everyMember } from "../../lib/api/every-member.ts"
import type { FreshmanIcon } from "./types"

/** The backend's card icons, in the picker's order. */
export const FRESHMAN_ICON_NAMES = everyMember<FreshmanIcon>()([
  "chart",
  "monitor",
  "book",
  "map",
  "news",
  "money",
  "folder",
  "repeat",
  "refresh",
  "bell",
  "user",
  "users",
  "cart",
  "home",
])

export const FRESHMAN_RESOURCE_GROUPS = [
  { id: "featured", title: "In evidenza" },
  { id: "guides", title: "Guide e Utility" },
  { id: "materials", title: "Materiali" },
  { id: "tools", title: "Tech Tools" },
]
export const FRESHMAN_TABS = [
  { value: "resources", label: "Resources" },
  { value: "telegram", label: "Telegram Hub" },
  { value: "faqs", label: "FAQs" },
  { value: "guide", label: "Guide" },
] as const

export type FreshmanTab = (typeof FRESHMAN_TABS)[number]["value"]
