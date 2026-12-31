import { useNavigate } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { FilePlus2, Newspaper, Tags } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import {
  buttonMotion,
  Chip,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FilterMenu,
  LoadingButton,
  Sensitive,
  StatusBadge,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { formatDayTime } from "@/features/regulations/regulations-format"

import { isPublicText, POST_STATE_ITEMS, postTitle, STATE_LABELS, STATE_TONES } from "./blog-format"
import { createPost, type getPosts } from "./blog.functions"
import { POST_LIMITS } from "./blog.validation"
import { PostLinksMenu } from "./post-link-list"
import { PostTitle } from "./post-title"
import { TagsDialog } from "./tags-dialog"
import type { CountedTag, PostState, PostSummary } from "./types"

const SEARCH_DELAY_MS = 300

export type PostFilters = { q: string; state?: PostState; tag?: number; page: number; size: number }

/** The search as the address holds it. */
const searchOf = (query: string) => query.trim().slice(0, POST_LIMITS.search).trim()

const columns: DataTableColumn<PostSummary>[] = [
  {
    id: "title",
    label: "Post",
    fill: true,
    minWidth: 240,
    mobile: "main",
    cell: (post) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">
          <PostTitle post={post} />
        </span>
        <span className="truncate text-xs text-(--pn-fg-muted)">
          {post.author.name ? (
            <>
              di <Sensitive>{post.author.name}</Sensitive>
            </>
          ) : (
            "Autore senza nome"
          )}
        </span>
      </span>
    ),
  },
  {
    id: "state",
    label: "Stato",
    width: 210,
    mobile: "meta",
    cell: (post) => <StatusBadge tone={STATE_TONES[post.state]}>{STATE_LABELS[post.state]}</StatusBadge>,
  },
  {
    id: "tags",
    label: "Tag",
    width: 240,
    priority: 3,
    mobile: "full",
    cell: (post) =>
      post.tags.length > 0 ? (
        <span className="flex flex-wrap gap-1">
          {post.tags.map((tag) => (
            <Chip key={tag.id} className="max-w-full">
              <span className="truncate">{tag.nameIt}</span>
            </Chip>
          ))}
        </span>
      ) : null,
  },
  {
    id: "updated",
    label: "Ultima modifica",
    width: 160,
    priority: 2,
    mobile: "meta",
    cell: (post) => <span className="whitespace-nowrap tabular-nums">{formatDayTime(post.updatedAt)}</span>,
  },
]

/**
 * Web › Blog: the posts, last changed first. Everyone's for who publishes or manages them, one's own for who only
 * writes. Search, filters and pages are the backend's and stay in the address. A row opens the editor.
 */
export function BlogPage({
  posts,
  tags,
  filters,
}: {
  posts: Awaited<ReturnType<typeof getPosts>>
  tags: CountedTag[]
  filters: PostFilters
}) {
  const navigate = useNavigate({ from: "/dashboard/web/blog/" })
  const canWrite = useCan("web:posts:write")
  const canPublish = useCan("web:posts:publish")
  const canManage = useCan("web:posts:manage")
  const seesAll = canPublish || canManage
  const unlessPrivate = useUnlessPrivate()
  const [managingTags, setManagingTags] = useState(false)
  const [query, setQuery] = useState(filters.q)
  // The search in the address wins when it changes on its own: Back, a cleared filter.
  const [shownQ, setShownQ] = useState(filters.q)
  if (filters.q !== shownQ) {
    setShownQ(filters.q)
    if (searchOf(query) === shownQ) setQuery(filters.q)
  }
  const filtered = Boolean(filters.q || filters.state || filters.tag)

  useEffect(() => {
    const q = searchOf(query)
    if (q === filters.q) return
    const timer = setTimeout(
      () => void navigate({ search: (prev) => ({ ...prev, q: q || undefined, page: undefined }), replace: true }),
      SEARCH_DELAY_MS
    )
    return () => clearTimeout(timer)
  }, [query, filters.q, navigate])

  function clearFilters() {
    setQuery("")
    void navigate({ search: {}, replace: true })
  }

  return (
    <>
      <PageBar
        description={seesAll ? "I post del sito, di tutti gli autori." : "I post che hai scritto per il sito."}
        right={
          canWrite || canManage ? (
            <>
              {canManage && (
                <Button variant="outline" className={buttonMotion} onClick={() => setManagingTags(true)}>
                  <Tags aria-hidden />
                  Tag
                </Button>
              )}
              <NewPostButton />
            </>
          ) : undefined
        }
        left={
          <Toolbar
            search={{ value: query, onChange: setQuery, placeholder: "Cerca per titolo…" }}
            filters={
              <>
                <FilterMenu
                  label="Stato"
                  allLabel="Tutti gli stati"
                  options={POST_STATE_ITEMS}
                  value={filters.state ?? null}
                  onChange={(state: PostState | null) =>
                    void navigate({
                      search: (prev) => ({ ...prev, state: state ?? undefined, page: undefined }),
                      replace: true,
                    })
                  }
                />
                {tags.length > 0 && (
                  <FilterMenu
                    label="Tag"
                    allLabel="Tutti i tag"
                    options={tags.map((tag) => ({ value: String(tag.id), label: tag.nameIt }))}
                    value={filters.tag ? String(filters.tag) : null}
                    onChange={(tag) =>
                      void navigate({
                        search: (prev) => ({ ...prev, tag: tag ? Number(tag) : undefined, page: undefined }),
                        replace: true,
                      })
                    }
                  />
                )}
              </>
            }
          />
        }
      />
      <PageContent>
        <DataTable
          locale="it"
          label="Post del blog"
          columns={columns}
          rows={posts.items}
          getRowId={(post) => post.id}
          rowLabel={(post) => (isPublicText(post) ? postTitle(post) : unlessPrivate(postTitle(post), "Post"))}
          rowHref={(post) => `/dashboard/web/blog/${post.id}`}
          // Only a post that is online has links worth sharing; without one the list has no actions column.
          actions={
            posts.items.some((post) => post.publication?.online)
              ? (post) => post.publication?.online && <PostLinksMenu post={post} />
              : undefined
          }
          actionsWidth={68}
          pagination={{
            page: filters.page,
            pageSize: filters.size,
            total: posts.total,
            onPage: (page) => void navigate({ search: (prev) => ({ ...prev, page: page > 1 ? page : undefined }) }),
            onPageSize: (size) =>
              void navigate({ search: (prev) => ({ ...prev, size, page: undefined }), replace: true }),
          }}
          empty={
            filtered ? (
              <EmptyState
                icon={Newspaper}
                title="Nessun post corrisponde"
                text="Prova con un altro titolo, stato o tag."
                action={
                  <Button variant="ghost" className={buttonMotion} onClick={clearFilters}>
                    Togli i filtri
                  </Button>
                }
              />
            ) : posts.total > 0 ? (
              <EmptyState
                icon={Newspaper}
                title="Questa pagina è vuota"
                text="I post sono meno di prima."
                action={
                  <Button variant="ghost" className={buttonMotion} onClick={clearFilters}>
                    Torna alla prima pagina
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Newspaper}
                title="Ancora nessun post"
                text={
                  canWrite || canManage
                    ? "Un post nuovo è una bozza: la vedi solo tu e chi pubblica."
                    : "Quando qualcuno ne scrive uno, lo trovi qui."
                }
              />
            )
          }
        />
      </PageContent>
      {managingTags && (
        <TagsDialog
          tags={tags}
          onOpenChange={setManagingTags}
          onDeleted={async (id) => {
            // Left in the filter it would match nothing, without a name to say so.
            if (id === filters.tag)
              await navigate({ search: (prev) => ({ ...prev, tag: undefined, page: undefined }), replace: true })
          }}
        />
      )}
    </>
  )
}

/** Creates the draft at once and opens it: a post starts empty and saves itself. */
function NewPostButton() {
  const navigate = useNavigate()
  const create = useServerFn(createPost)
  const [pending, setPending] = useState(false)
  // Kept until it works: a second press after a lost answer finds the same post.
  const id = useRef<string | null>(null)

  async function start() {
    id.current ??= crypto.randomUUID()
    setPending(true)
    try {
      const post = await create({ data: { id: id.current } })
      await navigate({ to: "/dashboard/web/blog/$postId", params: { postId: post.id } })
      id.current = null
    } catch (error) {
      console.error(error)
      appToast.error("Il post non è stato creato. Riprova.")
    } finally {
      setPending(false)
    }
  }

  return (
    <LoadingButton size="default" pending={pending} onClick={start}>
      <FilePlus2 aria-hidden />
      Nuovo post
    </LoadingButton>
  )
}
