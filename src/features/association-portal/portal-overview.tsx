import { Link } from "@tanstack/react-router"
import { ArrowRight, CalendarDays, ClipboardList, Globe2, UsersRound } from "lucide-react"

import { InlineAlert, SectionHeading, Sensitive } from "@/components/primitives"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { EventStatusBadge } from "./portal-calendar"
import { formatMoment } from "./portal-dates"
import { homeItemTitle, itemsFor, type LoadedHome } from "./portal-home"
import { HOME_UNAVAILABLE, HomeItemList } from "./portal-home-ui"
import { isOpenRequest, listStatusWidth, PortalBadge, RequestStatus, requestTitle } from "./portal-ui"
import type { CalendarEvent, Detail, HomeItem, Promotion, Request } from "./portal.contract"

const overviewPanel = "min-w-0 overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)"
const overviewRow =
  "group flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-(--pn-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--pn-accent) sm:px-5"
const shortcut = cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0 text-(--pn-accent)")

/**
 * `home`: "Da fare" across the account's associations, of which "Da seguire" shows this one's, as the panel of
 * Associazioni does; "unavailable" when it could not be loaded, so Home never reports that nothing needs attention.
 * `events`: "unavailable" likewise, for "Prossimi eventi".
 */
export function AssociationOverview({
  association,
  events: loaded,
  promotions,
  home,
}: {
  association: Detail
  events: CalendarEvent[] | "unavailable"
  promotions: Promotion[] | "unavailable"
  home: LoadedHome
}) {
  const params = { id: association.id }
  const unavailable = loaded === "unavailable"
  const events = unavailable ? [] : loaded
  const homeUnavailable = home === "unavailable"
  const items = homeUnavailable ? [] : itemsFor(home.items, association.id)
  // The open requests no item already points to: for the Direttivo, those to evaluate; for the others, those waiting.
  const pointed = new Set(items.flatMap((item) => (item.targetId ? [item.targetId] : [])))
  const requests = association.requests
    .filter((request) => isOpenRequest(request) && !pointed.has(request.id))
    .reverse()
    .sort((a, b) => Number(a.status !== "changes") - Number(b.status !== "changes"))
  // What the website shows: the approved version, which stays online while a change awaits review.
  const upcoming = events
    .flatMap((event) => {
      const startsAt = event.status !== "cancelled" ? event.published?.content.startsAt : null
      return startsAt && Date.parse(startsAt) >= Date.now() ? [{ event, startsAt }] : []
    })
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, 3)
  const active = association.members.filter((member) => member.active)
  const responsible = active.filter((member) => member.role === "responsible").length

  // An item names what it is about from what this page already holds: its event, request, promotion or contact.
  const titles = {
    events,
    requests: association.requests.map((request) => ({ id: request.id, title: requestTitle(request) })),
    promotions: promotions === "unavailable" ? [] : promotions,
    contacts: association.contacts,
  }
  const titleOf = (item: HomeItem) => {
    // Access requests all have the same title: the requester tells them apart.
    const requester =
      item.kind === "access.toConfirm" && association.requests.find((request) => request.id === item.targetId)?.byName
    return requester ? <Sensitive>{requester}</Sensitive> : homeItemTitle(item, titles)
  }

  const homeAlert = homeUnavailable && (
    <div className="border-t border-(--pn-line) px-4 py-3 sm:px-5">
      <InlineAlert tone="danger">{HOME_UNAVAILABLE}</InlineAlert>
    </div>
  )
  const eventRow = (event: CalendarEvent, context: string, title = event.content.title) => (
    <li key={event.id}>
      <Link to="/dashboard/associations/events/$eventId" params={{ eventId: event.id }} className={overviewRow}>
        <CalendarDays className="size-4 shrink-0 text-(--pn-accent)" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium wrap-anywhere">{title || "Evento senza titolo"}</span>
          <span className="block text-sm wrap-anywhere text-(--pn-fg-muted)">{context}</span>
        </span>
        <span className="hidden min-[460px]:block">
          <EventStatusBadge event={event} className={listStatusWidth} />
        </span>
        <ArrowRight className="size-4 shrink-0 text-(--pn-fg-muted) group-hover:text-(--pn-accent)" aria-hidden />
      </Link>
    </li>
  )
  const requestRow = (request: Request) => (
    <li key={request.id}>
      <Link
        to="/dashboard/associations/$id"
        params={params}
        search={{ tab: "requests", request: request.id }}
        className={overviewRow}
      >
        <ClipboardList className="size-4 shrink-0 text-(--pn-accent)" aria-hidden />
        <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{requestTitle(request)}</span>
        <RequestStatus request={request} className={listStatusWidth} />
        <ArrowRight className="size-4 shrink-0 text-(--pn-fg-muted) group-hover:text-(--pn-accent)" aria-hidden />
      </Link>
    </li>
  )

  return (
    <div className="@container">
      <div className="grid items-start gap-5 @min-[700px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="grid gap-5">
          <section className={overviewPanel} aria-labelledby="association-work">
            <SectionHeading
              id="association-work"
              title="Da seguire"
              className="px-4 pt-4 pb-3 sm:px-5"
              action={
                requests.length > 0 && (
                  <Link
                    to="/dashboard/associations/$id"
                    params={params}
                    search={{ tab: "requests" }}
                    className={shortcut}
                  >
                    Tutte le richieste
                  </Link>
                )
              }
            />
            {homeAlert}
            {items.length > 0 && <HomeItemList items={items} showAssociation={false} titleOf={titleOf} />}
            {requests.length > 0 && (
              <ul className="divide-y divide-(--pn-line) border-t border-(--pn-line)">
                {requests.slice(0, 3).map(requestRow)}
              </ul>
            )}
            {!items.length && !requests.length && !homeUnavailable && (
              <p className="px-4 pb-5 text-sm text-(--pn-fg-muted) sm:px-5">Niente da fare: tutto in ordine</p>
            )}
          </section>
          <section className={overviewPanel} aria-labelledby="association-upcoming">
            <SectionHeading
              id="association-upcoming"
              title="Prossimi eventi"
              className="px-4 pt-4 pb-3 sm:px-5"
              action={
                <Link to="/dashboard/associations/$id" params={params} search={{ tab: "events" }} className={shortcut}>
                  Vai agli eventi
                </Link>
              }
            />
            {unavailable ? (
              <p className="px-4 pb-5 text-sm text-(--pn-fg-muted) sm:px-5">Eventi non disponibili al momento.</p>
            ) : upcoming.length ? (
              <ul className="divide-y divide-(--pn-line) border-t border-(--pn-line)">
                {upcoming.map(({ event, startsAt }) =>
                  eventRow(event, formatMoment(startsAt), event.published?.content.title)
                )}
              </ul>
            ) : (
              <p className="px-4 pb-5 text-sm text-(--pn-fg-muted) sm:px-5">Nessun evento pubblicato in programma.</p>
            )}
          </section>
        </div>
        <aside className={overviewPanel} aria-label="Stato dell’associazione">
          <Link to="/dashboard/associations/$id" params={params} search={{ tab: "profile" }} className={overviewRow}>
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--pn-accent-soft) text-(--pn-accent)">
              <Globe2 className="size-5" aria-hidden />
            </div>
            <span className="min-w-0 flex-1">
              <span className="mb-1 block text-sm font-semibold">Scheda pubblica</span>
              <PortalBadge tone={association.publishedProfile ? "success" : "neutral"}>
                {association.publishedProfile ? "Pubblicata" : "Non pubblicata"}
              </PortalBadge>
            </span>
            <ArrowRight className="size-4 shrink-0 text-(--pn-fg-muted) group-hover:text-(--pn-accent)" aria-hidden />
          </Link>
          <Link
            to="/dashboard/associations/$id"
            params={params}
            search={{ tab: "members" }}
            className={cn(overviewRow, "border-t border-(--pn-line)")}
          >
            <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--pn-accent-soft) text-(--pn-accent)">
              <UsersRound className="size-5" aria-hidden />
            </div>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Referenti</span>
              <span className="block text-sm text-(--pn-fg-muted)">
                <Sensitive>{active.length}</Sensitive> {active.length === 1 ? "attivo" : "attivi"} ·{" "}
                <Sensitive>{responsible}</Sensitive> {responsible === 1 ? "responsabile" : "responsabili"}
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-(--pn-fg-muted) group-hover:text-(--pn-accent)" aria-hidden />
          </Link>
        </aside>
      </div>
    </div>
  )
}
