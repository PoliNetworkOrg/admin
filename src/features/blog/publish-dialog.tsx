import { useState } from "react"

import {
  FormDialog,
  InlineAlert,
  inlineLink,
  LanguageTag,
  RadioCard,
  RadioCardGroup,
  Sensitive,
} from "@/components/primitives"
import { formatMoment, formatMomentWithOffset, momentFrom, romeParts } from "@/features/association-portal/portal-dates"
import { momentError, MomentFields } from "@/features/association-portal/portal-moment-fields"

import { LANGUAGE_LABELS } from "./blog-format"
import { PostAddress } from "./post-title"
import { PublicationDiff } from "./publication-diff"
import { type MissingItem, missingItems, type TextPlace } from "./publication-format"
import { LANGUAGES, type PostDetail, type PublishedContent } from "./types"

/** The saved post as it was read when the dialog opened: what the person looks at is what goes online. */
export type Reviewed = { post: PostDetail; published: PublishedContent }

/** What a post still lacks, by language, each a way to the place where it is written. */
export function MissingList({ items, onReveal }: { items: MissingItem[]; onReveal: (place: TextPlace) => void }) {
  return (
    <ul className="mt-1.5 flex flex-col gap-1">
      {LANGUAGES.map((language) => {
        const own = items.filter(({ place }) => place.language === language)
        return (
          own.length > 0 && (
            <li key={language} className="flex flex-wrap items-center gap-x-1.5">
              <LanguageTag lang={language} />
              {LANGUAGE_LABELS[language]}:
              {own.map(({ label, place }, index) => (
                <span key={`${index} ${label}`}>
                  <button type="button" className={inlineLink} onClick={() => onReveal(place)}>
                    {label}
                  </button>
                  {index < own.length - 1 && ","}
                </span>
              ))}
            </li>
          )
        )
      })}
    </ul>
  )
}

/** Puts the post online, now or at a time in Italy, after showing what goes out and under whose name. */
export function PublishDialog({
  reviewed: { post, published },
  accountUrl,
  unsavedSlug,
  onOpenChange,
  onReveal,
  onPublish,
}: {
  reviewed: Reviewed
  accountUrl: string
  /** Written in the address field but not saved. */
  unsavedSlug: string | null
  onOpenChange: (open: boolean) => void
  onReveal: (place: TextPlace) => void
  /** `at` is missing for now. Throws why not. */
  onPublish: (at?: string) => Promise<void>
}) {
  const online = post.publication?.online ?? false
  const scheduledAt = post.publication && !online ? post.publication.at : null
  const [when, setWhen] = useState<"now" | "later">(scheduledAt ? "later" : "now")
  const [moment, setMoment] = useState(() => romeParts(scheduledAt))
  const [error, setError] = useState<string | null>(null)
  const items = missingItems(post)
  const slug = post.slug ?? post.suggestedSlug
  const later = !online && when === "later"
  const at = later && moment.day && moment.time ? momentFrom(scheduledAt, moment) : null
  const changed = Boolean(post.publication?.hasChanges)

  async function submit() {
    setError(null)
    if (!later) return onPublish()
    const invalid = momentError("pubblicazione", moment) ?? (at ? null : "Scegli il giorno e l’ora.")
    if (invalid || !at) return setError(invalid)
    if (Date.parse(at) <= Date.now()) return setError("Questa data è già passata: scegline una futura.")
    await onPublish(at)
  }

  let submitLabel = later ? "Programma" : "Pubblica ora"
  if (online) submitLabel = "Pubblica le modifiche"
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      locale="it"
      size={changed ? "lg" : "md"}
      title={online ? "Pubblicare le modifiche?" : "Pubblicare il post?"}
      description={
        online
          ? "La nuova versione prende il posto di quella online, in italiano e in inglese."
          : "Esce sul sito in italiano e in inglese, e chiunque può leggerlo."
      }
      noun="post"
      // Nothing written here is worth asking about.
      dirty={false}
      submitLabel={submitLabel}
      // Without a name it can still be tried: the one read here may be a minute old, and the backend reads it again.
      canSubmit={items.length === 0}
      onSubmit={submit}
      error={error}
    >
      {items.length > 0 && (
        <InlineAlert tone="warning">
          <strong className="font-semibold">Manca ancora qualcosa</strong> per pubblicarlo:
          <MissingList items={items} onReveal={onReveal} />
        </InlineAlert>
      )}
      {post.author.name === null && (
        <InlineAlert tone="warning">
          {post.mine ? (
            <>
              Non hai un nome in PoliNetwork Auth, e un post non può uscire senza.{" "}
              <a href={accountUrl} target="_blank" rel="noreferrer" className={inlineLink}>
                Aggiungilo
              </a>
              , poi torna qui e conferma.
            </>
          ) : (
            "L’autore non ha un nome in PoliNetwork Auth, e un post non può uscire senza: chiedigli di aggiungerlo."
          )}
        </InlineAlert>
      )}
      {unsavedSlug && unsavedSlug !== slug && (
        <InlineAlert tone="warning">
          <strong className="font-semibold">L’indirizzo che hai scritto non è salvato</strong>: il post non uscirà su{" "}
          <span className="wrap-anywhere">
            {/* Not public, whatever the post is. */}
            <PostAddress slug={unsavedSlug} post={{ state: "draft" }} />
          </span>
          , ma su quello qui sotto. Per usare il tuo, chiudi e salvalo prima.
        </InlineAlert>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-(--pn-fg-muted)">Autore sul sito</dt>
        <dd className="wrap-anywhere">
          {post.author.name ? <Sensitive>{post.author.name}</Sensitive> : "Nessun nome"}
        </dd>
        <dt className="text-(--pn-fg-muted)">Indirizzo</dt>
        <dd className="wrap-anywhere">{slug ? <PostAddress slug={slug} post={post} /> : "Dal titolo italiano"}</dd>
      </dl>
      {!online && (
        <RadioCardGroup label="Quando" value={when} onValueChange={setWhen}>
          <RadioCard value="now" label="Ora" description="Va online appena confermi." />
          <RadioCard
            value="later"
            label="A una data e un’ora"
            description={
              scheduledAt
                ? `Adesso è programmato per il ${formatMoment(scheduledAt)}, ora italiana.`
                : "Va online da solo, ora italiana."
            }
          />
        </RadioCardGroup>
      )}
      {later && (
        <div className="flex flex-col gap-1.5">
          <MomentFields
            label="Giorno"
            timeLabel="Ora"
            value={moment}
            onChange={(next) => {
              setMoment(next)
              setError(null)
            }}
          />
          {at && !momentError("pubblicazione", moment) && (
            <p className="text-xs text-(--pn-fg-muted)">
              {/* The offset tells the hour that repeats when the clocks go back. */}
              Va online il {formatMomentWithOffset(at)}.
            </p>
          )}
        </div>
      )}
      {published && changed && <PublicationDiff published={published} draft={post.draft} tags={post.tags} />}
    </FormDialog>
  )
}
