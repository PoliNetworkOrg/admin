const romeDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/** The Europe/Rome day of an instant, "2026-12-22": the calendar the backend counts by. Months are "2026-12". */
export function dayOf(date: Date) {
  return romeDate.format(date)
}

export function monthOf(date: Date) {
  return dayOf(date).slice(0, 7)
}

export function addDays(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function addMonths(month: string, offset: number) {
  const [year = 0, number = 1] = month.split("-").map(Number)
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7)
}

/** The `count` months that end `ahead` months after the current one, oldest first. */
export function lastMonths(now: Date, count: number, ahead = 0) {
  const current = monthOf(now)
  return Array.from({ length: count }, (_, index) => addMonths(current, index + 1 - count + ahead))
}
