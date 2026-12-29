import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import {
  ArrowDown,
  ArrowUp,
  Check,
  Globe,
  Handshake,
  Landmark,
  Link2,
  Linkedin,
  type LucideIcon,
  Mail,
  MessagesSquare,
  Pencil,
  Phone,
  Plus,
  Rocket,
  Send,
  UserRound,
  Users,
  X,
} from "lucide-react"
import { type ReactNode, useEffect, useRef } from "react"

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
  SectionCard,
  SegmentedControl,
  Sensitive,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import {
  contrastOnWhite,
  type FieldId,
  type Form,
  isPicked,
  LAYOUT_LABELS,
  LAYOUTS,
  type Layout,
  LIMITS,
  type LogoSize,
  LOGO_SIZES,
  type LogoSource,
  MAILBOXES,
  MAX_ROLES,
  POLINETWORK_BLUE,
  PRESET_GROUPS,
  presetBlocked,
  presetById,
  newRoleId,
  presetLabel,
  presetTitle,
  roleText,
  type RoleLine,
  type RolePreset,
  ROLE_PRESETS,
  type Scope,
  SCOPE_DETAILS,
  SCOPES,
  SIGNATURE_COLORS,
  type SignatureErrors,
  type SignatureValues,
  TEAMS,
} from "./signature"

/** Registers each field's input, so a failed copy can focus the first invalid one. */
export type FieldRefs = Map<FieldId, HTMLInputElement | null>

type FieldsProps = {
  values: SignatureValues
  errors: SignatureErrors
  refs: FieldRefs
  onChange: (patch: Partial<SignatureValues>) => void
  /** Shows a field's error once the person leaves it. */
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
  /** Inside the field, before the text: the same icon the signature shows. */
  icon?: LucideIcon
}

function registrar(refs: FieldRefs) {
  return (field: FieldId) => (element: HTMLInputElement | null) => {
    refs.set(field, element)
  }
}

function TextField({
  field,
  options,
  values,
  errors,
  refs,
  onChange,
  onFieldBlur,
}: FieldsProps & { field: TextFieldId; options: TextFieldOptions }) {
  const id = `signature-${field}`
  const Icon = options.icon
  return (
    <FormField label={options.label} htmlFor={id} optional={options.optional} hint={options.hint} error={errors[field]}>
      <div className="relative">
        {Icon && (
          <Icon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--pn-fg-muted)"
          />
        )}
        <Input
          ref={registrar(refs)(field)}
          id={id}
          value={values[field]}
          onChange={(event) => onChange({ [field]: event.target.value })}
          onBlur={() => onFieldBlur(field)}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={fieldHintId(id)}
          className={cn(fieldControl, Icon && "pl-9")}
          placeholder={options.placeholder}
          type={options.type}
          inputMode={options.inputMode}
          autoComplete={options.autoComplete ?? "off"}
          maxLength={options.maxLength}
        />
      </div>
    </FormField>
  )
}

const SCOPE_ICONS = {
  polinetwork: <Users aria-hidden />,
  project: <Rocket aria-hidden />,
  personal: <UserRound aria-hidden />,
} satisfies Record<Scope, ReactNode>

const GROUP_ICONS = new Map<string, LucideIcon>([
  ["direttivo", Landmark],
  ["teams", Users],
  ["groups", MessagesSquare],
  ["association", Handshake],
  ["project", Rocket],
  ["personal", UserRound],
])

/** The form switch, worded with the scope's own titles; a project's titles have one form only. */
const FORM_ITEMS = {
  polinetwork: [
    { value: "m", label: "Segretario, Socio" },
    { value: "f", label: "Segretaria, Socia" },
  ],
  personal: [
    { value: "m", label: "Studente" },
    { value: "f", label: "Studentessa" },
  ],
  project: null,
} satisfies Record<Scope, readonly { value: Form; label: string }[] | null>

/**
 * The template library, beside the path. The scope sets the style (PoliNetwork, a project, personal); each role
 * template adds its line, so they combine: Presidente and Team Lead · IT, Socia and Admin. Picking one again removes it.
 */
export function TemplateLibrary({
  values,
  onScope,
  onForm,
  onToggle,
}: {
  values: SignatureValues
  onScope: (scope: Scope) => void
  onForm: (form: Form) => void
  onToggle: (preset: RolePreset) => void
}) {
  const groups = PRESET_GROUPS.filter((group) => group.scope === values.scope)
  const full = values.roles.length >= MAX_ROLES
  const formItems = FORM_ITEMS[values.scope]
  return (
    <SectionCard
      title="Templates"
      description="Pick who you sign for, then every role you hold: they combine, in order of importance."
      padding="flush"
    >
      <div className="flex flex-col gap-3 border-b border-(--pn-line) p-4">
        <SegmentedControl
          label="Signature for"
          items={SCOPES.map((scope) => ({ value: scope, label: SCOPE_DETAILS[scope].label, icon: SCOPE_ICONS[scope] }))}
          value={values.scope}
          onValueChange={onScope}
          className="w-full"
          itemClassName="flex-auto px-2.5"
        />
        <p className="text-[13px] text-pretty text-(--pn-fg-muted)">{SCOPE_DETAILS[values.scope].description}</p>
        {formItems && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span aria-hidden className="text-[13px] font-medium">
              Titles
            </span>
            <SegmentedControl
              label="Form of the titles"
              items={formItems}
              value={values.form}
              onValueChange={onForm}
              className="h-8 p-0.5"
              itemClassName="h-6 px-2.5 text-xs"
            />
          </div>
        )}
      </div>
      <div className="flex flex-col divide-y divide-(--pn-line)">
        {groups.map((group) => (
          <section key={group.id} aria-labelledby={`preset-group-${group.id}`} className="flex flex-col gap-3 p-4">
            <header className="flex min-w-0 items-start gap-2.5">
              <GroupIcon id={group.id} />
              <div className="min-w-0">
                <h3 id={`preset-group-${group.id}`} className="text-[13px] leading-5 font-semibold">
                  {group.label}
                </h3>
                <p className="text-xs text-pretty text-(--pn-fg-muted)">{group.description}</p>
              </div>
            </header>
            {group.id === "teams" ? (
              <TeamMatrix values={values} onToggle={onToggle} />
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {ROLE_PRESETS.filter((preset) => preset.group === group.id).map((preset) => (
                  <PresetToggle key={preset.id} preset={preset} values={values} onToggle={onToggle} />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-(--pn-line) bg-(--pn-sunken) px-4 py-2.5 text-xs text-(--pn-fg-muted)">
        {groups.some((group) => ROLE_PRESETS.some((preset) => preset.group === group.id && preset.email)) ? (
          <span className="flex items-center gap-1.5">
            <Mail aria-hidden className="size-3.5" />
            Offices and leads add their mailbox
          </span>
        ) : (
          <span>Each adds a line under your name</span>
        )}
        <span aria-live="polite" className={cn("tabular-nums", full && "font-medium text-(--pn-fg)")}>
          {values.roles.length} of {MAX_ROLES} roles
        </span>
      </footer>
    </SectionCard>
  )
}

function GroupIcon({ id }: { id: string }) {
  const Icon = GROUP_ICONS.get(id)
  if (!Icon) return null
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-(--pn-r-3) bg-(--pn-accent-soft) text-(--pn-accent)"
    >
      <Icon className="size-4" />
    </span>
  )
}

/** Teams as a grid: a row per team with its mailbox, Lead or member. */
function TeamMatrix({ values, onToggle }: { values: SignatureValues; onToggle: (preset: RolePreset) => void }) {
  return (
    <ul className="flex flex-col divide-y divide-(--pn-line) rounded-(--pn-r-3) border border-(--pn-line)">
      {TEAMS.map((team) => (
        <li key={team.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-2 pr-2 pl-3">
          <div className="min-w-0">
            <p className="text-[13px] leading-5 font-medium">{team.name}</p>
            <p className="text-[11px] leading-4 break-all text-(--pn-fg-muted)">{team.email}</p>
          </div>
          <div className="flex gap-1.5">
            {(["lead", "member"] as const).map((kind) => {
              const preset = presetById(`${kind}-${team.id}`)
              return preset ? (
                <PresetToggle
                  key={preset.id}
                  preset={preset}
                  values={values}
                  onToggle={onToggle}
                  ariaLabel={presetTitle(preset, values.form)}
                  compact
                />
              ) : null
            })}
          </div>
        </li>
      ))}
    </ul>
  )
}

function PresetToggle({
  preset,
  values,
  onToggle,
  ariaLabel,
  compact = false,
}: {
  preset: RolePreset
  values: SignatureValues
  onToggle: (preset: RolePreset) => void
  ariaLabel?: string
  /** Smaller, for the teams' grid. */
  compact?: boolean
}) {
  const picked = isPicked(values, preset.id)
  const blocked = presetBlocked(values, preset.id)
  const Icon = picked ? Check : Plus
  return (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={ariaLabel}
      aria-disabled={blocked || undefined}
      title={blocked ? `Up to ${MAX_ROLES} roles: remove one to add this.` : undefined}
      onClick={() => onToggle(preset)}
      className={cn(
        "tap-target inline-flex items-center rounded-(--pn-r-full) border font-medium whitespace-nowrap transition-[background-color,border-color,color,opacity] duration-120 outline-none focus-visible:ring-2 focus-visible:ring-(--pn-focus)",
        picked
          ? "border-transparent bg-(--pn-accent-solid) text-(--pn-accent-solid-fg) hover:bg-(--pn-accent-solid-hover)"
          : "border-(--pn-line-strong) bg-(--pn-surface) text-(--pn-fg) hover:bg-(--pn-hover)",
        compact ? "h-7 gap-1 px-2.5 text-xs" : "h-8 gap-1.5 px-3 text-[13px]",
        compact && !picked && "px-3",
        blocked && "opacity-45"
      )}
    >
      {/* In the teams' grid only the check shows: the room goes to the team's mailbox. */}
      {(!compact || picked) && <Icon aria-hidden className={cn("shrink-0", compact ? "size-3" : "size-3.5")} />}
      {presetLabel(preset, values.form)}
    </button>
  )
}

const ORGANIZATION_LABELS = {
  polinetwork: { label: "Organization", placeholder: "PoliNetwork APS" },
  project: { label: "Project name", placeholder: "Poli Orari" },
  personal: { label: "Organization", placeholder: "Politecnico di Milano" },
} satisfies Record<Scope, { label: string; placeholder: string }>

/** You and your roles: name, pronouns, organization, then the lines the templates filled in. */
export function InfoFields(
  props: FieldsProps & {
    /** The role line open for editing; the others show as they read. */
    openRole: string | null
    onOpenRole: (id: string | null) => void
  }
) {
  const { values, errors, refs, onChange, onFieldBlur } = props
  const organization = ORGANIZATION_LABELS[values.scope]
  return (
    <div className="grid gap-4 @min-[560px]:grid-cols-2">
      <TextField
        {...props}
        field="name"
        options={{
          label: "Name",
          hint: "Always shown, first and largest.",
          placeholder: "Maria Rossi",
          autoComplete: "name",
          maxLength: LIMITS.name,
        }}
      />
      <TextField
        {...props}
        field="pronouns"
        options={{
          label: "Pronouns",
          optional: true,
          hint: "Shown after your name, like “lei/sua” or “they/them”.",
          placeholder: "lei/sua",
          maxLength: LIMITS.pronouns,
        }}
      />
      <div className="@min-[560px]:col-span-2">
        <TextField
          {...props}
          field="organization"
          options={{
            label: organization.label,
            optional: true,
            hint: values.scope === "project" ? "Its initials make the mark until you add a logo." : undefined,
            placeholder: organization.placeholder,
            autoComplete: "organization",
            maxLength: LIMITS.organization,
          }}
        />
      </div>
      <div className="@min-[560px]:col-span-2">
        <RolesEditor
          values={values}
          errors={errors}
          register={registrar(refs)}
          onChange={onChange}
          onBlur={onFieldBlur}
          open={props.openRole}
          onOpen={props.onOpenRole}
        />
      </div>
    </div>
  )
}

const WEBSITE_LABELS = {
  polinetwork: "Organization website",
  project: "Project website",
  personal: "Organization website",
} satisfies Record<Scope, string>

/** Contacts: each one left empty is left out. */
export function ContactFields(props: FieldsProps) {
  return (
    <div className="grid gap-4 @min-[560px]:grid-cols-2">
      <TextField
        {...props}
        field="email"
        options={{
          label: "Email",
          icon: Mail,
          optional: true,
          placeholder: "maria.rossi@polinetwork.org",
          type: "email",
          inputMode: "email",
          autoComplete: "email",
        }}
      />
      <TextField
        {...props}
        field="phone"
        options={{
          label: "Phone",
          icon: Phone,
          optional: true,
          hint: "With the country code, for readers abroad.",
          placeholder: "+39 333 123 4567",
          type: "tel",
          inputMode: "tel",
          autoComplete: "tel",
          maxLength: LIMITS.phone,
        }}
      />
      <TextField
        {...props}
        field="linkedin"
        options={{
          label: "LinkedIn",
          icon: Linkedin,
          optional: true,
          hint: "Your profile link or handle.",
          placeholder: "linkedin.com/in/…",
          inputMode: "url",
        }}
      />
      <TextField
        {...props}
        field="telegram"
        options={{
          label: "Telegram",
          icon: Send,
          optional: true,
          hint: "Your username: people can write to you on t.me.",
          placeholder: "@mariarossi",
        }}
      />
      <TextField
        {...props}
        field="personalLink"
        options={{
          label: "Personal link",
          icon: Link2,
          optional: true,
          hint: "A website, portfolio or GitHub profile.",
          placeholder: "mariarossi.dev",
          inputMode: "url",
          maxLength: LIMITS.url,
        }}
      />
      <TextField
        {...props}
        field="website"
        options={{
          label: WEBSITE_LABELS[props.values.scope],
          icon: Globe,
          optional: true,
          placeholder: props.values.scope === "project" ? "orari.example.org" : "polinetwork.org",
          inputMode: "url",
          maxLength: LIMITS.url,
        }}
      />
    </div>
  )
}

const LOGO_ITEMS = [
  { value: "polinetwork", label: "PoliNetwork" },
  { value: "monogram", label: "Initials" },
  { value: "custom", label: "Your own" },
  { value: "none", label: "None" },
] as const satisfies readonly { value: LogoSource; label: string }[]

const CONTACT_ITEMS = [
  { value: "icons", label: "With icons" },
  { value: "text", label: "Text only" },
] as const
type ContactStyle = (typeof CONTACT_ITEMS)[number]["value"]

/** Look: the layout (each drawn with this signature), the logo and the color. */
export function StyleFields(
  props: FieldsProps & {
    logoStatus: "idle" | "loading" | "ok" | "error"
    /** This signature in each layout, for the layout's thumbnail. */
    previews: Record<Layout, string>
  }
) {
  const { values, errors, refs, onChange, onFieldBlur, logoStatus, previews } = props
  return (
    <div className="flex flex-col gap-5">
      <LayoutPicker value={values.layout} previews={previews} onChange={(layout) => onChange({ layout })} />
      <div className="grid gap-5 @min-[560px]:grid-cols-2">
        <LabelledControl label="Logo">
          <div className="max-w-full overflow-x-auto">
            <SegmentedControl
              label="Logo"
              items={LOGO_ITEMS}
              value={values.logo}
              onValueChange={(logo: LogoSource) => onChange({ logo })}
            />
          </div>
        </LabelledControl>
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
        {values.logo === "custom" && (
          <div className="@min-[560px]:col-span-2">
            <TextField
              {...props}
              field="logoUrl"
              options={{
                label: "Logo address",
                hint: logoHint(logoStatus),
                placeholder: "https://example.org/logo.png",
                inputMode: "url",
                maxLength: LIMITS.url,
              }}
            />
          </div>
        )}
        <LabelledControl label="Contacts">
          <SegmentedControl
            label="Contacts"
            items={CONTACT_ITEMS}
            value={values.icons ? "icons" : "text"}
            onValueChange={(style: ContactStyle) => onChange({ icons: style === "icons" })}
          />
        </LabelledControl>
        <div>
          <ColorField
            value={values.color}
            error={errors.color}
            register={registrar(refs)("color")}
            onChange={(color) => onChange({ color })}
            onBlur={() => onFieldBlur("color")}
          />
        </div>
      </div>
    </div>
  )
}

const LAYOUT_DESCRIPTIONS = {
  side: "Logo beside the text.",
  stacked: "Logo above the text.",
  compact: "The fewest lines, for replies.",
} satisfies Record<Layout, string>

/**
 * The layouts as cards, each showing this very signature, scaled down. A radio group: Tab reaches the chosen card and
 * the arrow keys move the choice.
 */
function LayoutPicker({
  value,
  previews,
  onChange,
}: {
  value: Layout
  previews: Record<Layout, string>
  onChange: (layout: Layout) => void
}) {
  return (
    <RadioGroup<Layout>
      value={value}
      onValueChange={onChange}
      aria-label="Layout"
      className="grid gap-3 @min-[560px]:grid-cols-3"
    >
      {LAYOUTS.map((layout) => (
        <Radio.Root
          key={layout}
          value={layout}
          className="group flex cursor-pointer flex-col overflow-hidden rounded-(--pn-r-4) border border-(--pn-line) text-left transition-[border-color,box-shadow] duration-120 outline-none hover:border-(--pn-line-strong) focus-visible:ring-2 focus-visible:ring-(--pn-focus) data-checked:border-(--pn-accent) data-checked:shadow-[0_0_0_1px_var(--pn-accent)] data-checked:hover:border-(--pn-accent)"
        >
          {/* The person's own name and contacts: privacy mode blurs them, as it can't reach inside the frame. */}
          <span
            aria-hidden
            data-private=""
            className="relative block h-32 overflow-hidden border-b border-(--pn-line) bg-white"
          >
            <SignatureFrame
              title={`${LAYOUT_LABELS[layout]} layout`}
              html={previews[layout]}
              css="html{overflow:hidden}body{padding:16px 20px;width:max-content;transform-origin:0 0}"
              tabIndex={-1}
              onRender={fitThumbnail}
              className="pointer-events-none absolute inset-0 size-full border-0"
            />
          </span>
          <span className="flex items-start gap-2 px-3 py-2.5">
            <span
              aria-hidden
              className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-(--pn-line-strong) group-data-checked:border-(--pn-accent-solid) group-data-checked:bg-(--pn-accent-solid)"
            >
              <span className="hidden size-1.5 rounded-full bg-(--pn-accent-solid-fg) group-data-checked:block" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] leading-5 font-medium">{LAYOUT_LABELS[layout]}</span>
              <span className="block text-xs text-pretty text-(--pn-fg-muted)">{LAYOUT_DESCRIPTIONS[layout]}</span>
            </span>
          </span>
        </Radio.Root>
      ))}
    </RadioGroup>
  )
}

/**
 * Scales a thumbnail to its card, at most to 0.55, in the middle of its height. A transform rather than `zoom`, which
 * rounds every line's height and would cut the last one.
 */
function fitThumbnail(frame: HTMLIFrameElement) {
  const body = frame.contentDocument?.body
  if (!body || frame.clientWidth === 0) return
  const { offsetWidth: width, offsetHeight: height } = body
  const scale = Math.min(0.55, frame.clientWidth / width, frame.clientHeight / height)
  body.style.transform = `translateY(${Math.max(0, (frame.clientHeight - height * scale) / 2)}px) scale(${scale})`
}

/**
 * A signature in a frame of its own, on the white of a message, so none of the dashboard's styles reach it. The frame
 * loads once and its content is replaced as it changes: loading it again at every keystroke would flash the images.
 */
export function SignatureFrame({
  title,
  html,
  css,
  tabIndex,
  style,
  className,
  onRender,
}: {
  title: string
  html: string
  css: string
  tabIndex?: number
  style?: { height: number }
  className?: string
  /** After each change of the content or of the frame's size, to measure it. */
  onRender: (frame: HTMLIFrameElement) => void
}) {
  const ref = useRef<HTMLIFrameElement>(null)
  const latest = useRef({ html, onRender })
  const filled = useRef<{ body: HTMLElement; html: string } | null>(null)

  const render = () => {
    const frame = ref.current
    const body = frame?.contentDocument?.body
    if (!frame || !body) return
    if (filled.current?.body !== body || filled.current.html !== latest.current.html) {
      // The page's own markup, with everything typed in it escaped, in a frame that runs no scripts.
      body.innerHTML = latest.current.html
      filled.current = { body, html: latest.current.html }
    }
    latest.current.onRender(frame)
  }

  useEffect(() => {
    latest.current = { html, onRender }
    render()
  })

  useEffect(() => {
    const frame = ref.current
    if (!frame) return
    const observer = new ResizeObserver(render)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  return (
    <iframe
      ref={ref}
      title={title}
      tabIndex={tabIndex}
      // Same-origin lets the page fill and measure the frame; with no `allow-scripts`, nothing in it runs.
      sandbox="allow-same-origin allow-popups"
      srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;background:#fff}${css}</style></head><body></body></html>`}
      onLoad={render}
      style={style}
      className={className}
    />
  )
}

const SIZE_LABELS = { small: "Small", medium: "Medium", large: "Large" } satisfies Record<LogoSize, string>

function logoHint(status: "idle" | "loading" | "ok" | "error"): ReactNode {
  if (status === "loading") return "Loading the image…"
  if (status === "error")
    return (
      <span className="text-(--pn-warning-fg)">
        This browser couldn’t verify a PNG or JPG at this address. The host may be slow or block verification. Try
        another public HTTPS address, or choose Initials.
      </span>
    )
  return "A public https:// link to a PNG or JPG, square or wide. Mail clients can’t show uploaded files or SVG."
}

/**
 * The lines under the name, as the templates filled them in: each with its title, its detail (the team or area) and
 * its reference mailbox, in the order they show. A line reads as it will in the signature and opens to be edited, one
 * at a time; one with a field to fix stays open. A role can also be written by hand.
 */
function RolesEditor({
  values,
  errors,
  register,
  onChange,
  onBlur,
  open,
  onOpen,
}: {
  values: SignatureValues
  errors: SignatureErrors
  register: (field: FieldId) => (element: HTMLInputElement | null) => void
  onChange: (patch: Partial<SignatureValues>) => void
  onBlur: (field: FieldId) => void
  open: string | null
  onOpen: (id: string | null) => void
}) {
  const addByHand = () => {
    const line: RoleLine = { id: newRoleId(), title: "", detail: "", email: "", preset: null }
    onChange({ roles: [...values.roles, line] })
    onOpen(line.id)
  }
  const setRole = (index: number, patch: Partial<RoleLine>) =>
    onChange({ roles: values.roles.map((role, at) => (at === index ? { ...role, ...patch } : role)) })
  const move = (index: number, by: -1 | 1) => {
    const roles = [...values.roles]
    const [line] = roles.splice(index, 1)
    if (line) roles.splice(index + by, 0, line)
    onChange({ roles })
  }
  const scoped = ROLE_PRESETS.filter((preset) => preset.scope === values.scope)
  const titles = [...new Set(scoped.map((preset) => presetTitle(preset, values.form)))]
  const details = [...new Set(scoped.flatMap((preset) => (preset.detail ? [preset.detail] : [])))]

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-[13px] leading-5 font-medium">
        Roles <span className="font-normal text-(--pn-fg-muted)">(optional)</span>
      </legend>
      {values.roles.length === 0 && (
        <p className="rounded-(--pn-r-3) border border-dashed border-(--pn-line-strong) px-3 py-3 text-[13px] text-pretty text-(--pn-fg-muted)">
          Pick your roles from Templates, or add one by hand.
        </p>
      )}
      <ol className="flex flex-col gap-2">
        {values.roles.map((role, index) => {
          const titleId = `role-${index}-title` as const
          const detailId = `role-${index}-detail` as const
          const emailId = `role-${index}-email` as const
          const preset = presetById(role.preset)
          const askDetail = preset?.askDetail && role.detail.trim() === "" ? preset.askDetail : null
          const label = roleText(role)
          const expanded = open === role.id || Boolean(errors[titleId] || errors[detailId] || errors[emailId])
          const place = index === 0 && values.headline ? "Above the name" : null
          return (
            <li key={role.id} className="overflow-hidden rounded-(--pn-r-3) border border-(--pn-line)">
              <div className="flex items-center gap-1 py-1.5 pr-1.5 pl-3">
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-[14px] leading-5 font-medium", !label && "text-(--pn-fg-muted)")}>
                    {label || "New role"}
                  </p>
                  {(role.email || place) && (
                    <p className="truncate text-xs text-(--pn-fg-muted)">
                      {place}
                      {place && role.email && ", "}
                      <Sensitive>{role.email}</Sensitive>
                    </p>
                  )}
                </div>
                <span className="flex shrink-0 items-center">
                  <IconButton
                    label={expanded ? "Done" : "Edit role"}
                    ariaLabel={`Edit role ${index + 1}`}
                    icon={expanded ? Check : Pencil}
                    aria-expanded={expanded}
                    onClick={() => onOpen(expanded ? null : role.id)}
                  />
                  {values.roles.length > 1 && (
                    <>
                      <IconButton
                        label="Move up"
                        ariaLabel={`Move role ${index + 1} up`}
                        icon={ArrowUp}
                        focusableWhenDisabled
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      />
                      <IconButton
                        label="Move down"
                        ariaLabel={`Move role ${index + 1} down`}
                        icon={ArrowDown}
                        focusableWhenDisabled
                        disabled={index === values.roles.length - 1}
                        onClick={() => move(index, 1)}
                      />
                    </>
                  )}
                  <IconButton
                    label="Remove role"
                    ariaLabel={`Remove role ${index + 1}`}
                    icon={X}
                    onClick={() => onChange({ roles: values.roles.filter((_, at) => at !== index) })}
                  />
                </span>
              </div>
              {expanded && (
                <div className="grid gap-2 border-t border-(--pn-line) bg-(--pn-sunken) p-3 @min-[480px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                  <SuggestField
                    inputRef={register(titleId)}
                    value={role.title}
                    items={titles}
                    label={`Role ${index + 1}`}
                    placeholder="Role"
                    error={errors[titleId]}
                    errorId={`signature-${titleId}-error`}
                    onChange={(title) => setRole(index, { title })}
                    onBlur={() => onBlur(titleId)}
                  />
                  <SuggestField
                    inputRef={register(detailId)}
                    value={role.detail}
                    items={details}
                    label={`Role ${index + 1} detail, like the team or area`}
                    placeholder="Team or area"
                    error={errors[detailId]}
                    hint={askDetail}
                    errorId={`signature-${detailId}-error`}
                    onChange={(detail) => setRole(index, { detail })}
                    onBlur={() => onBlur(detailId)}
                  />
                  <div className="@min-[480px]:col-span-2">
                    <SuggestField
                      inputRef={register(emailId)}
                      value={role.email}
                      items={MAILBOXES.map((entry) => entry.email)}
                      label={`Role ${index + 1} reference mailbox`}
                      placeholder="Reference mailbox, like it@polinetwork.org"
                      error={errors[emailId]}
                      errorId={`signature-${emailId}-error`}
                      icon={<Mail aria-hidden className="size-3.5 text-(--pn-fg-muted)" />}
                      inputMode="email"
                      onChange={(email) => setRole(index, { email: email.trim() })}
                      onBlur={() => onBlur(emailId)}
                    />
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-start gap-2.5 text-[14px]">
          <Checkbox
            checked={values.headline}
            onCheckedChange={(checked) => onChange({ headline: checked === true })}
            className={checkboxControl}
          />
          <span>
            First role above the name
            <span className="block text-xs text-(--pn-fg-muted)">How an office of the board reads best.</span>
          </span>
        </label>
        {values.roles.length < MAX_ROLES && (
          <Button variant="ghost" size="sm" className={buttonMotion} onClick={addByHand}>
            <Plus aria-hidden data-icon="inline-start" />
            Add a role by hand
          </Button>
        )}
      </div>
    </fieldset>
  )
}

/** Free text with suggestions under it; anything typed by hand is kept as it is. */
function SuggestField({
  inputRef,
  value,
  items,
  label,
  placeholder,
  error,
  hint,
  errorId,
  icon,
  inputMode,
  onChange,
  onBlur,
}: {
  inputRef: (element: HTMLInputElement | null) => void
  value: string
  items: readonly string[]
  label: string
  placeholder: string
  error: string | undefined
  hint?: string | null
  errorId: string
  icon?: ReactNode
  inputMode?: "email" | "text"
  onChange: (value: string) => void
  onBlur: () => void
}) {
  return (
    // No autoHighlight: Enter keeps what was typed instead of taking the first suggestion.
    <Autocomplete items={items} value={value} onValueChange={onChange} openOnInputClick>
      <div className="relative">
        {icon && <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2">{icon}</span>}
        <ComboboxPrimitive.Input
          ref={inputRef}
          render={<Input className={cn(fieldControl, "h-9 bg-(--pn-surface)", icon && "pl-8")} />}
          aria-label={label}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || hint ? errorId : undefined}
          placeholder={placeholder}
          inputMode={inputMode}
          maxLength={inputMode === "email" ? LIMITS.email : LIMITS.role}
          spellCheck={inputMode === "email" ? false : undefined}
          onBlur={onBlur}
        />
      </div>
      {/* Hidden while nothing matches: a role typed by hand needs no empty list under it. */}
      <ComboboxContent className="w-64 data-empty:hidden">
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
      {error ? (
        <p id={errorId} className="mt-1 text-xs text-(--pn-danger-fg)">
          {error}
        </p>
      ) : (
        hint && (
          <p id={errorId} className="mt-1 text-xs text-(--pn-warning-fg)">
            {hint}
          </p>
        )
      )}
    </Autocomplete>
  )
}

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
          "Your main role and the initials. The name takes a darker shade."
        )
      }
      error={error}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Suggested colors" className="flex flex-wrap gap-1">
          {SIGNATURE_COLORS.map((color) => {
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
