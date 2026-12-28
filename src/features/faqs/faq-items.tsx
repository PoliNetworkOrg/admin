import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion"
import { useSortable } from "@dnd-kit/react/sortable"
import { ChevronDown, GripVertical, Pencil, Trash2 } from "lucide-react"
import { useReducedMotion } from "motion/react"
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react"

import {
  Chip,
  IconButton,
  InlineEditInput,
  InlineEditRow,
  InlineEditTextarea,
  RowActions,
  TranslationGroup,
  TranslationPanel,
  TranslationText,
  Unset,
} from "@/components/primitives"
import { Hint } from "@/components/primitives/hint"
import { appToast } from "@/components/shell"
import { AccordionItem } from "@/components/ui/accordion"
import type { FAQItem } from "@/lib/api/types"
import { cn } from "@/lib/utils"

export type FaqInput = Omit<FAQItem, "faqId">

export const EMPTY_FAQ: FaqInput = { titleIt: "", titleEn: "", descriptionIt: "", descriptionEn: "" }

type FaqField = keyof FaqInput

const FIELDS: Array<{ field: FaqField; label: string; required: string }> = [
  { field: "titleIt", label: "Question (Italian)", required: "Question (Italian) is required." },
  { field: "titleEn", label: "Question (English)", required: "Question (English) is required." },
  { field: "descriptionIt", label: "Answer (Italian)", required: "Answer (Italian) is required." },
  { field: "descriptionEn", label: "Answer (English)", required: "Answer (English) is required." },
]

export function toFaqInput(faq: FAQItem): FaqInput {
  return {
    titleIt: faq.titleIt,
    titleEn: faq.titleEn,
    descriptionIt: faq.descriptionIt,
    descriptionEn: faq.descriptionEn,
  }
}

/** Pair FAQ text with its language badge; questions can wrap to three lines on phones. */
function LanguageLine({ lang, children, muted }: { lang: "IT" | "EN"; children: string; muted?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2 max-shell:items-start">
      <Chip size="tiny" className={cn("w-[26px] justify-center", muted && "text-(--pn-fg-muted)")}>
        {lang}
      </Chip>
      <Hint overflowOnly label={children}>
        <span
          className={cn(
            // Phones wrap the question (it is the row's content) instead of cutting it to a few words.
            "truncate text-[13px] leading-5 max-shell:line-clamp-3 max-shell:whitespace-normal",
            muted ? "text-(--pn-fg-muted)" : "font-medium text-(--pn-fg)"
          )}
        >
          {children}
        </span>
      </Hint>
    </span>
  )
}

const SORT_TRANSITION = { duration: 160, easing: "cubic-bezier(0.45, 0, 0.2, 1)", idle: false }

type FaqRowProps = {
  faq: FAQItem
  canWrite: boolean
  /** Writers drag the row by its grip into the category's website order, within `group`. */
  sortable?: { index: number; group: string }
  onEdit: () => void
  onDelete: (trigger: HTMLElement) => void
}

type SortableRefs = {
  itemRef: (element: Element | null) => void
  handleRef: (element: Element | null) => void
  lifted: boolean
}

/** One accordion item in view mode: IT/EN questions, chevron, edit and delete. */
export function FaqRow(props: FaqRowProps) {
  // Unsortable rows stay unregistered: dnd-kit marks every registered item as a disabled drag source otherwise.
  return props.sortable ? <SortableFaqRow {...props} sortable={props.sortable} /> : <FaqRowView {...props} />
}

function SortableFaqRow(props: FaqRowProps & { sortable: { index: number; group: string } }) {
  const reduceMotion = useReducedMotion()
  // Only the grip drags, so the accordion trigger, the actions and the open panel keep their own keys and clicks.
  const { ref, handleRef, isDragging, isDropping } = useSortable({
    id: props.faq.faqId,
    index: props.sortable.index,
    group: props.sortable.group,
    transition: reduceMotion ? null : SORT_TRANSITION,
  })
  return <FaqRowView {...props} sortableRefs={{ itemRef: ref, handleRef, lifted: isDragging || isDropping }} />
}

function FaqRowView({ faq, canWrite, onEdit, onDelete, sortableRefs }: FaqRowProps & { sortableRefs?: SortableRefs }) {
  return (
    // Hovering the header (the clickable part) tints the whole item, so an open item's answers are not left out.
    <AccordionItem
      ref={sortableRefs?.itemRef}
      id={`faq-${faq.faqId}`}
      value={faq.faqId}
      className={cn(
        "border-(--pn-line) transition-[background-color] duration-120 pointer-fine:has-[>h3:hover]:bg-(--pn-hover)",
        sortableRefs && "relative bg-(--pn-surface)",
        sortableRefs?.lifted && "z-10 shadow-(--pn-shadow-float)"
      )}
    >
      <AccordionPrimitive.Header className="flex min-h-12 items-center gap-3 pr-3 pl-5">
        {sortableRefs ? (
          <button
            ref={sortableRefs.handleRef}
            type="button"
            aria-label={`Reorder ${faq.titleIt}`}
            className="tap-target -my-2 -mr-2 -ml-4 flex size-8 shrink-0 cursor-grab items-center justify-center rounded-(--pn-r-2) text-(--pn-fg-subtle) select-none hover:text-(--pn-fg-muted) active:cursor-grabbing"
          >
            <GripVertical aria-hidden className="size-4" />
          </button>
        ) : null}
        <AccordionPrimitive.Trigger className="group/trigger flex min-w-0 flex-1 items-center gap-3 self-stretch py-3 text-left outline-offset-[-2px]">
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <LanguageLine lang="IT">{faq.titleIt}</LanguageLine>
            {faq.titleEn && (
              <LanguageLine lang="EN" muted>
                {faq.titleEn}
              </LanguageLine>
            )}
          </span>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-(--pn-fg-muted) transition-transform duration-150 ease-(--pn-ease-out) group-data-panel-open/trigger:rotate-180"
          />
        </AccordionPrimitive.Trigger>
        {canWrite && (
          <RowActions>
            <IconButton label="Edit FAQ" ariaLabel={`Edit ${faq.titleIt}`} icon={Pencil} onClick={onEdit} />
            <IconButton
              label="Delete FAQ"
              ariaLabel={`Delete ${faq.titleIt}`}
              icon={Trash2}
              tone="danger"
              onClick={(event) => onDelete(event.currentTarget)}
            />
          </RowActions>
        )}
      </AccordionPrimitive.Header>
      <AccordionPrimitive.Panel className="grid grid-rows-[1fr] opacity-100 transition-[grid-template-rows,opacity] ease-(--pn-ease-move) [transition-duration:200ms,150ms] data-ending-style:grid-rows-[0fr] data-ending-style:opacity-0 data-starting-style:grid-rows-[0fr] data-starting-style:opacity-0">
        <div className="min-h-0 overflow-hidden">
          <div className="px-5 pt-1 pb-4">
            {/* A card-colored border keeps the panels distinct when the hovered item takes their background. */}
            <TranslationGroup>
              <TranslationPanel lang="it" className="border-(--pn-line)">
                <TranslationText>{faq.descriptionIt}</TranslationText>
              </TranslationPanel>
              <TranslationPanel lang="en" className="border-(--pn-line)">
                <TranslationText>{faq.descriptionEn || <Unset />}</TranslationText>
              </TranslationPanel>
            </TranslationGroup>
          </div>
        </div>
      </AccordionPrimitive.Panel>
    </AccordionItem>
  )
}

type EditableFaqProps = {
  faqId: number
  initial: FaqInput
  /** Mirrors whether the fields differ from `initial`, for the page's edit slot. */
  dirtyRef: RefObject<boolean>
  onCancel: () => void
  /** Throws to show its message in the footer. */
  onSave: (input: FaqInput) => Promise<void>
}

/** One accordion item in edit mode: both questions and both answers, validated under each field. */
export function EditableFaq({ faqId, initial, dirtyRef, onCancel, onSave }: EditableFaqProps) {
  const [values, setValues] = useState(initial)
  const [touched, setTouched] = useState<Set<FaqField>>(() => new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const firstField = useRef<HTMLInputElement>(null)

  const dirty = FIELDS.some(({ field }) => values[field] !== initial[field])
  const valid = FIELDS.every(({ field }) => values[field].trim() !== "")

  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty, dirtyRef])

  useEffect(() => {
    firstField.current?.focus()
    firstField.current?.scrollIntoView({ block: "nearest" })
  }, [])

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await onSave({
        titleIt: values.titleIt.trim(),
        titleEn: values.titleEn.trim(),
        descriptionIt: values.descriptionIt.trim(),
        descriptionEn: values.descriptionEn.trim(),
      })
      appToast.success("FAQ saved.")
    } catch (caught) {
      console.error(caught)
      setError(caught instanceof Error ? caught.message : "Couldn't save the FAQ.")
    } finally {
      setSaving(false)
    }
  }

  /** Enter on an invalid form reveals every message instead of doing nothing. */
  function revealErrors(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" || valid) return
    const inTextarea = event.target instanceof HTMLTextAreaElement
    if (inTextarea && !(event.metaKey || event.ctrlKey)) return
    setTouched(new Set(FIELDS.map(({ field }) => field)))
  }

  function fieldProps(field: FaqField, label: string, required: string) {
    return {
      label,
      value: values[field],
      // The panel header names the language; the accessible label keeps it.
      placeholder: `${label.replace(/ \(.+\)$/, "")}…`,
      error: touched.has(field) && values[field].trim() === "" ? required : null,
      onChange: (event: { target: { value: string } }) =>
        setValues((current) => ({ ...current, [field]: event.target.value })),
      onBlur: () => setTouched((current) => new Set(current).add(field)),
    }
  }

  const [questionIt, questionEn, answerIt, answerEn] = FIELDS.map(({ field, label, required }) =>
    fieldProps(field, label, required)
  )

  return (
    <AccordionItem value={faqId} className="border-(--pn-line) bg-(--pn-surface)">
      <InlineEditRow
        editing
        onEdit={() => undefined}
        onCancel={onCancel}
        onSave={() => void save()}
        dirty={dirty}
        valid={valid}
        saving={saving}
        error={error}
        view={null}
        edit={
          // One panel per language: its question, a hairline, its answer.
          <div onKeyDown={revealErrors} className="w-full pt-1">
            <TranslationGroup>
              {questionIt && answerIt && (
                <TranslationPanel lang="it" editing>
                  <InlineEditInput
                    bare
                    data-privacy-visible=""
                    ref={firstField}
                    {...questionIt}
                    className="font-medium"
                  />
                  <div aria-hidden className="my-2 border-t border-(--pn-line)" />
                  <InlineEditTextarea bare data-privacy-visible="" {...answerIt} />
                </TranslationPanel>
              )}
              {questionEn && answerEn && (
                <TranslationPanel lang="en" editing>
                  <InlineEditInput bare data-privacy-visible="" {...questionEn} className="font-medium" />
                  <div aria-hidden className="my-2 border-t border-(--pn-line)" />
                  <InlineEditTextarea bare data-privacy-visible="" {...answerEn} />
                </TranslationPanel>
              )}
            </TranslationGroup>
          </div>
        }
        className="px-5 py-3"
      />
    </AccordionItem>
  )
}
