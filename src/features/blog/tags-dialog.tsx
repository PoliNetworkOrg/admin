import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Pencil, Plus, Tags, Trash2 } from "lucide-react"
import { useId, useState } from "react"

import {
  buttonMotion,
  ConfirmDialog,
  EmptyState,
  FormDialog,
  FormField,
  fieldControl,
  IconButton,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { OwnWordsError } from "@/lib/errors"

import { actionRefusalText } from "./publication-format"
import { type Decided, PUBLICATION_LIMITS, tagSlug } from "./publication.validation"
import { createPostTag, deletePostTag, updatePostTag } from "./tags.functions"
import type { CountedTag } from "./types"

const usage = (posts: number) =>
  posts === 0 ? "Nessun post" : posts === 1 ? "1 post" : `${posts.toLocaleString("it-IT")} post`

/** Throws why a tag wasn't changed, in the dashboard's words: `failure` when it isn't known. */
async function decide(change: () => Promise<Decided>, failure = "Il tag non è stato salvato. Riprova.") {
  const answer = await change().catch((error) => {
    console.error(error)
    throw new OwnWordsError(failure)
  })
  if (answer.status === "refused") throw new OwnWordsError(actionRefusalText(answer.reason))
}

/** The blog's tags in both languages, with how many posts have each: who manages the blog adds and changes them. */
export function TagsDialog({
  tags,
  onOpenChange,
  onDeleted,
}: {
  tags: CountedTag[]
  onOpenChange: (open: boolean) => void
  onDeleted: (id: number) => Promise<void>
}) {
  const router = useRouter()
  const remove = useServerFn(deletePostTag)
  const [editing, setEditing] = useState<CountedTag | "new" | null>(null)
  const [deleting, setDeleting] = useState<CountedTag | null>(null)

  async function done(message: string) {
    await router.invalidate({ sync: true }).catch((error) => console.error(error))
    appToast.success(message)
  }

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      locale="it"
      title="Tag del blog"
      description="Chi scrive un post li sceglie da qui. Sul sito ognuno compare nella lingua della pagina."
      noun="tag"
      dirty={false}
      onSubmit={() => {}}
      footer={
        <div className="flex justify-end px-5.5 pt-1 pb-5">
          <Button type="button" className={buttonMotion} onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Nuovo tag
          </Button>
        </div>
      }
    >
      {tags.length === 0 ? (
        <EmptyState icon={Tags} title="Ancora nessun tag" text="Il primo che aggiungi si può già scegliere nei post." />
      ) : (
        <ul className="divide-y divide-(--pn-line) rounded-(--pn-r-4) border border-(--pn-line)">
          {tags.map((tag) => (
            <li key={tag.id} className="flex items-center gap-2 py-2 pr-2 pl-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium wrap-anywhere">{tag.nameIt}</p>
                <p className="text-xs wrap-anywhere text-(--pn-fg-muted)">
                  <span lang="en">{tag.nameEn}</span> · {usage(tag.posts)}
                </p>
              </div>
              <IconButton label={`Modifica ${tag.nameIt}`} icon={Pencil} onClick={() => setEditing(tag)} />
              <IconButton label={`Elimina ${tag.nameIt}`} icon={Trash2} onClick={() => setDeleting(tag)} />
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <TagForm
          tag={editing === "new" ? null : editing}
          onOpenChange={() => setEditing(null)}
          onSaved={() => done(editing === "new" ? "Tag creato" : "Tag modificato")}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Eliminare «${deleting?.nameIt ?? ""}»?`}
        description={
          deleting && deleting.posts > 0
            ? `Sparisce da ${deleting.posts === 1 ? "un post" : `${deleting.posts} post`}, anche da quelli già online. Non si può annullare.`
            : "Nessuna bozza lo usa. Se lo ha un post online, sparisce anche da lì. Non si può annullare."
        }
        confirmLabel="Elimina"
        cancelLabel="Annulla"
        onConfirm={async () => {
          if (!deleting) return
          await decide(() => remove({ data: { id: deleting.id } }), "Il tag non è stato eliminato. Riprova.")
          await onDeleted(deleting.id)
          await done("Tag eliminato")
        }}
      />
    </FormDialog>
  )
}

function TagForm({
  tag,
  onOpenChange,
  onSaved,
}: {
  tag: CountedTag | null
  onOpenChange: (open: boolean) => void
  onSaved: () => Promise<void>
}) {
  const create = useServerFn(createPostTag)
  const update = useServerFn(updatePostTag)
  const [nameIt, setNameIt] = useState(tag?.nameIt ?? "")
  const [nameEn, setNameEn] = useState(tag?.nameEn ?? "")
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  const slug = tagSlug(nameIt)

  async function save() {
    const names = { nameIt, nameEn }
    setError(null)
    if (!tag && !slug) return setError("Il nome italiano deve avere almeno una lettera o un numero.")
    try {
      if (tag) await decide(() => update({ data: { id: tag.id, ...names } }))
      else if (slug) await decide(() => create({ data: { slug, ...names } }))
    } catch (caught) {
      console.error(caught)
      if (!(caught instanceof OwnWordsError)) throw caught
      return setError(caught.message)
    }
    await onSaved()
    onOpenChange(false)
  }

  const fields = [
    { lang: "it", label: "Nome italiano", value: nameIt, set: setNameIt },
    { lang: "en", label: "Nome inglese", value: nameEn, set: setNameEn },
  ]
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      locale="it"
      title={tag ? "Modifica tag" : "Nuovo tag"}
      description={
        tag && tag.posts > 0 ? "Il nome cambia in tutti i post che lo usano, anche in quelli già online." : undefined
      }
      noun="tag"
      dirty={nameIt !== (tag?.nameIt ?? "") || nameEn !== (tag?.nameEn ?? "")}
      submitLabel={tag ? "Salva" : "Crea tag"}
      canSubmit={nameIt.trim() !== "" && nameEn.trim() !== ""}
      onSubmit={save}
      error={error}
    >
      {fields.map(({ lang, label, value, set }) => (
        <FormField key={lang} label={label} htmlFor={`${id}-${lang}`}>
          <Input
            id={`${id}-${lang}`}
            lang={lang}
            value={value}
            maxLength={PUBLICATION_LIMITS.tagName}
            autoComplete="off"
            className={fieldControl}
            onChange={(event) => {
              set(event.target.value)
              setError(null)
            }}
          />
        </FormField>
      ))}
    </FormDialog>
  )
}
