import { Copy, Download, FileText, Signature } from "lucide-react"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { z } from "zod"

import {
  buttonMotion,
  checkboxControl,
  EmptyState,
  FormField,
  fieldControl,
  fieldHintId,
  InlineAlert,
  KeyValueList,
  RadioCard,
  RadioCardGroup,
  SectionCard,
  SegmentedControl,
} from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import {
  availableTemplates,
  checkLinkedin,
  checkPhone,
  checkPronouns,
  LANGUAGES,
  type Language,
  LAYOUT_LABELS,
  LAYOUTS,
  type Layout,
  LIMITS,
  type SignatureOptions,
  type SignatureRole,
  type SignatureSource,
  signatureContent,
  signatureDocument,
  signatureHtml,
  signatureRoles,
  signatureText,
  TEMPLATE_IDS,
  TEMPLATES,
  templateDefaults,
  type TemplateId,
} from "./signature"

export type MySignature = SignatureSource & { logoUrl: string }

type Optional = Pick<SignatureOptions, "pronouns" | "phone" | "linkedin">
type OptionalField = keyof Optional

const CHECKS = { pronouns: checkPronouns, phone: checkPhone, linkedin: checkLinkedin } satisfies Record<
  OptionalField,
  (value: string) => string | null
>

const LANGUAGE_LABELS = { it: "Italiano", en: "English" } satisfies Record<Language, string>

/** The choices this browser remembers between visits; the optional contact details are personal, so they're not kept. */
const PREFERENCES_KEY = "pn-email-signature"
type Preferences = Pick<SignatureOptions, "template" | "layout" | "language" | "roleIds">

const preferencesSchema = z
  .object({
    template: z.enum(TEMPLATE_IDS),
    layout: z.enum(LAYOUTS),
    language: z.enum(LANGUAGES),
    roleIds: z.array(z.string()),
  })
  .partial()

function readPreferences(): Partial<Preferences> {
  try {
    const stored = preferencesSchema.safeParse(JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) ?? "{}"))
    return stored.success ? stored.data : {}
  } catch (error) {
    console.error(error)
    return {}
  }
}

function savePreferences(preferences: Preferences) {
  try {
    window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
  } catch (error) {
    console.error(error)
  }
}

/** The most senior template's defaults, in Italian, with no optional details. */
function initialOptions(roles: readonly SignatureRole[], templates: readonly TemplateId[]): SignatureOptions {
  return { ...templateDefaults(templates[0] ?? "socio", roles), language: "it", pronouns: "", phone: "", linkedin: "" }
}

/**
 * Account › Email signature: a PoliNetwork signature for the person's mail client, from a template for each kind of
 * role they hold. Name, email and roles come from their account; they choose the layout, the language, which roles to
 * show and whether to add pronouns, a phone number and LinkedIn.
 */
export function SignaturePage({ data }: { data: MySignature }) {
  const roles = useMemo(() => signatureRoles(data), [data])
  const templates = useMemo(() => availableTemplates(roles), [roles])

  if (templates.length === 0) {
    return (
      <>
        <PageBar description="Your PoliNetwork signature for Gmail, Outlook and Apple Mail." />
        <PageContent>
          <div className="flex flex-col gap-4">
            {data.roles === null && <RolesUnavailable />}
            <EmptyState
              icon={Signature}
              title="No role to sign as yet"
              text="Signatures are for the Direttivo, admins, teams and soci. Once you hold one of these roles, your signature appears here."
            />
          </div>
        </PageContent>
      </>
    )
  }
  return <SignatureEditor data={data} roles={roles} templates={templates} />
}

function RolesUnavailable() {
  return (
    <InlineAlert tone="warning">
      Your PoliNetwork Auth roles couldn't be loaded, so the Direttivo, board offices and Socio aren't offered. Reload
      the page to try again.
    </InlineAlert>
  )
}

function SignatureEditor({
  data,
  roles,
  templates,
}: {
  data: MySignature
  roles: SignatureRole[]
  templates: TemplateId[]
}) {
  const [options, setOptions] = useState(() => initialOptions(roles, templates))
  const [errors, setErrors] = useState<Partial<Record<OptionalField, string>>>({})
  const [restored, setRestored] = useState(false)

  // Remembered choices load after hydration, since the server can't read this browser's storage.
  useEffect(() => {
    const stored = readPreferences()
    setRestored(true)
    if (!stored.template || !templates.includes(stored.template)) return
    const held = new Set(roles.map((role) => role.id))
    const template = stored.template
    setOptions((current) => {
      const next = { ...current, ...templateDefaults(template, roles) }
      if (stored.layout) next.layout = stored.layout
      if (stored.language) next.language = stored.language
      if (stored.roleIds) next.roleIds = stored.roleIds.filter((id) => held.has(id))
      return next
    })
  }, [roles, templates])

  useEffect(() => {
    if (!restored) return
    savePreferences({
      template: options.template,
      layout: options.layout,
      language: options.language,
      roleIds: options.roleIds,
    })
  }, [restored, options.template, options.layout, options.language, options.roleIds])

  const content = useMemo(() => signatureContent(data, roles, options), [data, roles, options])
  const assets = useMemo(() => ({ logoUrl: data.logoUrl }), [data.logoUrl])
  const html = useMemo(() => signatureHtml(content, options.layout, assets), [content, options.layout, assets])
  const plain = useMemo(() => signatureText(content), [content])

  const fieldRefs = useRef(new Map<OptionalField, HTMLInputElement | null>())

  const update = (patch: Partial<SignatureOptions>) => setOptions((current) => ({ ...current, ...patch }))

  const setField = (field: OptionalField, value: string) => {
    update({ [field]: value })
    // Fields that have errored validate as they change, so the message goes as soon as the value is fixed.
    if (errors[field]) setErrors((current) => ({ ...current, [field]: CHECKS[field](value) ?? undefined }))
  }

  const blurField = (field: OptionalField) => {
    if (errors[field] !== undefined)
      setErrors((current) => ({ ...current, [field]: CHECKS[field](options[field]) ?? undefined }))
  }

  /** Checks the optional fields before anything leaves the page; focuses the first invalid one. */
  const validate = () => {
    const found = {
      pronouns: checkPronouns(options.pronouns) ?? undefined,
      phone: checkPhone(options.phone) ?? undefined,
      linkedin: checkLinkedin(options.linkedin) ?? undefined,
    }
    setErrors(found)
    const first = (["pronouns", "phone", "linkedin"] as const).find((field) => found[field])
    if (first) fieldRefs.current.get(first)?.focus()
    return first === undefined
  }

  const copySignature = async () => {
    if (!validate()) return
    try {
      await copyRich(html, plain)
      appToast.success("Signature copied. Paste it into your mail's signature settings.")
    } catch (error) {
      console.error(error)
      appToast.error("The signature couldn't be copied. Use Download .htm instead.")
    }
  }

  const copyText = async (value: string, done: string) => {
    if (!validate()) return
    try {
      await navigator.clipboard.writeText(value)
      appToast.success(done)
    } catch (error) {
      console.error(error)
      appToast.error("Your browser didn't allow copying. Try again from the page.")
    }
  }

  const download = () => {
    if (!validate()) return
    const file = new Blob([signatureDocument(html, `${content.name} · PoliNetwork`)], { type: "text/html" })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "polinetwork-signature.htm"
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const chooseTemplate = (template: TemplateId) =>
    setOptions((current) => ({ ...current, ...templateDefaults(template, roles) }))

  const toggleRole = (id: string, on: boolean) =>
    setOptions((current) => {
      const next = new Set(current.roleIds)
      if (on) next.add(id)
      else next.delete(id)
      // Kept in the order roles are listed: most senior first.
      return { ...current, roleIds: roles.map((role) => role.id).filter((roleId) => next.has(roleId)) }
    })

  const optionalField = (
    field: OptionalField,
    label: string,
    hint: string,
    inputProps: {
      placeholder: string
      type?: string
      inputMode?: "tel" | "url" | "text"
      autoComplete?: string
      maxLength?: number
    }
  ) => {
    const id = `signature-${field}`
    return (
      <FormField label={label} htmlFor={id} optional hint={hint} error={errors[field]}>
        <Input
          ref={(element) => {
            fieldRefs.current.set(field, element)
          }}
          id={id}
          value={options[field]}
          onChange={(event) => setField(field, event.target.value)}
          onBlur={() => blurField(field)}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={fieldHintId(id)}
          className={fieldControl}
          {...inputProps}
        />
      </FormField>
    )
  }

  return (
    <>
      <PageBar
        description="Your PoliNetwork signature for Gmail, Outlook and Apple Mail."
        right={
          <>
            <Button variant="outline" className={buttonMotion} onClick={download}>
              <Download aria-hidden data-icon="inline-start" />
              Download .htm
            </Button>
            <Button className={buttonMotion} onClick={() => void copySignature()}>
              <Copy aria-hidden data-icon="inline-start" />
              Copy signature
            </Button>
          </>
        }
      />
      <PageContent>
        <div className="@container">
          {/* Narrow: preview, the choices, then how to install. Wide: the choices in a column beside the other two. */}
          <div className="grid gap-6 @min-[900px]:grid-cols-[minmax(0,1fr)_380px] @min-[900px]:grid-rows-[auto_1fr] @min-[1040px]:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-w-0 flex-col gap-6 @min-[900px]:col-start-1 @min-[900px]:row-start-1">
              {data.roles === null && <RolesUnavailable />}
              <PreviewCard html={html} />
            </div>
            <div className="flex min-w-0 flex-col gap-6 @min-[900px]:col-start-2 @min-[900px]:row-span-2 @min-[900px]:row-start-1">
              <SectionCard title="Template">
                <RadioCardGroup label="Template" hideLabel value={options.template} onValueChange={chooseTemplate}>
                  {templates.map((template) => (
                    <RadioCard
                      key={template}
                      value={template}
                      label={TEMPLATES[template].label}
                      description={roles
                        .filter((role) => role.template === template)
                        .map((role) => roleLine(role, options.language))
                        .join(", ")}
                    />
                  ))}
                </RadioCardGroup>
              </SectionCard>

              <SectionCard title="Details">
                <div className="flex flex-col gap-5">
                  <KeyValueList
                    items={[
                      { key: "Name", value: content.name || "—" },
                      { key: "Email", value: data.email || "—", mono: true },
                    ]}
                  />
                  <fieldset className="flex flex-col gap-2.5">
                    <legend className="mb-2.5 text-[13px] leading-5 font-medium">Roles</legend>
                    {roles.map((role) => (
                      <label key={role.id} className="flex items-start gap-2.5 text-[14px]">
                        <Checkbox
                          checked={options.roleIds.includes(role.id)}
                          onCheckedChange={(checked) => toggleRole(role.id, checked === true)}
                          className={checkboxControl}
                        />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{roleLine(role, options.language)}</span>
                      </label>
                    ))}
                  </fieldset>
                  <p className="text-xs text-pretty text-(--pn-fg-muted)">
                    Your name and email come from your account, your roles from PoliNetwork Auth and your People record.
                    If something is wrong, ask HR to correct your record.
                  </p>
                </div>
              </SectionCard>

              <SectionCard title="Style">
                <div className="flex flex-col gap-4">
                  <LabelledControl label="Layout">
                    <SegmentedControl
                      label="Layout"
                      items={LAYOUTS.map((layout) => ({ value: layout, label: LAYOUT_LABELS[layout] }))}
                      value={options.layout}
                      onValueChange={(layout: Layout) => update({ layout })}
                    />
                  </LabelledControl>
                  <LabelledControl label="Language">
                    <SegmentedControl
                      label="Language"
                      items={LANGUAGES.map((language) => ({ value: language, label: LANGUAGE_LABELS[language] }))}
                      value={options.language}
                      onValueChange={(language: Language) => update({ language })}
                    />
                  </LabelledControl>
                </div>
              </SectionCard>

              <SectionCard title="Optional details">
                <div className="flex flex-col gap-4">
                  {optionalField("pronouns", "Pronouns", "Shown after your name, like “lei/sua” or “they/them”.", {
                    placeholder: "lei/sua",
                    maxLength: LIMITS.pronouns,
                  })}
                  {optionalField("phone", "Phone", "With the country code, for readers abroad.", {
                    placeholder: "+39 333 123 4567",
                    type: "tel",
                    inputMode: "tel",
                    autoComplete: "tel",
                    maxLength: LIMITS.phone,
                  })}
                  {optionalField("linkedin", "LinkedIn", "Your profile link or handle.", {
                    placeholder: "linkedin.com/in/…",
                    inputMode: "url",
                  })}
                </div>
              </SectionCard>
            </div>
            <div className="min-w-0 self-start @min-[900px]:col-start-1 @min-[900px]:row-start-2">
              <InstallCard
                onCopyHtml={() => void copyText(html, "HTML code copied.")}
                onCopyText={() => void copyText(plain, "Plain-text signature copied.")}
                onDownload={download}
              />
            </div>
          </div>
        </div>
      </PageContent>
    </>
  )
}

function roleLine(role: SignatureRole, language: Language) {
  return role.detail ? `${role.title[language]} · ${role.detail[language]}` : role.title[language]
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

const PREVIEW_WIDTHS = [
  { value: "desktop", label: "Desktop" },
  { value: "phone", label: "Phone" },
] as const
type PreviewWidth = (typeof PREVIEW_WIDTHS)[number]["value"]

/**
 * The signature as a mail client shows it: in a frame of its own, so none of the dashboard's styles reach it, on the
 * white of a message. Phone narrows the frame to 360px.
 */
function PreviewCard({ html }: { html: string }) {
  const [width, setWidth] = useState<PreviewWidth>("desktop")
  const [height, setHeight] = useState(160)
  const frame = useRef<HTMLIFrameElement>(null)

  const measure = () => {
    const document = frame.current?.contentDocument
    if (document) setHeight(document.documentElement.scrollHeight)
  }

  useEffect(() => {
    const document = frame.current?.contentDocument
    if (!document) return
    const observer = new ResizeObserver(measure)
    observer.observe(document.documentElement)
    return () => observer.disconnect()
  })

  return (
    <SectionCard
      title="Preview"
      action={
        <SegmentedControl
          className="max-shell:hidden"
          label="Preview width"
          items={PREVIEW_WIDTHS}
          value={width}
          onValueChange={setWidth}
        />
      }
    >
      <div className="overflow-x-auto rounded-(--pn-r-4) border border-(--pn-line) bg-(--pn-muted) p-3">
        <iframe
          ref={frame}
          title="Signature preview"
          // Same-origin lets the page measure the frame's height; with no `allow-scripts`, nothing in it runs.
          sandbox="allow-same-origin"
          srcDoc={previewDocument(html)}
          onLoad={measure}
          style={{ height }}
          className={cn(
            "block rounded-(--pn-r-2) border-0 transition-[width] duration-200 ease-(--pn-ease-move)",
            width === "phone" ? "mx-auto w-[360px] max-w-full" : "w-full"
          )}
        />
      </div>
    </SectionCard>
  )
}

function previewDocument(html: string) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;background:#fff}body{padding:20px}</style></head><body>${html}</body></html>`
}

const CLIENTS = [
  { value: "gmail", label: "Gmail" },
  { value: "outlook", label: "Outlook" },
  { value: "apple", label: "Apple Mail" },
  { value: "thunderbird", label: "Thunderbird" },
  { value: "phone", label: "Phone apps" },
] as const
type Client = (typeof CLIENTS)[number]["value"]

const STEPS: Record<Client, ReactNode[]> = {
  gmail: [
    <>Copy the signature with Copy signature.</>,
    <>
      In Gmail on the web, open Settings (the gear) › <b>See all settings</b> › General › Signature, then{" "}
      <b>Create new</b>.
    </>,
    <>Paste it into the box, pick it under Signature defaults, and save the changes at the bottom of the page.</>,
  ],
  outlook: [
    <>Copy the signature with Copy signature.</>,
    <>
      New Outlook and Outlook on the web: Settings › Account › <b>Signatures</b> › New signature. Classic Outlook for
      Windows: File › Options › Mail › <b>Signatures…</b> › New.
    </>,
    <>Paste it, choose it for new messages and replies, and save.</>,
  ],
  apple: [
    <>Copy the signature with Copy signature.</>,
    <>
      In Mail on the Mac, open Mail › Settings › <b>Signatures</b>, select your account and add one with +.
    </>,
    <>
      Paste it, then turn off <b>Always match my default message font</b> so the colors and sizes stay.
    </>,
  ],
  thunderbird: [
    <>Download the signature with Download .htm.</>,
    <>
      Open Account Settings for your PoliNetwork account and turn on <b>Attach the signature from a file instead</b>.
    </>,
    <>Choose the downloaded file. Or turn on Use HTML and paste the HTML code into the signature box.</>,
  ],
  phone: [
    <>
      iPhone and iPad Mail: open this page in Safari on the device, use Copy signature, then paste it in Settings › Apps
      › Mail › <b>Signature</b>.
    </>,
    <>
      The Gmail and Outlook apps take plain text only: use Copy plain text and paste it in the app's signature setting.
      Messages sent from the web or the computer keep the full signature.
    </>,
  ],
}

function InstallCard({
  onCopyHtml,
  onCopyText,
  onDownload,
}: {
  onCopyHtml: () => void
  onCopyText: () => void
  onDownload: () => void
}) {
  const [client, setClient] = useState<Client>("gmail")
  return (
    <SectionCard title="Add it to your mail">
      <div className="flex flex-col gap-4">
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl label="Mail client" items={CLIENTS} value={client} onValueChange={setClient} />
        </div>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-[14px] text-pretty text-(--pn-fg-muted) marker:text-(--pn-fg-muted) [&_b]:font-medium [&_b]:text-(--pn-fg)">
          {STEPS[client].map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className={buttonMotion} onClick={onCopyHtml}>
            <Copy aria-hidden data-icon="inline-start" />
            Copy HTML code
          </Button>
          <Button variant="outline" size="sm" className={buttonMotion} onClick={onCopyText}>
            <FileText aria-hidden data-icon="inline-start" />
            Copy plain text
          </Button>
          <Button variant="outline" size="sm" className={buttonMotion} onClick={onDownload}>
            <Download aria-hidden data-icon="inline-start" />
            Download .htm
          </Button>
        </div>
      </div>
    </SectionCard>
  )
}

/**
 * Copies the signature as rich text, which signature editors keep when it's pasted, with plain text for fields that
 * take only that. Browsers without `ClipboardItem` copy a selection of the rendered signature instead.
 */
async function copyRich(html: string, plain: string) {
  if ("ClipboardItem" in window && "write" in navigator.clipboard) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      }),
    ])
    return
  }
  const holder = document.createElement("div")
  holder.innerHTML = html
  holder.style.position = "fixed"
  holder.style.left = "-10000px"
  document.body.append(holder)
  try {
    const range = document.createRange()
    range.selectNodeContents(holder)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    if (!document.execCommand("copy")) throw new Error("copy refused")
    selection?.removeAllRanges()
  } finally {
    holder.remove()
  }
}
