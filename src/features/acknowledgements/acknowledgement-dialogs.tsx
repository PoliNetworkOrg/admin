import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { useServerFn } from "@tanstack/react-start"
import { useEffect, useId, useState } from "react"

import {
  Autocomplete,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
  fieldControl,
  fieldHintId,
  FormDialog,
  FormField,
  Hint,
  SelectField,
  Sensitive,
} from "@/components/primitives"
import { useCan } from "@/components/shell"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { ACKNOWLEDGEMENT_ICON_MAP } from "./acknowledgement-icon"
import { ACKNOWLEDGEMENT_ICONS } from "./acknowledgements.contract"
import {
  createAcknowledgementCredit,
  createAcknowledgementProject,
  createAcknowledgementSection,
  getAcknowledgementPeople,
  updateAcknowledgementCredit,
  updateAcknowledgementProject,
  updateAcknowledgementSection,
} from "./acknowledgements.functions"
import {
  ACKNOWLEDGEMENT_NAME_MAX_LENGTH,
  ACKNOWLEDGEMENT_PERSON_MAX_LENGTH,
  ACKNOWLEDGEMENT_TAG_MAX_LENGTH,
  ACKNOWLEDGEMENT_URL_MAX_LENGTH,
  acknowledgementCreditInput,
  acknowledgementProjectInput,
  acknowledgementSectionInput,
  acknowledgementsErrorMessage,
  changedAcknowledgementFields,
  fieldErrors,
  updateAcknowledgementCreditInput,
  updateAcknowledgementProjectInput,
  updateAcknowledgementSectionInput,
} from "./acknowledgements.validation"
import type { AcknowledgementIconName, Credit, CreditList, Project, Section } from "./types"

const ARROW_STEPS = new Map([
  ["ArrowRight", 1],
  ["ArrowDown", 1],
  ["ArrowLeft", -1],
  ["ArrowUp", -1],
])

type IconPickerProps = { value: AcknowledgementIconName; onChange: (icon: AcknowledgementIconName) => void }

/** The section's icon as a radio group: one button per icon, arrows move the choice. */
function IconPicker({ value, onChange }: IconPickerProps) {
  const labelId = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-[13px] leading-5 font-medium text-(--pn-fg)">
        Icona
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex w-fit flex-wrap gap-1">
        {ACKNOWLEDGEMENT_ICONS.map((name) => {
          const { icon: Icon, label } = ACKNOWLEDGEMENT_ICON_MAP[name]
          const selected = name === value
          return (
            <Hint key={name} label={label}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={label}
                tabIndex={selected ? 0 : -1}
                onClick={() => onChange(name)}
                onKeyDown={(event) => {
                  const step = ARROW_STEPS.get(event.key)
                  if (step === undefined) return
                  event.preventDefault()
                  const index = ACKNOWLEDGEMENT_ICONS.indexOf(name) + step
                  const next =
                    ACKNOWLEDGEMENT_ICONS[(index + ACKNOWLEDGEMENT_ICONS.length) % ACKNOWLEDGEMENT_ICONS.length]
                  if (next) onChange(next)
                  const group = event.currentTarget.parentElement
                  requestAnimationFrame(() => group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus())
                }}
                className={cn(
                  "grid size-9 place-items-center rounded-(--pn-r-3) text-(--pn-fg-muted) transition-[background-color,color] duration-120 hover:bg-(--pn-hover) hover:text-(--pn-fg)",
                  selected &&
                    "bg-(--pn-accent-soft) text-(--pn-accent) ring-1 ring-(--pn-accent) ring-inset hover:bg-(--pn-accent-soft-hover) hover:text-(--pn-accent)"
                )}
              >
                <Icon aria-hidden strokeWidth={1.75} className="size-4" />
              </button>
            </Hint>
          )
        })}
      </div>
    </div>
  )
}

type TextFieldProps = {
  id: string
  label: string
  value: string
  max: number
  onChange: (value: string) => void
  error?: string
  hint?: string
  placeholder?: string
  lang?: "en"
}

/** One labelled single-line input with its counter, error and hint. */
function TextField({ id, label, value, max, onChange, error, hint, placeholder, lang }: TextFieldProps) {
  return (
    <FormField label={label} htmlFor={id} error={error} hint={hint} counter={{ length: value.length, max }}>
      <Input
        id={id}
        lang={lang}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? fieldHintId(id) : undefined}
        className={cn("h-9 px-3", fieldControl)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormField>
  )
}

const ENGLISH_HINT = "Per la versione inglese del sito. Se vuoto, si usa quello italiano."

type ProjectDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this project; `null` creates one at the end of the page. Mount with a fresh `key` per opening. */
  project: Project | null
  /** Reloads the route; runs before the dialog closes, with the saved project's id. */
  onSaved: (projectId: number) => Promise<void>
}

const PROJECT_FIELDS = ["name", "nameEn", "url"] as const

/** "Nuovo progetto" / "Modifica progetto": the name shown as the card's title and the link it opens. */
export function AcknowledgementProjectDialog({ open, onOpenChange, project, onSaved }: ProjectDialogProps) {
  const createFn = useServerFn(createAcknowledgementProject)
  const updateFn = useServerFn(updateAcknowledgementProject)
  const prefix = useId()
  const id = (field: string) => `${prefix}-${field}`
  const [initial] = useState(() => ({
    name: project?.name ?? "",
    nameEn: project?.nameEn ?? "",
    url: project?.url ?? "",
  }))
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Partial<Record<(typeof PROJECT_FIELDS)[number], string>>>({})
  const changes = changedAcknowledgementFields(initial, values)
  const dirty = Object.keys(changes).length > 0
  const set = (field: (typeof PROJECT_FIELDS)[number]) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }))

  async function submit() {
    const parsed = project
      ? updateAcknowledgementProjectInput.safeParse({ id: project.id, ...changes })
      : acknowledgementProjectInput.safeParse(values)
    if (!parsed.success) {
      const next = fieldErrors(parsed.error, PROJECT_FIELDS)
      setErrors(next)
      const first = PROJECT_FIELDS.find((field) => next[field])
      if (first) document.getElementById(id(first))?.focus()
      return
    }
    setErrors({})
    let projectId: number
    try {
      projectId =
        "id" in parsed.data ? (await updateFn({ data: parsed.data })).id : (await createFn({ data: parsed.data })).id
    } catch (error) {
      console.error(error)
      throw new Error(
        acknowledgementsErrorMessage(
          error,
          project ? "Non è stato possibile salvare il progetto." : "Non è stato possibile creare il progetto."
        )
      )
    }
    await onSaved(projectId)
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      locale="it"
      title={project ? "Modifica progetto" : "Nuovo progetto"}
      description={
        project
          ? undefined
          : "Compare in fondo alla pagina Ringraziamenti quando aggiungi la prima persona. La scheda è larga se almeno una sezione contiene persone."
      }
      noun="il progetto"
      dirty={dirty}
      submitLabel={project ? "Salva modifiche" : "Crea progetto"}
      canSubmit={project === null || dirty}
      onSubmit={submit}
    >
      <TextField
        id={id("name")}
        label="Nome"
        value={values.name}
        max={ACKNOWLEDGEMENT_NAME_MAX_LENGTH}
        error={errors.name}
        placeholder="Ad esempio Redesign Sito Web, PoliNetwork Auth…"
        onChange={set("name")}
      />
      <TextField
        id={id("nameEn")}
        label="Nome in inglese (facoltativo)"
        lang="en"
        value={values.nameEn}
        max={ACKNOWLEDGEMENT_NAME_MAX_LENGTH}
        error={errors.nameEn}
        hint={ENGLISH_HINT}
        placeholder={values.name.trim() || "For example Website redesign"}
        onChange={set("nameEn")}
      />
      <TextField
        id={id("url")}
        label="Link (facoltativo)"
        value={values.url}
        max={ACKNOWLEDGEMENT_URL_MAX_LENGTH}
        error={errors.url}
        hint="Con un link, il nome del progetto sul sito diventa cliccabile. Una pagina del sito (/progetti/…) o un indirizzo https://."
        placeholder="/progetti/poliaule"
        onChange={set("url")}
      />
    </FormDialog>
  )
}

type SectionDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The project a new section is added to. */
  project: Project
  /** Edit this section; `null` adds one at the end of `project`. Mount with a fresh `key` per opening. */
  section: Section | null
  /** Reloads the route; runs before the dialog closes. */
  onSaved: () => Promise<void>
}

const SECTION_FIELDS = ["name", "nameEn"] as const

/** "Nuova sezione" / "Modifica sezione": the icon and the name shown above the section's people. */
export function AcknowledgementSectionDialog({ open, onOpenChange, project, section, onSaved }: SectionDialogProps) {
  const createFn = useServerFn(createAcknowledgementSection)
  const updateFn = useServerFn(updateAcknowledgementSection)
  const prefix = useId()
  const id = (field: string) => `${prefix}-${field}`
  const [initial] = useState(() => ({
    name: section?.name ?? "",
    nameEn: section?.nameEn ?? "",
    icon: section?.icon ?? "users",
  }))
  const [values, setValues] = useState(initial)
  const { icon } = values
  const setIcon = (next: AcknowledgementIconName) => setValues((current) => ({ ...current, icon: next }))
  const [errors, setErrors] = useState<Partial<Record<(typeof SECTION_FIELDS)[number], string>>>({})
  const changes = changedAcknowledgementFields(initial, values)
  const dirty = Object.keys(changes).length > 0

  async function submit() {
    const parsed = section
      ? updateAcknowledgementSectionInput.safeParse({ id: section.id, ...changes })
      : acknowledgementSectionInput.safeParse({ projectId: project.id, ...values })
    if (!parsed.success) {
      const next = fieldErrors(parsed.error, SECTION_FIELDS)
      setErrors(next)
      const first = SECTION_FIELDS.find((field) => next[field])
      if (first) document.getElementById(id(first))?.focus()
      return
    }
    setErrors({})
    try {
      if ("id" in parsed.data) await updateFn({ data: parsed.data })
      else await createFn({ data: parsed.data })
    } catch (error) {
      console.error(error)
      throw new Error(
        acknowledgementsErrorMessage(
          error,
          section ? "Non è stato possibile salvare la sezione." : "Non è stato possibile creare la sezione."
        )
      )
    }
    await onSaved()
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      locale="it"
      title={section ? "Modifica sezione" : "Nuova sezione"}
      description={
        section ? undefined : `Le sezioni dividono le persone di ${project.name} per area, affiancate sul sito.`
      }
      noun="la sezione"
      dirty={dirty}
      submitLabel={section ? "Salva modifiche" : "Crea sezione"}
      canSubmit={section === null || dirty}
      onSubmit={submit}
    >
      <IconPicker value={icon} onChange={setIcon} />
      <TextField
        id={id("name")}
        label="Nome"
        value={values.name}
        max={ACKNOWLEDGEMENT_NAME_MAX_LENGTH}
        error={errors.name}
        placeholder="Ad esempio Design, IT, Project Manager…"
        onChange={(name) => setValues((current) => ({ ...current, name }))}
      />
      <TextField
        id={id("nameEn")}
        label="Nome in inglese (facoltativo)"
        lang="en"
        value={values.nameEn}
        max={ACKNOWLEDGEMENT_NAME_MAX_LENGTH}
        error={errors.nameEn}
        hint={ENGLISH_HINT}
        placeholder={values.name.trim() || "For example Design"}
        onChange={(nameEn) => setValues((current) => ({ ...current, nameEn }))}
      />
    </FormDialog>
  )
}

const DIRECT = "direct"
const CREDIT_FIELDS = ["name", "tag", "tagEn"] as const
type CreditErrors = Partial<Record<(typeof CREDIT_FIELDS)[number], string>>
/** How many People names the name field suggests at once. */
const NAME_SUGGESTIONS = 20

type CreditDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Every project, for where the person is listed. */
  projects: Project[]
  /** Edit this person; `null` adds one at the end of `list`. Mount with a fresh `key` per opening. */
  credit: Credit | null
  /** Where the person is listed now, or where a new one goes. */
  list: CreditList
  /** Reloads the route; runs before the dialog closes. */
  onSaved: () => Promise<void>
  /** Where focus goes on close. */
  finalFocus?: () => HTMLElement | null
}

/**
 * "Aggiungi persona" / "Modifica persona": the name the website shows, typed in (with `people:read`, People's names
 * are suggested, and picking one only fills in the text); the tag shown under the name; and where they are listed.
 */
export function AcknowledgementCreditDialog({
  open,
  onOpenChange,
  projects,
  credit,
  list,
  onSaved,
  finalFocus,
}: CreditDialogProps) {
  const canSuggestPeople = useCan("people:read")
  const createFn = useServerFn(createAcknowledgementCredit)
  const updateFn = useServerFn(updateAcknowledgementCredit)
  const loadPeople = useServerFn(getAcknowledgementPeople)
  const prefix = useId()
  const id = (field: string) => `${prefix}-${field}`

  const [initial] = useState(() => ({
    name: credit?.name ?? "",
    tag: credit?.tag ?? "",
    tagEn: credit?.tagEn ?? "",
    projectId: String(list.projectId),
    sectionId: list.sectionId === null ? DIRECT : String(list.sectionId),
  }))
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<CreditErrors>({})
  const [peopleNames, setPeopleNames] = useState<string[]>([])
  const [peopleFailed, setPeopleFailed] = useState(false)

  useEffect(() => {
    if (!canSuggestPeople) return
    let current = true
    loadPeople()
      .then((names) => {
        if (current) setPeopleNames(names)
      })
      .catch((error) => {
        console.error(error)
        if (current) setPeopleFailed(true)
      })
    return () => {
      current = false
    }
  }, [canSuggestPeople, loadPeople])

  const project = projects.find((item) => String(item.id) === values.projectId) ?? null
  const sectionOptions = [
    { value: DIRECT, label: "Direttamente nel progetto" },
    ...(project?.sections ?? []).map((section) => ({ value: String(section.id), label: section.name })),
  ]
  const needle = values.name.trim().toLocaleLowerCase()
  const suggestions =
    needle === ""
      ? []
      : peopleNames.filter((name) => name.toLocaleLowerCase().includes(needle)).slice(0, NAME_SUGGESTIONS)
  const changes = changedAcknowledgementFields(initial, values)
  const locationChanged = changes.projectId !== undefined || changes.sectionId !== undefined
  const dirty = Object.keys(changes).length > 0
  const set = (field: keyof typeof initial) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }))

  async function submit() {
    const location = {
      projectId: Number(values.projectId),
      sectionId: values.sectionId === DIRECT ? null : Number(values.sectionId),
    }
    const input: Partial<typeof location & { name: string; tag: string; tagEn: string }> = {}
    if (!credit || locationChanged) Object.assign(input, location)
    for (const field of CREDIT_FIELDS) if (!credit || changes[field] !== undefined) input[field] = values[field]
    const parsed = credit
      ? updateAcknowledgementCreditInput.safeParse({ id: credit.id, ...input })
      : acknowledgementCreditInput.safeParse(input)
    if (!parsed.success) {
      const next = fieldErrors(parsed.error, CREDIT_FIELDS)
      setErrors(next)
      const first = CREDIT_FIELDS.find((field) => next[field])
      if (first) document.getElementById(id(first))?.focus()
      return
    }
    setErrors({})
    try {
      if ("id" in parsed.data) await updateFn({ data: parsed.data })
      else await createFn({ data: parsed.data })
    } catch (error) {
      console.error(error)
      throw new Error(
        acknowledgementsErrorMessage(
          error,
          credit ? "Non è stato possibile salvare la persona." : "Non è stato possibile aggiungere la persona."
        )
      )
    }
    await onSaved()
    onOpenChange(false)
  }

  const where =
    list.sectionId === null
      ? `direttamente in ${project?.name ?? "progetto"}`
      : `alla sezione ${project?.sections.find((section) => section.id === list.sectionId)?.name ?? ""}`

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      finalFocus={finalFocus}
      locale="it"
      title={credit ? "Modifica persona" : "Aggiungi persona"}
      description={credit ? undefined : `Viene aggiunta in fondo, ${where}.`}
      noun="la persona"
      dirty={dirty}
      submitLabel={credit ? "Salva modifiche" : "Aggiungi"}
      canSubmit={credit === null || dirty}
      onSubmit={submit}
    >
      {canSuggestPeople ? (
        <FormField
          label="Nome"
          htmlFor={id("name")}
          error={errors.name}
          hint={
            peopleFailed
              ? "Non è stato possibile caricare i nomi da People: scrivilo per intero."
              : "Mentre scrivi, suggerisce i nomi di People: sceglierne uno compila solo il campo, senza collegarlo al record."
          }
          counter={{ length: values.name.length, max: ACKNOWLEDGEMENT_PERSON_MAX_LENGTH }}
        >
          {/* No autoHighlight: Enter keeps the name as typed (and submits) unless a suggestion was highlighted. */}
          <Autocomplete items={suggestions} mode="none" value={values.name} onValueChange={set("name")}>
            <ComboboxPrimitive.Input
              render={<Input className={cn("h-9 px-3", fieldControl)} />}
              id={id("name")}
              maxLength={ACKNOWLEDGEMENT_PERSON_MAX_LENGTH}
              placeholder="Nome e cognome"
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={fieldHintId(id("name"))}
            />
            {/* Hidden while nothing matches: a name typed by hand needs no empty list under it. */}
            <ComboboxContent className="data-empty:hidden">
              <ComboboxList>
                {(name: string) => (
                  <ComboboxItem key={name} value={name}>
                    <Sensitive>{name}</Sensitive>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Autocomplete>
        </FormField>
      ) : (
        <TextField
          id={id("name")}
          label="Nome"
          value={values.name}
          max={ACKNOWLEDGEMENT_PERSON_MAX_LENGTH}
          error={errors.name}
          placeholder="Nome e cognome"
          onChange={set("name")}
        />
      )}
      <TextField
        id={id("tag")}
        label="Tag (facoltativo)"
        value={values.tag}
        max={ACKNOWLEDGEMENT_TAG_MAX_LENGTH}
        error={errors.tag}
        hint="Mostrato in maiuscolo sotto il nome, ad esempio Main designer o UI/UX lead."
        placeholder="Ad esempio Main designer"
        onChange={set("tag")}
      />
      <TextField
        id={id("tagEn")}
        label="Tag in inglese (facoltativo)"
        lang="en"
        value={values.tagEn}
        max={ACKNOWLEDGEMENT_TAG_MAX_LENGTH}
        error={errors.tagEn}
        hint={ENGLISH_HINT}
        placeholder={values.tag.trim() || "For example Main designer"}
        onChange={set("tagEn")}
      />
      {credit ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Progetto" htmlFor={id("projectId")}>
            <SelectField
              id={id("projectId")}
              value={values.projectId}
              options={projects.map((item) => ({ value: String(item.id), label: item.name }))}
              onChange={(projectId) =>
                setValues((current) => ({
                  ...current,
                  projectId,
                  sectionId: projectId === initial.projectId ? initial.sectionId : DIRECT,
                }))
              }
            />
          </FormField>
          <FormField label="Sezione" htmlFor={id("sectionId")}>
            <SelectField
              id={id("sectionId")}
              value={values.sectionId}
              options={sectionOptions}
              onChange={set("sectionId")}
            />
          </FormField>
        </div>
      ) : null}
    </FormDialog>
  )
}
