import { DragDropProvider } from "@dnd-kit/react"
import { useSortable } from "@dnd-kit/react/sortable"
import { ExternalLink, GripVertical, Link2, Pencil, Plus, Trash2 } from "lucide-react"
import { useReducedMotion } from "motion/react"
import { useId, useState } from "react"

import {
  buttonMotion,
  fieldControl,
  fieldHintId,
  FilePickerButton,
  FormDialog,
  FormField,
  IconButton,
  RowActions,
  SectionCard,
  SectionEmpty,
  SelectField,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { TextField } from "../association-portal/portal-ui"
import { droppedOrder } from "../documents/documents-page"
import { DropSettle } from "../projects/projects-page"
import { PROJECT_RESOURCE_KINDS, type ProjectResourceKind } from "../projects/projects.constants"
import { projectWebsiteUrl, suggestedSlug } from "../projects/projects.validation"
import {
  type EditorErrors,
  type EditorResource,
  type EditorValues,
  PROPOSAL_LIMITS,
  resourceOf,
  type ResourceErrors,
  resourceRow,
  type StoredResource,
} from "./project-content"
import { projectLogoFileProblem } from "./project-logo"
import { muted, ProjectMark, resourceKindLabel } from "./project-portal-ui"

const SORT_TRANSITION = { duration: 160, easing: "cubic-bezier(0.45, 0, 0.2, 1)", idle: false }
const KIND_OPTIONS = PROJECT_RESOURCE_KINDS.map((value) => ({ value, label: resourceKindLabel[value] }))
const URL_HINTS: Record<ProjectResourceKind, string> = {
  web: "L’app web o il sito del progetto.",
  telegram: "Il bot o il canale, come link t.me.",
  windows: "Il download per Windows o la pagina dello store.",
  macos: "Il download per macOS o la pagina dell’App Store.",
  linux: "Il download, il pacchetto o la pagina dello store per Linux.",
  android: "La pagina di Google Play o il download dell’APK.",
  ios: "La pagina dell’App Store.",
  source: "Il repository, su GitHub o GitLab.",
}

/** "Windows · ARM64": the kind, and the label that tells apart two links of the same kind. */
const resourceTitle = (resource: StoredResource) =>
  [resourceKindLabel[resource.kind], resource.labelIt || resource.labelEn].filter(Boolean).join(" · ")

/**
 * The project's content as the website shows it, for a new project («Proponi un nuovo progetto») and for a change to
 * one: title, the address on the website (new projects only, a suggestion the IT Lead may replace), descriptions, main
 * link, logo and the links and downloads, sortable. Never the category, which only Web › Projects sets.
 *
 * The logo is uploaded at once into the saved draft: `onUploadLogo` saves the draft first when it has never been saved.
 */
export function ProjectEditor({
  values,
  onChange,
  errors,
  creation,
  disabled = false,
  uploading,
  onUploadLogo,
}: {
  values: EditorValues
  onChange: (values: EditorValues) => void
  errors: EditorErrors
  creation: boolean
  disabled?: boolean
  /** The logo is being uploaded: the page then holds every other save, and `disabled` too. */
  uploading: boolean
  onUploadLogo: (file: File) => Promise<void>
}) {
  const prefix = useId()
  const [logoError, setLogoError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<{ key: number; resource: EditorResource | null } | null>(null)
  const set = <K extends keyof EditorValues>(key: K, value: EditorValues[K]) => onChange({ ...values, [key]: value })
  const slugSuggestion = suggestedSlug(values.title)
  const reduceMotion = useReducedMotion()

  async function upload(file: File | undefined) {
    if (!file || uploading) return
    const problem = await projectLogoFileProblem(file)
    if (problem) {
      setLogoError(problem)
      return
    }
    setLogoError(null)
    try {
      await onUploadLogo(file)
    } catch (error) {
      console.error(error)
      setLogoError(error instanceof Error ? error.message : "Caricamento non riuscito. Riprova.")
    }
  }

  return (
    <>
      <SectionCard title="Il progetto">
        <fieldset disabled={disabled} className="space-y-4">
          <TextField
            label="Titolo"
            value={values.title}
            onChange={(title) => set("title", title)}
            maxLength={PROPOSAL_LIMITS.title}
            error={errors.title}
          />
          {creation && (
            <FormField
              label="Indirizzo sul sito (facoltativo)"
              htmlFor={`${prefix}-slug`}
              error={errors.slug}
              hint={
                values.slug.trim()
                  ? `${projectWebsiteUrl(values.slug.trim())}: l’IT Lead può cambiarlo prima di approvare.`
                  : slugSuggestion
                    ? `Vuoto, sarà ${projectWebsiteUrl(slugSuggestion)} (o simile, se è già usato).`
                    : "Vuoto, viene generato dal titolo."
              }
            >
              <Input
                id={`${prefix}-slug`}
                value={values.slug}
                maxLength={100}
                placeholder={slugSuggestion || "nome-del-progetto"}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={errors.slug ? true : undefined}
                aria-describedby={fieldHintId(`${prefix}-slug`)}
                className={fieldControl}
                onChange={(event) => set("slug", event.target.value.toLowerCase())}
              />
            </FormField>
          )}
          <TextField
            label="Descrizione in italiano"
            value={values.descriptionIt}
            onChange={(descriptionIt) => set("descriptionIt", descriptionIt)}
            multiline
            maxLength={PROPOSAL_LIMITS.description}
            error={errors.descriptionIt}
          />
          <TextField
            label="Descrizione in inglese"
            value={values.descriptionEn}
            onChange={(descriptionEn) => set("descriptionEn", descriptionEn)}
            multiline
            maxLength={PROPOSAL_LIMITS.description}
            error={errors.descriptionEn}
          />
          <TextField
            label="Link principale (facoltativo)"
            type="url"
            value={values.link}
            onChange={(link) => set("link", link)}
            maxLength={PROPOSAL_LIMITS.link}
            hint="Il sito o la pagina principale del progetto."
            error={errors.link}
          />
          <FormField
            label="Logo (facoltativo)"
            htmlFor={`${prefix}-logo`}
            hint="PNG o JPEG, fino a 1 MiB. Viene salvato subito nella bozza."
            error={logoError ?? undefined}
          >
            <div className="flex flex-wrap items-center gap-3">
              <ProjectMark
                title={values.title || "Nuovo progetto"}
                logo={values.logo}
                className="size-14 rounded-(--pn-r-4)"
              />
              <FilePickerButton
                id={`${prefix}-logo`}
                accept="image/png,image/jpeg"
                label={values.logo ? "Cambia logo" : "Carica logo"}
                pending={uploading}
                invalid={!!logoError}
                describedBy={fieldHintId(`${prefix}-logo`)}
                onFiles={(files) => void upload(files[0])}
              />
              {values.logo && (
                <Button variant="ghost" className={buttonMotion} disabled={uploading} onClick={() => set("logo", null)}>
                  Togli il logo
                </Button>
              )}
            </div>
          </FormField>
        </fieldset>
      </SectionCard>

      <SectionCard
        title="Link e download"
        count={values.resources.length}
        padding="flush"
        action={
          <Button
            size="sm"
            variant="outline"
            className={buttonMotion}
            disabled={disabled || values.resources.length >= PROPOSAL_LIMITS.resources}
            onClick={() => setDialog((current) => ({ key: (current?.key ?? 0) + 1, resource: null }))}
          >
            <Plus aria-hidden data-icon="inline-start" />
            Aggiungi link
          </Button>
        }
      >
        {values.resources.length ? (
          <DragDropProvider
            onDragEnd={(event) => {
              const ordered = droppedOrder(event, values.resources)
              if (ordered) set("resources", ordered)
            }}
          >
            <DropSettle />
            <ul aria-label="Link e download del progetto">
              {values.resources.map((resource, index) => (
                <ResourceRow
                  key={resource.id}
                  resource={resource}
                  index={index}
                  sortable={!disabled && values.resources.length > 1}
                  disabled={disabled}
                  reduceMotion={!!reduceMotion}
                  onEdit={() => setDialog((current) => ({ key: (current?.key ?? 0) + 1, resource }))}
                  onDelete={() =>
                    set(
                      "resources",
                      values.resources.filter((item) => item.id !== resource.id)
                    )
                  }
                />
              ))}
            </ul>
          </DragDropProvider>
        ) : (
          <SectionEmpty
            title="Nessun link"
            hint="Aggiungi dove si usa o si scarica il progetto: l’app web, gli store, il codice sorgente."
          />
        )}
        {values.resources.length > 1 && (
          <p className={cn(muted, "border-t border-(--pn-line) px-4 py-2.5 text-xs")}>
            Trascina i link per cambiare l’ordine in cui il sito li mostra.
          </p>
        )}
      </SectionCard>

      {dialog && (
        <ResourceDialog
          key={dialog.key}
          resource={dialog.resource}
          onClose={() => setDialog(null)}
          onSave={(saved) =>
            set(
              "resources",
              dialog.resource
                ? values.resources.map((item) => (item.id === dialog.resource?.id ? { ...saved, id: item.id } : item))
                : [...values.resources, resourceRow(saved)]
            )
          }
        />
      )}
    </>
  )
}

function ResourceRow({
  resource,
  index,
  sortable,
  disabled,
  reduceMotion,
  onEdit,
  onDelete,
}: {
  resource: EditorResource
  index: number
  sortable: boolean
  disabled: boolean
  reduceMotion: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  // Only the grip drags, so the link and the actions keep their own keys and clicks.
  const { ref, handleRef, isDragging, isDropping } = useSortable({
    id: resource.id,
    index,
    group: "proposal-resources",
    disabled: !sortable,
    transition: reduceMotion ? null : SORT_TRANSITION,
  })
  const title = resourceTitle(resource)
  return (
    <li
      ref={ref}
      className={cn(
        "relative flex min-h-14 items-center gap-3 border-b border-(--pn-line) bg-(--pn-surface) py-2 pr-3 pl-4 last:border-b-0",
        (isDragging || isDropping) && "z-10 shadow-(--pn-shadow-float)"
      )}
    >
      {sortable ? (
        <button
          ref={handleRef}
          type="button"
          aria-label={`Sposta il link ${title}`}
          className="-my-2 -ml-2 flex size-8 shrink-0 cursor-grab items-center justify-center rounded-(--pn-r-2) text-(--pn-fg-subtle) select-none hover:text-(--pn-fg-muted) active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
      ) : (
        <Link2 aria-hidden className="size-4 shrink-0 text-(--pn-fg-muted)" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{title}</span>
        <a
          href={resource.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex max-w-full items-center gap-1 text-[13px] text-(--pn-accent) hover:underline"
        >
          <span className="truncate">{resource.url.replace(/^https?:\/\//, "")}</span>
          <ExternalLink aria-hidden className="size-3 shrink-0" />
        </a>
      </span>
      {!disabled && (
        <RowActions>
          <IconButton label="Modifica" ariaLabel={`Modifica il link ${title}`} icon={Pencil} onClick={onEdit} />
          <IconButton
            label="Rimuovi"
            ariaLabel={`Rimuovi il link ${title}`}
            icon={Trash2}
            tone="danger"
            onClick={onDelete}
          />
        </RowActions>
      )}
    </li>
  )
}

/** «Aggiungi link» / «Modifica link»: what the link is and its address, kept in the editor until the draft is saved. */
function ResourceDialog({
  resource,
  onClose,
  onSave,
}: {
  resource: EditorResource | null
  onClose: () => void
  onSave: (resource: StoredResource) => void
}) {
  const prefix = useId()
  const id = (field: string) => `${prefix}-${field}`
  const [kind, setKind] = useState<ProjectResourceKind | null>(resource?.kind ?? null)
  const [url, setUrl] = useState(resource?.url ?? "")
  const [labelIt, setLabelIt] = useState(resource?.labelIt ?? "")
  const [labelEn, setLabelEn] = useState(resource?.labelEn ?? "")
  const [errors, setErrors] = useState<ResourceErrors>({})
  const dirty =
    kind !== (resource?.kind ?? null) ||
    url !== (resource?.url ?? "") ||
    labelIt !== (resource?.labelIt ?? "") ||
    labelEn !== (resource?.labelEn ?? "")
  const label = (field: "labelIt" | "labelEn", value: string, set: (value: string) => void, title: string) => (
    <FormField
      label={title}
      htmlFor={id(field)}
      error={errors[field]}
      hint={
        field === "labelIt"
          ? "Distingue due link dello stesso tipo, come x64 e ARM64."
          : "Per il sito in inglese; vuota usa quella italiana."
      }
      counter={{ length: value.length, max: 60 }}
    >
      <Input
        id={id(field)}
        value={value}
        maxLength={60}
        autoComplete="off"
        aria-invalid={errors[field] ? true : undefined}
        aria-describedby={fieldHintId(id(field))}
        className={fieldControl}
        onChange={(event) => set(event.target.value)}
      />
    </FormField>
  )
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      locale="it"
      title={resource ? "Modifica link" : "Aggiungi link"}
      description="Cambia la bozza: va sul sito solo quando l’IT Lead approva la proposta."
      noun="il link"
      dirty={dirty}
      submitLabel={resource ? "Salva link" : "Aggiungi link"}
      canSubmit={resource === null || dirty}
      onSubmit={async () => {
        const parsed = resourceOf({ kind, url, labelIt, labelEn })
        if (!parsed.resource) {
          setErrors(parsed.errors)
          return
        }
        onSave(parsed.resource)
        onClose()
      }}
    >
      <FormField label="Tipo" htmlFor={id("kind")} error={errors.kind}>
        <SelectField
          id={id("kind")}
          value={kind}
          options={KIND_OPTIONS}
          placeholder="Scegli un tipo"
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
        hint={kind ? URL_HINTS[kind] : "Un indirizzo HTTP o HTTPS."}
      >
        <Input
          id={id("url")}
          type="url"
          inputMode="url"
          value={url}
          maxLength={PROPOSAL_LIMITS.link}
          placeholder="https://…"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={errors.url ? true : undefined}
          aria-describedby={fieldHintId(id("url"))}
          className={fieldControl}
          onChange={(event) => {
            setUrl(event.target.value)
            setErrors((current) => ({ ...current, url: undefined }))
          }}
        />
      </FormField>
      {label("labelIt", labelIt, setLabelIt, "Etichetta italiana (facoltativa)")}
      {label("labelEn", labelEn, setLabelEn, "Etichetta inglese (facoltativa)")}
    </FormDialog>
  )
}
