import { ChevronRight, Star } from "lucide-react"
import { useState } from "react"

import { dialogFooter, dialogFooterButton } from "@/components/primitives/confirm-dialog"
import { FormDialog } from "@/components/primitives/form-dialog"
import { Reveal } from "@/components/primitives/reveal"
import type { Section, Service } from "@/components/shell/nav"
import { onSectionListKeyDown } from "@/components/shell/panel"
import { ServiceGlyph } from "@/components/shell/service-glyph"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { favoriteLabel, favoriteOf, isSinglePage } from "./favorites"
import { useFavoritePages } from "./favorites-nav"
import { useFavorites } from "./favorites-provider"

/** The button that opened the dialog may be gone: "Choose pages" and the pencil take turns as the list empties and fills. */
function editButton() {
  const buttons = document.querySelectorAll<HTMLElement>("[data-edit-favorites]")
  return Array.from(buttons).find((button) => button.getClientRects().length > 0) ?? null
}

/** Every page the user may open, as a tree of areas: only pages have a star, saved as it is pressed. */
export function FavoritesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { services, favorites } = useFavoritePages()
  const count = favorites?.length ?? 0
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit favorites"
      description="Star a page to keep it in your sidebar, on every device."
      noun="list"
      dirty={false}
      onSubmit={() => onOpenChange(false)}
      finalFocus={editButton}
      footer={
        <div className={cn(dialogFooter, "max-shell:[&>span]:flex-none")}>
          <span aria-live="polite" className="mr-auto text-[13px] text-(--pn-fg-muted) tabular-nums">
            {count === 1 ? "1 favorite" : `${count} favorites`}
          </span>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className={cn(dialogFooterButton, "max-shell:ml-6")}
          >
            Done
          </Button>
        </div>
      }
    >
      <ul onKeyDown={onSectionListKeyDown} className="-mx-2.5 flex flex-col gap-0.5">
        {services.map((service) => (
          <Area key={service.id} service={service} />
        ))}
      </ul>
    </FormDialog>
  )
}

const rowClass =
  "flex h-9.5 w-full items-center gap-2.5 rounded-(--pn-r-3) pr-2.5 text-left text-[14px] text-(--pn-fg) transition-[background-color] duration-120 hover:bg-(--pn-hover) max-shell:h-11"

function Area({ service }: { service: Service }) {
  const [expanded, setExpanded] = useState(true)
  const [only] = service.sections
  if (only && isSinglePage(service)) {
    return (
      <li>
        <PageToggle service={service} section={only} />
      </li>
    )
  }
  return (
    <li>
      <button
        type="button"
        data-section-item=""
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className={cn(rowClass, "pl-2.5 font-medium")}
      >
        <ChevronRight
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-(--pn-fg-muted) transition-transform duration-150 ease-(--pn-ease-out)",
            expanded && "rotate-90"
          )}
        />
        <ServiceGlyph service={service} className="size-4.5" />
        <span className="truncate">{service.title}</span>
      </button>
      <Reveal open={expanded}>
        {/* The guide runs down from the chevron. */}
        <ul className="ml-4.5 border-l border-(--pn-line) pl-1.5">
          {service.sections.map((section, index) => (
            <li key={section.id}>
              {section.group && section.group !== service.sections[index - 1]?.group ? (
                <p className="pt-2 pb-1 pl-9.75 text-xs font-semibold text-(--pn-fg-muted)">{section.group}</p>
              ) : null}
              <PageToggle service={service} section={section} nested />
            </li>
          ))}
        </ul>
      </Reveal>
    </li>
  )
}

function PageToggle({ service, section, nested = false }: { service: Service; section: Section; nested?: boolean }) {
  const { keys, setFavorite } = useFavorites()
  const page = favoriteOf(service, section)
  const favorite = keys?.includes(page.key) ?? false
  return (
    <button
      type="button"
      data-section-item=""
      aria-label={favoriteLabel(page)}
      aria-pressed={favorite}
      disabled={!keys}
      onClick={() => setFavorite(page.key, !favorite)}
      className={cn(rowClass, nested ? "pl-9.75" : "pl-9 font-medium")}
    >
      {nested ? (
        <section.icon aria-hidden strokeWidth={1.75} className="size-4.5 shrink-0 text-(--pn-fg-muted)" />
      ) : (
        <ServiceGlyph service={service} className="size-4.5" />
      )}
      <span className="truncate">{nested ? section.title : service.title}</span>
      <Star
        aria-hidden
        strokeWidth={1.75}
        className={cn(
          "ml-auto size-4.5 shrink-0 transition-[color] duration-120",
          favorite ? "fill-current text-(--pn-accent)" : "text-(--pn-fg-muted)"
        )}
      />
    </button>
  )
}
