import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { Plus, X } from "lucide-react"
import type { ReactNode } from "react"

import {
  Autocomplete,
  buttonMotion,
  checkboxControl,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
  fieldControl,
  fieldHintId,
  FormField,
  IconButton,
  RadioCard,
  RadioCardGroup,
  SectionCard,
  SegmentedControl,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import {
  contrastOnWhite,
  type FieldId,
  LAYOUT_LABELS,
  LAYOUTS,
  type Layout,
  LIMITS,
  type LogoSize,
  LOGO_SIZES,
  type LogoSource,
  MAX_ROLES,
  POLINETWORK_BLUE,
  type RoleLine,
  type SignatureErrors,
  type SignatureValues,
  TEMPLATE_IDS,
  TEMPLATES,
  type TemplateId,
} from "./signature"

/** Registers each field's input, so a failed copy can focus the first invalid one. */
export type FieldRefs = Map<FieldId, HTMLInputElement | null>

type FormProps = {
  values: SignatureValues
  errors: SignatureErrors
  refs: FieldRefs
  logoStatus: "idle" | "loading" | "ok" | "error"
  onChange: (patch: Partial<SignatureValues>) => void
  onTemplate: (template: TemplateId) => void
  /** Clears a field's error once its value is valid again; only fields that have errored are checked. */
  onFieldBlur: (field: FieldId) => void
}

/** The values typed into a plain text field. */
type TextFieldId = Extract<
  FieldId,
  | "name"
  | "pronouns"
  | "organization"
  | "email"
  | "phone"
  | "linkedin"
  | "telegram"
  | "personalLink"
  | "website"
  | "logoUrl"
>

type TextFieldOptions = {
  label: string
  hint?: ReactNode
  optional?: boolean
  placeholder?: string
  type?: string
  inputMode?: "tel" | "url" | "text" | "email"
  autoComplete?: string
  maxLength?: number
}

/**
 * Steps 1 to 4 of the signature's path, in the order a person fills them: the template to start from, who they are,
 * how to reach them, and how it looks. Every value is editable; a template only fills them in.
 */
export function SignatureForm({ values, errors, refs, logoStatus, onChange, onTemplate, onFieldBlur }: FormProps) {
  const register = (field: FieldId) => (element: HTMLInputElement | null) => {
    refs.set(field, element)
  }

  const textField = (field: TextFieldId, options: TextFieldOptions) => {
    const id = `signature-${field}`
    const value = values[field]
    return (
      <FormField
        label={options.label}
        htmlFor={id}
        optional={options.optional}
        hint={options.hint}
        error={errors[field]}
      >
        <Input
          ref={register(field)}
          id={id}
          value={value}
          onChange={(event) => onChange({ [field]: event.target.value })}
          onBlur={() => onFieldBlur(field)}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={fieldHintId(id)}
          className={fieldControl}
          placeholder={options.placeholder}
          type={options.type}
          inputMode={options.inputMode}
          autoComplete={options.autoComplete ?? "off"}
          maxLength={options.maxLength}
        />
      </FormField>
    )
  }

  return (
    <>
      <Step
        number={1}
        title="Template"
        description="A template fills in the roles, the organization, the logo and the style. You can change any of them in the next steps; your name and contacts stay when you switch."
      >
        <RadioCardGroup
          label="Template"
          hideLabel
          value={values.template}
          onValueChange={onTemplate}
          className="grid @min-[560px]:grid-cols-2"
        >
          {TEMPLATE_IDS.map((template) => (
            <RadioCard
              key={template}
              value={template}
              label={TEMPLATES[template].label}
              description={TEMPLATES[template].description}
            />
          ))}
        </RadioCardGroup>
      </Step>

      <Step number={2} title="Your info">
        <div className="grid gap-4 @min-[560px]:grid-cols-2">
          {textField("name", {
            label: "Name",
            placeholder: "Maria Rossi",
            autoComplete: "name",
            maxLength: LIMITS.name,
          })}
          {textField("pronouns", {
            label: "Pronouns",
            optional: true,
            hint: "Shown after your name, like “lei/sua” or “they/them”.",
            placeholder: "lei/sua",
            maxLength: LIMITS.pronouns,
          })}
          <div className="@min-[560px]:col-span-2">
            <RolesEditor values={values} errors={errors} register={register} onChange={onChange} onBlur={onFieldBlur} />
          </div>
          {textField("organization", {
            label: "Organization",
            optional: true,
            placeholder: "PoliNetwork APS",
            autoComplete: "organization",
            maxLength: LIMITS.organization,
          })}
        </div>
      </Step>

      <Step number={3} title="Contacts" description="Leave a field empty to leave it out.">
        <div className="grid gap-4 @min-[560px]:grid-cols-2">
          {textField("email", {
            label: "Email",
            optional: true,
            placeholder: "maria.rossi@polinetwork.org",
            type: "email",
            inputMode: "email",
            autoComplete: "email",
          })}
          {textField("phone", {
            label: "Phone",
            optional: true,
            hint: "With the country code, for readers abroad.",
            placeholder: "+39 333 123 4567",
            type: "tel",
            inputMode: "tel",
            autoComplete: "tel",
            maxLength: LIMITS.phone,
          })}
          {textField("linkedin", {
            label: "LinkedIn",
            optional: true,
            hint: "Your profile link or handle.",
            placeholder: "linkedin.com/in/…",
            inputMode: "url",
          })}
          {textField("telegram", {
            label: "Telegram",
            optional: true,
            hint: "Your username: people can write to you on t.me.",
            placeholder: "@mariorossi",
          })}
          {textField("personalLink", {
            label: "Personal link",
            optional: true,
            hint: "A website, portfolio or GitHub profile.",
            placeholder: "mariarossi.dev",
            inputMode: "url",
            maxLength: LIMITS.url,
          })}
          {textField("website", {
            label: "Organization website",
            optional: true,
            placeholder: "polinetwork.org",
            inputMode: "url",
            maxLength: LIMITS.url,
          })}
        </div>
      </Step>

      <Step number={4} title="Customization">
        <div className="grid gap-5 @min-[560px]:grid-cols-2">
          <LabelledControl label="Layout">
            <SegmentedControl
              label="Layout"
              items={LAYOUTS.map((layout) => ({ value: layout, label: LAYOUT_LABELS[layout] }))}
              value={values.layout}
              onValueChange={(layout: Layout) => onChange({ layout })}
            />
          </LabelledControl>
          <LabelledControl label="Logo">
            <SegmentedControl
              label="Logo"
              items={[
                { value: "polinetwork", label: "PoliNetwork" },
                { value: "custom", label: "Your own" },
                { value: "none", label: "None" },
              ]}
              value={values.logo}
              onValueChange={(logo: LogoSource) => onChange({ logo })}
            />
          </LabelledControl>
          {values.logo === "custom" && (
            <div className="@min-[560px]:col-span-2">
              {textField("logoUrl", {
                label: "Logo address",
                hint: logoHint(logoStatus),
                placeholder: "https://example.org/logo.png",
                inputMode: "url",
                maxLength: LIMITS.url,
              })}
            </div>
          )}
          {values.logo !== "none" && (
            <LabelledControl label="Logo size">
              <SegmentedControl
                label="Logo size"
                items={LOGO_SIZES.map((size) => ({ value: size, label: SIZE_LABELS[size] }))}
                value={values.logoSize}
                onValueChange={(logoSize: LogoSize) => onChange({ logoSize })}
              />
            </LabelledControl>
          )}
          <div className="@min-[560px]:col-span-2">
            <ColorField
              value={values.color}
              error={errors.color}
              register={register("color")}
              onChange={(color) => onChange({ color })}
              onBlur={() => onFieldBlur("color")}
            />
          </div>
        </div>
      </Step>
    </>
  )
}

/**
 * One step of the signature's path, numbered in its title and joined to the step before by a line from that step's
 * number. Steps go in an `<ol>`, which also gives screen readers the count.
 */
export function Step({
  number,
  title,
  description,
  children,
}: {
  number: number
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <li className="relative not-first:before:absolute not-first:before:bottom-full not-first:before:left-[28.5px] not-first:before:h-6 not-first:before:w-px not-first:before:bg-(--pn-line-strong)">
      <SectionCard
        title={
          <span className="flex items-center gap-2.5">
            <span
              aria-hidden
              className="grid size-6 shrink-0 place-items-center rounded-full bg-(--pn-accent-soft) text-xs font-semibold text-(--pn-accent) tabular-nums"
            >
              {number}
            </span>
            {title}
          </span>
        }
        description={description && <span className="block pl-[34px]">{description}</span>}
      >
        <div className="@container">{children}</div>
      </SectionCard>
    </li>
  )
}

const SIZE_LABELS = { small: "Small", medium: "Medium", large: "Large" } satisfies Record<LogoSize, string>

function logoHint(status: FormProps["logoStatus"]): ReactNode {
  if (status === "loading") return "Loading the image…"
  if (status === "error")
    return (
      <span className="text-(--pn-warning-fg)">
        This image didn’t load here, so it won’t load in your readers’ mail either. Check that the address is public.
      </span>
    )
  return "A public https:// link to a PNG or JPG, square or wide. Mail clients can’t show uploaded files or SVG."
}

function RolesEditor({
  values,
  errors,
  register,
  onChange,
  onBlur,
}: {
  values: SignatureValues
  errors: SignatureErrors
  register: (field: FieldId) => (element: HTMLInputElement | null) => void
  onChange: (patch: Partial<SignatureValues>) => void
  onBlur: (field: FieldId) => void
}) {
  const template = TEMPLATES[values.template]
  const setRole = (index: number, patch: Partial<RoleLine>) =>
    onChange({ roles: values.roles.map((role, at) => (at === index ? { ...role, ...patch } : role)) })

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-[13px] leading-5 font-medium">
        Roles <span className="font-normal text-(--pn-fg-muted)">(optional)</span>
      </legend>
      {values.roles.map((role, index) => {
        const titleId = `role-${index}-title` as const
        const detailId = `role-${index}-detail` as const
        const error = errors[titleId] ?? errors[detailId]
        return (
          <div key={index} className="flex flex-col gap-1">
            <div className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-2">
                <SuggestField
                  inputRef={register(titleId)}
                  value={role.title}
                  items={template.titles}
                  label={`Role ${index + 1}`}
                  placeholder="Role"
                  invalid={Boolean(errors[titleId])}
                  onChange={(title) => setRole(index, { title })}
                  onBlur={() => onBlur(titleId)}
                />
                <SuggestField
                  inputRef={register(detailId)}
                  value={role.detail}
                  items={template.details}
                  label={`Role ${index + 1} detail, like the team`}
                  placeholder="Team or area"
                  invalid={Boolean(errors[detailId])}
                  onChange={(detail) => setRole(index, { detail })}
                  onBlur={() => onBlur(detailId)}
                />
              </div>
              {values.roles.length > 1 && (
                <IconButton
                  label="Remove role"
                  ariaLabel={`Remove role ${index + 1}`}
                  icon={X}
                  onClick={() => onChange({ roles: values.roles.filter((_, at) => at !== index) })}
                />
              )}
            </div>
            {error && <p className="text-xs text-(--pn-danger-fg)">{error}</p>}
          </div>
        )
      })}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-start gap-2.5 text-[14px]">
          <Checkbox
            checked={values.headline}
            onCheckedChange={(checked) => onChange({ headline: checked === true })}
            className={checkboxControl}
          />
          <span>First role above the name</span>
        </label>
        {values.roles.length < MAX_ROLES && (
          <Button
            variant="ghost"
            size="sm"
            className={buttonMotion}
            onClick={() => onChange({ roles: [...values.roles, { title: "", detail: "" }] })}
          >
            <Plus aria-hidden data-icon="inline-start" />
            Add a role
          </Button>
        )}
      </div>
    </fieldset>
  )
}

/** Free text with the template's suggestions under it; anything typed by hand is kept as it is. */
function SuggestField({
  inputRef,
  value,
  items,
  label,
  placeholder,
  invalid,
  onChange,
  onBlur,
}: {
  inputRef: (element: HTMLInputElement | null) => void
  value: string
  items: readonly string[]
  label: string
  placeholder: string
  invalid: boolean
  onChange: (value: string) => void
  onBlur: () => void
}) {
  return (
    // No autoHighlight: Enter keeps what was typed instead of taking the first suggestion.
    <Autocomplete items={items} value={value} onValueChange={onChange} openOnInputClick>
      <ComboboxPrimitive.Input
        ref={inputRef}
        render={<Input className={cn(fieldControl, "h-9")} />}
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        maxLength={LIMITS.role}
        onBlur={onBlur}
      />
      {/* Hidden while nothing matches: a role typed by hand needs no empty list under it. */}
      <ComboboxContent className="w-56 data-empty:hidden">
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Autocomplete>
  )
}

/** Colors that read well on a white message; the first is PoliNetwork's. */
const COLORS = [
  { hex: POLINETWORK_BLUE, label: "PoliNetwork blue" },
  { hex: "#0a2953", label: "Navy" },
  { hex: "#334155", label: "Slate" },
  { hex: "#0f766e", label: "Teal" },
  { hex: "#047857", label: "Green" },
  { hex: "#6d28d9", label: "Purple" },
  { hex: "#be123c", label: "Red" },
  { hex: "#c2410c", label: "Orange" },
]

function ColorField({
  value,
  error,
  register,
  onChange,
  onBlur,
}: {
  value: string
  error: string | undefined
  register: (element: HTMLInputElement | null) => void
  onChange: (value: string) => void
  onBlur: () => void
}) {
  const id = "signature-color"
  const valid = /^#[0-9a-f]{6}$/i.test(value)
  const light = valid && contrastOnWhite(value) < 3
  return (
    <FormField
      label="Color"
      htmlFor={id}
      hint={
        light ? (
          <span className="text-(--pn-warning-fg)">
            This color is hard to read on a white message: pick a darker one.
          </span>
        ) : (
          "Roles, links and the side layout's line. The name takes a darker shade."
        )
      }
      error={error}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Suggested colors" className="flex flex-wrap gap-1">
          {COLORS.map((color) => {
            const selected = color.hex.toLowerCase() === value.toLowerCase()
            return (
              <button
                key={color.hex}
                type="button"
                title={color.label}
                aria-label={color.label}
                aria-pressed={selected}
                onClick={() => onChange(color.hex)}
                className="grid size-8 place-items-center rounded-(--pn-r-2) transition-[background-color] duration-120 hover:bg-(--pn-hover) aria-pressed:bg-(--pn-accent-soft)"
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-5 rounded-full",
                    selected && "ring-2 ring-(--pn-accent) ring-offset-2 ring-offset-(--pn-surface)"
                  )}
                  style={{ backgroundColor: color.hex }}
                />
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            aria-label="Pick any color"
            value={valid ? value.toLowerCase() : POLINETWORK_BLUE}
            onChange={(event) => onChange(event.target.value)}
            className="size-8 cursor-pointer rounded-(--pn-r-2) border border-(--pn-line-strong) bg-(--pn-surface) p-0.5"
          />
          <Input
            ref={register}
            id={id}
            value={value}
            onChange={(event) => onChange(event.target.value.trim())}
            onBlur={onBlur}
            aria-invalid={error ? true : undefined}
            aria-describedby={fieldHintId(id)}
            className={cn(fieldControl, "h-8 w-[92px] font-mono")}
            maxLength={7}
            spellCheck={false}
          />
        </div>
      </div>
    </FormField>
  )
}

function LabelledControl({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span aria-hidden className="text-[13px] leading-5 font-medium">
        {label}
      </span>
      {children}
    </div>
  )
}
