import { useServerFn } from "@tanstack/react-start"
import { useId, useState } from "react"

import {
  fieldControl,
  fieldHintId,
  FormDialog,
  FormField,
  InlineEditInput,
  InlineEditTextarea,
  TranslationGroup,
  TranslationPanel,
} from "@/components/primitives"
import { Input } from "@/components/ui/input"

import { FreshmanIconPicker } from "./freshman-icon"
import { updateFreshmanCard } from "./freshman.functions"
import { updateFreshmanCardInput } from "./freshman.validation"
import { type FreshmanCard, type FreshmanCardErrors, type FreshmanCardInput } from "./types"

const FIELDS = ["title", "description", "titleEn", "descriptionEn", "href", "icon"] as const

/** Title and description of each language, in a `TranslationPanel`: Italian first. */
const LANGUAGES = [
  { lang: "it", name: "Italian", title: "title", description: "description" },
  { lang: "en", name: "English", title: "titleEn", description: "descriptionEn" },
] as const

/** Edits a resource slot; Telegram slots use `FreshmanTelegramDialog`. */
export function FreshmanCardDialog({
  card,
  open,
  onClose,
  onSaved,
}: {
  card: FreshmanCard
  open: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const updateFreshmanCardFn = useServerFn(updateFreshmanCard)
  const fieldPrefix = useId()
  const initial: Required<FreshmanCardInput> = {
    title: card.title,
    description: card.description,
    titleEn: card.titleEn,
    descriptionEn: card.descriptionEn,
    href: card.href,
    icon: card.icon,
  }
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<FreshmanCardErrors>({})
  const dirty = FIELDS.some((field) => values[field] !== initial[field])

  async function submit() {
    const parsed = updateFreshmanCardInput.safeParse({ id: card.id, ...values })
    const nextErrors: FreshmanCardErrors = {}
    if (!parsed.success)
      for (const issue of parsed.error.issues) {
        const field = FIELDS.find((candidate) => candidate === issue.path[0])
        if (field) nextErrors[field] ??= issue.message
      }
    setErrors(nextErrors)
    if (!parsed.success) {
      const firstInvalid = Object.keys(nextErrors)[0]
      if (firstInvalid) document.getElementById(`${fieldPrefix}-${firstInvalid}`)?.focus()
      return
    }
    await updateFreshmanCardFn({ data: parsed.data })
    await onSaved()
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Edit ${card.title}`}
      description="Update this fixed position on the freshman page."
      noun="card"
      dirty={dirty}
      submitLabel="Save changes"
      canSubmit={dirty}
      onSubmit={submit}
    >
      <FormField
        label="Title and description"
        htmlFor={`${fieldPrefix}-title`}
        hint="The Italian title is required. Empty English texts show the Italian ones."
      >
        {/* One panel per language: its title, a hairline, its description. */}
        <TranslationGroup>
          {LANGUAGES.map(({ lang, name, title, description }) => (
            <TranslationPanel key={lang} lang={lang} editing>
              <InlineEditInput
                bare
                id={`${fieldPrefix}-${title}`}
                data-privacy-visible=""
                label={`${name} title`}
                lang={lang}
                value={values[title]}
                maxLength={120}
                placeholder="Title…"
                error={errors[title]}
                className="font-medium"
                onChange={(event) => setValues({ ...values, [title]: event.target.value })}
              />
              <div aria-hidden className="my-2 border-t border-(--pn-line)" />
              <InlineEditTextarea
                bare
                id={`${fieldPrefix}-${description}`}
                data-privacy-visible=""
                label={`${name} description`}
                lang={lang}
                value={values[description]}
                maxLength={1000}
                placeholder="Description (optional)…"
                error={errors[description]}
                onChange={(event) => setValues({ ...values, [description]: event.target.value })}
              />
            </TranslationPanel>
          ))}
        </TranslationGroup>
      </FormField>
      <FormField
        label="Destination"
        htmlFor={`${fieldPrefix}-href`}
        optional
        error={errors.href}
        hint="A site path such as /materials, or a full https:// URL. An empty resource has no link."
      >
        <Input
          id={`${fieldPrefix}-href`}
          data-privacy-visible=""
          value={values.href}
          maxLength={2048}
          aria-invalid={!!errors.href}
          aria-describedby={fieldHintId(`${fieldPrefix}-href`)}
          className={fieldControl}
          onChange={(event) => setValues({ ...values, href: event.target.value })}
        />
      </FormField>
      <FreshmanIconPicker value={values.icon} onValueChange={(icon) => setValues({ ...values, icon })} />
    </FormDialog>
  )
}
