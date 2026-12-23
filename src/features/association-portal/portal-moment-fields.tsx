import { useId } from "react"

import { DateField, FormField, TimeField } from "@/components/primitives"
import { Button } from "@/components/ui/button"

import { romeMoment, romeParts, romeTimeExists } from "./portal-dates"

/** A Rome day and time, edited as two fields. `optional`: it can be removed altogether. */
export function MomentFields({
  label,
  timeLabel,
  value,
  onChange,
  optional = false,
  pastYears = 0,
}: {
  label: string
  timeLabel: string
  value: { day: string; time: string }
  onChange: (value: { day: string; time: string }) => void
  optional?: boolean
  /** How many past years the day menu offers: none for a future date, one to record a recent one. */
  pastYears?: number
}) {
  const id = useId()
  return (
    <div className="grid items-end gap-4 sm:grid-cols-[2fr_1fr_auto]">
      <FormField htmlFor={`${id}-day`} label={label}>
        <DateField
          id={`${id}-day`}
          value={value.day}
          onChange={(day) => onChange({ ...value, day })}
          locale="it"
          pastYears={pastYears}
          futureYears={2}
        />
      </FormField>
      <FormField htmlFor={`${id}-time`} label={timeLabel}>
        <TimeField id={`${id}-time`} value={value.time} onChange={(time) => onChange({ ...value, time })} locale="it" />
      </FormField>
      {optional && (value.day || value.time) ? (
        <Button variant="outline" onClick={() => onChange({ day: "", time: "" })}>
          Togli
        </Button>
      ) : (
        <span aria-hidden className="hidden sm:block" />
      )}
    </div>
  )
}

/** A day and time entered together, or neither; never one guessed from the other, nor one that Rome skips. */
export function momentError(name: string, value: { day: string; time: string }) {
  if (value.day && !value.time) return `Indica anche l’ora di ${name}.`
  if (!value.day && value.time) return `Indica anche il giorno di ${name}.`
  if (value.day && !romeTimeExists(value.day, value.time))
    return `L’ora di ${name} non esiste in Italia quel giorno, per il passaggio all’ora legale: scegline un’altra.`
  return null
}

/** The instant the fields name, or the stored one when they still show it: a seconds or DST detail is never lost. */
export function momentFrom(stored: string | null, value: { day: string; time: string }) {
  const shown = romeParts(stored)
  return stored && shown.day === value.day && shown.time === value.time ? stored : romeMoment(value.day, value.time)
}
