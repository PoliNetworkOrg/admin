import { Star } from "lucide-react"

import { Hint } from "@/components/primitives/hint"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { type Favorite, favoriteLabel } from "./favorites"
import { useFavorites } from "./favorites-provider"

/** Switches the sidebar between every area and the favorites. */
export function FavoritesToggle({ side, className }: { side?: "right"; className?: string }) {
  const { sidebar, toggleSidebar } = useFavorites()
  const label = sidebar ? "Show all areas" : "Show favorites"
  return (
    <Hint label={label} side={side}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        data-favorites-toggle=""
        onClick={toggleSidebar}
        className={cn(
          "text-(--pn-fg-muted) transition-[background-color,color] duration-120 hover:text-(--pn-fg) active:not-aria-[haspopup]:translate-y-0",
          sidebar && "text-(--pn-accent) hover:text-(--pn-accent)",
          className
        )}
      >
        <Star aria-hidden strokeWidth={1.75} className={cn("size-5 desk:size-4.5", sidebar && "fill-current")} />
      </Button>
    </Hint>
  )
}

/** The open page's star. Nothing while the favorites couldn't be loaded. */
export function PageStar({ page, className }: { page: Favorite | null; className?: string }) {
  const { keys, setFavorite } = useFavorites()
  if (!page || !keys) return null
  const favorite = keys.includes(page.key)
  const label = favorite ? "Remove from favorites" : "Add to favorites"
  return (
    <Hint label={label}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`${label}: ${favoriteLabel(page)}`}
        data-page-star=""
        onClick={() => setFavorite(page.key, !favorite)}
        className={cn(
          "text-(--pn-fg-muted) transition-[background-color,color] duration-120 hover:text-(--pn-fg) active:not-aria-[haspopup]:translate-y-0",
          favorite && "text-(--pn-accent) hover:text-(--pn-accent)",
          className
        )}
      >
        <Star aria-hidden strokeWidth={1.75} className={cn("size-5", favorite && "fill-current")} />
      </Button>
    </Hint>
  )
}
