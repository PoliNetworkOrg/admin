import { Link } from "@tanstack/react-router"
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  CircleDot,
  Contact as ContactIcon,
  Globe2,
  Handshake,
  type LucideIcon,
  Megaphone,
} from "lucide-react"
import { type ReactNode, useState } from "react"

import { buttonMotion, InlineAlert, SectionCard, Sensitive, SensitiveDetails } from "@/components/primitives"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import {
  associationsWithItems,
  counterTiles,
  type HomeArea,
  homeGroups,
  homeItemCopy,
  homeItemKey,
  homeItemWhen,
  type HomeDestination,
  HOME_PREVIEW,
  type LoadedHome,
  type MyPortal,
} from "./portal-home"
import { statusLabel } from "./portal-ui"
import type { HomeCounters, HomeItem } from "./portal.contract"
import { getMyPortalAssociations, getPortalHome } from "./portal.functions"

const AREA_ICONS: Record<HomeArea, LucideIcon> = {
  profile: Globe2,
  requests: ClipboardList,
  contacts: ContactIcon,
  events: CalendarDays,
  promotions: Megaphone,
  handover: Handshake,
  other: CircleDot,
}
const row =
  "group flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-(--pn-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--pn-accent) sm:px-5"
const iconTile = "grid size-9 shrink-0 place-items-center rounded-lg bg-(--pn-accent-soft) text-(--pn-accent)"
const muted = "text-sm text-(--pn-fg-muted)"
/** The sentence for a failed load: never "tutto in ordine" when nobody knows. */
export const HOME_UNAVAILABLE = "Non è stato possibile caricare le cose da fare. Ricarica la pagina tra poco."

/** Where an item is resolved, as a router link. */
function HomeLink({ to, className, children }: { to: HomeDestination; className: string; children: ReactNode }) {
  return to.to === "/dashboard/associations/events/$eventId" ? (
    <Link to={to.to} params={to.params} className={className}>
      {children}
    </Link>
  ) : to.to === "/dashboard/associations/promotions/$promotionId" ? (
    <Link to={to.to} params={to.params} className={className}>
      {children}
    </Link>
  ) : (
    <Link to={to.to} params={to.params} search={to.search} className={className}>
      {children}
    </Link>
  )
}

/**
 * One item: its area's icon, the sentence, the association (unless the list is one association's) and when, worded for
 * its kind. `title` names what it is about (an event, a request) where the page knows it; a person's name goes in
 * `Sensitive`.
 */
export function HomeItemRow({
  item,
  showAssociation = true,
  title = null,
}: {
  item: HomeItem
  showAssociation?: boolean
  title?: ReactNode
}) {
  const copy = homeItemCopy(item)
  const Icon = AREA_ICONS[copy.area]
  const context = [showAssociation ? item.associationName : null, homeItemWhen(item)].filter(Boolean).join(" · ")
  return (
    <li>
      <HomeLink to={copy.destination(item)} className={row}>
        <span className={iconTile}>
          <Icon className="size-4.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium wrap-anywhere">{copy.text}</span>
          {(title || context) && (
            // Relative to now: the server's render and the browser's may differ by a minute.
            <span className="block text-sm wrap-anywhere text-(--pn-fg-muted)" suppressHydrationWarning>
              {title}
              {title && context && " · "}
              {context}
            </span>
          )}
        </span>
        <ArrowRight className="size-4 shrink-0 text-(--pn-fg-muted) group-hover:text-(--pn-accent)" aria-hidden />
      </HomeLink>
    </li>
  )
}

/** The items, grouped by urgency ("Ti aspettano", "Da completare", "Promemoria"), the first eight until expanded. */
export function HomeItemList({
  items,
  showAssociation = true,
  titleOf,
}: {
  items: HomeItem[]
  showAssociation?: boolean
  titleOf?: (item: HomeItem) => ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  return (
    <>
      {homeGroups(items, expanded).map((group) => (
        <div key={group.urgency} className="border-t border-(--pn-line)">
          <h3 className="px-4 pt-3 pb-1 text-[13px] font-medium text-(--pn-fg-muted) sm:px-5">{group.title}</h3>
          <ul className="divide-y divide-(--pn-line)">
            {group.items.map((item) => (
              <HomeItemRow
                key={homeItemKey(item)}
                item={item}
                showAssociation={showAssociation}
                title={titleOf?.(item)}
              />
            ))}
          </ul>
        </div>
      ))}
      {items.length > HOME_PREVIEW && (
        <div className="border-t border-(--pn-line) px-4 py-2 sm:px-5">
          <Button
            variant="ghost"
            size="sm"
            className="text-(--pn-accent)"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <SensitiveDetails>{expanded ? "Mostra meno" : `Mostra tutto (${items.length})`}</SensitiveDetails>
          </Button>
        </div>
      )}
    </>
  )
}

/** The approvers' queues: one tile per counter the backend sent, each opening its queue filtered. */
export function CounterTiles({
  counters,
  onNavigate,
}: {
  counters: HomeCounters | null
  /** Called when a tile is opened, so the page it opens can drop what it had narrowed (the search). */
  onNavigate?: () => void
}) {
  const tiles = counterTiles(counters)
  if (!counters || !tiles.length) return null
  const tile = "flex min-w-0 flex-col gap-1 rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) p-4"
  return (
    <ul aria-label="Code da valutare" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map(({ key, label, description, link }) => {
        const body = (
          <>
            <span className="text-[28px] leading-8.5 font-semibold tabular-nums max-shell:text-[22px] max-shell:leading-7">
              <Sensitive>{counters[key]}</Sensitive>
            </span>
            <span className="text-sm font-medium">{label}</span>
            <span className="text-xs text-(--pn-fg-muted)">{description}</span>
          </>
        )
        return (
          <li key={key} className="flex">
            {link ? (
              <Link
                to={link.to}
                search={link.search}
                onClick={onNavigate}
                className={cn(
                  tile,
                  "flex-1 transition-[background-color] duration-120 hover:bg-(--pn-hover) focus-visible:outline-2 focus-visible:outline-(--pn-accent)"
                )}
              >
                {body}
              </Link>
            ) : (
              <div className={cn(tile, "flex-1")}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The top of Associazioni: "Da fare" across every association the account deals with, and the approvers' counters.
 * An approver with nothing of their own to do sees only the counters.
 */
export function HomePanel({ home, onNavigate }: { home: LoadedHome; onNavigate?: () => void }) {
  if (home === "unavailable")
    return (
      <section aria-label="Da fare">
        <InlineAlert tone="danger">{HOME_UNAVAILABLE}</InlineAlert>
      </section>
    )
  const tiles = counterTiles(home.counters).length > 0
  return (
    <div className="space-y-4">
      {(home.items.length > 0 || !tiles) && (
        <section
          className="overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)"
          aria-labelledby="portal-todo"
        >
          <h2 id="portal-todo" className="px-4 pt-4 pb-3 text-[17px] leading-6 font-semibold sm:px-5">
            Da fare
          </h2>
          {home.items.length ? (
            <HomeItemList items={home.items} />
          ) : (
            <p className={cn(muted, "border-t border-(--pn-line) px-4 py-4 sm:px-5")}>
              Niente da fare: tutto in ordine
            </p>
          )}
        </section>
      )}
      <CounterTiles counters={home.counters} onNavigate={onNavigate} />
    </div>
  )
}

/** My area's «Le tue associazioni»: the associations list (null when it couldn't be read) and the Home. */
export type MyAssociations = { portal: MyPortal | null; home: LoadedHome }

/** For the account pages' loaders: both reads at once, each failure kept apart (see `MyAssociationsCard`). */
export async function loadMyAssociations(): Promise<MyAssociations> {
  const [portal, home] = await Promise.all([
    getMyPortalAssociations().catch((error) => {
      console.error(error)
      return null
    }),
    getPortalHome().catch((error) => {
      console.error(error)
      return "unavailable" as const
    }),
  ])
  return { portal, home }
}

const openLink = cn(buttonVariants({ variant: "outline", size: "sm" }), buttonMotion)

/**
 * «Le tue associazioni», in My area: only for an account that represents an association, has a request of its own open
 * or approves (`associations:review` or `associations:promotions:review`); each association with what it waits for first,
 * and the approvers' counters. `approver`: the account holds one of them, so the card shows even when the list could
 * not be read.
 */
export function MyAssociationsCard({ data, approver }: { data: MyAssociations; approver: boolean }) {
  const { portal, home } = data
  const own = portal?.associations ?? []
  // A promotions reviewer may not approve anything else: the list's `operator` doesn't count them.
  const operator = !!portal?.operator || approver
  // Without the list nobody knows whether the account has associations: only an approver's card shows the failure.
  if (!own.length && !operator && !(home !== "unavailable" && home.items.length)) return null
  const roles = new Map(own.map((a) => [a.id, a.role]))
  const rows = associationsWithItems(own, home === "unavailable" ? [] : home.items)
  return (
    <SectionCard
      title="Le tue associazioni"
      padding="flush"
      action={
        <Link to="/dashboard/associations" className={openLink}>
          Apri Associazioni
        </Link>
      }
    >
      {home === "unavailable" && (
        <div className="px-4 pb-3 sm:px-5">
          <InlineAlert tone="danger">{HOME_UNAVAILABLE}</InlineAlert>
        </div>
      )}
      {!portal && (
        <div className="px-4 pb-3 sm:px-5">
          <InlineAlert tone="danger">
            Non è stato possibile caricare le tue associazioni. Ricarica la pagina tra poco.
          </InlineAlert>
        </div>
      )}
      {rows.map((association) => {
        const role = roles.get(association.id)
        // Only the list says how the account deals with it: a row from its items alone gets no label.
        const label = !association.own ? null : role ? statusLabel[role] : "Richiesta aperta"
        return (
          <div key={association.id} className="border-t border-(--pn-line)">
            <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-1 sm:px-5">
              <Link
                to="/dashboard/associations/$id"
                params={{ id: association.id }}
                className="min-w-0 truncate text-sm font-semibold hover:underline"
              >
                {association.name}
              </Link>
              {label && <span className="shrink-0 text-xs text-(--pn-fg-muted)">{label}</span>}
            </div>
            {association.items.length ? (
              <ul className="divide-y divide-(--pn-line)">
                {association.items.slice(0, 3).map((item) => (
                  <HomeItemRow key={homeItemKey(item)} item={item} showAssociation={false} />
                ))}
                {association.items.length > 3 && (
                  <li className="px-4 py-2 sm:px-5">
                    <Link to="/dashboard/associations" className={cn(muted, "hover:underline")}>
                      <SensitiveDetails>{`Altre ${association.items.length - 3} in Associazioni`}</SensitiveDetails>
                    </Link>
                  </li>
                )}
              </ul>
            ) : (
              home !== "unavailable" && <p className={cn(muted, "px-4 pb-3 sm:px-5")}>Niente da fare</p>
            )}
          </div>
        )
      })}
      {home !== "unavailable" && counterTiles(home.counters).length > 0 && (
        <div className="border-t border-(--pn-line) p-4 sm:px-5">
          <CounterTiles counters={home.counters} />
        </div>
      )}
    </SectionCard>
  )
}
