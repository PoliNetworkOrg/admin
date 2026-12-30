import { Tabs } from "@base-ui/react/tabs"
import { useBlocker } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Check, CircleAlert, CloudOff, PencilLine } from "lucide-react"
import { type ReactNode, type Ref, useEffect, useId, useImperativeHandle, useRef, useState } from "react"

import {
  buttonMotion,
  ConfirmDialog,
  FieldCounter,
  FormField,
  fieldControl,
  fieldHintId,
  InlineAlert,
  inlineLink,
  LanguageTag,
  LoadingButton,
  RecordHeader,
  SectionCard,
  SegmentedControl,
  Sensitive,
  Spinner,
  StatusBadge,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { copyText } from "@/lib/clipboard"
import { cn } from "@/lib/utils"

import type { AutosaveSnapshot } from "./autosave"
import {
  FIELDS,
  LANGUAGE_LABELS,
  missingIn,
  problemText,
  refusalText,
  slugFromTitle,
  slugProblem,
  STATE_LABELS,
  STATE_TONES,
  wasOnline,
} from "./blog-format"
import { getPost, setPostSlug } from "./blog.functions"
import { POST_LIMITS, type PostIssue } from "./blog.validation"
import { bodyImages } from "./body-images"
import { CoverCard } from "./cover-card"
import { ignoreMissedFiles } from "./image-extension"
import { MarkdownEditor, type MarkdownEditorHandle } from "./markdown-editor"
import { MarkdownPreview } from "./markdown-preview"
import { PostActions } from "./post-actions"
import type { PostImages } from "./post-images"
import { PostAddress, PostTitle } from "./post-title"
import type { TextPlace } from "./publication-format"
import { PublicationNotices } from "./publication-notices"
import { TagPicker } from "./tag-picker"
import { type Language, LANGUAGES, type PostDetail, type PostDraft, type PostTag } from "./types"
import { useAutosave } from "./use-autosave"
import { usePostImages } from "./use-post-images"
import { usePreviewSource } from "./use-preview-source"
import { useTextImages } from "./use-text-images"

/** How long reading the post again can take. */
const RELOAD_TIMEOUT_MS = 15_000
/** How long leaving waits for the last save before asking. */
const LEAVE_WAIT_MS = 2_000

/**
 * Web › Blog › a post: its texts in both languages, address and tags. The draft saves itself; reloading after someone
 * else's change starts a new editor from their text. Nothing here may invalidate the router: when that can't read the
 * dashboard again, its error page takes the place of the editor and of the text that isn't saved.
 */
export function PostPage(props: { post: PostDetail; tags: PostTag[]; accountUrl: string }) {
  const read = useServerFn(getPost)
  const [generation, setGeneration] = useState(0)
  /** The post as last read here, until the page loads another one. */
  const [reloaded, setReloaded] = useState<{ loaded: PostDetail; post: PostDetail; readAt: number } | null>(null)
  const { post, readAt } = reloaded?.loaded === props.post ? reloaded : { post: props.post, readAt: 0 }

  /** Reads can answer out of order: one that started before what is shown is older than it. */
  const reads = useRef({ started: 0, shown: 0 })

  /** False when the post is no longer there. */
  async function readAgain() {
    const started = ++reads.current.started
    const readAt = performance.now()
    const next = await read({ data: { id: props.post.id }, signal: AbortSignal.timeout(RELOAD_TIMEOUT_MS) })
    if (!next) return false
    if (started > reads.current.shown) {
      reads.current.shown = started
      setReloaded({ loaded: props.post, post: next, readAt })
    }
    return true
  }

  /** The editor, with its text, goes only once the new one has arrived; false when the post is no longer there. */
  async function reload() {
    if (!(await readAgain())) return false
    setGeneration((current) => current + 1)
    return true
  }

  /** What is around the text, after an action: the editor and its text stay, also when it fails, which is false. */
  async function refresh() {
    try {
      return await readAgain()
    } catch (error) {
      console.error(error)
      return false
    }
  }

  return <PostEditor key={generation} {...props} post={post} readAt={readAt} onReload={reload} onRefresh={refresh} />
}

function PostEditor({
  post,
  readAt,
  tags,
  accountUrl,
  onReload,
  onRefresh,
}: {
  post: PostDetail
  readAt: number
  tags: PostTag[]
  accountUrl: string
  onReload: () => Promise<boolean>
  onRefresh: () => Promise<boolean>
}) {
  const { autosave, snapshot } = useAutosave(post)
  const images = usePostImages(post)
  const address = useAddress(post)
  const [draft, setDraft] = useState(post.draft)
  // An upload ends whenever it does: its change goes on the draft of then, not of the render it started in.
  const latest = useRef(post.draft)
  const [language, setLanguage] = useState<Language>("it")
  const editors = { it: useRef<MarkdownEditorHandle>(null), en: useRef<MarkdownEditorHandle>(null) }
  const alert = useRef<HTMLDivElement>(null)
  const id = useId()
  const readOnly = !post.can.edit

  useEffect(() => ignoreMissedFiles(window), [])
  const issues = snapshot.problem?.status === "invalid" ? snapshot.problem.issues : NO_ISSUES
  // What is online stays as it was published while its draft changes.
  const state = post.state === "published" && snapshot.revision !== post.revision ? "changed" : post.state
  const changed =
    !post.publication || post.publication.hasChanges || snapshot.dirty || snapshot.revision !== post.revision

  function change(next: Partial<PostDraft>) {
    const changed = { ...latest.current, ...next }
    latest.current = changed
    setDraft(changed)
    autosave.update(changed)
  }

  /** What the draft calls an image, in one language's text. */
  const textsOf = (imageId: number, lang: Language) =>
    bodyImages(draft[FIELDS[lang].body]).find((image) => image.id === imageId && image.alt)
  const altOf = (imageId: number) => (textsOf(imageId, "it") ?? textsOf(imageId, "en"))?.alt

  function reveal(issue: PostIssue) {
    const target = issue.field === "bodyIt" ? "it" : "en"
    setLanguage(target)
    // The other language's panel has to show before its editor can take the focus.
    requestAnimationFrame(() => editors[target].current?.revealLine(issue.line))
  }

  function revealText({ language: target, part, line }: TextPlace) {
    if (part === "body" && line) return reveal({ field: target === "it" ? "bodyIt" : "bodyEn", problem: "", line })
    setLanguage(target)
    // After the closing dialog has given the focus back, too.
    requestAnimationFrame(() => {
      if (part === "body") editors[target].current?.focus()
      else document.getElementById(`${id}-${target}-${part}`)?.focus()
    })
  }

  return (
    <>
      <PageBar
        width="record"
        back={{ label: "blog", link: { to: "/dashboard/web/blog" } }}
        right={
          <>
            {!readOnly && <SaveStatus snapshot={snapshot} />}
            <PostActions
              post={post}
              readAt={readAt}
              changed={changed}
              autosave={autosave}
              isUploading={() => images.getSnapshot().isUploading}
              accountUrl={accountUrl}
              unsavedSlug={address.unsaved}
              onRefresh={onRefresh}
              onReveal={revealText}
              onBlocked={() => alert.current?.scrollIntoView({ block: "center" })}
            />
          </>
        }
      />
      <PageContent width="record">
        <div className="flex flex-col gap-5">
          <RecordHeader
            title={
              <span className="wrap-anywhere">
                <PostTitle post={{ ...draft, state: snapshot.dirty ? "changed" : state }} />
              </span>
            }
            badge={<StatusBadge tone={STATE_TONES[state]}>{STATE_LABELS[state]}</StatusBadge>}
            meta={<AuthorLine post={post} accountUrl={accountUrl} />}
          />
          {readOnly && (
            <InlineAlert tone="info">
              Puoi leggere questo post, ma non modificarne il testo{post.mine ? "." : ": è di un altro autore."}
            </InlineAlert>
          )}
          <div ref={alert} className="empty:hidden">
            <SaveAlert
              snapshot={snapshot}
              draft={draft}
              onRetry={() => void autosave.retry()}
              onReload={onReload}
              onReveal={reveal}
              readOnly={readOnly}
            />
          </div>
          <PublicationNotices post={post} changed={changed} />
          <Tabs.Root value={language} onValueChange={(value: Language) => setLanguage(value)}>
            <Tabs.List
              aria-label="Lingua del testo"
              className="flex gap-1 border-b border-(--pn-line) max-shell:-mx-4 max-shell:px-4"
            >
              {LANGUAGES.map((lang) => (
                <LanguageTab
                  key={lang}
                  lang={lang}
                  missing={missingIn(lang, draft)}
                  problems={issues.filter((issue) => issue.field === FIELDS[lang].body).length}
                />
              ))}
            </Tabs.List>
            {LANGUAGES.map((lang) => (
              // Both stay mounted, so each keeps its cursor and its undo history.
              <Tabs.Panel key={lang} value={lang} keepMounted tabIndex={-1} className="pt-5 outline-none">
                <LanguagePanel
                  id={`${id}-${lang}`}
                  lang={lang}
                  draft={draft}
                  images={images}
                  textsOf={textsOf}
                  onChange={change}
                  readOnly={readOnly}
                  shown={language === lang}
                  issues={issues}
                  notice={
                    // The alert is up the page, out of sight of whoever is writing.
                    !readOnly &&
                    (snapshot.problem || snapshot.status === "stale") && (
                      <button
                        type="button"
                        className={cn(inlineLink, "text-[13px]")}
                        onClick={() => alert.current?.scrollIntoView({ block: "center" })}
                      >
                        Non salvato: vedi perché
                      </button>
                    )
                  }
                  handle={editors[lang]}
                />
              </Tabs.Panel>
            ))}
          </Tabs.Root>
          <CoverCard
            id={id}
            cover={draft.cover}
            images={images}
            altOf={altOf}
            onChange={(cover) => change({ cover })}
            readOnly={readOnly}
          />
          <SectionCard title="Indirizzo e tag">
            <div className="grid gap-5 shell:grid-cols-2">
              <SlugField
                id={`${id}-slug`}
                post={post}
                titleIt={draft.titleIt}
                autosave={autosave}
                address={address}
                onRefresh={onRefresh}
              />
              <FormField
                label="Tag"
                htmlFor={`${id}-tags`}
                hint={readOnly ? undefined : "Aiutano a trovare il post nel blog."}
              >
                <TagPicker
                  id={`${id}-tags`}
                  tags={withPostTags(tags, post.tags)}
                  value={draft.tagIds}
                  onChange={(tagIds) => change({ tagIds })}
                  readOnly={readOnly}
                />
              </FormField>
            </div>
          </SectionCard>
        </div>
      </PageContent>
      <LeaveGuard dirty={snapshot.dirty} images={images} flush={autosave.flush} />
    </>
  )
}

const NO_ISSUES: PostIssue[] = []

/** The list was read next to the post, so a tag created in between is only in one of them. */
function withPostTags(tags: PostTag[], own: PostTag[]) {
  return [...tags, ...own.filter((tag) => !tags.some((other) => other.id === tag.id))]
}

function AuthorLine({ post, accountUrl }: { post: PostDetail; accountUrl: string }) {
  const link = (text: string) => (
    <a href={accountUrl} target="_blank" rel="noreferrer" className={inlineLink}>
      {text}
    </a>
  )
  if (!post.author.name)
    return post.mine ? (
      <>Non hai un nome: sul sito il post non avrebbe un autore. {link("Aggiungilo in PoliNetwork Auth")}</>
    ) : (
      "L’autore non ha un nome in PoliNetwork Auth: sul sito il post non lo mostrerebbe."
    )
  return (
    <>
      Sul sito: di <Sensitive>{post.author.name}</Sensitive>
      {post.mine && <> · {link("Cambia nome in PoliNetwork Auth")}</>}
    </>
  )
}

const SAVE_STATUS = {
  saved: { text: "Salvato", icon: <Check aria-hidden className="size-4 text-(--pn-success-fg)" /> },
  pending: { text: "Modifiche da salvare", icon: <PencilLine aria-hidden className="size-4" /> },
  saving: { text: "Salvataggio…", icon: <Spinner /> },
  retrying: { text: "Non salvato", icon: <CloudOff aria-hidden className="size-4 text-(--pn-danger-fg)" /> },
  rejected: { text: "Non salvato", icon: <CircleAlert aria-hidden className="size-4 text-(--pn-danger-fg)" /> },
  stale: { text: "Non salvato", icon: <CircleAlert aria-hidden className="size-4 text-(--pn-danger-fg)" /> },
} satisfies Record<AutosaveSnapshot["status"], { text: string; icon: ReactNode }>

/** Not announced at every save: what needs attention is in `SaveAlert`. */
function SaveStatus({ snapshot }: { snapshot: AutosaveSnapshot }) {
  const { text, icon } = SAVE_STATUS[snapshot.status]
  return (
    <span className="inline-flex h-10 items-center gap-1.5 text-[13px] text-(--pn-fg-muted)">
      {icon}
      {text}
    </span>
  )
}

/** Why the text isn't saved and what to do. The text itself always stays on the page. */
function SaveAlert({
  snapshot,
  draft,
  onRetry,
  onReload,
  onReveal,
  readOnly,
}: {
  snapshot: AutosaveSnapshot
  draft: PostDraft
  onRetry: () => void
  onReload: () => Promise<boolean>
  onReveal: (issue: PostIssue) => void
  readOnly: boolean
}) {
  const [reloading, setReloading] = useState(false)
  const copy = (
    <Button
      variant="outline"
      size="sm"
      className={buttonMotion}
      onClick={() =>
        void copyText(draftText(draft)).then(
          () => appToast.success("Testo copiato"),
          (error) => {
            console.error(error)
            appToast.error("Il testo non è stato copiato. Selezionalo e copialo a mano.")
          }
        )
      }
    >
      Copia il testo
    </Button>
  )

  async function reload() {
    setReloading(true)
    try {
      if (await onReload()) return
      appToast.error(refusalText("POST_NOT_FOUND"))
    } catch (error) {
      console.error(error)
      appToast.error("Il post non si è ricaricato. Riprova.")
    }
    setReloading(false)
  }

  if (snapshot.status === "stale" && readOnly)
    return (
      <InlineAlert
        tone="warning"
        action={
          <LoadingButton pending={reloading} onClick={reload}>
            Ricarica il post
          </LoadingButton>
        }
      >
        <strong className="font-semibold">Il testo è cambiato</strong> da quando hai aperto questa pagina: ricarica e
        riguardalo prima di decidere.
      </InlineAlert>
    )
  if (snapshot.status === "stale")
    return (
      <InlineAlert
        tone="warning"
        action={
          <>
            {copy}
            <LoadingButton pending={reloading} onClick={reload}>
              Ricarica il post
            </LoadingButton>
          </>
        }
      >
        <strong className="font-semibold">Il post è cambiato altrove</strong>, in un’altra scheda o da un’altra persona,
        e qui non si salva più per non sovrascriverlo.
        {snapshot.dirty && " Copia il tuo testo, ricarica e rimetti quello che serve."}
      </InlineAlert>
    )
  const { problem } = snapshot
  if (problem?.status === "failed")
    return (
      <InlineAlert
        tone="warning"
        action={
          <>
            {copy}
            <Button
              variant="outline"
              size="sm"
              className={buttonMotion}
              disabled={snapshot.status === "saving"}
              onClick={onRetry}
            >
              Riprova ora
            </Button>
          </>
        }
      >
        <strong className="font-semibold">Il testo non è salvato.</strong> Forse manca la connessione: tieni aperta
        questa pagina e continua pure a scrivere, il salvataggio riprova da solo.
      </InlineAlert>
    )
  if (problem?.status === "refused")
    return (
      <InlineAlert action={copy}>
        <strong className="font-semibold">Il testo non è salvato.</strong> {refusalText(problem.reason)}
      </InlineAlert>
    )
  if (problem?.status === "invalid")
    return (
      <InlineAlert>
        <strong className="font-semibold">Il testo non è salvato</strong>: si salverà da solo quando correggi quello che
        un post non può contenere.
        <ul className="mt-1.5 flex flex-col gap-1">
          {problem.issues.map((issue) => (
            <li key={`${issue.field}-${issue.line}-${issue.problem}`}>
              <button type="button" className={inlineLink} onClick={() => onReveal(issue)}>
                {LANGUAGE_LABELS[issue.field === "bodyIt" ? "it" : "en"]}, riga {issue.line}
              </button>
              : {problemText(issue.problem)}
            </li>
          ))}
        </ul>
      </InlineAlert>
    )
  return null
}

/** Both languages' texts, to paste elsewhere. */
function draftText(draft: PostDraft) {
  return LANGUAGES.map((lang) => [draft[FIELDS[lang].title], draft[FIELDS[lang].summary], draft[FIELDS[lang].body]])
    .map((parts) => parts.filter((part) => part.trim()).join("\n\n"))
    .filter(Boolean)
    .join("\n\n---\n\n")
}

function LanguageTab({ lang, missing, problems }: { lang: Language; missing: string[]; problems: number }) {
  return (
    <Tabs.Tab
      value={lang}
      className="-mb-px flex min-w-0 cursor-default flex-col items-start gap-0.5 rounded-t-(--pn-r-3) border-b-2 border-transparent px-3 pt-1.5 pb-2 text-left text-(--pn-fg-muted) transition-[color,border-color] duration-120 outline-none hover:text-(--pn-fg) focus-visible:ring-2 focus-visible:ring-(--pn-focus) data-active:border-(--pn-accent) data-active:text-(--pn-fg) max-shell:flex-1"
    >
      <span className="flex items-center gap-2 text-[14px] font-medium">
        <LanguageTag lang={lang} />
        {LANGUAGE_LABELS[lang]}
      </span>
      {problems > 0 ? (
        <span className="text-xs text-(--pn-danger-fg)">
          {problems === 1 ? "1 punto da correggere" : `${problems} punti da correggere`}
        </span>
      ) : (
        <span className={cn("text-xs", missing.length > 0 ? "text-(--pn-warning-fg)" : "text-(--pn-fg-muted)")}>
          {missing.length > 0 ? `Manca: ${missing.join(", ")}` : "Completo"}
        </span>
      )}
    </Tabs.Tab>
  )
}

function LanguagePanel({
  id,
  lang,
  draft,
  images,
  textsOf,
  onChange,
  readOnly,
  shown,
  issues,
  notice,
  handle,
}: {
  id: string
  lang: Language
  draft: PostDraft
  images: PostImages
  textsOf: Parameters<typeof useTextImages>[0]["textsOf"]
  onChange: (next: Partial<PostDraft>) => void
  readOnly: boolean
  shown: boolean
  issues: readonly PostIssue[]
  notice: ReactNode
  handle: Ref<MarkdownEditorHandle>
}) {
  const fields = FIELDS[lang]
  const title = draft[fields.title]
  const summary = draft[fields.summary]
  const body = draft[fields.body]
  /** What a narrow page shows; a wide one has room for both. */
  const [view, setView] = useState<"write" | "preview">(readOnly ? "preview" : "write")
  const editor = useRef<MarkdownEditorHandle>(null)
  const textImages = useTextImages({ images, lang, textsOf, readOnly })
  const source = usePreviewSource(body, shown)
  const own = issues.filter((issue) => issue.field === fields.body)
  const [initialBody] = useState(body)
  const [startsEmpty] = useState(!title && !summary && !body)

  useImperativeHandle(handle, () => ({
    focus() {
      setView("write")
      requestAnimationFrame(() => editor.current?.focus())
    },
    revealLine(line) {
      setView("write")
      requestAnimationFrame(() => editor.current?.revealLine(line))
    },
  }))

  const pane = "h-[max(420px,70dvh)] min-w-0 overflow-hidden rounded-(--pn-r-4) border border-(--pn-line-strong)"
  return (
    <div className="@container flex flex-col gap-5">
      <div className="grid gap-5 @min-[900px]:grid-cols-2">
        <FormField
          label="Titolo"
          htmlFor={`${id}-title`}
          counter={{ length: title.length, max: POST_LIMITS.title }}
          hint={lang === "it" && !readOnly ? "Una riga, senza Markdown." : undefined}
        >
          <Input
            id={`${id}-title`}
            lang={lang}
            value={title}
            maxLength={POST_LIMITS.title}
            readOnly={readOnly}
            // A post just created is there to be written.
            autoFocus={startsEmpty && lang === "it" && !readOnly}
            autoComplete="off"
            aria-describedby={fieldHintId(`${id}-title`)}
            className={cn(fieldControl, "read-only:bg-transparent")}
            onChange={(event) => onChange({ [fields.title]: event.target.value })}
          />
        </FormField>
        <FormField
          label="Riassunto"
          htmlFor={`${id}-summary`}
          counter={{ length: summary.length, max: POST_LIMITS.summary }}
          hint={
            lang === "it" && !readOnly ? "Una o due frasi, nell’elenco del blog e nelle anteprime dei link." : undefined
          }
        >
          <Textarea
            id={`${id}-summary`}
            lang={lang}
            value={summary}
            maxLength={POST_LIMITS.summary}
            readOnly={readOnly}
            rows={2}
            aria-describedby={fieldHintId(`${id}-summary`)}
            className={cn(fieldControl, "min-h-10 read-only:bg-transparent")}
            onChange={(event) => onChange({ [fields.summary]: event.target.value })}
          />
        </FormField>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex min-h-10 items-center justify-between gap-3 @min-[900px]:min-h-0">
          <span className="text-[13px] leading-5 font-medium text-(--pn-fg)">
            Testo
            <span className="@max-[899px]:hidden"> e anteprima</span>
          </span>
          {notice}
          <FieldCounter length={body.length} max={POST_LIMITS.body} className="ml-auto" />
          <SegmentedControl
            label="Mostra"
            value={view}
            onValueChange={setView}
            items={[
              { value: "write", label: "Scrivi" },
              { value: "preview", label: "Anteprima" },
            ]}
            className="@min-[900px]:hidden"
          />
        </div>
        <div className="grid gap-4 @min-[900px]:grid-cols-2">
          <div
            className={cn(
              pane,
              "bg-(--pn-surface) focus-within:border-(--pn-focus)",
              view === "preview" && "@max-[899px]:hidden"
            )}
          >
            <MarkdownEditor
              initialValue={initialBody}
              onChange={(value) => onChange({ [fields.body]: value })}
              label={`Testo in ${LANGUAGE_LABELS[lang].toLowerCase()}`}
              lang={lang}
              readOnly={readOnly}
              issues={own}
              {...textImages.editor}
              handle={editor}
            />
            {textImages.dialogs}
          </div>
          <section
            aria-label={`Anteprima in ${LANGUAGE_LABELS[lang].toLowerCase()}`}
            // Scrolls with the keyboard too.
            tabIndex={0}
            data-private=""
            className={cn(
              pane,
              "overflow-y-auto bg-(--pn-surface) px-5 py-4 outline-none focus-visible:border-(--pn-focus)",
              view === "write" && "@max-[899px]:hidden"
            )}
          >
            {source.trim() ? (
              <MarkdownPreview source={source} lang={lang} image={textImages.preview} />
            ) : (
              <p className="text-[14px] text-(--pn-fg-muted)">Qui vedi il testo come apparirà sul sito.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

/** The address as saved and as written in its field, which publishing doesn't save. */
function useAddress(post: PostDetail) {
  const [saved, setSaved] = useState(post.slug)
  const [value, setValue] = useState(post.slug ?? "")
  // Publishing a post without an address gives it the suggested one.
  const [loaded, setLoaded] = useState(post.slug)
  if (post.slug !== loaded) {
    setLoaded(post.slug)
    setSaved(post.slug)
    // One being written stays.
    if (value.trim() === (saved ?? "")) setValue(post.slug ?? "")
  }
  const written = value.trim()
  return { saved, setSaved, value, setValue, unsaved: written && written !== saved ? written : null }
}

/** The post's address on the website: set on its own, not with the draft, since another post may already have it. */
function SlugField({
  id,
  post,
  titleIt,
  autosave,
  address: { saved, setSaved, value, setValue },
  onRefresh,
}: {
  id: string
  post: PostDetail
  titleIt: string
  autosave: ReturnType<typeof useAutosave>["autosave"]
  address: ReturnType<typeof useAddress>
  onRefresh: () => Promise<boolean>
}) {
  const setSlug = useServerFn(setPostSlug)
  const read = useServerFn(getPost)
  const unlessPrivate = useUnlessPrivate()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const slug = value.trim()
  // The backend's suggestion avoids the addresses already taken, for the title it was made from.
  const suggestion = (titleIt === post.draft.titleIt && post.suggestedSlug) || slugFromTitle(titleIt)

  async function save(next: string) {
    const problem = slugProblem(next)
    if (problem) return setError(problem)
    setPending(true)
    setError(null)
    try {
      const answer = await autosave.withSaved((revision, signal) =>
        setSlug({ data: { id: post.id, revision, slug: next }, signal })
      )
      if (answer?.status === "saved") {
        setSaved(next)
        setValue(next)
        appToast.success("Indirizzo salvato")
        // The links to the post are made of it.
        if (post.publication) void onRefresh()
      } else if (answer?.status === "refused") {
        setError(refusalText(answer.reason))
        // The title's own address is another post's: the backend knows the next free one.
        if (answer.reason === "SLUG_TAKEN" && next === suggestion)
          setValue(
            (await read({ data: { id: post.id }, signal: AbortSignal.timeout(RELOAD_TIMEOUT_MS) }))?.suggestedSlug ??
              next
          )
      } else setError("Prima va salvato il testo: guarda l’avviso in alto.")
    } catch (caught) {
      console.error(caught)
      setError("L’indirizzo non è stato salvato. Riprova.")
    } finally {
      setPending(false)
    }
  }

  if (!post.can.setSlug)
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] leading-5 font-medium">Indirizzo</span>
        <span className="text-[14px] wrap-anywhere text-(--pn-fg-muted)">
          {saved ? <PostAddress slug={saved} post={post} /> : "Non ancora scelto"}
        </span>
        {post.publication && post.can.edit && (
          <span className="text-xs text-(--pn-fg-muted)">
            {wasOnline(post.publication)
              ? "Dopo la pubblicazione lo cambia solo chi pubblica."
              : "Il post è programmato: ora lo cambia solo chi pubblica."}
          </span>
        )}
      </div>
    )

  let hint: ReactNode = titleIt.trim()
    ? "Dal titolo non si ricava un indirizzo: scrivine uno."
    : "Scrivi il titolo italiano per averne uno suggerito."
  const address = slug || suggestion
  if (address) hint = <PostAddress slug={address} post={post} />
  if (!saved && !slug && suggestion) hint = <>Suggerito dal titolo: {hint}</>
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const next = slug || suggestion
        if (next && next !== saved) void save(next)
      }}
    >
      <FormField label="Indirizzo" htmlFor={id} hint={<span className="wrap-anywhere">{hint}</span>} error={error}>
        <div className="flex gap-2">
          <Input
            id={id}
            value={value}
            // The answer replaces the text: nothing typed meanwhile may be lost.
            readOnly={pending}
            placeholder={suggestion ? unlessPrivate(suggestion, "indirizzo-suggerito") : undefined}
            maxLength={POST_LIMITS.slug}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby={fieldHintId(id)}
            className={cn(fieldControl, "h-9 font-mono")}
            onChange={(event) => {
              setValue(event.target.value)
              setError(null)
            }}
          />
          <LoadingButton
            type="submit"
            variant="outline"
            size="default"
            className="h-9"
            pending={pending}
            disabled={(slug || suggestion || saved) === saved}
          >
            {slug || saved ? "Salva" : "Usa questo"}
          </LoadingButton>
        </div>
      </FormField>
      {wasOnline(post.publication) && slug && slug !== saved && (
        <InlineAlert tone="warning" className="mt-2">
          Il post è già stato pubblicato: il vecchio indirizzo porterà a quello nuovo.
        </InlineAlert>
      )}
    </form>
  )
}

const UNSAVED = {
  title: "Uscire senza salvare?",
  description: "Le ultime modifiche non sono salvate e vanno perse. Quello che era già salvato resta.",
  confirmLabel: "Esci senza salvare",
}
const UPLOADING = {
  title: "Interrompere il caricamento?",
  description: "Un’immagine si sta ancora caricando: se esci non sarà nel post. Il testo è salvato.",
  confirmLabel: "Esci",
}

/** Leaving saves first, and asks only when the text couldn't be saved or an image is still uploading. */
function LeaveGuard({ dirty, images, flush }: { dirty: boolean; images: PostImages; flush: () => Promise<boolean> }) {
  // Read when it is needed: an upload can start or end while the text is saved.
  const isUploading = () => images.getSnapshot().isUploading
  const blocker = useBlocker({
    async shouldBlockFn() {
      if (!dirty) return isUploading()
      const waited = new Promise<boolean>((resolve) => {
        setTimeout(() => resolve(false), LEAVE_WAIT_MS)
      })
      return !(await Promise.race([flush(), waited])) || isUploading()
    },
    enableBeforeUnload: () => dirty || isUploading(),
    withResolver: true,
  })
  return (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.()
      }}
      {...(dirty ? UNSAVED : UPLOADING)}
      cancelLabel="Continua a scrivere"
      onConfirm={async () => blocker.proceed?.()}
    />
  )
}
