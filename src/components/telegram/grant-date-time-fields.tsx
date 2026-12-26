import { CalendarIcon } from "lucide-react"
import { type ReactNode, useState } from "react"

import {
  buttonMotion,
  fieldHintId,
  floatingMotion,
  FormField,
  raisedSurface,
  SegmentedControl,
  TimeField,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

const LOCAL_DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

/** Parses the `datetime-local` format ("2026-10-06T09:30") in local time. */
export function parseLocalDateTime(value: string) {
  const match = LOCAL_DATE_TIME_PATTERN.exec(value)
  if (!match) return undefined
  const [, year, month, day, hours, minutes] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes))
  return Number.isNaN(date.getTime()) ? undefined : date
}

function pad(value: number) {
  return String(value).padStart(2, "0")
}

function localDateTimeValue(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Grants may start at the earliest at midnight today. */
export function earliestGrantStart() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  return start
}

function sameLocalDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

function clampToMinimum(date: Date, minimum?: Date) {
  return minimum && date < minimum ? new Date(minimum) : date
}

const pickerButton = cn(
  buttonMotion,
  "h-9 justify-start gap-2 border-(--pn-line-strong) bg-(--pn-surface) px-3 text-sm font-normal text-(--pn-fg) shadow-none pointer-coarse:h-10 pointer-coarse:text-base hover:bg-(--pn-hover) aria-invalid:border-(--pn-danger-solid) [&_svg]:text-(--pn-fg-muted)"
)

const clockTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

type DateTimeInputProps = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  minimum?: Date
  invalid: boolean
  disabled: boolean
}

function DateTimeInput({ id, label, value, onChange, minimum, invalid, disabled }: DateTimeInputProps) {
  const selected = parseLocalDateTime(value)
  const [dateOpen, setDateOpen] = useState(false)
  // The day a time applies to: the chosen one, or today (never before the minimum) until a day is chosen.
  const day = selected ?? clampToMinimum(new Date(), minimum)

  function chooseDate(date: Date | undefined) {
    if (!date) return
    const next = new Date(date)
    next.setHours(selected?.getHours() ?? 0, selected?.getMinutes() ?? 0, 0, 0)
    onChange(localDateTimeValue(clampToMinimum(next, minimum)))
    setDateOpen(false)
  }

  function chooseTime(time: string) {
    const [hours, minutes] = time.split(":").map(Number)
    const next = new Date(day)
    next.setHours(hours, minutes, 0, 0)
    onChange(localDateTimeValue(clampToMinimum(next, minimum)))
  }

  const describedBy = invalid ? fieldHintId(id) : undefined

  return (
    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_96px] gap-2">
      <Popover open={dateOpen} onOpenChange={setDateOpen}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              className={pickerButton}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              disabled={disabled}
            />
          }
        >
          <CalendarIcon aria-hidden data-icon="inline-start" />
          {selected ? (
            <span className="tabular-nums">{formatDate(selected, "local")}</span>
          ) : (
            <span className="text-(--pn-fg-subtle)">Choose {label.toLocaleLowerCase()}</span>
          )}
        </PopoverTrigger>
        <PopoverContent align="start" className={cn(raisedSurface, floatingMotion, "w-auto rounded-(--pn-r-4) p-0")}>
          <Calendar
            mode="single"
            weekStartsOn={1}
            selected={selected}
            defaultMonth={selected ?? minimum}
            disabled={
              minimum ? { before: new Date(minimum.getFullYear(), minimum.getMonth(), minimum.getDate()) } : undefined
            }
            onSelect={chooseDate}
            className="bg-transparent [--cell-size:--spacing(9)] pointer-coarse:[--cell-size:--spacing(10)]"
          />
        </PopoverContent>
      </Popover>
      <TimeField
        aria-label={`${label} time, 24-hour format`}
        value={selected ? clockTime(selected) : ""}
        onChange={chooseTime}
        minimum={minimum && sameLocalDay(day, minimum) ? clockTime(minimum) : undefined}
        invalid={invalid}
        describedBy={describedBy}
        disabled={disabled}
        className={pickerButton}
      />
    </div>
  )
}

const DURATIONS = [
  { label: "2h", hours: 2 },
  { label: "6h", hours: 6 },
  { label: "12h", hours: 12 },
  { label: "1d", hours: 24 },
]

const HOUR_MS = 60 * 60 * 1000

export type GrantDateTimeFieldsProps = {
  validSince: string
  validUntil: string
  onValidSinceChange: (value: string) => void
  onValidUntilChange: (value: string) => void
  minimumSince: Date
  minimumUntil: Date
  invalidStart: boolean
  invalidEnd: boolean
}

/** "Valid from" with a Now shortcut and "Valid until" with duration shortcuts. */
export function GrantDateTimeFields({
  validSince,
  validUntil,
  onValidSinceChange,
  onValidUntilChange,
  minimumSince,
  minimumUntil,
  invalidStart,
  invalidEnd,
}: GrantDateTimeFieldsProps) {
  const start = parseLocalDateTime(validSince)
  const end = parseLocalDateTime(validUntil)
  const activeDuration =
    start && end
      ? DURATIONS.find((duration) => end.getTime() - start.getTime() === duration.hours * HOUR_MS)
      : undefined

  function setDuration(label: string) {
    const duration = DURATIONS.find((item) => item.label === label)
    if (!start || !duration) return
    onValidUntilChange(localDateTimeValue(new Date(start.getTime() + duration.hours * HOUR_MS)))
  }

  return (
    <>
      <FormField
        label="Valid from"
        htmlFor="grant-valid-since"
        error={invalidStart ? "Choose today or a future date." : undefined}
      >
        <Row>
          <DateTimeInput
            id="grant-valid-since"
            label="Valid from"
            value={validSince}
            onChange={onValidSinceChange}
            minimum={minimumSince}
            invalid={invalidStart}
            disabled={false}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              buttonMotion,
              "w-[176px] max-[479px]:w-auto justify-center text-(--pn-fg-muted) hover:text-(--pn-fg)"
            )}
            onClick={() => onValidSinceChange(localDateTimeValue(new Date()))}
          >
            Now
          </Button>
        </Row>
      </FormField>
      <FormField
        label="Valid until"
        htmlFor="grant-valid-until"
        error={invalidEnd ? "Choose a time after the grant starts." : undefined}
      >
        <Row>
          <DateTimeInput
            id="grant-valid-until"
            label="Valid until"
            value={validUntil}
            onChange={onValidUntilChange}
            minimum={minimumUntil}
            invalid={invalidEnd}
            disabled={!validSince}
          />
          <SegmentedControl
            label="Grant duration shortcuts"
            items={DURATIONS.map((duration) => ({
              value: duration.label,
              label: duration.label,
              ariaLabel: `Set grant duration to ${duration.label}`,
            }))}
            value={activeDuration?.label ?? null}
            onValueChange={setDuration}
            disabled={!start || invalidStart}
            // Same 176px as the "Now" button above, so both rows' pickers line up.
            className="w-[176px] max-[479px]:w-full"
            itemClassName="flex-1 px-0 tabular-nums"
          />
        </Row>
      </FormField>
    </>
  )
}

function Row({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-stretch gap-2 min-[480px]:flex-row min-[480px]:items-center">{children}</div>
  )
}
