import { useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { EllipsisVertical, Eye, Link2, Trash2 } from "lucide-react"
import { useId, useState } from "react"

import {
  ConfirmDialog,
  FormDialog,
  FormField,
  fieldControl,
  fieldHintId,
  IconButton,
  InlineAlert,
  LoadingButton,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/primitives"
import { appToast, useCan } from "@/components/shell"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { formatMoment } from "@/features/association-portal/portal-dates"
import { sameTypedName } from "@/features/association-portal/portal-form"
import { useReloadPendingCount } from "@/features/dashboard/live-pending"
import { OwnWordsError } from "@/lib/errors"

import type { Autosave } from "./autosave"
import { postTitle } from "./blog-format"
import { getPost } from "./blog.functions"
import type { PostAnswer } from "./blog.validation"
import { PostTitle } from "./post-title"
import { type PreviewLink, PreviewLinkDialog } from "./preview-link-dialog"
import { actionRefusalText, asksTitle, missingItems, onShown, type TextPlace } from "./publication-format"
import {
  createPostPreviewLink,
  deletePost,
  getPublishedPost,
  publishPost,
  requestPostReview,
  sendBackPost,
  unpublishPost,
  withdrawPostReview,
} from "./publication.functions"
import { PUBLICATION_LIMITS } from "./publication.validation"
import { MissingList, PublishDialog, type Reviewed } from "./publish-dialog"
import type { PostDetail, PostDraft } from "./types"

type Open =
  | { dialog: "publish" | "review"; reviewed: Reviewed }
  | { dialog: "sendBack" | "unpublish" | "delete" | "link" }

/** Shown instead of what an unexpected error says, which stays in the console. */
async function attempt<T>(work: () => Promise<T>, failed: string): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof OwnWordsError) throw error
    console.error(error)
    throw new OwnWordsError(failed)
  }
}

/**
 * What the account can do with the post besides writing it: ask for a review, publish, send back, take offline,
 * preview, delete. An action on the text saves it first, and is decided on the text as it is stored at that moment.
 */
export function PostActions({
  post,
  changed,
  autosave,
  isUploading,
  accountUrl,
  unsavedSlug,
  onRefresh,
  onReveal,
  onBlocked,
}: {
  post: PostDetail
  /** The draft has something that isn't published nor scheduled. */
  changed: boolean
  autosave: Autosave<PostDraft>
  /** An image isn't in the post yet: it would go out without it. Asked again at each step, since one can start late. */
  isUploading: () => boolean
  accountUrl: string
  /** Written in the address field but not saved: the post doesn't go out with it. */
  unsavedSlug: string | null
  /** Reads the post again around the text on the page; false when it couldn't. */
  onRefresh: () => Promise<boolean>
  onReveal: (place: TextPlace) => void
  /** The text couldn't be saved, or changed elsewhere: the page says why. */
  onBlocked: () => void
}) {
  const router = useRouter()
  const navigate = useNavigate()
  const canManage = useCan("web:posts:manage")
  const reloadCount = useReloadPendingCount()
  const read = useServerFn(getPost)
  const readPublished = useServerFn(getPublishedPost)
  const requestReview = useServerFn(requestPostReview)
  const withdrawReview = useServerFn(withdrawPostReview)
  const sendBack = useServerFn(sendBackPost)
  const publish = useServerFn(publishPost)
  const unpublish = useServerFn(unpublishPost)
  const remove = useServerFn(deletePost)
  const createLink = useServerFn(createPostPreviewLink)
  const [open, setOpen] = useState<Open | null>(null)
  const [pending, setPending] = useState<"publish" | "review" | "withdraw" | null>(null)
  /** Made on this page and still working: the backend keeps a few per post, so each preview doesn't need its own. */
  const [link, setLink] = useState<PreviewLink | null>(null)
  const [activeLinks, setActiveLinks] = useState(post.previewLinks)
  if (post.previewLinks !== activeLinks) {
    setActiveLinks(post.previewLinks)
    // Someone turned them all off: this one stays off, also once there are others.
    if (post.previewLinks === 0) setLink(null)
  }
  /** The link that a read which began after it was made could count: until then the count says nothing about it. */
  const [counted, setCounted] = useState<PreviewLink | null>(null)

  /** The request whose text is on the page: reading the post again brings a newer request here, but not its text. */
  const [shownRequest] = useState(post.reviewRequestedAt)

  const inReview = post.reviewRequestedAt !== null
  const { publication, can } = post
  const online = publication?.online ?? false
  // Who publishes reviews the others' posts, and has no need to ask for their own.
  const canRequest = can.edit && (post.mine || !can.publish)
  const close = () => setOpen(null)
  // Someone else may have turned the links off since.
  const workingLink = () => {
    if (!link || Date.parse(link.expiresAt) <= Date.now()) return null
    return post.previewLinks > 0 || counted !== link ? link : null
  }

  async function refresh(made = link) {
    const read = await onRefresh()
    if (read && made) setCounted(made)
    return read
  }

  /** The page reads the post again: a failure there is not one of the action, which is done. */
  async function done(message: string) {
    appToast.success(message)
    // A list read ahead, by pointing at its link, is from before the action.
    router.clearCache({ filter: (match) => match.routeId === "/dashboard/web/blog/" })
    void reloadCount("posts")
    if (!(await refresh()))
      appToast.error("È fatto, ma qui il post non si è aggiornato. Quando il testo è salvato, ricarica la pagina.")
  }

  /** The answer of an action, once it is good; otherwise throws why not, or closes and shows what blocks the save. */
  function settled<T extends PostAnswer>(answer: T | null): answer is Extract<T, { status: "saved" }> {
    if (answer?.status === "saved") return true
    if (answer?.status === "refused") throw new OwnWordsError(actionRefusalText(answer.reason))
    close()
    onBlocked()
    return false
  }

  function checkUploads() {
    if (isUploading())
      throw new OwnWordsError("Un’immagine si sta ancora caricando: aspetta che sia nel post, o annullala.")
  }

  /** Opens a decision on the stored text, saved first and read again: never on one that changed elsewhere. */
  async function review(dialog: "publish" | "review") {
    setPending(dialog)
    try {
      checkUploads()
      const answer = await autosave.withSaved(async (revision, signal) => {
        const request = { data: { id: post.id }, signal }
        const [fresh, published] = await Promise.all([read(request), readPublished(request)])
        if (!fresh) return { status: "refused" as const, reason: "POST_NOT_FOUND" }
        if (fresh.revision !== revision) return { status: "stale" as const }
        return { status: "saved" as const, revision, reviewed: { post: fresh, published } }
      })
      if (!settled(answer)) return
      if (dialog === "review" && missingItems(answer.reviewed.post).length === 0)
        return await askReview(answer.reviewed.post.revision)
      setOpen({ dialog, reviewed: answer.reviewed })
    } catch (error) {
      console.error(error)
      appToast.error(error instanceof OwnWordsError ? error.message : "Non ha funzionato. Riprova.")
    } finally {
      setPending(null)
    }
  }

  async function askReview(revision: number) {
    const answer = await attempt(
      () =>
        onShown(autosave, revision, (signal) => {
          checkUploads()
          return requestReview({ data: { id: post.id, revision }, signal })
        }),
      "La richiesta non è partita. Riprova."
    )
    if (!settled(answer)) return
    close()
    await done("Post inviato in revisione")
  }

  async function withdraw() {
    setPending("withdraw")
    try {
      const answer = await withdrawReview({ data: { id: post.id } })
      if (settled(answer)) await done("Post ritirato dalla revisione")
    } catch (error) {
      console.error(error)
      appToast.error(error instanceof OwnWordsError ? error.message : "Il post è ancora in revisione. Riprova.")
    } finally {
      setPending(null)
    }
  }

  async function publishReviewed(revision: number, at?: string) {
    const answer = await attempt(
      () =>
        onShown(autosave, revision, (signal) => {
          checkUploads()
          return publish({ data: { id: post.id, revision, at }, signal })
        }),
      "Il post non è stato pubblicato. Riprova."
    )
    if (!settled(answer)) return
    close()
    if (at) return done(`Va online il ${formatMoment(at)}`)
    await done(online ? "Modifiche online" : "Post online")
  }

  async function previewLink() {
    if (!(await autosave.flush())) {
      close()
      onBlocked()
      return null
    }
    const working = workingLink()
    if (working) return working
    const answer = await attempt(
      () => createLink({ data: { id: post.id } }),
      "Il link di anteprima non è stato creato. Riprova."
    )
    if (answer.status === "refused") throw new OwnWordsError(actionRefusalText(answer.reason))
    const created = { url: answer.url, expiresAt: answer.expiresAt }
    setLink(created)
    // For the count of the links that work.
    void refresh(created)
    return created
  }

  async function openPreview() {
    // Opened now, while the browser still sees the click, and sent to the preview once there is one.
    const tab = window.open("", "_blank")
    if (tab) tab.opener = null
    try {
      const created = await previewLink()
      if (!created) return tab?.close()
      if (tab) tab.location.replace(created.url)
      else setOpen({ dialog: "link" })
    } catch (error) {
      tab?.close()
      console.error(error)
      appToast.error(error instanceof OwnWordsError ? error.message : "L’anteprima non si è aperta. Riprova.")
    }
  }

  function showLinks() {
    setOpen({ dialog: "link" })
    // For the links that work now, not when the page was opened.
    void refresh()
  }

  /** Takes offline or cancels what the dialog said: a post that went online meanwhile is asked about again. */
  async function withdrawPublication() {
    if (!online) {
      const fresh = await read({ data: { id: post.id } })
      if (fresh?.publication?.online) {
        await refresh()
        throw new OwnWordsError("Intanto il post è andato online. Per toglierlo dal sito, conferma di nuovo.")
      }
    }
    return unpublish({ data: { id: post.id } })
  }

  /** Sends back the request that was read: the author may have withdrawn it and asked again for another text. */
  async function sendBackShown(note: string) {
    const fresh = await read({ data: { id: post.id } })
    if (fresh?.reviewRequestedAt && fresh.reviewRequestedAt !== shownRequest)
      throw new OwnWordsError(
        "Intanto l’autore ha chiesto un’altra revisione. Copia la nota, ricarica la pagina e rileggi il post."
      )
    return sendBack({ data: { id: post.id, note } })
  }

  /** Deletes without the title only what still doesn't need it: a post published meanwhile is asked about again. */
  async function deleteShown() {
    if (!asksTitle(post, canManage)) {
      const fresh = await read({ data: { id: post.id } })
      if (fresh && asksTitle(fresh, canManage)) {
        await refresh()
        throw new OwnWordsError("Intanto il post è cambiato, e ora per eliminarlo serve scriverne il titolo.")
      }
    }
    return remove({ data: { id: post.id } })
  }

  function reveal(place: TextPlace) {
    close()
    onReveal(place)
  }

  return (
    <>
      {can.publish && changed && (
        <LoadingButton size="default" pending={pending === "publish"} onClick={() => void review("publish")}>
          {online ? "Pubblica le modifiche" : "Pubblica"}
        </LoadingButton>
      )}
      {can.publish && !changed && publication && !online && (
        <LoadingButton
          size="default"
          variant="outline"
          pending={pending === "publish"}
          onClick={() => void review("publish")}
        >
          Cambia data
        </LoadingButton>
      )}
      {can.publish && inReview && !post.mine && (
        <LoadingButton size="default" variant="outline" pending={false} onClick={() => setOpen({ dialog: "sendBack" })}>
          <span>
            Rimanda<span className="max-shell:sr-only"> all’autore</span>
          </span>
        </LoadingButton>
      )}
      {!can.publish && can.edit && inReview && (
        <LoadingButton
          size="default"
          variant="outline"
          pending={pending === "withdraw"}
          onClick={() => void withdraw()}
        >
          Ritira dalla revisione
        </LoadingButton>
      )}
      {!can.publish && can.edit && !inReview && changed && (
        <LoadingButton size="default" pending={pending === "review"} onClick={() => void review("review")}>
          Pronto per la revisione
        </LoadingButton>
      )}
      <Menu>
        <MenuTrigger render={<IconButton label="Altre azioni" icon={EllipsisVertical} />} />
        <MenuContent align="end" className="w-60">
          <MenuItem onClick={() => void openPreview()}>
            <Eye aria-hidden />
            Apri anteprima
          </MenuItem>
          <MenuItem onClick={showLinks}>
            <Link2 aria-hidden />
            Copia link di anteprima
          </MenuItem>
          {can.publish && canRequest && (inReview || changed) && (
            <>
              <MenuSeparator />
              {inReview ? (
                <MenuItem onClick={() => void withdraw()}>Ritira dalla revisione</MenuItem>
              ) : (
                <MenuItem onClick={() => void review("review")}>Chiedi una revisione</MenuItem>
              )}
            </>
          )}
          {((can.publish && publication) || can.delete) && <MenuSeparator />}
          {can.publish && publication && (
            <MenuItem variant="destructive" onClick={() => setOpen({ dialog: "unpublish" })}>
              {online ? "Togli dal sito" : "Annulla la programmazione"}
            </MenuItem>
          )}
          {can.delete && (
            <MenuItem variant="destructive" onClick={() => setOpen({ dialog: "delete" })}>
              <Trash2 aria-hidden />
              Elimina post
            </MenuItem>
          )}
        </MenuContent>
      </Menu>

      {open?.dialog === "publish" && (
        <PublishDialog
          reviewed={open.reviewed}
          accountUrl={accountUrl}
          unsavedSlug={unsavedSlug}
          onOpenChange={close}
          onReveal={reveal}
          onPublish={(at) => publishReviewed(open.reviewed.post.revision, at)}
        />
      )}
      {open?.dialog === "review" && (
        <FormDialog
          open
          onOpenChange={close}
          locale="it"
          title="Chiedere la revisione?"
          description="Si può chiedere anche con un testo a metà, ma per pubblicarlo servirà tutto."
          noun="post"
          dirty={false}
          submitLabel="Chiedi comunque"
          onSubmit={() => askReview(open.reviewed.post.revision)}
        >
          <InlineAlert tone="warning">
            <strong className="font-semibold">Manca ancora qualcosa</strong>:
            <MissingList items={missingItems(open.reviewed.post)} onReveal={reveal} />
          </InlineAlert>
        </FormDialog>
      )}
      {open?.dialog === "sendBack" && (
        <SendBackDialog
          onOpenChange={close}
          onSend={async (note) => {
            const answer = await attempt(() => sendBackShown(note), "Il post non è stato rimandato. Riprova.")
            if (!settled(answer)) return
            close()
            await done("Post rimandato all’autore")
          }}
        />
      )}
      <ConfirmDialog
        open={open?.dialog === "unpublish"}
        onOpenChange={(next) => !next && close()}
        title={online ? "Togliere il post dal sito?" : "Annullare la programmazione?"}
        description={
          online
            ? "La pagina smette di funzionare, in italiano e in inglese: chi apre un link al post trova una pagina che non esiste. Il testo resta qui come bozza."
            : "Il post non andrà online. Il testo resta qui come bozza."
        }
        confirmLabel={online ? "Togli dal sito" : "Annulla la programmazione"}
        cancelLabel={online ? "Annulla" : "Lascia programmato"}
        onConfirm={async () => {
          const answer = await attempt(
            withdrawPublication,
            online ? "Il post è ancora online. Riprova." : "Il post è ancora programmato. Riprova."
          )
          if (settled(answer)) await done(online ? "Post tolto dal sito" : "Programmazione annullata")
        }}
      />
      {open?.dialog === "delete" && (
        <DeleteDialog
          post={post}
          typed={asksTitle(post, canManage)}
          onOpenChange={close}
          onDelete={async () => {
            const answer = await attempt(deleteShown, "Il post non è stato eliminato. Riprova.")
            if (answer.status === "refused") throw new OwnWordsError(actionRefusalText(answer.reason))
            appToast.success("Post eliminato")
            // Its text is gone with it: there is nothing left to save before leaving.
            await navigate({ to: "/dashboard/web/blog", ignoreBlocker: true })
            await router.invalidate({ sync: true }).catch((error) => console.error(error))
          }}
        />
      )}
      {open?.dialog === "link" && (
        <PreviewLinkDialog
          post={post}
          link={workingLink()}
          onOpenChange={close}
          onCreate={previewLink}
          onRevoked={(message) => {
            setLink(null)
            return done(message)
          }}
        />
      )}
    </>
  )
}

function SendBackDialog({
  onOpenChange,
  onSend,
}: {
  onOpenChange: () => void
  onSend: (note: string) => Promise<void>
}) {
  const [note, setNote] = useState("")
  const id = useId()
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      locale="it"
      title="Rimandare il post all’autore?"
      description="Esce dalla revisione. L’autore trova la nota in cima al post, corregge e lo rimette in revisione."
      noun="nota"
      dirty={note.trim() !== ""}
      submitLabel="Rimanda"
      canSubmit={note.trim() !== ""}
      onSubmit={() => onSend(note)}
    >
      <FormField
        label="Che cosa va cambiato"
        htmlFor={id}
        counter={{ length: note.length, max: PUBLICATION_LIMITS.reviewNote }}
      >
        <Textarea
          id={id}
          value={note}
          rows={5}
          maxLength={PUBLICATION_LIMITS.reviewNote}
          className={fieldControl}
          onChange={(event) => setNote(event.target.value)}
        />
      </FormField>
    </FormDialog>
  )
}

/** Asks for the title of a post that was on the website, so it isn't deleted by habit. */
function DeleteDialog({
  post,
  typed,
  onOpenChange,
  onDelete,
}: {
  post: PostDetail
  typed: boolean
  onOpenChange: () => void
  onDelete: () => Promise<void>
}) {
  const [title, setTitle] = useState("")
  const id = useId()
  const name = postTitle(post)
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      locale="it"
      tone="danger"
      icon={Trash2}
      title="Eliminare il post?"
      description={
        post.publication?.online
          ? "Sparisce dal sito, con i testi e le immagini, e i link al post smettono di funzionare. Non si può annullare."
          : "Testi e immagini vanno persi, in italiano e in inglese. Non si può annullare."
      }
      noun="post"
      dirty={false}
      submitLabel="Elimina"
      canSubmit={!typed || sameTypedName(title, name)}
      onSubmit={onDelete}
    >
      {typed ? (
        <FormField
          label="Per confermare, scrivi il titolo del post"
          htmlFor={id}
          hint={
            <span className="wrap-anywhere">
              <PostTitle post={post} />
            </span>
          }
        >
          <Input
            id={id}
            aria-describedby={fieldHintId(id)}
            value={title}
            autoComplete="off"
            className={fieldControl}
            onChange={(event) => setTitle(event.target.value)}
          />
        </FormField>
      ) : (
        <p className="text-[14px] font-medium wrap-anywhere">
          <PostTitle post={post} />
        </p>
      )}
    </FormDialog>
  )
}
