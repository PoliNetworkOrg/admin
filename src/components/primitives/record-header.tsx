import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

import { LabelDot } from "./label-chip"

type RecordHeaderProps = {
  /** The record's name, through `Sensitive` when it is a person's. */
  title: ReactNode
  avatar?: ReactNode
  /** Label color; renders the 8px dot before the title. */
  dot?: string
  /** A status next to the title ("Grant active"). */
  badge?: ReactNode
  meta?: ReactNode
  description?: ReactNode
  chips?: ReactNode
  actions?: ReactNode
  className?: string
}

/**
 * The only `h1` on a deep page: optional avatar or label dot, the title with a status badge, meta and description.
 * Below the shell breakpoint the actions take their own line, so they never squeeze the title and meta.
 */
export function RecordHeader({
  title,
  avatar,
  dot,
  badge,
  meta,
  description,
  chips,
  actions,
  className,
}: RecordHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-center gap-4", className)}>
      {avatar && <div className="shrink-0">{avatar}</div>}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h1 className="flex items-center gap-2.5 text-[24px]/8 font-semibold tracking-[-0.015em] text-balance text-(--pn-fg) shell:text-[28px]/9">
            {dot && <LabelDot color={dot} />}
            {title}
          </h1>
          {badge}
        </div>
        {meta && <div className="text-[14px] leading-5 text-(--pn-fg-muted)">{meta}</div>}
        {description && <p className="mt-1 text-[14px] leading-5 text-pretty text-(--pn-fg)">{description}</p>}
        {chips && <div className="mt-2 flex flex-wrap items-center gap-2">{chips}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 max-shell:basis-full">{actions}</div>}
    </header>
  )
}
