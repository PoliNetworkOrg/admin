import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { ChevronDown, X } from "lucide-react"
import { useId, useState } from "react"

import {
  activeControl,
  buttonMotion,
  Chip,
  checkboxControl,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ConfirmDialog,
  fieldControl,
  fieldHintId,
  toolbarControl,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { courseDetail, courseGroups, courseMatches, courseName, MAX_COURSES, statesCourses } from "./portal-courses"
import type { CatalogueCourse, CourseCatalogue, Profile } from "./portal.contract"

const muted = "text-sm text-(--pn-fg-muted)"

/**
 * The profile's "Corsi e sedi": the courses it refers to, or that it is cross-programme, and its campuses. A course no
 * longer offered that the profile already lists stays, marked, and can be removed but not added again. Without the
 * catalogue the fields are not offered, and the profile keeps what it lists.
 */
export function CourseFields({
  value,
  onChange,
  catalogue,
}: {
  value: Profile
  onChange: (value: Profile) => void
  catalogue: CourseCatalogue | null
}) {
  const id = useId()
  const [query, setQuery] = useState("")
  const [confirmingCross, setConfirmingCross] = useState(false)
  if (!catalogue)
    return (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Corsi e sedi</legend>
        <p className={muted}>
          Impossibile caricare l’elenco dei corsi del Politecnico. I corsi e le sedi già indicati restano invariati:
          riapri la scheda più tardi per modificarli.
        </p>
      </fieldset>
    )
  const byCode = new Map(catalogue.courses.map((c) => [c.code, c]))
  const full = value.courses.length >= MAX_COURSES
  const offered = catalogue.courses.filter((c) => c.active && !value.courses.includes(c.code))
  // A campus the published profile already names stays listed, even if no course still offered has it.
  const campuses = [...catalogue.campuses, ...value.campuses.filter((c) => !catalogue.campuses.includes(c))]
  const setCross = (crossProgramme: boolean) =>
    onChange({ ...value, crossProgramme, courses: crossProgramme ? [] : value.courses })
  return (
    <fieldset className="space-y-4">
      <div className="space-y-1">
        <legend className="text-sm font-medium">Corsi e sedi</legend>
        <p className="text-xs text-(--pn-fg-muted)">Facoltativo.</p>
      </div>
      <label className="flex cursor-pointer items-start gap-3">
        <Checkbox
          checked={value.crossProgramme}
          onCheckedChange={(checked) => {
            if (checked && value.courses.length) setConfirmingCross(true)
            else setCross(checked)
          }}
          className={checkboxControl}
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-[13px] leading-5 font-medium text-(--pn-fg)">Trasversale a tutti i corsi</span>
          <span className="text-xs text-(--pn-fg-muted)">L’associazione si rivolge a studenti di ogni corso.</span>
        </span>
      </label>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-courses`} className="text-[13px] leading-5 font-medium text-(--pn-fg)">
          Corsi di studio
        </label>
        {value.courses.length > 0 && (
          <ul aria-label="Corsi selezionati" className="flex flex-wrap gap-1.5">
            {value.courses.map((code) => {
              const course = byCode.get(code)
              const name = courseName(catalogue, code)
              return (
                <li key={code} className="max-w-full min-w-0">
                  <Chip className="h-7 max-w-full gap-0.5 pr-0.5 text-[13px]">
                    <span className="truncate">{name}</span>
                    {course && !course.active && (
                      <span className="shrink-0 text-(--pn-fg-muted)">· Non più attivo</span>
                    )}
                    <button
                      type="button"
                      aria-label={`Rimuovi ${name}`}
                      onClick={() => onChange({ ...value, courses: value.courses.filter((c) => c !== code) })}
                      className="grid size-6 shrink-0 place-items-center rounded-full text-(--pn-fg-muted) hover:bg-(--pn-hover) hover:text-(--pn-fg)"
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
          items={courseGroups(offered)}
          value={null}
          inputValue={query}
          onInputValueChange={(next, { reason }) => {
            // Choosing a course adds it and empties the search, ready for the next one.
            if (reason !== "item-press") setQuery(next)
          }}
          onValueChange={(course: CatalogueCourse | null) => {
            if (!course || full) return
            onChange({ ...value, crossProgramme: false, courses: [...value.courses, course.code] })
            setQuery("")
          }}
          itemToStringLabel={(item: CatalogueCourse) => item.name}
          itemToStringValue={(item: CatalogueCourse) => String(item.code)}
          isItemEqualToValue={(item: CatalogueCourse, current: CatalogueCourse) => item.code === current.code}
          filter={(item: CatalogueCourse, search: string) => courseMatches(item, search)}
          disabled={value.crossProgramme || full}
          openOnInputClick
        >
          <ComboboxPrimitive.Input
            render={<Input className={cn(fieldControl, "h-9")} />}
            id={`${id}-courses`}
            disabled={value.crossProgramme || full}
            placeholder={
              value.crossProgramme
                ? "Trasversale a tutti i corsi"
                : full
                  ? `Al massimo ${MAX_COURSES} corsi`
                  : "Cerca per nome o codice…"
            }
            autoComplete="off"
            aria-describedby={fieldHintId(`${id}-courses`)}
          />
          <ComboboxContent>
            <ComboboxEmpty>Nessun corso corrisponde</ComboboxEmpty>
            <ComboboxList>
              {(group: { value: string; items: CatalogueCourse[] }) => (
                <ComboboxPrimitive.Group key={group.value} items={group.items}>
                  <ComboboxPrimitive.GroupLabel className="px-2 pt-2 pb-1 text-xs font-medium text-(--pn-fg-muted)">
                    {group.value}
                  </ComboboxPrimitive.GroupLabel>
                  <ComboboxPrimitive.Collection>
                    {(item: CatalogueCourse) => (
                      <ComboboxItem key={item.code} value={item} className="py-1.5">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate">{item.name}</span>
                          <span className="text-xs text-(--pn-fg-muted)">{courseDetail(item)}</span>
                        </span>
                      </ComboboxItem>
                    )}
                  </ComboboxPrimitive.Collection>
                </ComboboxPrimitive.Group>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        <p id={fieldHintId(`${id}-courses`)} className="text-xs text-(--pn-fg-muted)">
          I corsi a cui si rivolge l’associazione, fino a {MAX_COURSES}.
        </p>
      </div>
      {campuses.length > 0 && (
        <div role="group" aria-labelledby={`${id}-campuses`} className="flex flex-col gap-2">
          <p id={`${id}-campuses`} className="text-[13px] leading-5 font-medium text-(--pn-fg)">
            Sedi
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {campuses.map((campus) => (
              <label key={campus} className="flex cursor-pointer items-center gap-3 text-sm">
                <Checkbox
                  checked={value.campuses.includes(campus)}
                  onCheckedChange={(checked) =>
                    onChange({
                      ...value,
                      campuses: checked ? [...value.campuses, campus] : value.campuses.filter((c) => c !== campus),
                    })
                  }
                  className={cn(checkboxControl, "mt-0")}
                />
                {campus}
              </label>
            ))}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmingCross}
        onOpenChange={setConfirmingCross}
        title="Rendere l’associazione trasversale?"
        description="I corsi selezionati verranno rimossi."
        confirmLabel="Rimuovi i corsi"
        cancelLabel="Annulla"
        onConfirm={async () => setCross(true)}
      />
    </fieldset>
  )
}

/** The profile's courses (or "Trasversale") and campuses, as the website shows them. */
export function ProfileCourses({ profile, catalogue }: { profile: Profile; catalogue: CourseCatalogue | null }) {
  if (!statesCourses(profile)) return null
  const byCode = new Map(catalogue?.courses.map((c) => [c.code, c]))
  return (
    <section aria-label="Corsi e sedi" className="space-y-3 border-t border-(--pn-line) p-4 sm:p-5">
      <h4 className="text-sm font-semibold">Corsi e sedi</h4>
      <dl className="grid gap-3 text-sm sm:grid-cols-[max-content_minmax(0,1fr)] sm:gap-x-6">
        {(profile.crossProgramme || profile.courses.length > 0) && (
          <>
            <dt className="text-(--pn-fg-muted)">Corsi</dt>
            <dd>
              {profile.crossProgramme ? (
                "Trasversale a tutti i corsi"
              ) : (
                <ul className="space-y-1">
                  {profile.courses.map((code) => {
                    const course = byCode.get(code)
                    return (
                      <li key={code} className="wrap-anywhere">
                        {courseName(catalogue, code)}
                        {course && !course.active && <span className="text-(--pn-fg-muted)"> · Non più attivo</span>}
                      </li>
                    )
                  })}
                </ul>
              )}
            </dd>
          </>
        )}
        {profile.campuses.length > 0 && (
          <>
            <dt className="text-(--pn-fg-muted)">Sedi</dt>
            <dd>{profile.campuses.join(", ")}</dd>
          </>
        )}
      </dl>
    </section>
  )
}

/**
 * The toolbar's "Corso" filter: a button like the other filters, whose list is searched by name or code, grouped as in
 * the profile editor. "Tutti i corsi" clears it.
 */
export function CourseFilter({
  courses,
  value,
  onChange,
}: {
  courses: readonly CatalogueCourse[]
  value: number | null
  onChange: (value: number | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const selected = courses.find((c) => c.code === value) ?? null
  return (
    <Combobox
      items={courseGroups(courses)}
      value={selected}
      onValueChange={(course: CatalogueCourse | null) => onChange(course?.code ?? null)}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
      inputValue={query}
      onInputValueChange={setQuery}
      itemToStringLabel={(item: CatalogueCourse) => item.name}
      itemToStringValue={(item: CatalogueCourse) => String(item.code)}
      isItemEqualToValue={(item: CatalogueCourse, current: CatalogueCourse) => item.code === current.code}
      filter={(item: CatalogueCourse, search: string) => courseMatches(item, search)}
      autoHighlight
    >
      <ComboboxPrimitive.Trigger
        render={
          <Button
            variant="outline"
            className={cn(buttonMotion, toolbarControl, "max-w-72 gap-1.5 px-3", selected && activeControl)}
          />
        }
      >
        <span>Corso</span>
        {selected && (
          <span title={`${selected.name} (${selected.code})`} className="truncate text-(--pn-accent)">
            {selected.name}
          </span>
        )}
        <ChevronDown aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-(--pn-fg-muted)" />
      </ComboboxPrimitive.Trigger>
      <ComboboxContent className="w-80">
        <div className="border-b border-(--pn-line) p-1">
          <ComboboxPrimitive.Input
            render={<Input className={cn(fieldControl, "h-9")} />}
            aria-label="Cerca un corso"
            placeholder="Cerca per nome o codice…"
            autoComplete="off"
          />
          {selected && (
            <button
              type="button"
              onClick={() => {
                onChange(null)
                setOpen(false)
              }}
              className="mt-1 flex min-h-9 w-full items-center rounded-(--pn-r-2) px-2 text-left text-[13px] text-(--pn-fg) hover:bg-(--pn-hover)"
            >
              Tutti i corsi
            </button>
          )}
        </div>
        <ComboboxEmpty>Nessun corso corrisponde</ComboboxEmpty>
        <ComboboxList>
          {(group: { value: string; items: CatalogueCourse[] }) => (
            <ComboboxPrimitive.Group key={group.value} items={group.items}>
              <ComboboxPrimitive.GroupLabel className="px-2 pt-2 pb-1 text-xs font-medium text-(--pn-fg-muted)">
                {group.value}
              </ComboboxPrimitive.GroupLabel>
              <ComboboxPrimitive.Collection>
                {(item: CatalogueCourse) => (
                  <ComboboxItem key={item.code} value={item} className="py-1.5">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{item.name}</span>
                      <span className="text-xs text-(--pn-fg-muted)">
                        {courseDetail(item)}
                        {!item.active && " · Non più attivo"}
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
