import { ArrowDown, ArrowUp, Pencil } from "lucide-react"
import type { ReactNode } from "react"

import { IconButton } from "@/components/primitives"

import { FRESHMAN_ICONS } from "./freshman-icon"
import { englishOf, type FreshmanCard } from "./types"

type FreshmanCardRowProps = {
  card: FreshmanCard
  /** Replaces the destination line (Telegram slots: the linked group). */
  detail?: ReactNode
  canWrite: boolean
  pending: boolean
  first: boolean
  last: boolean
  onMove: (direction: -1 | 1) => void
  onEdit: () => void
}

export function FreshmanCardRow({
  card,
  detail,
  canWrite,
  pending,
  first,
  last,
  onMove,
  onEdit,
}: FreshmanCardRowProps) {
  const Icon = FRESHMAN_ICONS[card.icon]
  // A Telegram slot without a display name has no title once its group is deleted.
  const title = card.title || "Untitled"
  const english = englishOf(card)
  return (
    <div className="flex items-start gap-3 border-b border-(--pn-line) p-4 last:border-0">
      <Icon aria-hidden className="mt-1 size-5 shrink-0 text-(--pn-fg-muted)" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium break-words text-(--pn-fg)">{title}</h3>
        {card.description && <p className="mt-1 text-[13px] text-(--pn-fg-muted)">{card.description}</p>}
        {(english.titleEn || english.descriptionEn) && (
          <p lang="en" className="mt-1 flex items-start gap-1.5 text-[13px] break-words text-(--pn-fg-muted)">
            <span
              aria-hidden
              className="mt-px inline-flex h-4.5 shrink-0 items-center rounded-(--pn-r-1) border border-(--pn-line) px-1.25 font-mono text-[10px] tracking-[0.06em]"
            >
              EN
            </span>
            <span className="min-w-0">
              {english.titleEn && <span className="font-medium text-(--pn-fg)">{english.titleEn}</span>}
              {english.titleEn && english.descriptionEn && " — "}
              {english.descriptionEn}
            </span>
          </p>
        )}
        {detail ?? <p className="mt-1 break-all text-xs text-(--pn-fg-muted)">{card.href || "No destination set"}</p>}
      </div>
      {canWrite && (
        <div className="flex shrink-0 flex-wrap justify-end gap-0.5 max-shell:max-w-18">
          <IconButton
            label="Move up"
            ariaLabel={`Move ${title} up`}
            icon={ArrowUp}
            disabled={pending || first}
            onClick={() => onMove(-1)}
          />
          <IconButton
            label="Move down"
            ariaLabel={`Move ${title} down`}
            icon={ArrowDown}
            disabled={pending || last}
            onClick={() => onMove(1)}
          />
          <IconButton label="Edit" ariaLabel={`Edit ${title}`} icon={Pencil} disabled={pending} onClick={onEdit} />
        </div>
      )}
    </div>
  )
}
