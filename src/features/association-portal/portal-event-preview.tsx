import { ArrowUpRight, MapPin, X } from "lucide-react"
import { useState } from "react"

import { SectionHeading, SegmentedControl, StatusBadge } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

import { formatMoment, romeParts } from "./portal-dates"
import { PortalMedia } from "./portal-media"
import { httpUrl, type EventContent } from "./portal.contract"

/** Mirrors the public calendar card's poster crop, copy and detail view. */
export function EventWebsitePreview({
  id,
  content,
  organizers,
  cancelled = false,
}: {
  id?: string
  content: EventContent
  organizers: readonly string[]
  cancelled?: boolean
}) {
  const [language, setLanguage] = useState<"it" | "en">("it")
  const bilingual = !!content.descriptionIt && !!content.descriptionEn
  const shownLanguage = bilingual ? language : content.descriptionIt ? "it" : "en"
  const description = shownLanguage === "it" ? content.descriptionIt : content.descriptionEn
  const title = content.title || "Evento senza titolo"
  const organizer = organizers.length > 1 ? `${organizers[0]} con ${organizers.slice(1).join(", ")}` : organizers[0]
  const link = httpUrl.safeParse(content.link).data
  const location = content.online ? "Online" : content.venue || "Luogo da definire"

  return (
    <section id={id} className="@container min-w-0 scroll-mt-4 space-y-3">
      <SectionHeading
        title="Anteprima sul sito"
        action={
          bilingual && (
            <SegmentedControl
              label="Lingua dell’anteprima"
              value={language}
              onValueChange={setLanguage}
              items={[
                { value: "it", label: "IT", ariaLabel: "Italiano" },
                { value: "en", label: "EN", ariaLabel: "Inglese" },
              ]}
              className="h-8"
            />
          )
        }
      />
      <article
        className={cn(
          "overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)",
          content.poster && "grid @min-[520px]:grid-cols-[minmax(0,1.35fr)_minmax(0,3fr)]"
        )}
      >
        {content.poster && (
          <PortalMedia
            url={content.poster}
            alt=""
            label="Mostra locandina"
            className="min-h-32 @min-[520px]:min-h-full"
          />
        )}
        <div className="min-w-0 space-y-2.5 p-4 sm:p-5">
          {cancelled && <StatusBadge tone="neutral">Annullato</StatusBadge>}
          <h3 className={cn("text-xl leading-tight font-semibold wrap-anywhere", cancelled && "line-through")}>
            {title}
          </h3>
          <p className="text-sm font-medium wrap-anywhere text-(--pn-fg-muted)">
            {content.startsAt && (
              <>
                <time dateTime={content.startsAt}>{romeParts(content.startsAt).time}</time>
                {" · "}
              </>
            )}
            {organizer}
          </p>
          <p className="flex items-start gap-1.5 text-sm wrap-anywhere text-(--pn-fg-muted)">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{location}</span>
          </p>
          {description && (
            <p lang={shownLanguage} className="line-clamp-2 max-w-[62ch] text-sm leading-6 wrap-anywhere">
              {description}
            </p>
          )}
          <Dialog>
            <DialogTrigger
              render={<Button type="button" variant="outline" aria-label="Apri i dettagli dell’anteprima" />}
            >
              Dettagli <ArrowUpRight data-icon="inline-end" aria-hidden />
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl" showCloseButton={false}>
              <DialogClose
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-2 right-2"
                    aria-label="Chiudi anteprima"
                  />
                }
              >
                <X aria-hidden />
              </DialogClose>
              <DialogHeader className="pr-10">
                <DialogTitle>{title}</DialogTitle>
                <DialogDescription>Anteprima dei dettagli sul sito</DialogDescription>
              </DialogHeader>
              {content.poster && (
                <PortalMedia
                  url={content.poster}
                  alt={`Locandina di ${title}`}
                  label="Mostra locandina"
                  className="min-h-60 rounded-lg bg-(--pn-muted) sm:min-h-80"
                  imageClassName="object-contain"
                />
              )}
              <p className="text-sm wrap-anywhere text-(--pn-fg-muted)">
                {organizer} · {location}
              </p>
              {content.startsAt && (
                <p className="text-sm">
                  <time dateTime={content.startsAt}>{formatMoment(content.startsAt)}</time>
                </p>
              )}
              {content.endsAt && (
                <p className="text-sm text-(--pn-fg-muted)">
                  Fine <time dateTime={content.endsAt}>{formatMoment(content.endsAt)}</time>
                </p>
              )}
              {description && (
                <p lang={shownLanguage} className="text-sm leading-6 wrap-anywhere whitespace-pre-wrap">
                  {description}
                </p>
              )}
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-9 w-fit items-center gap-1.5 text-sm font-medium text-(--pn-accent) hover:underline"
                >
                  Apri il link dell’evento <ArrowUpRight className="size-4" aria-hidden />
                </a>
              )}
            </DialogContent>
          </Dialog>
        </div>
      </article>
    </section>
  )
}
