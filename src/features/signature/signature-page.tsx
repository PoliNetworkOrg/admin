import { ArrowLeft, ArrowRight, Code, Copy, Download, FileText, Monitor, RotateCcw, Smartphone } from "lucide-react"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { z } from "zod"

import { buttonMotion, SectionCard, SegmentedControl } from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import {
  applyForm,
  applyScope,
  checkLogoUrl,
  fieldOrder,
  type FieldId,
  type Form,
  FORMS,
  initialValues,
  type Layout,
  LAYOUTS,
  logoMediaType,
  LOGO_SIZES,
  LOGO_SOURCES,
  MAX_ROLES,
  newRoleId,
  presetBlocked,
  type RolePreset,
  type Scope,
  SCOPES,
  type SignatureErrors,
  type SignatureValues,
  type Stage,
  STAGE_LABELS,
  STAGES,
  stageOf,
  signatureContent,
  signatureDocument,
  signatureHtml,
  signatureText,
  togglePreset,
  validate,
  webUrl,
} from "./signature"
import {
  ContactFields,
  type FieldRefs,
  InfoFields,
  SignatureFrame,
  StyleFields,
  TemplateLibrary,
} from "./signature-form"

/**
 * The signature this browser remembers between visits, so coming back to change one detail doesn't mean filling it
 * all in again. It stays on this device; Start over forgets it.
 */
const draftKey = (accountId: string) => `pn-email-signature:v4:${accountId}`

const roleSchema = z.object({
  // Drafts saved before lines had an id get one.
  id: z.string().default(() => newRoleId()),
  title: z.string(),
  detail: z.string(),
  email: z.string(),
  preset: z.string().nullable(),
  joiner: z.string().optional(),
})
const scopeSchema = z.object({
  layout: z.enum(LAYOUTS),
  headline: z.boolean(),
  organization: z.string(),
  website: z.string(),
  logo: z.enum(LOGO_SOURCES),
  logoUrl: z.string(),
  logoSize: z.enum(LOGO_SIZES),
  color: z.string(),
})
const storedSchema = scopeSchema.extend({
  savedScopes: z.partialRecord(z.enum(SCOPES), scopeSchema).optional(),
  scope: z.enum(SCOPES),
  form: z.enum(FORMS),
  name: z.string(),
  pronouns: z.string(),
  roles: z.array(roleSchema).max(MAX_ROLES),
  email: z.string(),
  phone: z.string(),
  linkedin: z.string(),
  telegram: z.string(),
  personalLink: z.string(),
  // Drafts saved before the icons get them.
  icons: z.boolean().default(true),
}) satisfies z.ZodType<SignatureValues>

/** The draft of the first version of this page, which had one template instead of combining roles. */
const legacyDraftKey = (accountId: string) => `pn-email-signature:v3:${accountId}`

const legacySchema = storedSchema.omit({ scope: true, form: true, roles: true }).extend({
  template: z.string(),
  roles: z.array(z.object({ title: z.string(), detail: z.string() })).max(MAX_ROLES),
})

/** A legacy draft in today's shape: its roles become lines written by hand, its Personal template a personal signature. */
function fromLegacy(raw: string): SignatureValues | null {
  const legacy = legacySchema.safeParse(JSON.parse(raw))
  if (!legacy.success) return null
  const { template, roles, ...rest } = legacy.data
  return {
    ...rest,
    scope: template === "personal" ? "personal" : "polinetwork",
    form: "m",
    roles: roles.map((role) => ({ ...role, id: newRoleId(), email: "", preset: null })),
  }
}

function readStored(accountId: string): SignatureValues | null {
  try {
    const raw = window.localStorage.getItem(draftKey(accountId))
    if (raw !== null) {
      const stored = storedSchema.safeParse(JSON.parse(raw))
      return stored.success ? stored.data : null
    }
    // The old draft goes once the new key holds it (`store`), so a failed write loses nothing.
    const legacy = window.localStorage.getItem(legacyDraftKey(accountId))
    return legacy === null ? null : fromLegacy(legacy)
  } catch (error) {
    console.error(error)
    return null
  }
}

function store(accountId: string, values: SignatureValues | null) {
  try {
    if (values === null) window.localStorage.removeItem(draftKey(accountId))
    else window.localStorage.setItem(draftKey(accountId), JSON.stringify(values))
    window.localStorage.removeItem(legacyDraftKey(accountId))
  } catch (error) {
    console.error(error)
  }
}

/** Values as one string whatever order their keys came in, to tell whether two signatures are the same. */
function canonical(values: SignatureValues) {
  return JSON.stringify(storedSchema.parse(values))
}

type LogoState =
  | { url: null; status: "idle" }
  | { url: string; status: "loading" | "error" }
  /** `preview` holds the verified bytes, for the page to show; the signature itself links the address. */
  | { url: string; status: "ok"; ratio: number; preview: string }

/**
 * Verifies the format and measures the actual image using the same download, and keeps those bytes for the preview:
 * the page shows what it checked, never a second response. The caller revokes `preview`.
 */
async function measureLogo(url: string, signal: AbortSignal) {
  const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal })
  if (!response.ok || !response.url.startsWith("https:")) throw new Error("Custom logo could not be fetched over HTTPS")
  const blob = await response.blob()
  const type = logoMediaType(new Uint8Array(await blob.slice(0, 8).arrayBuffer()))
  if (!type) throw new Error("Custom logo is not a PNG or JPEG")
  const preview = URL.createObjectURL(blob.slice(0, blob.size, type))
  let measured = false
  try {
    const image = new Image()
    image.src = preview
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Custom logo has no measurable dimensions")
    measured = true
    return { ratio: image.naturalWidth / image.naturalHeight, preview }
  } finally {
    // Kept only for a logo that will show; the caller logs the failure.
    if (!measured) URL.revokeObjectURL(preview)
  }
}

function useLogo(values: Pick<SignatureValues, "logo" | "logoUrl">): LogoState {
  const url = values.logo === "custom" && checkLogoUrl(values.logoUrl) === null ? webUrl(values.logoUrl) : null
  const pending: LogoState = url === null ? { status: "idle", url } : { status: "loading", url }
  const [state, setState] = useState<LogoState>(pending)
  // Invalidate the old result before rendering a preview or handling an export for a different URL.
  if (state.url !== url) setState(pending)

  useEffect(() => {
    if (url === null) return
    const controller = new AbortController()
    let preview: string | null = null
    const timer = window.setTimeout(async () => {
      try {
        const measured = await measureLogo(url, controller.signal)
        if (controller.signal.aborted) {
          // The cleanup already ran, without this address to revoke.
          URL.revokeObjectURL(measured.preview)
          return
        }
        preview = measured.preview
        setState({ status: "ok", ...measured, url })
      } catch (error) {
        if (controller.signal.aborted) return
        console.error(error)
        setState({ status: "error", url })
      }
    }, 400)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [url])

  return state.url === url ? state : pending
}

/**
 * Account › Email signature: a signature for any mail client, for PoliNetwork, a project or oneself, from the role
 * templates the person picks (they combine: Presidente and Team Lead · IT, Socia and Admin), each with its reference
 * mailbox. Every field is the person's to fill in; nothing is checked against their roles. The name and email start
 * from their account.
 */
export function SignaturePage({ accountId, user }: { accountId: string; user: { name: string; email: string } }) {
  const [values, setValues] = useState(() => initialValues(user))
  const [errors, setErrors] = useState<SignatureErrors>({})
  const [restored, setRestored] = useState(false)
  const [stage, setStage] = useState<Stage>("you")
  // A field to focus once its stage shows: a new object each time, so asking twice for the same field still focuses it.
  const [focusRequest, setFocusRequest] = useState<{ field: FieldId } | null>(null)
  const refs = useRef<FieldRefs>(new Map())

  useEffect(() => {
    if (focusRequest) refs.current.get(focusRequest.field)?.focus()
  }, [focusRequest])

  // The role line open for editing, one at a time.
  const [openRole, setOpenRole] = useState<string | null>(null)

  /** Opens the stage a field is in, and its role's line, and focuses it. */
  const showField = (field: FieldId, roles = values.roles) => {
    setStage(stageOf(field))
    const line = /^role-(\d+)-/.exec(field)?.[1]
    if (line) setOpenRole(roles[Number(line)]?.id ?? null)
    setFocusRequest({ field })
  }

  // The remembered signature loads after hydration, since the server can't read this browser's storage.
  useEffect(() => {
    const stored = readStored(accountId)
    if (stored) setValues(stored)
    setRestored(true)
  }, [accountId])

  // A signature still as it started isn't a draft: nothing is kept, so Start over leaves nothing behind.
  const pristine = useMemo(() => canonical(initialValues(user)), [user])
  useEffect(() => {
    if (restored) store(accountId, canonical(values) === pristine ? null : values)
  }, [accountId, restored, values, pristine])

  // Another tab of this page writes the same draft: follow it, so an older tab can't bring back what was changed or
  // forgotten there.
  useEffect(() => {
    const follow = (event: StorageEvent) => {
      if (event.key !== draftKey(accountId)) return
      // What is stored now, not what the event says: this tab may have saved since.
      setValues(readStored(accountId) ?? initialValues(user))
    }
    window.addEventListener("storage", follow)
    return () => window.removeEventListener("storage", follow)
  }, [accountId, user])

  const logo = useLogo(values)
  // Until a custom logo is verified, the preview shows the initials in its place; copying waits for the logo.
  const content = useMemo(
    () =>
      values.logo === "custom" && logo.status !== "ok"
        ? signatureContent({ ...values, logo: "monogram" })
        : signatureContent(values, logo.status === "ok" ? logo.ratio : undefined),
    [values, logo]
  )
  const html = useMemo(() => signatureHtml(content, values.layout), [content, values.layout])
  // On screen, a custom logo is the bytes the page verified, not the address loaded again.
  const shown = useMemo(
    () =>
      content.logo && logo.status === "ok" && values.logo === "custom"
        ? { ...content, logo: { ...content.logo, url: logo.preview } }
        : content,
    [content, logo, values.logo]
  )
  const previews = useMemo(
    (): Record<Layout, string> => ({
      side: signatureHtml(shown, "side"),
      stacked: signatureHtml(shown, "stacked"),
      compact: signatureHtml(shown, "compact"),
    }),
    [shown]
  )
  const plain = useMemo(() => signatureText(content), [content])

  const change = (patch: Partial<SignatureValues>) => setValues((current) => ({ ...current, ...patch }))

  // Fields that have errored check again as they change, so the message goes as soon as the value is fixed.
  useEffect(() => {
    setErrors((found) => {
      if (Object.keys(found).length === 0) return found
      const now = validate(values)
      const next: SignatureErrors = {}
      for (const field of fieldOrder(values)) if (found[field] && now[field]) next[field] = now[field]
      return next
    })
  }, [values])

  const blurField = (field: FieldId) => {
    // A field shows its error when the person leaves it; empty optional fields have none.
    const error = validate(values)[field]
    setErrors((found) => {
      if (found[field] === error) return found
      const next = { ...found }
      if (error) next[field] = error
      else delete next[field]
      return next
    })
  }

  /** Checks fields before export, and requires a verified custom logo for HTML. */
  const check = (format: "html" | "text") => {
    const found = validate(values)
    setErrors(found)
    const first = fieldOrder(values).find((field) => found[field])
    if (first) {
      showField(first)
      appToast.error("Fix the highlighted field first.")
      return false
    }
    if (format === "html" && logo.status === "error") {
      showField("logoUrl")
      appToast.error("Use a logo address this browser can verify, or select None.")
      return false
    }
    if (format === "html" && logo.status === "loading") {
      appToast.error("Wait for the logo to finish loading, then try again.")
      return false
    }
    return true
  }

  /** Next checks only the stage being left: the others are checked when they're reached, or before a copy. */
  const goNext = () => {
    const found = validate(values)
    const invalid = fieldOrder(values).filter((field) => found[field] && stageOf(field) === stage)
    if (invalid.length > 0) {
      setErrors((current) => {
        const next = { ...current }
        for (const field of invalid) next[field] = found[field]
        return next
      })
      showField(invalid[0])
      return
    }
    setStage(STAGES[STAGES.indexOf(stage) + 1] ?? stage)
  }

  const copySignature = async () => {
    if (!check("html")) return
    try {
      await copyRich(html, plain)
      appToast.success("Signature copied. Paste it into your mail's signature settings.")
    } catch (error) {
      console.error(error)
      appToast.error("The signature couldn't be copied. Use Download .htm instead.")
    }
  }

  const copyText = async (format: "html" | "text", value: string, done: string) => {
    if (!check(format)) return
    try {
      await navigator.clipboard.writeText(value)
      appToast.success(done)
    } catch (error) {
      console.error(error)
      appToast.error("Your browser didn't allow copying. Try again from the page.")
    }
  }

  const download = () => {
    if (!check("html")) return
    const file = new Blob([signatureDocument(html, `${content.name} · Email signature`)], { type: "text/html" })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "email-signature.htm"
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const chooseScope = (scope: Scope) => {
    if (scope === values.scope) return
    setValues((current) => applyScope(current, scope))
    setErrors({})
  }

  const chooseForm = (form: Form) => setValues((current) => applyForm(current, form))

  /** Adds or removes a role template; one whose detail is the person's to write opens it, ready to type. */
  const toggleRole = (preset: RolePreset) => {
    if (presetBlocked(values, preset.id)) {
      appToast.error(`Up to ${MAX_ROLES} roles: remove one first.`)
      return
    }
    const next = togglePreset(values, preset.id)
    setValues(next)
    const index = next.roles.findIndex((line) => line.preset === preset.id)
    if (index !== -1 && preset.askDetail && next.roles[index]?.detail.trim() === "")
      showField(`role-${index}-detail`, next.roles)
  }

  const startOver = () => {
    store(accountId, null)
    setValues(initialValues(user))
    setErrors({})
    setStage("you")
    appToast.success("Started over from your account's name and email.")
  }

  const fieldProps = { values, errors, refs: refs.current, onChange: change, onFieldBlur: blurField }

  return (
    <>
      <PageBar
        description="Your email signature for Gmail, Outlook, Apple Mail and Thunderbird."
        right={
          <>
            <Button variant="ghost" className={buttonMotion} onClick={startOver}>
              <RotateCcw aria-hidden data-icon="inline-start" />
              Start over
            </Button>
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
        {/*
         * Wide: the preview over the guided path, the templates beside both. The templates keep their place and scroll
         * on their own, so the preview stays in sight while roles are picked; in a window at least 900px tall the
         * preview also stays at the top while the path scrolls under it. Narrow: the preview, the templates, then the
         * path. The wide layout keeps the stage height stable.
         */}
        <div className="@container">
          <div className="grid gap-5 @min-[900px]:grid-cols-[minmax(0,1fr)_340px] @min-[900px]:grid-rows-[auto_1fr] @min-[1100px]:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0 @min-[900px]:col-start-1 @min-[900px]:row-start-1 @min-[900px]:[@media(min-height:900px)]:sticky @min-[900px]:[@media(min-height:900px)]:top-0 @min-[900px]:[@media(min-height:900px)]:z-10 @min-[900px]:[@media(min-height:900px)]:-mt-4 @min-[900px]:[@media(min-height:900px)]:bg-(--pn-bg) @min-[900px]:[@media(min-height:900px)]:pt-4">
              <PreviewCard html={previews[values.layout]} />
            </div>
            <div className="min-w-0 @min-[900px]:sticky @min-[900px]:top-4 @min-[900px]:col-start-2 @min-[900px]:row-span-2 @min-[900px]:row-start-1 @min-[900px]:max-h-[calc(100dvh-6rem)] @min-[900px]:self-start @min-[900px]:overflow-y-auto @min-[900px]:overscroll-contain @min-[900px]:rounded-(--pn-r-5) @min-[900px]:[scrollbar-width:thin]">
              <TemplateLibrary values={values} onScope={chooseScope} onForm={chooseForm} onToggle={toggleRole} />
            </div>
            <div className="min-w-0 @min-[900px]:col-start-1 @min-[900px]:row-start-2 @min-[900px]:self-start">
              <GuidedPath
                stage={stage}
                invalid={new Set(fieldOrder(values).flatMap((field) => (errors[field] ? [stageOf(field)] : [])))}
                onStage={setStage}
                onNext={goNext}
                onCopy={() => void copySignature()}
                stages={{
                  you: <InfoFields {...fieldProps} openRole={openRole} onOpenRole={setOpenRole} />,
                  contacts: <ContactFields {...fieldProps} />,
                  style: <StyleFields {...fieldProps} logoStatus={logo.status} previews={previews} />,
                  install: (
                    <InstallSteps
                      onCopyHtml={() => void copyText("html", html, "HTML code copied.")}
                      onCopyText={() => void copyText("text", plain, "Plain-text signature copied.")}
                      onDownload={download}
                    />
                  ),
                }}
              />
            </div>
          </div>
        </div>
      </PageContent>
    </>
  )
}

const PREVIEW_WIDTHS = [
  { value: "desktop", label: "Desktop", icon: <Monitor aria-hidden /> },
  { value: "phone", label: "Phone", icon: <Smartphone aria-hidden /> },
] as const
type PreviewWidth = (typeof PREVIEW_WIDTHS)[number]["value"]

/** The end of a message above the signature, so its size and weight read against real text. */
const MESSAGE = `<p style="margin:0 0 20px;font:14px/21px Arial,Helvetica,sans-serif;color:#1f2937">Ci vediamo giovedì alle 18, a presto!</p>`

/**
 * The signature as a mail client shows it, at the end of a message, on the white of one. Phone narrows the frame to
 * 360px.
 */
function PreviewCard({ html }: { html: string }) {
  const [width, setWidth] = useState<PreviewWidth>("desktop")
  const [height, setHeight] = useState(240)

  return (
    <SectionCard
      title="Preview"
      padding="flush"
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
      <div className="overflow-x-auto bg-(--pn-muted) p-4">
        <div
          className={cn(
            "overflow-hidden rounded-(--pn-r-4) border border-(--pn-line) bg-white shadow-[0_1px_2px_oklch(0.22_0.024_250/0.06),0_8px_24px_-12px_oklch(0.22_0.024_250/0.18)] transition-[width] duration-200 ease-(--pn-ease-move)",
            width === "phone" ? "mx-auto w-[360px] max-w-full" : "w-full"
          )}
        >
          {/*
           * The person's own name and contacts: privacy mode blurs the frame, as its styles can't reach inside it.
           * What Copy and Download take stays as it is.
           */}
          <div data-private="">
            <SignatureFrame
              title="Signature preview"
              html={MESSAGE + html}
              css="body{padding:20px}"
              // The body, not the root: the root is never shorter than the frame, so the frame would only ever grow.
              onRender={(frame) => {
                const body = frame.contentDocument?.body
                if (body) setHeight(Math.ceil(body.getBoundingClientRect().height))
              }}
              style={{ height }}
              className="block w-full border-0"
            />
          </div>
        </div>
      </div>
    </SectionCard>
  )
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
    <>
      New Outlook and Outlook on the web: use Copy signature, then open Settings › Account › <b>Signatures</b> › New
      signature. Paste it, choose your defaults, and save.
    </>,
    <>
      Classic Outlook for Windows: use Copy signature and paste it into Word to create the signature as a table. Copy
      the table from Word, then paste it into File › Options › Mail › <b>Signatures…</b> › New. Choose your defaults and
      save.
    </>,
    <>
      Send yourself an HTML message and check that the layout and logo are preserved. If they aren’t, use the New
      Outlook or Outlook on the web steps above and send from that client.
    </>,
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
      Open <b>Account Settings</b> for your account and turn on <b>Attach the signature from a file instead</b>.
    </>,
    <>Choose the downloaded file. Or turn on Use HTML and paste the HTML code into the signature box.</>,
  ],
  phone: [
    <>
      iPhone and iPad Mail: open this page in Safari, use Copy plain text, then paste it in Settings › Apps › Mail ›{" "}
      <b>Signature</b> on either device. This signature has no logo or styling.
    </>,
    <>
      The Gmail and Outlook apps take plain text only: use Copy plain text and paste it in the app's signature setting.
      Messages sent from the web or the computer keep the full signature.
    </>,
  ],
}

/**
 * Everything after the template, one stage at a time: the stages along the top (any can be opened directly, and one
 * with an invalid field carries a dot), Back and Next along the bottom, where the last stage offers Copy signature.
 * Every stage stays rendered in the same cell, so the card keeps the tallest one's height and the buttons don't move;
 * the others are hidden and inert. Narrow, the hidden ones take no room, and the current stage's tab scrolls into view.
 */
function GuidedPath({
  stage,
  invalid,
  stages,
  onStage,
  onNext,
  onCopy,
}: {
  stage: Stage
  /** Stages with a field to fix. */
  invalid: ReadonlySet<Stage>
  stages: Record<Stage, ReactNode>
  onStage: (stage: Stage) => void
  onNext: () => void
  onCopy: () => void
}) {
  const index = STAGES.indexOf(stage)
  const next = STAGES[index + 1]
  const current = useRef<HTMLButtonElement>(null)
  const shown = useRef(stage)

  useEffect(() => {
    // Only on a change: opening the page doesn't scroll it.
    if (shown.current === stage) return
    shown.current = stage
    current.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [stage])
  return (
    <section className="overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) text-(--pn-fg)">
      <nav
        aria-label="Signature steps"
        className="overflow-x-auto border-b border-(--pn-line) px-2 [scrollbar-width:none]"
      >
        <ol className="flex">
          {STAGES.map((item, at) => (
            <li key={item} className="shrink-0">
              <button
                ref={item === stage ? current : undefined}
                type="button"
                aria-current={item === stage ? "step" : undefined}
                onClick={() => onStage(item)}
                className="group relative flex h-12 items-center gap-2 px-3 text-[14px] whitespace-nowrap text-(--pn-fg-muted) transition-colors duration-120 outline-none hover:text-(--pn-fg) focus-visible:ring-2 focus-visible:ring-(--pn-focus) focus-visible:ring-inset aria-[current=step]:font-medium aria-[current=step]:text-(--pn-fg) after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-(--pn-accent) after:opacity-0 after:transition-opacity after:duration-120 aria-[current=step]:after:opacity-100"
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid size-5 place-items-center rounded-full text-[11px] font-semibold tabular-nums",
                    at < index
                      ? "bg-(--pn-accent-soft) text-(--pn-accent)"
                      : at === index
                        ? "bg-(--pn-accent-solid) text-(--pn-accent-solid-fg)"
                        : "bg-(--pn-muted) text-(--pn-fg-muted)"
                  )}
                >
                  {at + 1}
                </span>
                {STAGE_LABELS[item]}
                {invalid.has(item) && (
                  <span className="size-1.5 rounded-full bg-(--pn-danger-solid)">
                    <span className="sr-only">(has a field to fix)</span>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="grid p-4">
        {STAGES.map((item) => (
          <div
            key={item}
            inert={item !== stage}
            className={cn(
              "@container min-w-0 [grid-area:1/1]",
              // Narrow, where the page scrolls anyway, each stage takes only its own height.
              item !== stage && "invisible @max-[900px]:hidden"
            )}
          >
            {stages[item]}
          </div>
        ))}
      </div>
      <footer className="flex items-center justify-between gap-2 border-t border-(--pn-line) px-4 py-3">
        <Button
          variant="outline"
          className={cn(buttonMotion, index === 0 && "invisible")}
          onClick={() => onStage(STAGES[index - 1] ?? stage)}
        >
          <ArrowLeft aria-hidden data-icon="inline-start" />
          Back
        </Button>
        <span className="text-xs text-(--pn-fg-muted) tabular-nums max-[420px]:hidden">
          Step {index + 1} of {STAGES.length}
        </span>
        {next ? (
          <Button className={buttonMotion} onClick={onNext}>
            Next: {STAGE_LABELS[next]}
            <ArrowRight aria-hidden data-icon="inline-end" />
          </Button>
        ) : (
          <Button className={buttonMotion} onClick={onCopy}>
            <Copy aria-hidden data-icon="inline-start" />
            Copy signature
          </Button>
        )}
      </footer>
    </section>
  )
}

/** How to add the signature to each mail client, with the other ways to take it (Copy signature is in the footer). */
function InstallSteps({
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
    <div className="flex flex-col gap-4">
      <div className="max-w-full overflow-x-auto">
        <SegmentedControl label="Mail client" items={CLIENTS} value={client} onValueChange={setClient} />
      </div>
      <ol className="flex flex-col gap-3">
        {STEPS[client].map((step, index) => (
          <li key={index} className="flex items-start gap-3 text-[14px] leading-6">
            <span
              aria-hidden
              className="grid size-6 shrink-0 place-items-center rounded-full bg-(--pn-accent-soft) text-xs font-semibold text-(--pn-accent) tabular-nums"
            >
              {index + 1}
            </span>
            <span className="min-w-0 text-pretty text-(--pn-fg-muted) [&_b]:font-medium [&_b]:text-(--pn-fg)">
              {step}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-[13px] text-pretty text-(--pn-fg-muted)">
        The logo and the icons load from the web. Where a mail client blocks images, the text and every link still work.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className={buttonMotion} onClick={onCopyHtml}>
          <Code aria-hidden data-icon="inline-start" />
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
