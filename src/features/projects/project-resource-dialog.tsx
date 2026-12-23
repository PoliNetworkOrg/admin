import { useServerFn } from "@tanstack/react-start"
import { useId, useState } from "react"

import { fieldControl, fieldHintId, FormDialog, FormField, SelectField } from "@/components/primitives"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { fieldErrors } from "../acknowledgements/acknowledgements.validation"
import {
  PROJECT_LINK_MAX_LENGTH,
  PROJECT_RESOURCE_KIND_LABELS,
  PROJECT_RESOURCE_LABEL_MAX_LENGTH,
  PROJECT_RESOURCE_KINDS,
  type ProjectResourceKind,
} from "./projects.constants"
import { addProjectResource, editProjectResource } from "./projects.functions"
import { projectResourceErrorMessage, projectResourceFields } from "./projects.validation"
import type { ProjectResource } from "./types"

const FIELDS = ["kind", "url", "labelIt", "labelEn"] as const
type Errors = Partial<Record<(typeof FIELDS)[number], string>>

const KIND_OPTIONS = PROJECT_RESOURCE_KINDS.map((value) => ({ value, label: PROJECT_RESOURCE_KIND_LABELS[value] }))

const URL_HINTS: Record<ProjectResourceKind, string> = {
  web: "The web app or the project's site.",
  telegram: "The bot or channel, as a t.me link.",
  windows: "The Windows download or store page.",
  macos: "The macOS download or App Store page.",
  linux: "The Linux download, package or store page.",
  android: "The Google Play page or the APK download.",
  ios: "The App Store page.",
  source: "The repository, on GitHub or GitLab.",
}

type ProjectResourceDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: number
  /** Edit this resource; `null` adds one at the end. Mount with a fresh `key` per opening. */
  resource: ProjectResource | null
  /** Reloads the route; runs before the dialog closes. */
  onSaved: () => Promise<void>
  /** Where focus goes on close. */
  finalFocus?: () => HTMLElement | null
}

/** "Add link" / "Edit link": what the link is (a platform, the web app, the source) and its address. */
export function ProjectResourceDialog({
  open,
  onOpenChange,
  projectId,
  resource,
  onSaved,
  finalFocus,
}: ProjectResourceDialogProps) {
  const addFn = useServerFn(addProjectResource)
  const editFn = useServerFn(editProjectResource)
  const prefix = useId()
  const id = (field: string) => `${prefix}-${field}`
  const initialKind: ProjectResourceKind | null = resource?.kind ?? null
  const initialUrl = resource?.url ?? ""
  const initialLabelIt = resource?.labelIt ?? ""
  const initialLabelEn = resource?.labelEn ?? ""
  const [kind, setKind] = useState<ProjectResourceKind | null>(initialKind)
  const [url, setUrl] = useState(initialUrl)
  const [labelIt, setLabelIt] = useState(initialLabelIt)
  const [labelEn, setLabelEn] = useState(initialLabelEn)
  const [errors, setErrors] = useState<Errors>({})
  const dirty = kind !== initialKind || url !== initialUrl || labelIt !== initialLabelIt || labelEn !== initialLabelEn

  async function submit() {
    const parsed = projectResourceFields.safeParse({ kind, url, labelIt, labelEn })
    if (!parsed.success) {
      const next = fieldErrors(parsed.error, FIELDS)
      setErrors(next)
      const first = FIELDS.find((field) => next[field])
      if (first) document.getElementById(id(first))?.focus()
      return
    }
    setErrors({})
    try {
      if (resource) await editFn({ data: { id: resource.id, ...parsed.data } })
      else await addFn({ data: { projectId, ...parsed.data } })
    } catch (error) {
      console.error(error)
      throw new Error(
        projectResourceErrorMessage(error, resource ? "Couldn't save the link." : "Couldn't add the link.")
      )
    }
    await onSaved()
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      finalFocus={finalFocus}
      title={resource ? "Edit link" : "Add link"}
      description={resource ? undefined : "It's added at the end of the project's links on the website."}
      noun="link"
      dirty={dirty}
      submitLabel={resource ? "Save changes" : "Add link"}
      canSubmit={resource === null || dirty}
      onSubmit={submit}
    >
      <FormField label="Type" htmlFor={id("kind")} error={errors.kind}>
        <SelectField
          id={id("kind")}
          value={kind}
          options={KIND_OPTIONS}
          placeholder="Choose a type"
          invalid={!!errors.kind}
          describedBy={errors.kind ? fieldHintId(id("kind")) : undefined}
          onChange={(value) => {
            setKind(value)
            setErrors((current) => ({ ...current, kind: undefined }))
          }}
        />
      </FormField>
      <FormField
        label="Link"
        htmlFor={id("url")}
        error={errors.url}
        hint={kind ? URL_HINTS[kind] : "An HTTP or HTTPS address."}
      >
        <Input
          id={id("url")}
          data-privacy-visible=""
          type="url"
          inputMode="url"
          value={url}
          maxLength={PROJECT_LINK_MAX_LENGTH}
          placeholder="https://…"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={errors.url ? true : undefined}
          aria-describedby={fieldHintId(id("url"))}
          className={cn("h-9 px-3", fieldControl)}
          onChange={(event) => {
            setUrl(event.target.value)
            setErrors((current) => ({ ...current, url: undefined }))
          }}
        />
      </FormField>
      <FormField
        label="Italian label (optional)"
        htmlFor={id("labelIt")}
        error={errors.labelIt}
        hint="Tells apart two links of the same type, like x64 and ARM64. Shown beside the type on the website."
        counter={{ length: labelIt.length, max: PROJECT_RESOURCE_LABEL_MAX_LENGTH }}
      >
        <Input
          id={id("labelIt")}
          data-privacy-visible=""
          value={labelIt}
          maxLength={PROJECT_RESOURCE_LABEL_MAX_LENGTH}
          placeholder="Per esempio ARM64"
          autoComplete="off"
          aria-invalid={errors.labelIt ? true : undefined}
          aria-describedby={fieldHintId(id("labelIt"))}
          className={cn("h-9 px-3", fieldControl)}
          onChange={(event) => {
            setLabelIt(event.target.value)
            setErrors((current) => ({ ...current, labelIt: undefined }))
          }}
        />
      </FormField>
      <FormField
        label="English label (optional)"
        htmlFor={id("labelEn")}
        error={errors.labelEn}
        hint="Shown on the English website; empty uses the Italian one."
        counter={{ length: labelEn.length, max: PROJECT_RESOURCE_LABEL_MAX_LENGTH }}
      >
        <Input
          id={id("labelEn")}
          data-privacy-visible=""
          value={labelEn}
          maxLength={PROJECT_RESOURCE_LABEL_MAX_LENGTH}
          placeholder="For example ARM64"
          autoComplete="off"
          aria-invalid={errors.labelEn ? true : undefined}
          aria-describedby={fieldHintId(id("labelEn"))}
          className={cn("h-9 px-3", fieldControl)}
          onChange={(event) => {
            setLabelEn(event.target.value)
            setErrors((current) => ({ ...current, labelEn: undefined }))
          }}
        />
      </FormField>
    </FormDialog>
  )
}
