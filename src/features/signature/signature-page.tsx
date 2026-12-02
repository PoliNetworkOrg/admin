import { Copy, Download, FileText, RotateCcw } from "lucide-react"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { z } from "zod"

import { buttonMotion, SectionCard, SegmentedControl } from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import {
  applyTemplate,
  checkLogoUrl,
  fieldOrder,
  type FieldId,
  initialValues,
  LAYOUTS,
  LOGO_SIZES,
  LOGO_SOURCES,
  MAX_ROLES,
  type SignatureErrors,
  type SignatureValues,
  signatureContent,
  signatureDocument,
  signatureHtml,
  signatureText,
  TEMPLATE_IDS,
  type TemplateId,
  validate,
  webUrl,
} from "./signature"
import { type FieldRefs, SignatureForm } from "./signature-form"

/**
 * The signature this browser remembers between visits, so coming back to change one detail doesn't mean filling it
 * all in again. It stays on this device; Start over forgets it.
 */
const STORAGE_KEY = "pn-email-signature:v2"

const roleSchema = z.object({ title: z.string(), detail: z.string() })
const storedSchema = z.object({
  template: z.enum(TEMPLATE_IDS),
  layout: z.enum(LAYOUTS),
  name: z.string(),
  pronouns: z.string(),
  roles: z.array(roleSchema).max(MAX_ROLES),
  headline: z.boolean(),
  organization: z.string(),
  email: z.string(),
  phone: z.string(),
  linkedin: z.string(),
  telegram: z.string(),
  personalLink: z.string(),
  website: z.string(),
  logo: z.enum(LOGO_SOURCES),
  logoUrl: z.string(),
  logoSize: z.enum(LOGO_SIZES),
  color: z.string(),
}) satisfies z.ZodType<SignatureValues>

function readStored(): SignatureValues | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null) return null
    const stored = storedSchema.safeParse(JSON.parse(raw))
    return stored.success ? stored.data : null
  } catch (error) {
    console.error(error)
    return null
  }
}

function store(values: SignatureValues | null) {
  try {
    if (values === null) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(values))
  } catch (error) {
    console.error(error)
  }
}

type LogoState = { status: "idle" | "loading" | "ok" | "error"; ratio: number }

/** Loads the custom logo as a reader's mail client would, for its width-to-height ratio and to say if it fails. */
function useLogo(values: Pick<SignatureValues, "logo" | "logoUrl">): LogoState {
  const url = values.logo === "custom" && checkLogoUrl(values.logoUrl) === null ? webUrl(values.logoUrl) : null
  const [state, setState] = useState<LogoState & { url: string | null }>({ status: "idle", ratio: 1, url: null })

  useEffect(() => {
    if (url === null) return
    let current = true
    // Typing an address loads every prefix of it; a short pause loads only the finished one.
    const timer = window.setTimeout(() => {
      setState({ status: "loading", ratio: 1, url })
      const image = new Image()
      image.onload = () => {
        if (current) setState({ status: "ok", ratio: image.naturalWidth / image.naturalHeight || 1, url })
      }
      image.onerror = () => {
        if (current) setState({ status: "error", ratio: 1, url })
      }
      image.src = url
    }, 400)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [url])

  if (url === null) return { status: "idle", ratio: 1 }
  return state.url === url ? state : { status: "loading", ratio: 1 }
}

/**
 * Account › Email signature: a signature for any mail client, from a template (Team, Admin, Direttivo, Carica, Socio,
 * or a personal one with the person's own logo). Every field is the person's to fill in; nothing is checked against
 * their roles. The name and email start from their account.
 */
export function SignaturePage({ user }: { user: { name: string; email: string } }) {
  const [values, setValues] = useState(() => initialValues(user))
  const [errors, setErrors] = useState<SignatureErrors>({})
  const [restored, setRestored] = useState(false)
  const refs = useRef<FieldRefs>(new Map())

  // The remembered signature loads after hydration, since the server can't read this browser's storage.
  useEffect(() => {
    const stored = readStored()
    if (stored) setValues(stored)
    setRestored(true)
  }, [])

  useEffect(() => {
    if (restored) store(values)
  }, [restored, values])

  const logo = useLogo(values)
  const content = useMemo(() => signatureContent(values, logo.ratio), [values, logo.ratio])
  const html = useMemo(() => signatureHtml(content, values.layout), [content, values.layout])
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

  /** Checks every field before anything leaves the page; focuses the first invalid one. */
  const check = () => {
    const found = validate(values)
    setErrors(found)
    const first = fieldOrder(values).find((field) => found[field])
    if (first) {
      refs.current.get(first)?.focus()
      appToast.error("Fix the highlighted field first.")
    }
    return first === undefined
  }

  const copySignature = async () => {
    if (!check()) return
    try {
      await copyRich(html, plain)
      appToast.success("Signature copied. Paste it into your mail's signature settings.")
    } catch (error) {
      console.error(error)
      appToast.error("The signature couldn't be copied. Use Download .htm instead.")
    }
  }

  const copyText = async (value: string, done: string) => {
    if (!check()) return
    try {
      await navigator.clipboard.writeText(value)
      appToast.success(done)
    } catch (error) {
      console.error(error)
      appToast.error("Your browser didn't allow copying. Try again from the page.")
    }
  }

  const download = () => {
    if (!check()) return
    const file = new Blob([signatureDocument(html, `${content.name} · Email signature`)], { type: "text/html" })
    const url = URL.createObjectURL(file)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "email-signature.htm"
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const chooseTemplate = (template: TemplateId) => {
    setValues((current) => applyTemplate(current, template))
    setErrors({})
  }

  const startOver = () => {
    store(null)
    setValues(initialValues(user))
    setErrors({})
    appToast.success("Started over from your account's name and email.")
  }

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
        <div className="@container">
          {/*
           * Narrow: preview, the choices, then how to install (the left column's box drops out, so its cards order
           * among the others). Wide: the choices beside the preview and the instructions, which stay in view while
           * the choices scroll when the window is tall enough to hold both.
           */}
          <div className="grid gap-6 @min-[900px]:grid-cols-[minmax(0,1fr)_380px] @min-[1040px]:grid-cols-[minmax(0,1fr)_420px]">
            <div className="contents @min-[900px]:flex @min-[900px]:min-w-0 @min-[900px]:flex-col @min-[900px]:gap-6 @min-[900px]:self-start [@media(min-height:900px)]:@min-[900px]:sticky [@media(min-height:900px)]:@min-[900px]:top-4">
              <div className="order-1 min-w-0">
                <PreviewCard html={html} />
              </div>
              <div className="order-3 min-w-0">
                <InstallCard
                  onCopyHtml={() => void copyText(html, "HTML code copied.")}
                  onCopyText={() => void copyText(plain, "Plain-text signature copied.")}
                  onDownload={download}
                />
              </div>
            </div>
            <div className="order-2 flex min-w-0 flex-col gap-6">
              <SignatureForm
                values={values}
                errors={errors}
                refs={refs.current}
                logoStatus={logo.status}
                onChange={change}
                onTemplate={chooseTemplate}
                onFieldBlur={blurField}
              />
            </div>
          </div>
        </div>
      </PageContent>
    </>
  )
}

const PREVIEW_WIDTHS = [
  { value: "desktop", label: "Desktop" },
  { value: "phone", label: "Phone" },
] as const
type PreviewWidth = (typeof PREVIEW_WIDTHS)[number]["value"]

/**
 * The signature as a mail client shows it: in a frame of its own, so none of the dashboard's styles reach it, on the
 * white of a message under a line of text. Phone narrows the frame to 360px.
 */
function PreviewCard({ html }: { html: string }) {
  const [width, setWidth] = useState<PreviewWidth>("desktop")
  const [height, setHeight] = useState(180)
  const frame = useRef<HTMLIFrameElement>(null)

  const measure = () => {
    // The body, not the root: the root is never shorter than the frame, so the frame would only ever grow.
    const body = frame.current?.contentDocument?.body
    if (body) setHeight(Math.ceil(body.getBoundingClientRect().height))
  }

  useEffect(() => {
    const body = frame.current?.contentDocument?.body
    if (!body) return
    const observer = new ResizeObserver(measure)
    observer.observe(body)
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
          sandbox="allow-same-origin allow-popups"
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
  const message = `<p style="margin:0 0 4px;font:14px/20px Arial,Helvetica,sans-serif;color:#1f2937">Ciao,<br>a presto!</p><p style="margin:0 0 16px;font:14px/20px Arial,Helvetica,sans-serif;color:#9ca3af">--</p>`
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;background:#fff}body{padding:20px}</style></head><body>${message}${html}</body></html>`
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
      Open <b>Account Settings</b> for your account and turn on <b>Attach the signature from a file instead</b>.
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
