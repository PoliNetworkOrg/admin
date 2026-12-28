export const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

/** "2026-12" as "Dec". */
export function shortMonth(month: string): string {
  return SHORT_MONTHS[Number(month.slice(5, 7)) - 1] ?? month
}

const dateOptions = { day: "numeric", month: "numeric", year: "numeric", timeZone: "Europe/Rome" } as const
const dateFormat = new Intl.DateTimeFormat("en-GB", dateOptions)
const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  ...dateOptions,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

const numberFormat = new Intl.NumberFormat("en-GB")
const pluralRules = new Intl.PluralRules("en-GB")

const IRREGULAR_PLURALS = new Map([
  ["category", "categories"],
  ["sub-category", "sub-categories"],
  ["FAQ", "FAQs"],
  ["edition", "editions"],
  ["membership", "memberships"],
  ["person", "people"],
  ["socio", "soci"],
  ["active socio", "active soci"],
  ["reply", "replies"],
  ["entry", "entries"],
])

function fixedMonthDate(formatter: Intl.DateTimeFormat, date: Date): string {
  const parts = formatter.formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ""
  const day = `${Number(part("day"))} ${SHORT_MONTHS[Number(part("month")) - 1]} ${part("year")}`
  return part("hour") ? `${day}, ${part("hour")}:${part("minute")}` : day
}

export function formatDate(date: Date, timeZone: "Europe/Rome" | "local" = "Europe/Rome"): string {
  return fixedMonthDate(
    timeZone === "local" ? new Intl.DateTimeFormat("en-GB", { ...dateOptions, timeZone: undefined }) : dateFormat,
    date
  )
}

export function formatDateTime(date: Date): string {
  return fixedMonthDate(dateTimeFormat, date)
}

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Rome",
})

/** "at 10:25" on the same Europe/Rome day as `now`, else "on 21 Oct 2026": the end of "You signed …". */
export function formatWhen(date: Date, now: Date): string {
  const day = formatDate(date)
  return day === formatDate(now) ? `at ${timeFormat.format(date)}` : `on ${day}`
}

export function formatRange(start: Date, end: Date): string {
  return `${formatDateTime(start)} → ${formatDateTime(end)}`
}

export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** The noun as it goes with a count: "group" for 1, "groups" for 0. */
export function pluralNoun(count: number, noun: string): string {
  if (pluralRules.select(count) === "one") return noun
  const irregular = IRREGULAR_PLURALS.get(noun)
  if (irregular) return irregular
  if (/(s|x|z|ch|sh)$/.test(noun)) return `${noun}es`
  if (/[^aeiou]y$/.test(noun)) return `${noun.slice(0, -1)}ies`
  return `${noun}s`
}

/** "1 group", "1,318 groups". `noun` is the singular form. */
export function pluralize(count: number, noun: string): string {
  return `${formatNumber(count)} ${pluralNoun(count, noun)}`
}

export function hostOf(url: string): string {
  return URL.canParse(url) ? new URL(url).host.replace(/^www\./, "") : url
}

/** Whether a stored address is safe as an `href`: a web page, never `javascript:` or another scheme. */
export function isHttpUrl(value: string): boolean {
  if (!URL.canParse(value)) return false
  const { protocol } = new URL(value)
  return protocol === "http:" || protocol === "https:"
}

const LICENSE_ACRONYMS = new Set(["BI", "AAD", "EMS", "SKU"])

/** License SKUs as names: "OFFICE_365" → "Office 365", "POWER_BI_FREE" → "Power BI Free". */
export function formatLicense(sku: string): string {
  return sku
    .split("_")
    .filter(Boolean)
    .map((word) => {
      const upper = word.toLocaleUpperCase()
      if (LICENSE_ACRONYMS.has(upper) || /^\d+$/.test(word)) return upper
      return upper.charAt(0) + upper.slice(1).toLocaleLowerCase()
    })
    .join(" ")
}
