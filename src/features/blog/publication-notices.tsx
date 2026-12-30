import { ExternalLink } from "lucide-react"

import { InlineAlert, inlineLink, SectionCard, Sensitive } from "@/components/primitives"
import { formatMoment } from "@/features/association-portal/portal-dates"

import type { PostDetail } from "./types"

/** Where the post is between the draft and the website, over its texts: the reviewer's note, the review, the website. */
export function PublicationNotices({ post, changed }: { post: PostDetail; changed: boolean }) {
  const { reviewNote: note, publication } = post
  return (
    <>
      {note && (
        <InlineAlert tone={post.reviewRequestedAt ? "neutral" : "warning"}>
          <strong className="font-semibold">
            {post.reviewRequestedAt ? "Nota della revisione precedente" : "Rimandato all’autore, con una nota"}
          </strong>{" "}
          <span className="text-(--pn-fg-muted)">
            di {note.by.name ? <Sensitive>{note.by.name}</Sensitive> : "chi pubblica"}, {formatMoment(note.at)}
          </span>
          <p className="mt-1 wrap-anywhere whitespace-pre-wrap" data-private="">
            {note.text}
          </p>
        </InlineAlert>
      )}
      {post.reviewRequestedAt && (
        <InlineAlert tone="info">
          In revisione dal {formatMoment(post.reviewRequestedAt)}: chi pubblica lo legge e lo pubblica, o lo rimanda con
          una nota.{post.can.edit && " Intanto si può continuare a scrivere."}
        </InlineAlert>
      )}
      {publication && <PublicationCard post={post} publication={publication} changed={changed} />}
    </>
  )
}

function PublicationCard({
  post,
  publication,
  changed,
}: {
  post: PostDetail
  publication: NonNullable<PostDetail["publication"]>
  changed: boolean
}) {
  const { online, at, updatedAt } = publication
  const addresses = [
    { label: "Italiano", url: post.urlIt },
    { label: "Inglese", url: post.urlEn },
  ]
  return (
    <SectionCard title={online ? "Sul sito" : "Programmato"}>
      <div className="flex flex-col gap-2 text-[13px]">
        <p>
          {online ? `Online dal ${formatMoment(at)}` : `Va online il ${formatMoment(at)}, ora italiana`}
          {online && Date.parse(updatedAt) > Date.parse(at) && `, aggiornato il ${formatMoment(updatedAt)}`}.
          {changed &&
            (online
              ? " Le ultime modifiche non sono ancora sul sito."
              : " Le modifiche fatte dopo la programmazione non usciranno finché non lo pubblichi o programmi di nuovo.")}
        </p>
        <ul className="flex flex-col gap-1">
          {addresses.map(
            ({ label, url }) =>
              url && (
                <li key={label} className="flex flex-wrap gap-x-1.5">
                  <span className="text-(--pn-fg-muted)">{label}:</span>
                  {online ? (
                    <a href={url} target="_blank" rel="noreferrer" className={inlineLink}>
                      <span className="wrap-anywhere">{url.replace("https://", "")}</span>
                      <ExternalLink aria-hidden className="ml-1 inline size-3.5" />
                    </a>
                  ) : (
                    // It tells the title, which privacy mode hides until the post is online.
                    <span className="wrap-anywhere">
                      <Sensitive>{url.replace("https://", "")}</Sensitive>
                    </span>
                  )}
                </li>
              )
          )}
        </ul>
        {/* The short links go here (admin#303): the card is on screen right after publishing too. */}
      </div>
    </SectionCard>
  )
}
