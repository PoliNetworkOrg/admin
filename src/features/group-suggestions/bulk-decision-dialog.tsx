import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CircleHelp, CircleX } from "lucide-react"
import { useState } from "react"

import { dialogFooter, dialogFooterButton, FormDialog, InlineAlert } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { pluralize } from "@/lib/format"

import { acceptSuggestions, rejectSuggestions } from "./group-suggestions.functions"
import {
  countBy,
  decideInChunks,
  type Decision,
  type DecisionOutcome,
  outcomeSummary,
  reasonText,
  SECTION,
  sectionOf,
  SECTIONS,
  suggestionName,
} from "./suggestion-format"
import type { Suggestion } from "./types"

const COPY = {
  accept: {
    title: (n: number) => `Accept ${pluralize(n, "suggestion")}?`,
    description: "Each one is applied at once: exams linked, labels added, groups hidden.",
    submit: (n: number) => `Accept ${pluralize(n, "suggestion")}`,
    done: (n: number) => `${pluralize(n, "suggestion")} accepted.`,
  },
  reject: {
    title: (n: number) => `Reject ${pluralize(n, "suggestion")}?`,
    description: "Nothing changes for the groups, and these suggestions don't come back.",
    submit: (n: number) => `Reject ${pluralize(n, "suggestion")}`,
    done: (n: number) => `${pluralize(n, "suggestion")} rejected.`,
  },
}

type BulkDecisionDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  decision: Decision
  /** The selection as it was when the dialog opened. */
  suggestions: readonly Suggestion[]
  /** After the calls, with what is still pending or uncertain: the page keeps those rows selected. */
  onDone: (left: number[]) => void
}

/**
 * Accept or Reject on the selection: what it holds by kind, then the calls with their progress, then which rows failed
 * and why. It closes by itself only when every row went through.
 */
export function BulkDecisionDialog({ open, onOpenChange, decision, suggestions, onDone }: BulkDecisionDialogProps) {
  const router = useRouter()
  const accept = useServerFn(acceptSuggestions)
  const reject = useServerFn(rejectSuggestions)
  const [decided, setDecided] = useState<number | null>(null)
  const [outcome, setOutcome] = useState<DecisionOutcome | null>(null)
  const copy = COPY[decision]
  const total = suggestions.length
  const counts = countBy(suggestions, sectionOf)
  const unsure = suggestions.filter(({ confidence }) => confidence === "low" || confidence === "medium").length

  async function submit() {
    const call = decision === "accept" ? accept : reject
    setDecided(0)
    const result = await decideInChunks(
      suggestions.map(({ id }) => id),
      (ids) => call({ data: { ids } }),
      setDecided
    )
    const failed = result.rows.flatMap((row) => (row.status === "failed" ? [row.id] : []))
    const left = [...failed, ...result.unknown, ...result.unsent]
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
      appToast.warning("The page couldn't refresh. Reload it to see what's left.")
    }
    setDecided(null)
    onDone(left)
    if (left.length) {
      setOutcome(result)
      return
    }
    appToast.success(copy.done(total))
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size={outcome ? "lg" : "md"}
      title={outcome ? "Some suggestions weren't decided" : copy.title(total)}
      description={outcome ? outcomeSummary(decision, outcome) : copy.description}
      noun="selection"
      dirty={false}
      submitLabel={copy.submit(total)}
      onSubmit={submit}
      footer={
        outcome ? (
          <div className={dialogFooter}>
            <Button type="button" onClick={() => onOpenChange(false)} className={dialogFooterButton}>
              Back to the list
            </Button>
          </div>
        ) : undefined
      }
    >
      {outcome ? (
        <DecisionProblems outcome={outcome} suggestions={suggestions} />
      ) : (
        <>
          <ul className="divide-y divide-(--pn-line) rounded-(--pn-r-3) border border-(--pn-line)">
            {SECTIONS.filter((id) => counts.has(id)).map((id) => (
              <li key={id} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-[14px]">
                {SECTION[id].title}
                <span className="font-mono text-xs text-(--pn-fg-muted) tabular-nums">{counts.get(id)}</span>
              </li>
            ))}
          </ul>
          {decision === "accept" && unsure > 0 && (
            <InlineAlert tone="warning">
              {unsure === total
                ? "Every one has medium or low confidence: check them first."
                : `${unsure} of them ${unsure === 1 ? "has" : "have"} medium or low confidence.`}
            </InlineAlert>
          )}
          <p role="status" className="text-[13px] text-(--pn-fg-muted) tabular-nums empty:hidden">
            {decided !== null && total > 1 ? `${decided} of ${total} decided…` : null}
          </p>
        </>
      )}
    </FormDialog>
  )
}

type DecisionProblemsProps = { outcome: DecisionOutcome; suggestions: readonly Suggestion[] }

/** The rows that didn't go through, each by name with its reason. */
function DecisionProblems({ outcome, suggestions }: DecisionProblemsProps) {
  const byId = new Map(suggestions.map((suggestion) => [suggestion.id, suggestion]))
  const nameOf = (id: number) => {
    const suggestion = byId.get(id)
    return suggestion ? suggestionName(suggestion) : `Suggestion ${id}`
  }
  const problems = [
    ...outcome.rows.flatMap(({ id, status, reason }) =>
      status === "failed" ? [{ id, text: reasonText(reason), icon: CircleX, tone: "text-(--pn-danger-fg)" }] : []
    ),
    ...outcome.unknown.map((id) => ({
      id,
      text: "The answer was lost: it may have been decided. If it's still in the list, try again.",
      icon: CircleHelp,
      tone: "text-(--pn-warning-fg)",
    })),
    ...outcome.unsent.map((id) => ({
      id,
      text: "Not sent, as an earlier call failed. Try again.",
      icon: CircleHelp,
      tone: "text-(--pn-fg-muted)",
    })),
  ]
  return (
    <ul className="divide-y divide-(--pn-line) rounded-(--pn-r-3) border border-(--pn-line)">
      {problems.map(({ id, text, icon: Icon, tone }) => (
        <li key={id} className="flex items-start gap-3 px-3.5 py-2.5">
          <Icon aria-hidden strokeWidth={1.75} className={`mt-0.5 size-4 shrink-0 ${tone}`} />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[14px] font-medium [overflow-wrap:anywhere]">{nameOf(id)}</span>
            <span className="text-[13px] text-(--pn-fg-muted)">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
