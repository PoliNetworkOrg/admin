import { useServerFn } from "@tanstack/react-start"
import {
  ExternalLink,
  Facebook,
  Globe,
  Instagram,
  Link2,
  Linkedin,
  Mail,
  type LucideIcon,
  Music2,
  Plus,
  Send,
  Twitch,
  Youtube,
} from "lucide-react"
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react"

import {
  buttonMotion,
  buttonTones,
  CountBadge,
  FileButton,
  FormDialog,
  FormField,
  SegmentedControl,
  SelectField,
  Sensitive,
  StatusBadge,
  type StatusTone,
  fieldControl,
  fieldHintId,
  usePrivacy,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

import { contactFunctionLabel, visibilityLabel, uniqueContacts } from "./portal-association-contacts"
import { CourseFields, ProfilePlaces } from "./portal-course-fields"
import { sameTypedName, validAssociationEmail } from "./portal-form"
import { AssociationMark } from "./portal-media"
import { awaitsResponsible } from "./portal-queue"
import { type Contact, LOGO_MAX_BYTES, type Profile, type Request } from "./portal.contract"
import { uploadPortalLogo } from "./portal.functions"

export type PortalTab<T extends string> = {
  id: T
  label: string
  icon: LucideIcon
  count?: number
  /** Sends this tab and those after it to the row's far end. */
  apart?: boolean
}

/**
 * The portal's section tabs (an association's pages, the index's views): links, so each tab has its own URL.
 * `renderLink` renders the router `Link` for a tab with the given props.
 */
export function PortalTabs<T extends string>({
  label,
  tabs,
  current,
  renderLink,
}: {
  label: string
  tabs: readonly PortalTab<T>[]
  current: T
  renderLink: (id: T, props: { className: string; "aria-current"?: "page"; children: ReactNode }) => ReactNode
}) {
  // A row with a far end is one line or the grid, never a last tab alone on a second line.
  const split = tabs.some((tab) => tab.apart)
  return (
    <nav aria-label={label} className={cn("w-full border-b border-(--pn-line)", split && "@container")}>
      <ul
        className={cn(
          "grid grid-cols-3 gap-x-1 gap-y-1",
          split ? "@min-[700px]:flex @min-[700px]:gap-x-5" : "sm:flex sm:flex-wrap sm:gap-x-5"
        )}
      >
        {tabs.map(({ id, label, icon: Icon, count, apart }) => (
          <li key={id} className={cn("min-w-0", apart && "@min-[700px]:ml-auto")}>
            {renderLink(id, {
              "aria-current": current === id ? "page" : undefined,
              className: cn(
                "flex min-h-11 items-center gap-1.5 border-b-2 px-1.5 text-[13px] leading-tight font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--pn-accent) sm:px-1 sm:text-sm",
                current === id
                  ? "border-(--pn-accent) text-(--pn-accent)"
                  : "border-transparent text-(--pn-fg-muted) hover:text-(--pn-fg)"
              ),
              children: (
                <>
                  <Icon className="size-4 shrink-0" aria-hidden />
                  <span>{label}</span>
                  {!!count && <CountBadge value={count} />}
                </>
              ),
            })}
          </li>
        ))}
      </ul>
    </nav>
  )
}

export const EMPTY_PROFILE: Profile = {
  name: "",
  acronym: "",
  descriptionIt: "",
  descriptionEn: "",
  email: "",
  logo: null,
  links: [],
  courses: [],
  crossProgramme: false,
  campuses: [],
  contacts: [],
}
export const roleOptions = [
  { value: "responsible", label: "Responsabile" },
  { value: "collaborator", label: "Collaboratore" },
] as const
export const statusLabel = {
  pending: "Da registrare",
  active: "Attiva",
  suspended: "Sospesa",
  archived: "Archiviata",
  draft: "Bozza",
  submitted: "In revisione",
  changes: "Integrazioni richieste",
  approved: "Approvata",
  rejected: "Rifiutata",
  withdrawn: "Ritirata",
  registration: "Registrazione",
  access: "Accesso",
  membership: "Referenti",
  content: "Scheda pubblica",
  responsible: "Responsabile",
  collaborator: "Collaboratore",
}
const requestTone = {
  draft: "neutral",
  submitted: "brand",
  changes: "warning",
  approved: "success",
  rejected: "danger",
  withdrawn: "neutral",
} satisfies Record<Request["status"], StatusTone>

/** One width for every status badge in a list, enough for the longest status; on a phone each fits its text. */
export const listStatusWidth = "sm:w-44"

/** The portal's status badge: no dot, text centered, so badges of one width line up in a list. */
export function PortalBadge({ className, ...props }: Omit<ComponentProps<typeof StatusBadge>, "dot">) {
  return <StatusBadge {...props} dot={false} className={cn("justify-center", className)} />
}

export function RequestStatus({ request, className }: { request: Request; className?: string }) {
  const waitingForInvite = request.status === "submitted" && request.kind === "membership" && !request.accepted
  const waitingForResponsible = awaitsResponsible(request)
  return (
    <PortalBadge
      tone={waitingForInvite || waitingForResponsible ? "warning" : requestTone[request.status]}
      className={className}
    >
      {waitingForResponsible
        ? "Attende conferma"
        : waitingForInvite
          ? "Invito da accettare"
          : statusLabel[request.status]}
    </PortalBadge>
  )
}

export function requestTitle(request: Request) {
  switch (request.kind) {
    case "registration":
      return "Registrazione dell’associazione"
    case "access":
      return "Richiesta di accesso"
    case "content":
      return "Pubblicazione della scheda"
    case "membership":
      if (request.remove) return "Rimozione di un referente"
      return request.membershipSource === "invite" || (request.membershipSource === undefined && !!request.email)
        ? "Invito a un referente"
        : "Cambio di ruolo di un referente"
  }
}

export function isOpenRequest(request: Request) {
  return request.status === "draft" || request.status === "submitted" || request.status === "changes"
}

export const platformLabel = {
  website: "Sito web",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  youtube: "YouTube",
  telegram: "Telegram",
  linkedin: "LinkedIn",
  spotify: "Spotify",
  twitch: "Twitch",
  other: "Altro",
} satisfies Record<Profile["links"][number]["platform"], string>
type Platform = Profile["links"][number]["platform"]
// SAFETY: `platformLabel` satisfies Record<Platform, string>, so its keys are exactly the contract's platforms.
const platforms = Object.keys(platformLabel) as Platform[]
const platformIcon = {
  website: Globe,
  facebook: Facebook,
  instagram: Instagram,
  tiktok: Music2,
  x: Link2,
  youtube: Youtube,
  telegram: Send,
  linkedin: Linkedin,
  spotify: Music2,
  twitch: Twitch,
  other: Link2,
} satisfies Record<Platform, LucideIcon>

export const panelClass = "rounded-xl border border-(--pn-line) bg-(--pn-surface) p-5 space-y-4"

export function TextField({
  label,
  value,
  onChange,
  multiline = false,
  hint,
  type = "text",
  maxLength = 20000,
  error,
  onBlur,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  hint?: ReactNode
  type?: string
  maxLength?: number
  /** Shown in place of the hint, with the field marked invalid. */
  error?: string
  onBlur?: () => void
}) {
  const id = useId()
  const control = {
    id,
    className: fieldControl,
    value,
    maxLength,
    onBlur,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": hint || error ? fieldHintId(id) : undefined,
  }
  return (
    <FormField htmlFor={id} label={label} hint={hint} error={error}>
      {multiline ? (
        <Textarea {...control} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input {...control} type={type} onChange={(e) => onChange(e.target.value)} />
      )}
    </FormField>
  )
}

export function AssociationEmailField({ value, onChange }: { value: string; onChange: (email: string) => void }) {
  const id = useId()
  const [touched, setTouched] = useState(false)
  const invalid = touched && !validAssociationEmail(value)
  return (
    <FormField
      label="Email sul dominio dell’associazione (facoltativa)"
      htmlFor={id}
      hint="Se l’associazione ti ha assegnato un indirizzo, puoi usarlo per aiutare PoliNetwork a verificare il tuo ruolo. Resta privato."
      error={invalid ? "Inserisci un indirizzo email valido." : undefined}
    >
      <Input
        id={id}
        type="email"
        className={fieldControl}
        placeholder="nome@associazione.it"
        value={value}
        maxLength={320}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => setTouched(true)}
        aria-invalid={invalid || undefined}
        aria-describedby={fieldHintId(id)}
      />
    </FormField>
  )
}

export function ProfileNameField({ value, onChange }: { value: Profile; onChange: (value: Profile) => void }) {
  return (
    <TextField
      label="Nome ufficiale"
      value={value.name}
      onChange={(name) => onChange({ ...value, name })}
      maxLength={200}
    />
  )
}

export function ProfileFields({
  value,
  onChange,
  associationId,
  includeName = true,
  onUploadingChange,
  disabled = false,
}: {
  value: Profile
  onChange: (value: Profile) => void
  associationId?: string
  includeName?: boolean
  /** While a logo uploads, so the dialog holds Save until the upload settles. */
  onUploadingChange?: (uploading: boolean) => void
  /** The editor is locked, for the controls its disabled fieldset does not reach. */
  disabled?: boolean
}) {
  const upload = useServerFn(uploadPortalLogo)
  // An upload finishing later must apply to the profile as it is then, and never to a dialog closed meanwhile.
  const latest = useRef(value)
  latest.current = value
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const logoEdits = useRef(0)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const prefix = useId()
  const set = (key: keyof Profile, next: string | null) => onChange({ ...value, [key]: next })
  return (
    <div className="space-y-4">
      <p className="text-sm text-(--pn-fg-muted)">
        Questi dati saranno pubblici solo dopo l’approvazione della scheda.
      </p>
      {includeName && <ProfileNameField value={value} onChange={onChange} />}
      <TextField
        label="Descrizione italiana"
        value={value.descriptionIt}
        multiline
        onChange={(v) => set("descriptionIt", v)}
      />
      <TextField
        label="Descrizione inglese"
        value={value.descriptionEn}
        multiline
        onChange={(v) => set("descriptionEn", v)}
      />
      <TextField
        label="Email pubblica dell’associazione"
        value={value.email}
        type="email"
        onChange={(v) => set("email", v)}
      />
      {associationId && (
        <FormField
          htmlFor={`${prefix}-logo`}
          label="Carica logo"
          hint="PNG o JPEG, fino a 1 MiB e 4 megapixel."
          error={uploadError}
        >
          <FileButton
            id={`${prefix}-logo`}
            file={null}
            accept="image/png,image/jpeg"
            label={uploading ? "Caricamento…" : "Scegli un file"}
            invalid={!!uploadError}
            describedBy={fieldHintId(`${prefix}-logo`)}
            onChange={async (file) => {
              if (!file || uploading) return
              setUploadError("")
              setUploading(true)
              onUploadingChange?.(true)
              // A logo URL typed or cleared during the upload is the newer choice: the upload then doesn't replace it.
              const before = logoEdits.current
              try {
                if (file.size > LOGO_MAX_BYTES) throw new Error("Il logo non può superare 1 MB")
                const data = new FormData()
                data.set("id", associationId)
                data.set("file", file)
                const result = await upload({ data })
                if (mounted.current && logoEdits.current === before) onChange({ ...latest.current, logo: result.url })
              } catch (error) {
                console.error(error)
                if (mounted.current) setUploadError(error instanceof Error ? error.message : "Caricamento non riuscito")
              } finally {
                if (mounted.current) {
                  setUploading(false)
                  onUploadingChange?.(false)
                }
              }
            }}
          />
        </FormField>
      )}
      {/* Logos are uploaded, never typed: the backend accepts only its own uploads (or the logo already saved). */}
      {!associationId && !value.logo && (
        <p className="text-sm text-(--pn-fg-muted)">Potrai caricare il logo dopo la registrazione.</p>
      )}
      {value.logo && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-(--pn-fg-muted)">Logo scelto.</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              // Clearing during an upload is the newer choice: the upload then doesn't replace it.
              logoEdits.current++
              set("logo", null)
            }}
          >
            Togli il logo
          </Button>
        </div>
      )}
      <CourseFields value={value} onChange={onChange} disabled={disabled} />
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Sito e social</h3>
        {value.links.map((link, index) => (
          <fieldset key={`${prefix}-${index}`} className="space-y-3 rounded-lg border border-(--pn-line) p-3">
            <legend className="px-1 text-sm">Collegamento {index + 1}</legend>
            <FormField htmlFor={`${prefix}-${index}`} label="Piattaforma">
              <SelectField
                id={`${prefix}-${index}`}
                value={link.platform}
                options={platforms.map((platform) => ({ value: platform, label: platformLabel[platform] }))}
                onChange={(v) =>
                  onChange({
                    ...value,
                    links: value.links.map((l, i) => (i === index ? { ...l, platform: v } : l)),
                  })
                }
              />
            </FormField>
            <TextField
              label="Etichetta"
              value={link.label}
              onChange={(v) =>
                onChange({ ...value, links: value.links.map((l, i) => (i === index ? { ...l, label: v } : l)) })
              }
              maxLength={100}
            />
            <TextField
              label="Indirizzo"
              value={link.url}
              type="url"
              onChange={(v) =>
                onChange({ ...value, links: value.links.map((l, i) => (i === index ? { ...l, url: v } : l)) })
              }
              maxLength={2048}
            />
            <Button
              variant="outline"
              className={buttonTones.dangerOutline}
              onClick={() => onChange({ ...value, links: value.links.filter((_, i) => i !== index) })}
            >
              Rimuovi collegamento {index + 1}
            </Button>
          </fieldset>
        ))}
        <Button
          variant="outline"
          className={`${buttonMotion} border-(--pn-line-strong)`}
          disabled={value.links.length >= 30}
          onClick={() => onChange({ ...value, links: [...value.links, { platform: "website", label: "", url: "" }] })}
        >
          <Plus data-icon="inline-start" aria-hidden />
          Aggiungi link
        </Button>
      </div>
    </div>
  )
}

export function ProfilePreview({ profile, badge }: { profile: Profile | null; badge?: ReactNode }) {
  const [language, setLanguage] = useState<"it" | "en">("it")
  if (!profile) return <p className="text-sm text-(--pn-fg-muted)">Nessuna versione pubblicata.</p>
  const bilingual = !!profile.descriptionIt && !!profile.descriptionEn
  const shownLanguage = bilingual ? language : profile.descriptionIt ? "it" : "en"
  const description = shownLanguage === "it" ? profile.descriptionIt : profile.descriptionEn
  const hasContacts = !!profile.email || profile.links.length > 0
  const hasPlaces = profile.crossProgramme || profile.courses.length > 0 || profile.campuses.length > 0
  const hasAside = hasContacts || hasPlaces || profile.contacts.length > 0
  return (
    <article className="@container overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)">
      <header className="flex flex-wrap items-center gap-3 border-b border-(--pn-line) bg-(--pn-muted) p-4 sm:gap-4 sm:p-5">
        <AssociationMark name={profile.name} logo={profile.logo} className="size-16 sm:size-20" reveal />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold wrap-anywhere sm:text-xl">{profile.name}</h3>
        </div>
        {badge}
      </header>
      {(description || hasAside) && (
        <div
          className={cn(
            "grid gap-5 p-4 sm:p-5",
            description && hasAside && "@min-[640px]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] @min-[640px]:gap-7"
          )}
        >
          {description && (
            <section aria-label="Presentazione" className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">Presentazione</h4>
                {bilingual && (
                  <SegmentedControl
                    label="Lingua della presentazione"
                    value={language}
                    onValueChange={setLanguage}
                    items={[
                      { value: "it", label: "IT", ariaLabel: "Italiano" },
                      { value: "en", label: "EN", ariaLabel: "Inglese" },
                    ]}
                  />
                )}
              </div>
              <p lang={shownLanguage} className="max-w-[65ch] text-sm leading-6 wrap-anywhere whitespace-pre-wrap">
                {description}
              </p>
            </section>
          )}
          {hasAside && (
            <div className="min-w-0 space-y-5">
              <ProfilePlaces profile={profile} />
              {hasContacts && (
                <section aria-label="Contatti e social" className="min-w-0 space-y-3">
                  <h4 className="text-sm font-semibold">Contatti e social</h4>
                  <ul className="divide-y divide-(--pn-line) overflow-hidden rounded-lg border border-(--pn-line)">
                    {profile.email && (
                      <li>
                        <a href={`mailto:${profile.email}`} className={profileLinkClass}>
                          <Mail className="size-4 shrink-0 text-(--pn-accent)" aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">Email</span>
                            <span className="block text-xs wrap-anywhere text-(--pn-fg-muted)">{profile.email}</span>
                          </span>
                        </a>
                      </li>
                    )}
                    {profile.links.map((link, index) => {
                      const Icon = platformIcon[link.platform]
                      const platform = platformLabel[link.platform]
                      const host = new URL(link.url).hostname.replace(/^www\./, "")
                      return (
                        <li key={`${link.platform}-${index}`}>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Apri ${link.label} su ${host} in una nuova scheda`}
                            className={profileLinkClass}
                          >
                            <Icon className="size-4 shrink-0 text-(--pn-accent)" aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium wrap-anywhere">{link.label}</span>
                              <span className="block text-xs wrap-anywhere text-(--pn-fg-muted)">
                                {link.label.toLocaleLowerCase("it") !== platform.toLocaleLowerCase("it") &&
                                  `${platform} · `}
                                {host}
                              </span>
                            </span>
                            <ExternalLink className="size-3.5 shrink-0 text-(--pn-fg-muted)" aria-hidden />
                          </a>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}
              {profile.contacts.length > 0 && (
                <section aria-label="Contatti per funzione" className="min-w-0 space-y-3">
                  <h4 className="text-sm font-semibold">Contatti per funzione</h4>
                  <ContactList contacts={profile.contacts} />
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

/**
 * An association's contacts, as a list of mail links with the function, and the name and phone where given: the
 * profile's public ones, or those the directory shows the viewer (`visibility` then marks the non-public ones).
 */
export function ContactList({
  contacts,
  className,
}: {
  contacts: (Omit<Contact, "linkedSub" | "visibility"> & { visibility?: Contact["visibility"] })[]
  className?: string
}) {
  const { privacy } = usePrivacy()
  return (
    <ul className={cn("divide-y divide-(--pn-line) overflow-hidden rounded-lg border border-(--pn-line)", className)}>
      {uniqueContacts(contacts).map((c) => (
        <li key={c.id}>
          {/* The browser shows a link's address on hover, so in privacy mode there is none. */}
          <a href={privacy ? undefined : `mailto:${c.email}`} className={profileLinkClass}>
            <Mail className="size-4 shrink-0 text-(--pn-accent)" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-medium wrap-anywhere">
                {c.label}
                {c.label.toLocaleLowerCase("it") !== contactFunctionLabel[c.function].toLocaleLowerCase("it") && (
                  <span className="font-normal text-(--pn-fg-muted)"> · {contactFunctionLabel[c.function]}</span>
                )}
              </span>
              <span className="block text-xs wrap-anywhere text-(--pn-fg-muted)">
                <Sensitive>{[c.email, c.name, c.phone].filter(Boolean).join(" · ")}</Sensitive>
              </span>
            </span>
            {c.visibility && c.visibility !== "public" && (
              <PortalBadge tone="neutral" className="shrink-0">
                {visibilityLabel[c.visibility]}
              </PortalBadge>
            )}
          </a>
        </li>
      ))}
    </ul>
  )
}

const profileLinkClass =
  "flex min-h-11 items-center gap-2.5 px-3 py-2 text-sm hover:bg-(--pn-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--pn-accent)"

type RepresentationRole = (typeof roleOptions)[number]["value"]

/** Runs a dialog's submission and says while it runs, so its fields stay as they were sent. */
export function useSubmission() {
  const [submitting, setSubmitting] = useState(false)
  const submit = async (send: () => Promise<void>) => {
    setSubmitting(true)
    try {
      await send()
    } finally {
      setSubmitting(false)
    }
  }
  return [submitting, submit] as const
}

export function ReasonDialog({
  title,
  description,
  label = "Conferma",
  danger = false,
  initial = "",
  initialRole,
  required = true,
  confirmName,
  maxLength = 4000,
  onClose,
  onSubmit,
}: {
  title: string
  description?: ReactNode
  label?: string
  danger?: boolean
  initial?: string
  initialRole?: RepresentationRole
  /** False for confirmations that take no reason (the command ignores the text). */
  required?: boolean
  /** For an action hard to undo: it runs only once this name is typed (`sameTypedName`). */
  confirmName?: string
  /** The longest reason the command accepts. */
  maxLength?: number
  onClose: () => void
  onSubmit: (reason: string, role?: RepresentationRole) => Promise<void>
}) {
  const [reason, setReason] = useState(initial)
  const [typed, setTyped] = useState("")
  const [role, setRole] = useState(initialRole)
  const [submitting, setSubmitting] = useState(false)
  const roleId = useId()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={title}
      description={description}
      noun="richiesta"
      locale="it"
      dirty={reason !== initial || role !== initialRole || typed !== ""}
      submitLabel={label}
      tone={danger ? "danger" : undefined}
      canSubmit={(!required || !!reason.trim()) && (confirmName === undefined || sameTypedName(typed, confirmName))}
      onSubmit={async () => {
        setSubmitting(true)
        try {
          await onSubmit(reason, role)
          onClose()
        } finally {
          setSubmitting(false)
        }
      }}
    >
      <fieldset disabled={submitting} className="space-y-4">
        {role && (
          <FormField label="Ruolo da approvare" htmlFor={roleId}>
            <SelectField id={roleId} value={role} options={roleOptions} onChange={setRole} disabled={submitting} />
          </FormField>
        )}
        {required && (
          <TextField label="Motivazione" value={reason} onChange={setReason} multiline maxLength={maxLength} />
        )}
        {confirmName !== undefined && (
          <TextField label={`Per confermare, scrivi «${confirmName}»`} value={typed} onChange={setTyped} />
        )}
      </fieldset>
    </FormDialog>
  )
}
