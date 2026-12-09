import { useServerFn } from "@tanstack/react-start"
import { useEffect, useId, useRef, useState } from "react"

import { FileButton, FormDialog, FormField, SelectField, fieldControl, fieldHintId } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

import { LOGO_MAX_BYTES, type Profile } from "./portal.contract"
import { uploadPortalLogo } from "./portal.functions"

export const EMPTY_PROFILE: Profile = {
  name: "",
  acronym: "",
  descriptionIt: "",
  descriptionEn: "",
  email: "",
  logo: null,
  links: [],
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

export const panelClass = "rounded-xl border border-(--pn-line) bg-(--pn-surface) p-5 space-y-4"

export function TextField({
  label,
  value,
  onChange,
  multiline = false,
  hint,
  type = "text",
  maxLength = 20000,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  hint?: string
  type?: string
  maxLength?: number
}) {
  const id = useId()
  return (
    <FormField htmlFor={id} label={label} hint={hint}>
      {multiline ? (
        <Textarea
          id={id}
          className={fieldControl}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={hint ? `${id}-description` : undefined}
        />
      ) : (
        <Input
          id={id}
          type={type}
          className={fieldControl}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={hint ? `${id}-description` : undefined}
        />
      )}
    </FormField>
  )
}

export function ProfileFields({
  value,
  onChange,
  associationId,
  onUploadingChange,
}: {
  value: Profile
  onChange: (value: Profile) => void
  associationId?: string
  /** While a logo uploads, so the dialog holds Save until the upload settles. */
  onUploadingChange?: (uploading: boolean) => void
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
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Nome ufficiale" value={value.name} onChange={(v) => set("name", v)} maxLength={200} />
        <TextField
          label="Acronimo (facoltativo)"
          value={value.acronym}
          onChange={(v) => set("acronym", v)}
          maxLength={50}
        />
      </div>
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
        hint="Puoi completarla dopo la registrazione, prima di chiedere la pubblicazione."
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
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Sito, social e canali</h3>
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
              variant="ghost"
              onClick={() => onChange({ ...value, links: value.links.filter((_, i) => i !== index) })}
            >
              Rimuovi collegamento {index + 1}
            </Button>
          </fieldset>
        ))}
        <Button
          variant="outline"
          disabled={value.links.length >= 30}
          onClick={() => onChange({ ...value, links: [...value.links, { platform: "website", label: "", url: "" }] })}
        >
          Aggiungi collegamento
        </Button>
      </div>
    </div>
  )
}

export function ProfilePreview({ profile }: { profile: Profile | null }) {
  const [revealedLogo, setRevealedLogo] = useState<string | null>(null)
  if (!profile) return <p className="text-sm text-(--pn-fg-muted)">Nessuna versione pubblicata.</p>
  return (
    <div className="space-y-3 break-words">
      {profile.logo &&
        (revealedLogo === profile.logo ? (
          <img
            src={profile.logo}
            alt={`Logo di ${profile.name}`}
            referrerPolicy="no-referrer"
            className="size-16 rounded-lg object-contain"
          />
        ) : (
          <Button variant="outline" size="sm" onClick={() => setRevealedLogo(profile.logo)}>
            Carica logo da {new URL(profile.logo).hostname}
          </Button>
        ))}
      <h3 className="font-semibold">
        {profile.name}
        {profile.acronym ? ` (${profile.acronym})` : ""}
      </h3>
      <p className="whitespace-pre-wrap text-sm">{profile.descriptionIt}</p>
      <p className="whitespace-pre-wrap text-sm text-(--pn-fg-muted)" lang="en">
        {profile.descriptionEn}
      </p>
      {profile.email && <p className="text-sm">{profile.email}</p>}
      <ul className="space-y-2 text-sm">
        {profile.links.map((link, i) => (
          <li key={`${link.platform}-${i}`}>
            <a href={link.url} target="_blank" rel="noreferrer" className="text-(--pn-accent) underline">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

type RepresentationRole = (typeof roleOptions)[number]["value"]

export function ReasonDialog({
  title,
  description,
  label = "Conferma",
  danger = false,
  initial = "",
  initialRole,
  required = true,
  onClose,
  onSubmit,
}: {
  title: string
  description?: string
  label?: string
  danger?: boolean
  initial?: string
  initialRole?: RepresentationRole
  /** False for confirmations that take no reason (the command ignores the text). */
  required?: boolean
  onClose: () => void
  onSubmit: (reason: string, role?: RepresentationRole) => Promise<void>
}) {
  const [reason, setReason] = useState(initial)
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
      dirty={reason !== initial || role !== initialRole}
      submitLabel={label}
      tone={danger ? "danger" : undefined}
      canSubmit={!required || !!reason.trim()}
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
        {required && <TextField label="Motivazione" value={reason} onChange={setReason} multiline maxLength={4000} />}
      </fieldset>
    </FormDialog>
  )
}
