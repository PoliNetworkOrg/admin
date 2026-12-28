import { ArrowRight, Check, X } from "lucide-react"
import type { KeyboardEvent } from "react"

import {
  buttonMotion,
  checkboxControl,
  Chip,
  inlineLink,
  PlatformGlyph,
  SensitiveDetails,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { isHttpUrl } from "@/lib/format"
import { cn } from "@/lib/utils"

import { ConfidenceMark } from "./confidence-mark"
import { ExamProgrammes } from "./exam-programmes"
import { courseName, type Decision, proposalOf, SOURCE, subjectOf, suggestionName } from "./suggestion-format"
import type { Suggestion } from "./types"

export const rowCheckboxId = (id: number) => `suggestion-${id}`

type SuggestionRowProps = {
  suggestion: Suggestion
  selected: boolean
  /** The list's one tab stop: its checkbox and buttons are reachable with Tab, the other rows with the arrows. */
  active: boolean
  onActive: () => void
  onSelect: (selected: boolean) => void
  onDecide: (decision: Decision) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

/** One suggestion: what it is about, what it proposes and why, with Reject and Accept. */
export function SuggestionRow({
  suggestion,
  selected,
  active,
  onActive,
  onSelect,
  onDecide,
  onKeyDown,
}: SuggestionRowProps) {
  const { kind, group, exam, course, campus, confidence, source, reason } = suggestion
  const name = suggestionName(suggestion)
  const tabIndex = active ? 0 : -1
  return (
    <li
      data-suggestion={suggestion.id}
      onFocus={onActive}
      onKeyDown={onKeyDown}
      className={cn(
        "flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 transition-[background-color] duration-120 [contain-intrinsic-size:auto_70px] [content-visibility:auto] hover:bg-(--pn-hover) focus-within:bg-(--pn-hover) shell:flex-nowrap",
        selected && "bg-(--pn-accent-soft) focus-within:bg-(--pn-accent-soft) hover:bg-(--pn-accent-soft-hover)"
      )}
    >
      <Checkbox
        id={rowCheckboxId(suggestion.id)}
        checked={selected}
        onCheckedChange={onSelect}
        tabIndex={tabIndex}
        aria-label={`Select ${name}`}
        className={cn("mt-0.5", checkboxControl)}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[14px] leading-5 text-(--pn-fg)">
          <span className="inline-flex min-w-0 items-center gap-2">
            {group && <PlatformGlyph platform={group.platform} />}
            {group?.link && isHttpUrl(group.link) ? (
              <a
                href={group.link}
                target="_blank"
                rel="noreferrer"
                tabIndex={tabIndex}
                className={cn(inlineLink, "min-w-0 [overflow-wrap:anywhere]")}
              >
                {group.title}
              </a>
            ) : (
              <span className="min-w-0 [overflow-wrap:anywhere]">{subjectOf(suggestion)}</span>
            )}
          </span>
          <ArrowRight aria-hidden className="size-3.5 shrink-0 text-(--pn-fg-subtle)" />
          <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{proposalOf(suggestion)}</span>
          {exam && <span className="font-mono text-xs text-(--pn-fg-muted)">{exam.examCode}</span>}
          {kind === "label_course" && course && (
            <span className="font-mono text-xs text-(--pn-fg-muted)">{course.courseCode}</span>
          )}
          {kind === "label_course" && campus && <Chip>{campus}</Chip>}
          {kind === "exam" && course && (
            <Chip className="h-auto min-h-[22px] whitespace-normal">
              Only {courseName(course)} <span className="font-mono text-(--pn-fg-muted)">{course.courseCode}</span>
            </Chip>
          )}
        </p>
        {exam && <ExamProgrammes exam={exam} tabIndex={tabIndex} />}
        <p className="text-[13px] leading-5 text-pretty text-(--pn-fg-muted) [overflow-wrap:anywhere]">
          <SensitiveDetails>{reason}</SensitiveDetails>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-4 text-xs text-(--pn-fg-muted) max-shell:w-full max-shell:pl-7 max-shell:justify-between">
        <span className="flex items-center gap-4">
          <span className="shell:w-17">
            <ConfidenceMark confidence={confidence} />
          </span>
          <span className="shell:w-13">
            <span className="sr-only">Source: </span>
            {SOURCE[source]}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            tabIndex={tabIndex}
            aria-label={`Reject ${name}`}
            onClick={() => onDecide("reject")}
            className={buttonMotion}
          >
            <X aria-hidden data-icon="inline-start" />
            Reject
          </Button>
          <Button
            size="sm"
            variant="outline"
            tabIndex={tabIndex}
            aria-label={`Accept ${name}`}
            onClick={() => onDecide("accept")}
            className={buttonMotion}
          >
            <Check aria-hidden data-icon="inline-start" />
            Accept
          </Button>
        </span>
      </div>
    </li>
  )
}
