import { Link } from "@tanstack/react-router"
import { ArrowRight, CalendarDays, ClipboardList, Globe2, UsersRound } from "lucide-react"

import { InlineAlert, SectionHeading, Sensitive } from "@/components/primitives"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { eventsNeedingAttention, EventStatusBadge } from "./portal-calendar"
import { formatMoment } from "./portal-dates"
import { isOpenRequest, listStatusWidth, PortalBadge, RequestStatus, requestTitle } from "./portal-ui"
import type { CalendarEvent, Detail, Request } from "./portal.contract"

const overviewPanel = "min-w-0 overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)"
const overviewRow =
  "group flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-(--pn-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--pn-accent) sm:px-5"
const shortcut = cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0 text-(--pn-accent)")

/** `events`: "unavailable" when they could not be loaded, so Home never reports that nothing needs attention. */
export function AssociationOverview({
  association,
  events: loaded,
}: {
  association: Detail
  events: CalendarEvent[] | "unavailable"
}) {
  const params = { id: association.id }
  const unavailable = loaded === "unavailable"
  const events = unavailable ? [] : loaded
  const actionEvents = eventsNeedingAttention(events, association.id)
  const requests = association.requests
    .filter(isOpenRequest)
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

  const eventsAlert = unavailable && (
    <div className="border-t border-(--pn-line) px-4 py-3 sm:px-5">
      <InlineAlert tone="danger">Impossibile caricare gli eventi. Ricarica la pagina tra poco.</InlineAlert>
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
            {eventsAlert}
            {actionEvents.length || requests.length ? (
              <ul className="divide-y divide-(--pn-line) border-t border-(--pn-line)">
                {actionEvents.slice(0, 3).map(({ event, action }) => eventRow(event, action))}
                {requests.slice(0, 3).map(requestRow)}
              </ul>
            ) : (
              !unavailable && (
                <p className="px-4 pb-5 text-sm text-(--pn-fg-muted) sm:px-5">Al momento è tutto in ordine.</p>
              )
            )}
            {actionEvents.length > 3 && (
              <div className="border-t border-(--pn-line) px-4 py-2 sm:px-5">
                <Link to="/dashboard/associations/$id" params={params} search={{ tab: "events" }} className={shortcut}>
                  Vedi tutti gli eventi da seguire
                </Link>
              </div>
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
