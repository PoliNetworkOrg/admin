import { Suspense, use, useDeferredValue } from "react"

import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

import { type PendingCounts, pendingList, type Service, servicePending } from "./nav"

type CountPromise = Promise<number | null> | undefined

function Pill({ count: countPromise, className }: { count: Promise<number | null>; className?: string }) {
  const count = use(useDeferredValue(countPromise))
  if (!count) return null
  return (
    <span
      className={cn(
        "ml-auto shrink-0 rounded-full bg-(--pn-accent-soft) px-1.75 font-mono text-[11px] leading-4.5 font-medium text-(--pn-accent) tabular-nums",
        className
      )}
    >
      <span className="sr-only">, </span>
      {formatNumber(count)}
      <span className="sr-only"> pending</span>
    </span>
  )
}

/** What waits in a section or a service, as a small accent pill; zero, loading or a failed load renders nothing. */
export function PendingCount({ count, className }: { count: CountPromise; className?: string }) {
  return count ? (
    <Suspense fallback={null}>
      <Pill count={count} className={className} />
    </Suspense>
  ) : null
}

function Dot({ count: countPromise, className }: { count: Promise<number | null>; className?: string }) {
  const count = use(useDeferredValue(countPromise))
  if (!count) return null
  return (
    <span className={cn("size-2 rounded-full bg-(--pn-accent-solid)", className)}>
      <span className="sr-only">, needs attention</span>
    </span>
  )
}

/** The accent dot of what waits, where its count has no room. */
export function PendingDot({ count, className }: { count: CountPromise; className?: string }) {
  return count ? (
    <Suspense fallback={null}>
      <Dot count={count} className={className} />
    </Suspense>
  ) : null
}

/** The accent dot of a service with something waiting. */
export function ServiceDot({
  service,
  pending,
  className,
}: {
  service: Service
  pending: PendingCounts
  className?: string
}) {
  return <PendingDot count={servicePending(service.id, pending)} className={className} />
}

function Total({ pending }: { pending: PendingCounts }) {
  const { total } = use(useDeferredValue(pendingList(pending)))
  if (total === 0) return null
  return (
    <span className="absolute -top-1.5 left-3 min-w-4.5 rounded-full bg-(--pn-accent-solid) px-1.25 text-center text-[11px] leading-4.5 font-semibold text-(--pn-accent-solid-fg) tabular-nums shadow-[0_0_0_2px_var(--pn-nav)]">
      <span className="sr-only">, </span>
      {total > 99 ? "99+" : total}
    </span>
  )
}

/** Everything that waits for the user, on To do in the phone's bottom bar. */
export function PendingTotal({ pending }: { pending: PendingCounts }) {
  return (
    <Suspense fallback={null}>
      <Total pending={pending} />
    </Suspense>
  )
}
