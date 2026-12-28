import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { ChevronDown, X } from "lucide-react"
import { createContext, useContext, useId, useState } from "react"

import {
  activeControl,
  buttonMotion,
  checkboxControl,
  Chip,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ConfirmDialog,
  FormField,
  fieldControl,
  fieldHintId,
  InlineAlert,
  toolbarControl,
  useFocusAfterRemoval,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import {
  campusOptions,
  COURSES_HINT,
  courseDetail,
  type CourseFilter,
  type FilterCourse,
  courseGroups,
  courseLabel,
  courseMatches,
  type CourseGroup,
  courseName,
  coursesDiscountHint,
  LEVEL_LABEL,
  withKeptCourses,
} from "./portal-courses"
import { useCreditRules } from "./portal-credits-context"
import {
  type CatalogueCourse,
  type CourseCatalogue,
  MAX_PROFILE_CAMPUSES,
  MAX_PROFILE_COURSES,
  type Profile,
} from "./portal.contract"

/**
 * Politecnico's courses and campuses (`getPortalCourses`), for the pages under Associazioni: null when they could not be
 * read, so that a profile still opens with its course codes and the editor leaves its courses as they are.
 */
const CourseCatalogueContext = createContext<CourseCatalogue | null>(null)
export const CourseCatalogueProvider = CourseCatalogueContext.Provider
export const useCourseCatalogue = () => useContext(CourseCatalogueContext)

const NO_LONGER_OFFERED = "Non più attivo"
/** The filter option for the cross-programme associations alone. */
export const CROSS_FILTER_LABEL = "Trasversali a tutti i corsi"
const filterChoice =
  "flex min-h-9 w-full items-center rounded-(--pn-r-2) px-2 text-left text-[13px] text-(--pn-fg) hover:bg-(--pn-hover)"

/**
 * Searchable multi-select of Politecnico's courses, grouped by school then level, with the chosen ones as removable
 * chips. Search matches the name and the code. A course no longer offered that `value` already lists shows as "Non
 * più attivo": it can be removed, but the list never offers it. Promotions and credits reuse it for their targets.
 */
export function CoursePicker({
  id,
  catalogue,
  value,
  onChange,
  max = MAX_PROFILE_COURSES,
  disabled = false,
  label = "Corsi scelti",
}: {
  id: string
  catalogue: CourseCatalogue
  value: readonly number[]
  onChange: (codes: number[]) => void
  max?: number
  disabled?: boolean
  /** Names the chips' list for screen readers. */
  label?: string
}) {
  const [search, setSearch] = useState("")
  const groups = courseGroups(catalogue.courses)
  const byCode = new Map(catalogue.courses.map((course) => [course.code, course]))
  const selected = groups.flatMap((group) => group.items).filter((course) => value.includes(course.code))
  const full = value.length >= max
  const chipFocus = useFocusAfterRemoval<HTMLDivElement>("li")
  return (
    <div ref={chipFocus.surfaceRef} className="flex flex-col gap-2">
      {value.length > 0 && (
        <ul aria-label={label} className="flex flex-wrap gap-1.5">
          {value.map((code) => {
            const course = byCode.get(code)
            const name = courseName(catalogue, code)
            const inactive = !course?.active
            return (
              <li key={code} className="max-w-full min-w-0">
                <Chip className="h-auto min-h-7 max-w-full gap-1 py-0.5 pr-0.5 text-[13px] whitespace-normal">
                  <span className="min-w-0 wrap-anywhere">
                    {name}
                    {course && <span className="text-(--pn-fg-muted)"> · {LEVEL_LABEL[course.level]}</span>}
                    {inactive && <span className="text-(--pn-warning-fg)"> · {NO_LONGER_OFFERED}</span>}
                  </span>
                  <button
                    type="button"
                    aria-label={`Rimuovi ${name}`}
                    disabled={disabled}
                    onClick={(event) => {
                      // The last chip takes the list with it: the search field is what remains.
                      if (value.length === 1) document.getElementById(id)?.focus()
                      else chipFocus.capture(event.currentTarget, { restore: true })
                      onChange(value.filter((other) => other !== code))
                    }}
                    className="grid size-6 shrink-0 place-items-center rounded-full text-(--pn-fg-muted) hover:bg-(--pn-hover) hover:text-(--pn-fg) disabled:pointer-events-none disabled:opacity-50"
                  >
                    <X aria-hidden className="size-3.5" />
                  </button>
                </Chip>
              </li>
            )
          })}
        </ul>
      )}
      <Combobox
        multiple
        items={groups}
        value={selected}
        inputValue={search}
        onInputValueChange={setSearch}
        onValueChange={(courses: CatalogueCourse[], details) => {
          // Base UI clears the selection on Escape with the list closed: here Escape belongs to the dialog.
          if (details.reason === "escape-key") {
            details.cancel()
            details.allowPropagation()
            return
          }
          const chosen = courses.map((course) => course.code)
          const next = withKeptCourses(value, chosen, catalogue)
          // Removing is always allowed; adding stops at the limit.
          if (next.length <= max || next.length < value.length) onChange(next)
          setSearch("")
        }}
        itemToStringLabel={(course: CatalogueCourse) => course.name}
        itemToStringValue={(course: CatalogueCourse) => String(course.code)}
        isItemEqualToValue={(course: CatalogueCourse, other: CatalogueCourse) => course.code === other.code}
        filter={(course: CatalogueCourse, query: string) => courseMatches(course, query)}
        autoHighlight
        // Not when full: disabling the field under an open list would drop the focus. Its options are disabled instead.
        disabled={disabled}
      >
        <ComboboxInput
          id={id}
          listLabel="corsi"
          triggerLabel="Mostra corsi"
          placeholder={full ? `Al massimo ${max} corsi` : "Cerca per nome o codice…"}
          disabled={disabled}
          aria-describedby={fieldHintId(id)}
          // With nothing highlighted (no search, or no match) Enter would submit the form around the picker.
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault()
          }}
        />
        <ComboboxContent>
          <ComboboxEmpty>Nessun corso corrisponde.</ComboboxEmpty>
          <ComboboxList>
            {(group: CourseGroup) => (
              <ComboboxPrimitive.Group key={group.value} items={group.items} className="pb-1 last:pb-0">
                <ComboboxPrimitive.GroupLabel className="px-2 pt-2 pb-1 text-xs font-medium text-(--pn-fg-muted)">
                  {group.value}
                </ComboboxPrimitive.GroupLabel>
                <ComboboxPrimitive.Collection>
                  {(course: CatalogueCourse) => (
                    <ComboboxItem
                      key={course.code}
                      value={course}
                      disabled={full && !value.includes(course.code)}
                      className="py-1.5"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="wrap-anywhere">{courseLabel(course)}</span>
                        <span className="text-xs text-(--pn-fg-muted)">{courseDetail(course)}</span>
                      </span>
                    </ComboboxItem>
                  )}
                </ComboboxPrimitive.Collection>
              </ComboboxPrimitive.Group>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  )
}

/**
 * The profile's "Corsi e sedi": its courses, or that it is cross-programme, and its campuses. Checking "Trasversale"
 * clears the courses, after a confirmation when some are chosen. Without the catalogue the profile keeps them as they
 * are. `disabled`: the editor is locked; its disabled fieldset does not reach the checkboxes, which are not native.
 */
export function CourseFields({
  value,
  onChange,
  disabled = false,
}: {
  value: Profile
  onChange: (value: Profile) => void
  disabled?: boolean
}) {
  const catalogue = useCourseCatalogue()
  const rules = useCreditRules()
  const discount = rules?.enabled ? coursesDiscountHint(rules.ownCourseMultiplierPercent) : ""
  const id = useId()
  const [confirming, setConfirming] = useState(false)
  const campusFocus = useFocusAfterRemoval<HTMLFieldSetElement>("label")
  const campusesFull = value.campuses.length >= MAX_PROFILE_CAMPUSES
  const setCross = (crossProgramme: boolean) =>
    onChange({ ...value, crossProgramme, courses: crossProgramme ? [] : value.courses })
  return (
    <fieldset className="space-y-4 rounded-lg border border-(--pn-line) p-3">
      <legend className="px-1 text-sm font-medium">Corsi e sedi</legend>
      {/* The course discount (RRI reg. 4 art. 7 c. 6) only while promotion credits are on. */}
      <p className="text-xs text-(--pn-fg-muted)">{discount ? `${COURSES_HINT} ${discount}` : COURSES_HINT}</p>
      {catalogue ? (
        <>
          <label className="flex items-start gap-2.5 text-[14px]">
            <Checkbox
              checked={value.crossProgramme}
              disabled={disabled}
              onCheckedChange={(checked) => {
                if (checked === true && value.courses.length) setConfirming(true)
                else setCross(checked === true)
              }}
              className={checkboxControl}
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">Trasversale a tutti i corsi</span>
              <span className="text-[13px] text-(--pn-fg-muted)">
                L’associazione si rivolge a studenti di qualsiasi corso di studio.
              </span>
            </span>
          </label>
          <FormField
            htmlFor={`${id}-courses`}
            label="Corsi di studio"
            hint={
              value.crossProgramme
                ? "Un’associazione trasversale non indica corsi."
                : `Al massimo ${MAX_PROFILE_COURSES}, dal catalogo del Politecnico.`
            }
          >
            <CoursePicker
              id={`${id}-courses`}
              catalogue={catalogue}
              value={value.courses}
              onChange={(courses) => onChange({ ...value, courses })}
              disabled={disabled || value.crossProgramme}
            />
          </FormField>
        </>
      ) : (
        <InlineAlert tone="warning">
          Impossibile caricare i corsi del Politecnico: corsi e sedi restano come sono. Ricarica la pagina per
          modificarli.
        </InlineAlert>
      )}
      {catalogue && (
        <fieldset ref={campusFocus.surfaceRef} tabIndex={-1} className="space-y-2 outline-none">
          <legend className="mb-2 text-[13px] font-medium">Sedi</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {campusOptions(catalogue, value.campuses).map(({ name, offered }) => (
              <label key={name} className="flex items-start gap-2.5 text-[14px]">
                <Checkbox
                  checked={value.campuses.includes(name)}
                  // Removing is always allowed, adding stops at the limit.
                  disabled={disabled || (campusesFull && !value.campuses.includes(name))}
                  onCheckedChange={(checked, { event }) => {
                    // A campus no longer offered leaves the list once unchecked.
                    if (!offered && event.target instanceof HTMLElement)
                      campusFocus.capture(event.target, { restore: true })
                    onChange({
                      ...value,
                      campuses:
                        checked === true
                          ? [...value.campuses.filter((other) => other !== name), name]
                          : value.campuses.filter((other) => other !== name),
                    })
                  }}
                  className={checkboxControl}
                />
                <span>
                  {name}
                  {!offered && <span className="text-(--pn-fg-muted)"> · Non più attiva</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Rendere l’associazione trasversale?"
        description="I corsi selezionati verranno rimossi."
        confirmLabel="Rimuovi i corsi"
        cancelLabel="Annulla"
        onConfirm={async () => {
          setCross(true)
        }}
      />
    </fieldset>
  )
}

/**
 * The toolbar's "Corso" filter: a button like the other filters, whose list is searched by name or code and grouped as
 * in the profile editor. `cross` also offers the cross-programme associations alone; "Tutti i corsi" clears it.
 */
export function CourseFilterMenu({
  courses,
  cross,
  value,
  onChange,
}: {
  courses: readonly FilterCourse[]
  cross: boolean
  value: CourseFilter["course"]
  onChange: (value: CourseFilter["course"]) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const selected = courses.find((course) => course.code === value) ?? null
  const label = value === "cross" ? CROSS_FILTER_LABEL : selected && courseLabel(selected)
  function choose(next: CourseFilter["course"]) {
    onChange(next)
    setOpen(false)
  }
  return (
    <Combobox
      items={courseGroups(courses, { inactive: true })}
      value={selected}
      onValueChange={(course: FilterCourse | null) => onChange(course?.code ?? null)}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
      inputValue={query}
      onInputValueChange={setQuery}
      itemToStringLabel={(course: FilterCourse) => course.name}
      itemToStringValue={(course: FilterCourse) => String(course.code)}
      isItemEqualToValue={(course: FilterCourse, other: FilterCourse) => course.code === other.code}
      filter={(course: FilterCourse, search: string) => courseMatches(course, search)}
      autoHighlight
    >
      <ComboboxPrimitive.Trigger
        // Its role takes no name from the text it shows.
        aria-label={label ? `Corso: ${label}` : "Corso"}
        render={
          <Button
            variant="outline"
            className={cn(buttonMotion, toolbarControl, "max-w-72 gap-1.5 px-3", label && activeControl)}
          />
        }
      >
        <span>Corso</span>
        {label && (
          <span title={label} className="truncate text-(--pn-accent)">
            {label}
          </span>
        )}
        <ChevronDown aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-(--pn-fg-muted)" />
      </ComboboxPrimitive.Trigger>
      <ComboboxContent className="w-80">
        <div className="space-y-1 border-b border-(--pn-line) p-1">
          <ComboboxPrimitive.Input
            render={<Input className={cn(fieldControl, "h-9")} />}
            aria-label="Cerca un corso"
            placeholder="Cerca per nome o codice…"
            autoComplete="off"
          />
          {value !== null && (
            <button type="button" onClick={() => choose(null)} className={filterChoice}>
              Tutti i corsi
            </button>
          )}
          {cross && value !== "cross" && (
            <button type="button" onClick={() => choose("cross")} className={filterChoice}>
              {CROSS_FILTER_LABEL}
            </button>
          )}
        </div>
        <ComboboxEmpty>Nessun corso corrisponde.</ComboboxEmpty>
        <ComboboxList>
          {(group: CourseGroup<FilterCourse>) => (
            <ComboboxPrimitive.Group key={group.value} items={group.items} className="pb-1 last:pb-0">
              <ComboboxPrimitive.GroupLabel className="px-2 pt-2 pb-1 text-xs font-medium text-(--pn-fg-muted)">
                {group.value}
              </ComboboxPrimitive.GroupLabel>
              <ComboboxPrimitive.Collection>
                {(course: FilterCourse) => (
                  <ComboboxItem key={course.code} value={course} className="py-1.5">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="wrap-anywhere">{courseLabel(course)}</span>
                      <span className="text-xs text-(--pn-fg-muted)">
                        {courseDetail(course)}
                        {!course.active && ` · ${NO_LONGER_OFFERED}`}
                      </span>
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxPrimitive.Collection>
            </ComboboxPrimitive.Group>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

/** The read view of a profile's courses (names, or "Trasversale a tutti i corsi") and campuses; nothing when it has none. */
export function ProfilePlaces({ profile }: { profile: Pick<Profile, "courses" | "crossProgramme" | "campuses"> }) {
  const catalogue = useCourseCatalogue()
  if (!profile.crossProgramme && !profile.courses.length && !profile.campuses.length) return null
  return (
    <section aria-label="Corsi e sedi" className="min-w-0 space-y-3">
      <h4 className="text-sm font-semibold">Corsi e sedi</h4>
      <dl className="space-y-2 text-sm">
        {(profile.crossProgramme || profile.courses.length > 0) && (
          <div className="space-y-1">
            <dt className="text-xs text-(--pn-fg-muted)">Corsi di studio</dt>
            <dd>
              {profile.crossProgramme ? (
                "Trasversale a tutti i corsi"
              ) : (
                <ul className="space-y-0.5">
                  {profile.courses.map((code) => (
                    <li key={code} className="wrap-anywhere">
                      {courseName(catalogue, code)}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        )}
        {profile.campuses.length > 0 && (
          <div className="space-y-1">
            <dt className="text-xs text-(--pn-fg-muted)">Sedi</dt>
            <dd>{profile.campuses.join(", ")}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}
