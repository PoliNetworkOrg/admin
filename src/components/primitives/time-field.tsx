import { Clock3 } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { WheelPicker, WheelPickerColumn } from "@/components/ui/wheel-picker"
import { cn } from "@/lib/utils"

import { fieldControl } from "./form-field"
import { buttonMotion, floatingMotion, raisedSurface } from "./motion"

const pad = (value: number) => String(value).padStart(2, "0")
const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour))
const MINUTES = Array.from({ length: 60 }, (_, minute) => pad(minute))
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

const COPY = {
  en: { choose: "Choose a time", hour: "Hour", minute: "Minute", done: "Done" },
  it: { choose: "Scegli un’ora", hour: "Ora", minute: "Minuti", done: "Fatto" },
} as const

/**
 * A time of day on the 24-hour clock, 00:00 to 23:59, the same at every viewport and in every browser locale: hours
 * and minutes on two wheels, set with Done. The value is `HH:MM`, or `""` when empty. With `minimum` (`HH:MM`), the
 * earlier times cannot be chosen.
 */
export function TimeField({
  id,
  value,
  onChange,
  minimum,
  invalid = false,
  describedBy,
  disabled = false,
  locale = "en",
  className,
  "aria-label": ariaLabel,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  minimum?: string
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
  locale?: "en" | "it"
  className?: string
  "aria-label"?: string
}) {
  const copy = COPY[locale]
  const selected = TIME_PATTERN.exec(value)
  const floor = minimum && TIME_PATTERN.test(minimum) ? minimum : "00:00"
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState("00:00")
  // `HH:MM` strings sort as times, so the earliest allowed is a plain comparison.
  const atLeastFloor = (time: string) => (time < floor ? floor : time)
  const [hour, minute] = draft.split(":")

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(atLeastFloor(selected ? value : `${pad(new Date().getHours())}:00`))
        setOpen(next)
      }}
    >
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-label={ariaLabel}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={cn(buttonMotion, fieldControl, "w-full justify-start gap-2 px-3 font-normal", className)}
          />
        }
      >
        <Clock3 aria-hidden className="text-(--pn-fg-muted)" />
        <span className={cn("tabular-nums", !selected && "text-(--pn-fg-subtle)")}>{selected ? value : "--:--"}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn(raisedSurface, floatingMotion, "w-44 gap-2 rounded-(--pn-r-4) p-2")}>
        <PopoverTitle className="sr-only">{copy.choose}</PopoverTitle>
        <WheelPicker aria-label={copy.choose} itemHeight={30} visibleCount={3}>
          <WheelPickerColumn
            aria-label={copy.hour}
            options={HOURS.map((h) => ({ value: h, disabled: `${h}:59` < floor }))}
            value={hour}
            onChange={(h) => setDraft(atLeastFloor(`${h}:${minute}`))}
            loop
          />
          <span aria-hidden className="flex items-center text-(--pn-fg-muted)">
            :
          </span>
          <WheelPickerColumn
            aria-label={copy.minute}
            options={MINUTES.map((m) => ({ value: m, disabled: `${hour}:${m}` < floor }))}
            value={minute}
            onChange={(m) => setDraft(atLeastFloor(`${hour}:${m}`))}
            loop
          />
        </WheelPicker>
        <Button
          type="button"
          size="sm"
          className={cn(buttonMotion, "w-full")}
          onClick={() => {
            onChange(draft)
            setOpen(false)
          }}
        >
          {copy.done}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
