import { DragDropProvider } from "@dnd-kit/react"
import { useSortable } from "@dnd-kit/react/sortable"
import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CircleQuestionMark, FolderPlus, GripVertical, Pencil, Plus, Trash2 } from "lucide-react"
import { useReducedMotion } from "motion/react"
import { useDeferredValue, useRef, useState } from "react"
import { flushSync } from "react-dom"

import {
  buttonMotion,
  ConfirmDialog,
  EmptyState,
  Hint,
  IconButton,
  RowActions,
  useEditSlot,
  useFocusAfterRemoval,
} from "@/components/primitives"
import { appToast, Count, PageBar, PageContent, SearchField, useCan } from "@/components/shell"
import { Accordion } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import type { FAQItem, FAQs } from "@/lib/api/types"
import { errorHasCode } from "@/lib/errors"
import { formatNumber, pluralize } from "@/lib/format"
import { useScrollToLinked } from "@/lib/use-url-query"
import { cn } from "@/lib/utils"

import { droppedOrder, inOrder } from "../documents/documents-page"
import { DropSettle } from "../projects/projects-page"
import { FaqCategoryDialog } from "./faq-category-dialog"
import { FAQCategoryIcon } from "./faq-icon"
import { EditableFaq, EMPTY_FAQ, type FaqInput, FaqRow, toFaqInput } from "./faq-items"
import { addFAQ, deleteFAQ, deleteFAQCategory, editFAQ, reorderFAQCategories, reorderFAQs } from "./faqs.functions"

/** A category, and each of its FAQs, with the `id` the shared reorder helpers key on. */
type FaqCategory = Omit<FAQs[number], "faqs"> & { id: number; faqs: Array<FAQItem & { id: number }> }

const SORT_TRANSITION = { duration: 160, easing: "cubic-bezier(0.45, 0, 0.2, 1)", idle: false }
const CATEGORY_GROUP = "faq-categories"

function noop() {}

type Order = { scope: "categories" | number; ids: number[] }

/** `faqId` of the unsaved item appended by "Add FAQ". */
const DRAFT_ID = -1

function matches(faq: FAQItem, query: string) {
  const needle = query.toLocaleLowerCase()
  return [faq.titleIt, faq.titleEn, faq.descriptionIt, faq.descriptionEn].some((text) =>
    text.toLocaleLowerCase().includes(needle)
  )
}

type CategoryDialogState = { key: number; category: FaqCategory | null }

/**
 * FAQs: one category at a time, an accordion of IT/EN questions edited inline. `linkedId` is the question a link names
 * (`?faq=`): the page opens on it.
 */
export function FAQsPage({ categories: loaded, linkedId }: { categories: FAQs; linkedId: number | null }) {
  const router = useRouter()
  const addFAQFn = useServerFn(addFAQ)
  const editFAQFn = useServerFn(editFAQ)
  const deleteFAQFn = useServerFn(deleteFAQ)
  const reorderFAQsFn = useServerFn(reorderFAQs)
  const deleteCategoryFn = useServerFn(deleteFAQCategory)
  const reorderCategoriesFn = useServerFn(reorderFAQCategories)
  const canWrite = useCan("web:content:write")

  // The order shown for each scope while its reorder is saving; cleared (back to the loader data) once it settles.
  const [optimistic, setOptimistic] = useState<ReadonlyMap<Order["scope"], number[]>>(new Map())
  // The latest request per scope: a newer reorder of the same list supersedes it, one of another list doesn't.
  const reorderRequest = useRef(new Map<Order["scope"], number>())
  // Saved orders survive a failed reload, but must yield to the next successful reload.
  const savedOrders = useRef(new Map<Order["scope"], number>())
  const reorderCount = useRef(0)
  const reorderQueue = useRef<Promise<unknown>>(Promise.resolve())

  const categories: FaqCategory[] = inOrder(
    loaded.map((item) => ({
      ...item,
      id: item.categoryId,
      faqs: inOrder(
        item.faqs.map((faq) => ({ ...faq, id: faq.faqId })),
        optimistic.get(item.categoryId)
      ),
    })),
    optimistic.get("categories")
  )
  const linkedCategory = loaded.find((item) => item.faqs.some((faq) => faq.faqId === linkedId))
  const [syncedLink, setSyncedLink] = useState(linkedId)
  const [selectedId, setSelectedId] = useState(linkedCategory?.categoryId ?? null)
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query.trim())
  const [openIds, setOpenIds] = useState<number[]>(linkedId === null ? [] : [linkedId])
  const [saving, setSaving] = useState(false)
  const edit = useEditSlot<number>("FAQ", saving)
  const editDirty = useRef(false)
  // Another link to this page, while it is open: an edit in progress keeps its place.
  if (linkedId !== syncedLink) {
    setSyncedLink(linkedId)
    if (linkedId !== null && linkedCategory && edit.editingId === null) {
      setSelectedId(linkedCategory.categoryId)
      setOpenIds([linkedId])
      setQuery("")
    }
  }
  useScrollToLinked(linkedId === null ? null : `faq-${linkedId}`)
  const [categoryDialog, setCategoryDialog] = useState<CategoryDialogState>({ key: 0, category: null })
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const [deleteCategoryOpen, setDeleteCategoryOpen] = useState(false)
  const [deletingFaq, setDeletingFaq] = useState<FAQItem | null>(null)
  const [deleteFaqOpen, setDeleteFaqOpen] = useState(false)
  const faqFocus = useFocusAfterRemoval<HTMLDivElement>("[data-slot=accordion-item]")

  const category = categories.find((item) => item.categoryId === selectedId) ?? categories[0] ?? null
  const faqs = category?.faqs ?? []
  const visible = deferredQuery
    ? faqs.filter((faq) => faq.faqId === edit.editingId || matches(faq, deferredQuery))
    : faqs
  const drafting = edit.editingId === DRAFT_ID && category !== null
  // The questions drag only as the whole list: not while a search hides some, nor while one is being edited.
  const faqsSortable = canWrite && !deferredQuery && edit.editingId === null && faqs.length > 1

  function selectCategory(categoryId: number) {
    if (categoryId === category?.categoryId) return
    // A dirty edit asks "Discard changes?" first; the category switches only once the user discards.
    edit.start(null, editDirty.current, () => {
      editDirty.current = false
      setSelectedId(categoryId)
      setOpenIds([])
    })
  }

  async function refresh(saved = true) {
    const completed = new Map(savedOrders.current)
    try {
      await router.invalidate({ sync: true })
      // invalidate() resolves even when a loader fails: keep the saved order until a reload really succeeded.
      if (router.state.matches.some((match) => match.status === "error" || match.status === "notFound")) {
        throw new Error("Couldn't load the latest FAQs.")
      }
      for (const [scope, request] of completed) {
        if (savedOrders.current.get(scope) === request && reorderRequest.current.get(scope) === request) {
          savedOrders.current.delete(scope)
          clearOptimistic(scope)
        }
      }
      return true
    } catch (error) {
      console.error(error)
      appToast.warning(
        saved
          ? "Your change was saved, but the latest FAQs could not be loaded."
          : "The latest FAQs could not be loaded. Reload the page."
      )
      return false
    }
  }

  /** Reorders run one at a time, in the order they were made; only the latest one clears or reverts the order shown. */
  function reorder(scope: Order["scope"], ids: number[]) {
    reorderCount.current += 1
    const request = reorderCount.current
    reorderRequest.current.set(scope, request)
    savedOrders.current.delete(scope)
    flushSync(() => {
      // Keep the category shown when it is the first one by default and moves away from the top.
      if (scope === "categories" && category && category.categoryId !== selectedId) setSelectedId(category.categoryId)
      setOptimistic((current) => new Map(current).set(scope, ids))
    })
    const operation = reorderQueue.current.then(() =>
      scope === "categories"
        ? reorderCategoriesFn({ data: { ids } })
        : reorderFAQsFn({ data: { categoryId: scope, ids } })
    )
    // The caller handles the failure; the queue only needs to know it settled.
    reorderQueue.current = operation.then(noop, noop)
    void settleReorder(scope, operation, request)
  }

  async function settleReorder(scope: Order["scope"], operation: Promise<unknown>, request: number) {
    try {
      await operation
    } catch (error) {
      console.error(error)
      if (reorderRequest.current.get(scope) !== request) return
      clearOptimistic(scope)
      appToast.error(
        errorHasCode(error, "INVALID_ORDER")
          ? "The list changed while you were reordering it. Reload and try again."
          : scope === "categories"
            ? "Couldn't save the category order."
            : "Couldn't save the FAQ order."
      )
      void refresh(false)
      return
    }
    if (reorderRequest.current.get(scope) !== request) return
    savedOrders.current.set(scope, request)
    await refresh()
  }

  function clearOptimistic(scope: Order["scope"]) {
    setOptimistic((current) => {
      const next = new Map(current)
      next.delete(scope)
      return next
    })
  }

  function openCategoryDialog(target: FaqCategory | null) {
    setCategoryDialog((current) => ({ key: current.key + 1, category: target }))
    setCategoryDialogOpen(true)
  }

  function startEdit(faqId: number) {
    edit.start(faqId, editDirty.current)
  }

  function finishEdit(savedId: number | null) {
    edit.stop()
    editDirty.current = false
    if (savedId !== null) setOpenIds((current) => (current.includes(savedId) ? current : [...current, savedId]))
  }

  async function saveFaq(faqId: number, categoryId: number, input: FaqInput) {
    setSaving(true)
    try {
      let savedId = faqId
      try {
        if (faqId === DRAFT_ID) {
          savedId = (await addFAQFn({ data: { ...input, categoryId } })).id
        } else {
          await editFAQFn({ data: { id: faqId, ...input, categoryId } })
        }
      } catch (error) {
        console.error(error)
        throw new Error("Couldn't save the FAQ.")
      }
      await refresh()
      finishEdit(savedId)
    } finally {
      setSaving(false)
    }
  }

  const addFaqButton =
    categories.length === 0 ? (
      <Hint label="Create a category first">
        <span tabIndex={0} aria-label="Add FAQ (create a category first)" className="inline-flex rounded-(--pn-r-3)">
          {/* The Hint's span sits between the header and the button, so it takes the header's 40px itself. */}
          <Button size="sm" disabled className={cn(buttonMotion, "h-10 px-3.5 text-[14px]")}>
            <Plus aria-hidden data-icon="inline-start" />
            Add FAQ
          </Button>
        </span>
      </Hint>
    ) : (
      <Button size="sm" className={buttonMotion} onClick={() => startEdit(DRAFT_ID)}>
        <Plus aria-hidden data-icon="inline-start" />
        Add FAQ
      </Button>
    )

  // The page primary stays in the header bar; the empty state repeats it as outline.
  const emptyAddFaqButton = (
    <Button variant="outline" size="sm" className={buttonMotion} onClick={() => startEdit(DRAFT_ID)}>
      <Plus aria-hidden data-icon="inline-start" />
      Add FAQ
    </Button>
  )

  const totalFaqs = categories.reduce((sum, item) => sum + item.faqs.length, 0)

  const faqList = (
    <div
      ref={faqFocus.surfaceRef}
      tabIndex={-1}
      className="overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)"
    >
      {category === null ? (
        <EmptyState
          icon={CircleQuestionMark}
          title="No categories yet"
          // No action here: writers have "Add category" at the end of the category list beside it.
          text="Create a category to start adding FAQs."
        />
      ) : visible.length === 0 && !drafting ? (
        deferredQuery ? (
          <EmptyState
            icon={CircleQuestionMark}
            title="No FAQs match"
            text="Try a different question or keyword."
            action={
              <Button variant="ghost" size="sm" className={buttonMotion} onClick={() => setQuery("")}>
                Clear search
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={CircleQuestionMark}
            title="No FAQs in this category"
            text="Add the first question and answer."
            action={canWrite ? emptyAddFaqButton : undefined}
          />
        )
      ) : (
        <DragDropProvider
          onDragEnd={(event) => {
            const ordered = droppedOrder(event, faqs)
            if (ordered)
              reorder(
                category.categoryId,
                ordered.map((item) => item.id)
              )
          }}
        >
          <DropSettle />
          <Accordion multiple value={openIds} onValueChange={(next) => setOpenIds(next.map(Number))}>
            {visible.map((faq, index) =>
              faq.faqId === edit.editingId ? (
                <EditableFaq
                  key={faq.faqId}
                  faqId={faq.faqId}
                  initial={toFaqInput(faq)}
                  dirtyRef={editDirty}
                  onCancel={() => finishEdit(null)}
                  onSave={(input) => saveFaq(faq.faqId, category.categoryId, input)}
                />
              ) : (
                <FaqRow
                  key={faq.faqId}
                  faq={faq}
                  canWrite={canWrite}
                  sortable={faqsSortable ? { index, group: `faqs-${category.categoryId}` } : undefined}
                  onEdit={() => startEdit(faq.faqId)}
                  onDelete={(trigger) => {
                    faqFocus.capture(trigger)
                    setDeletingFaq(faq)
                    setDeleteFaqOpen(true)
                  }}
                />
              )
            )}
            {drafting && (
              <EditableFaq
                key={`draft-${category.categoryId}`}
                faqId={DRAFT_ID}
                initial={EMPTY_FAQ}
                dirtyRef={editDirty}
                onCancel={() => finishEdit(null)}
                onSave={(input) => saveFaq(DRAFT_ID, category.categoryId, input)}
              />
            )}
          </Accordion>
        </DragDropProvider>
      )}
    </div>
  )

  return (
    <>
      <PageBar
        description={`${pluralize(totalFaqs, "question")} in ${pluralize(categories.length, "category")}, in Italian and English, shown on the website in this order${canWrite ? " — drag to reorder" : ""}`}
        right={canWrite ? addFaqButton : undefined}
      />
      <PageContent>
        <div className="grid items-start gap-5 min-[1100px]:grid-cols-[260px_minmax(0,1fr)]">
          {categories.length > 0 || canWrite ? (
            <DragDropProvider
              onDragEnd={(event) => {
                const ordered = droppedOrder(event, categories)
                if (ordered)
                  reorder(
                    "categories",
                    ordered.map((item) => item.id)
                  )
              }}
            >
              <DropSettle />
              <CategoryList
                categories={categories}
                currentId={category?.categoryId ?? null}
                sortable={canWrite && categories.length > 1}
                onSelect={selectCategory}
                onAdd={canWrite ? () => openCategoryDialog(null) : undefined}
              />
            </DragDropProvider>
          ) : null}

          <div className="flex min-w-0 flex-col gap-3.5">
            {category ? (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex min-w-55 flex-1 items-center gap-2.5">
                  <span className="grid size-9.5 shrink-0 place-items-center rounded-[9px] border border-(--pn-line) bg-(--pn-muted) text-(--pn-fg)">
                    <FAQCategoryIcon icon={category.icon} aria-hidden className="size-4.5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <h2 className="truncate text-[18px] leading-6 font-semibold">{category.titleIt}</h2>
                    <span className="truncate text-[13px] text-(--pn-fg-muted)">
                      <span lang="en">{category.titleEn}</span>, {pluralize(faqs.length, "FAQ")}
                    </span>
                  </div>
                  {canWrite ? (
                    <RowActions className="max-shell:ml-0">
                      <IconButton
                        label="Edit category"
                        ariaLabel={`Edit ${category.titleIt}`}
                        icon={Pencil}
                        onClick={() => openCategoryDialog(category)}
                      />
                      <IconButton
                        label="Delete category"
                        ariaLabel={`Delete ${category.titleIt}`}
                        icon={Trash2}
                        tone="danger"
                        onClick={() => setDeleteCategoryOpen(true)}
                      />
                    </RowActions>
                  ) : null}
                </div>
                <div className="flex flex-[1_1_260px] items-center gap-3 shell:max-w-80">
                  <SearchField value={query} onChange={setQuery} placeholder="Search questions…" className="flex-1" />
                  {deferredQuery ? <Count value={visible.length} total={faqs.length} noun="FAQ" /> : null}
                </div>
              </div>
            ) : null}
            {faqList}
          </div>
        </div>
      </PageContent>

      {edit.discardDialog}
      {canWrite && (
        <FaqCategoryDialog
          key={categoryDialog.key}
          open={categoryDialogOpen}
          onOpenChange={setCategoryDialogOpen}
          category={categoryDialog.category}
          onSaved={async (categoryId) => {
            await refresh()
            // A new category opens unless that would drop an edit in progress.
            if (edit.editingId === null) setSelectedId(categoryId)
          }}
        />
      )}
      <ConfirmDialog
        open={deleteCategoryOpen}
        onOpenChange={setDeleteCategoryOpen}
        title="Delete category?"
        description={`${category?.titleIt ?? "This category"} and all its FAQs are deleted. This cannot be undone.`}
        confirmLabel="Delete category"
        onConfirm={async () => {
          if (!category) return
          try {
            await deleteCategoryFn({ data: { id: category.categoryId } })
          } catch (error) {
            console.error(error)
            throw new Error(
              errorHasCode(error, "FEATURED_FAQ")
                ? "A question in this category is featured on the freshman page. Replace it in Web › Freshman first."
                : "Couldn't delete the category."
            )
          }
          edit.stop()
          editDirty.current = false
          setSelectedId(null)
          setOpenIds([])
          await refresh()
          appToast.success("Category deleted.")
        }}
      />
      <ConfirmDialog
        open={deleteFaqOpen}
        onOpenChange={setDeleteFaqOpen}
        title="Delete FAQ?"
        description="The question and both answers are deleted."
        finalFocus={faqFocus.target}
        confirmLabel="Delete FAQ"
        onConfirm={async () => {
          if (!deletingFaq) return
          try {
            await deleteFAQFn({ data: { id: deletingFaq.faqId } })
          } catch (error) {
            console.error(error)
            throw new Error(
              errorHasCode(error, "FEATURED_FAQ")
                ? "This question is featured on the freshman page. Replace it in Web › Freshman first."
                : "Couldn't delete the FAQ."
            )
          }
          await refresh()
          setOpenIds((current) => current.filter((id) => id !== deletingFaq.faqId))
          appToast.success("FAQ deleted.")
        }}
      />
    </>
  )
}

type CategoryListProps = {
  categories: FaqCategory[]
  currentId: number | null
  sortable: boolean
  onSelect: (categoryId: number) => void
  /** Without write access there is no "Add category". */
  onAdd?: () => void
}

/**
 * The categories as a list beside the questions (icon, Italian title, FAQ count); below 1100px a scrolling row of
 * pills. Writers drag them to reorder. The current one is marked with `aria-current`.
 */
function CategoryList({ categories, currentId, sortable, onSelect, onAdd }: CategoryListProps) {
  return (
    <nav
      aria-label="FAQ categories"
      className="flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] max-shell:-mx-4 max-shell:px-4 min-[1100px]:flex-col min-[1100px]:gap-0.5 min-[1100px]:rounded-(--pn-r-5) min-[1100px]:border min-[1100px]:border-(--pn-line) min-[1100px]:bg-(--pn-surface) min-[1100px]:p-2"
    >
      <p className="px-3 pt-2 pb-1.5 text-xs font-medium text-(--pn-fg-muted) max-[1099px]:hidden">Categories</p>
      {categories.map((item, index) => (
        <CategoryButton
          key={item.categoryId}
          category={item}
          index={index}
          current={item.categoryId === currentId}
          sortable={sortable}
          onSelect={() => onSelect(item.categoryId)}
        />
      ))}
      {onAdd ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={onAdd}
          className={cn(
            buttonMotion,
            "h-9 shrink-0 rounded-full border border-dashed border-(--pn-line-strong) text-(--pn-fg-muted) hover:border-(--pn-hover-line) hover:text-(--pn-fg) min-[1100px]:mt-1.5 min-[1100px]:h-10 min-[1100px]:rounded-(--pn-r-3)"
          )}
        >
          <FolderPlus aria-hidden data-icon="inline-start" />
          Add category
        </Button>
      ) : null}
    </nav>
  )
}

type CategoryButtonProps = {
  category: FaqCategory
  index: number
  current: boolean
  sortable: boolean
  onSelect: () => void
}

type SortableRefs = {
  itemRef: (element: Element | null) => void
  handleRef: (element: Element | null) => void
  lifted: boolean
}

/** Read-only users get a plain button: dnd-kit marks every registered item as a disabled drag source otherwise. */
function CategoryButton(props: CategoryButtonProps) {
  return props.sortable ? <SortableCategoryButton {...props} /> : <CategoryPill {...props} />
}

function SortableCategoryButton(props: CategoryButtonProps) {
  const reduceMotion = useReducedMotion()
  // Only the grip drags (a pointer after 5px, touch after a 250ms press, the keyboard with Space/Enter), so the
  // category button keeps selecting with Enter/Space.
  const { ref, handleRef, isDragging, isDropping } = useSortable({
    id: props.category.id,
    index: props.index,
    group: CATEGORY_GROUP,
    transition: reduceMotion ? null : SORT_TRANSITION,
  })
  return <CategoryPill {...props} sortableRefs={{ itemRef: ref, handleRef, lifted: isDragging || isDropping }} />
}

function CategoryPill({
  category,
  current,
  onSelect,
  sortableRefs,
}: CategoryButtonProps & { sortableRefs?: SortableRefs }) {
  return (
    <div
      ref={sortableRefs?.itemRef}
      className={cn(
        "group/cat relative flex shrink-0 rounded-full min-[1100px]:w-full min-[1100px]:rounded-[9px]",
        sortableRefs?.lifted && "z-10 bg-(--pn-surface) shadow-(--pn-shadow-float)"
      )}
    >
      {sortableRefs ? (
        <button
          ref={sortableRefs.handleRef}
          type="button"
          aria-label={`Reorder ${category.titleIt}`}
          className="absolute inset-y-0 left-0 z-1 flex w-8 cursor-grab items-center justify-center rounded-l-full text-(--pn-fg-subtle) outline-offset-[-2px] select-none group-hover/cat:text-(--pn-fg-muted) active:cursor-grabbing min-[1100px]:rounded-l-[9px]"
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
      ) : null}
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        onClick={onSelect}
        className={cn(
          "relative flex h-9 w-full items-center gap-2.5 rounded-full border border-(--pn-line) bg-(--pn-surface) px-3 text-[14px] font-medium whitespace-nowrap text-(--pn-fg-muted) transition-[background-color,color] duration-120 hover:text-(--pn-fg) min-[1100px]:h-11 min-[1100px]:rounded-[9px] min-[1100px]:border-0 min-[1100px]:bg-transparent min-[1100px]:hover:bg-(--pn-hover)",
          current &&
            "text-(--pn-fg) min-[1100px]:bg-(--pn-muted) min-[1100px]:shadow-[inset_0_0_0_1px_var(--pn-line-strong)] max-[1099px]:border-(--pn-line-strong) max-[1099px]:bg-(--pn-muted) max-[1099px]:text-(--pn-fg)",
          sortableRefs && "pl-8"
        )}
      >
        <FAQCategoryIcon
          icon={category.icon}
          aria-hidden
          className={cn("size-4.5 shrink-0", current ? "text-(--pn-accent)" : "text-(--pn-fg-muted)")}
        />
        <span className="min-w-0 truncate">{category.titleIt}</span>
        <span className="ml-auto font-mono text-xs font-normal text-(--pn-fg-muted) tabular-nums max-[1099px]:ml-1">
          {formatNumber(category.faqs.length)}
        </span>
      </button>
    </div>
  )
}
