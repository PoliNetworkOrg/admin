import { AppWindow } from "lucide-react"

import { serviceById } from "@/components/shell/nav"
import { ServiceGlyph } from "@/components/shell/service-glyph"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

import { kindSection, searchKind, type SearchKindId } from "./search-kinds"
import { type Category, categoryKind, categoryNames, matchesIn, type SearchView } from "./search-view"

const adminsIcon = serviceById("people").sections.find((section) => section.id === "admins")?.icon

/** A category's own mark: a platform's logo, or its section's icon. */
export function CategoryGlyph({ category, className }: { category: Exclude<Category, "all">; className?: string }) {
  const kind = categoryKind(category)
  const own = category === "pages" ? AppWindow : category === "admins" ? adminsIcon : undefined
  const { service, section } = kindSection(kind)
  const Icon = own ?? (service.logo || searchKind(kind).serviceIcon ? null : section?.icon)
  if (!Icon) return <ServiceGlyph service={service} className={className} />
  return <Icon aria-hidden strokeWidth={1.75} className={cn("shrink-0", className)} />
}

const button =
  "inline-flex h-9 shrink-0 items-center gap-2 rounded-(--pn-r-full) border border-(--pn-line) bg-(--pn-surface) px-3.5 text-[13px] font-medium whitespace-nowrap text-(--pn-fg) transition-[background-color,border-color,color] duration-120 hover:border-(--pn-hover-line) hover:bg-(--pn-accent-soft) hover:text-(--pn-accent) aria-pressed:border-transparent aria-pressed:bg-(--pn-accent-solid) aria-pressed:text-(--pn-accent-solid-fg)"

/** More matching categories than this say the text is still too short to choose one: the buttons would only be noise. */
const FEW = 6

/**
 * The categories as buttons under the field, with how many results each holds: only once the text leaves a few
 * of them to choose from. The one that is on narrows the results to it and always shows, to be pressed again and search
 * everything.
 */
export function CategoryButtons({ view, kinds }: { view: SearchView; kinds: readonly SearchKindId[] }) {
  const { category, hits, searching, settled } = view
  const matching = kinds
    .flatMap((kind): Exclude<Category, "all">[] => (kind === "people" ? [kind, "admins"] : [kind]))
    .map((each) => ({ each, current: category === each, count: matchesIn(hits, each)?.length ?? 0 }))
    .filter(({ current, count }) => current || (searching && count > 0))
  // One alone holds every result already. While lists still load, the few there are may become many.
  const choice = settled && matching.length > 1 && matching.length <= FEW
  const shown = choice ? matching : matching.filter(({ current }) => current)
  if (shown.length === 0) return null
  return (
    <nav
      aria-label="Search in"
      className="flex shrink-0 [scrollbar-width:none] gap-2 max-shell:-mx-2 max-shell:overflow-x-auto max-shell:overscroll-x-contain max-shell:px-2 shell:flex-wrap [&::-webkit-scrollbar]:hidden"
    >
      {shown.map(({ each, current, count }) => (
        <button
          key={each}
          type="button"
          aria-pressed={current}
          // The focus stays in the field, so the next letter still searches.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => view.setCategory(current ? "all" : each)}
          className={button}
        >
          <CategoryGlyph category={each} className="size-4" />
          {categoryNames(each).label}
          <span className="font-mono text-[11px] tabular-nums opacity-70">{formatNumber(count)}</span>
        </button>
      ))}
    </nav>
  )
}
