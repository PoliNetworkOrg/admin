import { InlineAlert, SectionCard, Sensitive } from "@/components/primitives"
import { formatMoment } from "@/features/association-portal/portal-dates"

import { PostLinkList, useShortLinks } from "./post-link-list"
import { isShortLinkPending, postLinks } from "./post-links"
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
      {!publication && (post.shortUrlIt || post.shortUrlEn) && (
        <SectionCard title="Link brevi">
          <div className="flex flex-col gap-2 text-[13px]">
            <p>Il post non è sul sito: questi link portano a una pagina che non esiste.</p>
            <PostLinkList links={postLinks(post)} online={false} />
          </div>
        </SectionCard>
      )}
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
  const linked = useShortLinks(post)
  // A post that was online before keeps its short links while it waits to go online again.
  const hasShort = linked.shortUrlIt !== null || linked.shortUrlEn !== null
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
        <PostLinkList links={postLinks(linked)} online={online} />
        {isShortLinkPending(linked) && (
          <p role="status" className="text-(--pn-fg-muted)">
            Il link breve è in preparazione: intanto usa l’indirizzo completo.
          </p>
        )}
        {!online && linked.shortLinksEnabled && (
          <p className="text-(--pn-fg-muted)">
            {hasShort
              ? "Fino ad allora i link brevi portano a una pagina che non esiste."
              : "I link brevi si creano quando il post va online."}
          </p>
        )}
      </div>
    </SectionCard>
  )
}
