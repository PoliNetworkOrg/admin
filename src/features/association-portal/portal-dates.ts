// Event times are entered and shown in Europe/Rome, whatever the browser's timezone, so a representative abroad and
// PoliNetwork read the same hour the website prints.

const TIME_ZONE = "Europe/Rome"
const partsFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})
const momentFormat = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short", timeZone: TIME_ZONE })

function romeFields(ms: number) {
  const parts = Object.fromEntries(partsFormat.formatToParts(ms).map((p) => [p.type, p.value]))
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    // What Rome's wall clock reads, as if it were UTC: the difference from `ms` is Rome's offset at that moment.
    wall: Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute),
  }
}

/** The Rome day (`YYYY-MM-DD`) and time (`HH:MM`) of an instant, for the form's fields. */
export function romeParts(iso: string | null) {
  if (!iso) return { day: "", time: "" }
  const { day, time } = romeFields(Date.parse(iso))
  return { day, time }
}

/**
 * The instant a Rome day and time name, as an ISO string; null without a day. Without a time, midnight. In the hour
 * skipped when clocks go forward the result moves on by an hour; in the repeated one it is the second (standard time).
 */
export function romeMoment(day: string, time: string) {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!date) return null
  const [hour, minute] = (/^\d{2}:\d{2}$/.test(time) ? time : "00:00").split(":").map(Number)
  const wall = Date.UTC(+date[1], +date[2] - 1, +date[3], hour, minute)
  // Rome is UTC+1 or +2: try the offset at the wall time read as UTC, then the offset at the instant that gives.
  let instant = wall - (romeFields(wall).wall - wall)
  instant = wall - (romeFields(instant).wall - instant)
  return new Date(instant).toISOString()
}

/** Whether a Rome day and time exist: not in the hour skipped when clocks go forward. */
export function romeTimeExists(day: string, time: string) {
  const moment = romeMoment(day, time)
  const parts = romeParts(moment)
  return !moment || (parts.day === day && parts.time === time)
}

/** "12 dic 2026, 18:00", in Rome. */
export const formatMoment = (iso: string) => momentFormat.format(new Date(iso))
const offsetFormat = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
  timeZoneName: "shortOffset",
})
/** "25 ott 2026, 02:30 GMT+2": the hour repeated when clocks go back reads the same without its offset. */
export const formatMomentWithOffset = (iso: string) => offsetFormat.format(new Date(iso))

const spanFormat = new Intl.DateTimeFormat("it-IT", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
})

/** "mercoledì 23 dicembre 2026, 17:00–20:00", or both dates when it ends on another day, in Rome. */
export const formatSpan = (start: string, end: string | null) =>
  end ? spanFormat.formatRange(new Date(start), new Date(end)) : spanFormat.format(new Date(start))

/** The instant the fields name, or the stored one when they still show it: a seconds or DST detail is never lost. */
export function momentFrom(stored: string | null, value: { day: string; time: string }) {
  const shown = romeParts(stored)
  return stored && shown.day === value.day && shown.time === value.time ? stored : romeMoment(value.day, value.time)
}
