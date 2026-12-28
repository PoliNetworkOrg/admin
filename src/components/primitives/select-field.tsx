import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

import { floatingMotion, raisedSurface } from "./motion"
import { Sensitive } from "./sensitive"

/** A form select over a list of labels, full width, styled like the inputs around it. */
export function SelectField<T extends string>({
  id,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  invalid = false,
  describedBy,
}: {
  id: string
  value: T | null
  /** `sensitive`: the label names a person, hidden in privacy mode. */
  options: readonly { value: T; label: string; sensitive?: boolean }[]
  onChange: (value: T) => void
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
}) {
  const selected = options.find((option) => option.value === value)
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        const option = options.find((candidate) => candidate.value === next)
        if (option) onChange(option.value)
      }}
      items={options}
    >
      <SelectTrigger
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="h-9 w-full border-(--pn-line-strong) bg-(--pn-surface) text-sm text-(--pn-fg) shadow-none aria-invalid:border-(--pn-danger-solid) pointer-coarse:text-base dark:bg-(--pn-surface)"
      >
        <SelectValue placeholder={placeholder}>
          {selected?.sensitive ? <Sensitive>{selected.label}</Sensitive> : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent className={cn(raisedSurface, floatingMotion)}>
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className="h-9 text-[13px] focus:bg-(--pn-hover) focus:text-(--pn-fg) not-data-[variant=destructive]:focus:**:text-(--pn-fg)"
          >
            {option.sensitive ? <Sensitive>{option.label}</Sensitive> : option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
