import { Link } from "@tanstack/react-router"
import { CircleCheck, CircleDashed, Handshake, Pencil, Trash2 } from "lucide-react"
import { type ReactNode, useState } from "react"

import {
  ConfirmDialog,
  FormDialog,
  IconButton,
  InlineAlert,
  RadioCard,
  RadioCardGroup,
  RowActions,
  SectionHeading,
  Sensitive,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"

import {
  associationContacts,
  contactFunctionLabel,
  contactSavedMessage,
  STALE_CONTACT_HINT,
  visibilityLabel,
  withContact,
  withoutStale,
  workingProposal,
} from "./portal-association-contacts"
import { ContactDialog, ContactRemovalDialog } from "./portal-contact-dialog"
import {
  blocksHandover,
  closedByLeaving,
  earlierCopy,
  earlierCopyUntil,
  handoverContactIds,
  handoverProgress,
  openItemLinks,
  outgoingName,
  type PersonalContact,
  personalContactRows,
  SUCCESSOR_KIND_LABEL,
  successorStatus,
} from "./portal-handover"
import { panelClass, PortalBadge } from "./portal-ui"
import type { Contact, Detail } from "./portal.contract"

const dateFormat = new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "Europe/Rome" })
const muted = "text-sm text-(--pn-fg-muted)"

/**
 * Referenti's «Passaggio di consegne», for an active responsible while none is in progress: the confirmation says what
 * the three steps are, and that no role changes by itself.
 */
export function HandoverStartButton({ onStart }: { onStart: () => Promise<void> }) {
  return (
    <ConfirmDialog
      tone="primary"
      icon={Handshake}
      title="Avviare il passaggio di consegne?"
      description={
        <>
          Ti guida in tre passi: scegli chi ti succede come responsabile, controlli i contatti personali e i lavori
          ancora aperti. Nessun ruolo cambia da solo: chi ti succede diventa responsabile con l’invito o l’approvazione
          di sempre, e alla fine scegli se lasciare l’associazione o restare. Gli altri responsabili e PoliNetwork
          vedono che il passaggio è in corso.
        </>
      }
      confirmLabel="Avvia il passaggio"
      cancelLabel="Annulla"
      onConfirm={onStart}
      trigger={
        <Button variant="outline">
          <Handshake data-icon="inline-start" aria-hidden />
          Passaggio di consegne
        </Button>
      }
    />
  )
}

/**
 * For the association's other responsibles, read-only; `operator` for the Direttivo, which closes a stuck one from
 * Gestione.
 */
export function HandoverNotice({ association: a, operator = false }: { association: Detail; operator?: boolean }) {
  if (!a.handover) return null
  const name = outgoingName(a)
  const since = dateFormat.format(new Date(a.handover.startedAt))
  return (
    <InlineAlert tone="info">
      <Sensitive>{name}</Sensitive> sta facendo il passaggio di consegne, dal {since}.{" "}
      {operator
        ? "Se è fermo, chiudilo da Gestione."
        : "Solo chi l’ha avviato lo porta avanti: nessun ruolo cambia da solo."}
    </InlineAlert>
  )
}

function HandoverStep({
  done,
  number,
  title,
  children,
}: {
  done: boolean
  number: number
  title: string
  children: ReactNode
}) {
  const Icon = done ? CircleCheck : CircleDashed
  return (
    <li className="flex gap-3 border-t border-(--pn-line) pt-4">
      <Icon
        aria-hidden
        className={`mt-0.5 size-5 shrink-0 ${done ? "text-(--pn-success-fg)" : "text-(--pn-fg-muted)"}`}
      />
      <div className="min-w-0 flex-1 space-y-3">
        <h3 className="text-[15px] font-semibold">
          {number}. {title}
          <span className="sr-only">{done ? " (fatto)" : " (da fare)"}</span>
        </h3>
        {children}
      </div>
    </li>
  )
}

/** What a contact's row says while an earlier version of it still shows somewhere, and until when. */
function EarlierCopyNote({
  contact: p,
  outgoingSub,
  until,
}: {
  contact: PersonalContact
  outgoingSub: string
  until: string
}) {
  const earlier = earlierCopy(p, outgoingSub)
  if (!earlier) return null
  const before = p.source === "listed" && p.online
  return (
    <p className="text-xs wrap-anywhere text-(--pn-fg-muted)">
      {earlier === "removed" ? (
        <>La versione pubblica è ancora sul sito: sparisce {until}.</>
      ) : earlier === "link" ? (
        <>Il collegamento con te termina {until}. Sul sito non cambia nulla.</>
      ) : earlier === "portal" ? (
        <>Chi lo vedeva già nel portale vede ancora la versione di prima, con i dati personali: cambia {until}.</>
      ) : earlier === "proposed" ? (
        <>Non è ancora pubblico: lo diventa {until}. Chi lo vedeva già nel portale vede ancora la versione di prima.</>
      ) : (
        <>
          Sul sito c’è ancora la versione di prima
          {before && (
            <>
              {" "}
              (
              <Sensitive>
                {[before.label, before.email, before.name, before.phone].filter(Boolean).join(" · ")}
              </Sensitive>
              )
            </>
          )}
          : cambia {until}.
        </>
      )}
    </p>
  )
}

/**
 * The outgoing responsible's guided card: the successor, the personal contacts (edited with the Contatti dialog), the
 * open work, then «Completa» or «Annulla». Every state comes from the backend (`handover`, `handoverChecklist`); the
 * callbacks throw an Italian message, which the dialogs show.
 */
export function HandoverCard({
  association: a,
  onInvite,
  onSaveContacts,
  onConfirm,
  onComplete,
  onCancel,
}: {
  association: Detail
  /** Opens the invitation dialog with the role preset to responsible. */
  onInvite: () => void
  onSaveContacts: (contacts: Contact[], done: string, revision?: number) => Promise<void>
  onConfirm: (step: { step: "contacts"; contactIds: string[] } | { step: "openItems" }) => Promise<void>
  onComplete: (leave: boolean) => Promise<void>
  onCancel: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ step: "contacts" | "openItems"; message: string } | null>(null)
  const [editing, setEditing] = useState<{ contact: Contact; revision: number } | null>(null)
  const [removing, setRemoving] = useState<Contact | null>(null)
  const [completing, setCompleting] = useState(false)
  const [choice, setChoice] = useState<"leave" | "stay" | null>(null)
  if (!a.handover || !a.handoverChecklist) return null
  const h = a.handover
  const checklist = a.handoverChecklist
  const progress = handoverProgress(a)
  const rows = associationContacts(a)
  const contacts = withoutStale(rows)
  const personal = personalContactRows(rows, checklist, a.publishedProfile?.contacts, a.profile.contacts)
  const stale = personal.filter((p) => blocksHandover(p, h.outgoingSub))
  const proposal = workingProposal(a.requests)
  // While PoliNetwork reviews the profile proposal, its public contacts stay as they are.
  const publicLocked = proposal?.status === "submitted"
  /** Why a contact can't be changed from here now, or null when Modifica and Rimuovi apply. */
  const lockedBecause = (p: PersonalContact): "unknown" | "published" | "proposal" | "suspended" | null => {
    if (p.source === "unknown") return "unknown"
    if (p.source === "published") return "published"
    // Not `canEdit`, which stays true for an approver: the backend refuses the change whoever sends it.
    if (a.status !== "active") return "suspended"
    return publicLocked && p.contact.visibility === "public" ? "proposal" : null
  }
  const blocked = new Set(stale.map(lockedBecause).filter((reason) => reason !== null))
  const proposalLink = proposal && (
    <Link
      to="/dashboard/associations/$id"
      params={{ id: a.id }}
      search={{ tab: "profile", request: proposal.id }}
      className="underline"
    >
      Apri la proposta di scheda
    </Link>
  )
  /** Changes to personal contacts that wait in a proposal nobody has sent yet. */
  const unsent = !!proposal && !publicLocked && personal.some((p) => earlierCopy(p, h.outgoingSub) !== null)
  const closing = closedByLeaving(a.requests, h.outgoingSub, checklist)
  const successors = a.members.filter((m) => m.active && m.role === "responsible" && m.sub !== h.outgoingSub)
  const openItems = openItemLinks(a.id, checklist)
  const missing = [
    !progress.successor && "un altro responsabile attivo",
    !progress.contacts && "i contatti personali controllati",
    !progress.openItems && "i lavori aperti controllati",
    // One may go stale after the contacts were confirmed: the backend refuses to complete until it's fixed.
    progress.contacts && stale.length > 0 && "i contatti «Da aggiornare» sistemati",
  ].filter(Boolean)

  async function confirm(step: { step: "contacts"; contactIds: string[] } | { step: "openItems" }) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onConfirm(step)
    } catch (caught) {
      console.error(caught)
      setError({ step: step.step, message: caught instanceof Error ? caught.message : "Operazione non riuscita" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={panelClass} aria-labelledby="handover-title">
      <SectionHeading
        id="handover-title"
        title="Passaggio di consegne in corso"
        description={
          <>Avviato il {dateFormat.format(new Date(h.startedAt))}. Completa i tre passi: nessun ruolo cambia da solo.</>
        }
      />
      <ol className="space-y-4">
        <HandoverStep done={progress.successor} number={1} title="Chi ti succede">
          {successors.length ? (
            <ul className="space-y-1 text-sm">
              {successors.map((m) => (
                <li key={m.sub}>
                  <span className="font-medium">
                    <Sensitive>{m.name}</Sensitive>
                  </span>{" "}
                  · Responsabile
                </li>
              ))}
            </ul>
          ) : a.status !== "active" ? (
            <p className={muted}>
              Serve un altro responsabile attivo. Finché l’associazione non è attiva non si possono invitare o proporre
              responsabili: PoliNetwork deve prima riattivarla.
            </p>
          ) : (
            <>
              <p className={muted}>
                Serve un altro responsabile attivo. Invitalo con il suo indirizzo: diventa responsabile quando accetta
                con quell’indirizzo, o quando PoliNetwork approva il collegamento. Puoi anche proporre come responsabile
                un collaboratore dalla lista qui sotto.
              </p>
              <div>
                <Button variant="outline" onClick={onInvite}>
                  Invita un responsabile
                </Button>
              </div>
            </>
          )}
          {checklist.pendingSuccessors.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-(--pn-fg-muted)">In attesa</p>
              <ul className="space-y-1 text-sm">
                {checklist.pendingSuccessors.map((p) => (
                  <li key={p.requestId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link
                      to="/dashboard/associations/$id"
                      params={{ id: a.id }}
                      search={{ tab: "requests", request: p.requestId }}
                      className="underline"
                    >
                      {SUCCESSOR_KIND_LABEL[p.kind]}: <Sensitive>{p.name}</Sensitive>
                    </Link>
                    <PortalBadge tone="warning">{successorStatus(p)}</PortalBadge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </HandoverStep>
        <HandoverStep done={progress.contacts} number={2} title="Contatti personali">
          <p className={muted}>
            I contatti collegati a te o con un nome o un telefono. Aggiorna o rimuovi quelli che non saranno più validi
            dopo il passaggio, poi conferma.
          </p>
          {personal.length ? (
            <ul className="divide-y divide-(--pn-line) rounded-lg border border-(--pn-line)">
              {personal.map((p) => {
                const locked = lockedBecause(p)
                if (p.source === "unknown")
                  return (
                    <li key={p.id} className="space-y-0.5 px-3 py-2.5">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">Contatto non disponibile</span>
                        <PortalBadge tone="warning">Non in Contatti</PortalBadge>
                      </p>
                      <p className="text-xs text-(--pn-fg-muted)">
                        PoliNetwork lo conta tra i tuoi contatti personali, ma questa pagina non lo mostra: ricaricala,
                        e se resta chiedi a PoliNetwork di controllarlo. Confermando, lo dai per controllato.
                      </p>
                    </li>
                  )
                const c = p.contact
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium wrap-anywhere">{c.label}</span>
                        <span className="text-(--pn-fg-muted)">· {contactFunctionLabel[c.function]}</span>
                        {c.stale && <PortalBadge tone="warning">Da aggiornare</PortalBadge>}
                        {c.linkedSub === h.outgoingSub && <PortalBadge tone="brand">Collegato a te</PortalBadge>}
                      </p>
                      <p className="text-xs wrap-anywhere text-(--pn-fg-muted)">
                        <Sensitive>{[c.email, c.name, c.phone].filter(Boolean).join(" · ")}</Sensitive> ·{" "}
                        {visibilityLabel[c.visibility]}
                      </p>
                      {c.stale && <p className="text-xs text-(--pn-fg-muted)">{STALE_CONTACT_HINT}.</p>}
                      <EarlierCopyNote contact={p} outgoingSub={h.outgoingSub} until={earlierCopyUntil(proposal)} />
                      {locked === "proposal" && (
                        <p className="text-xs text-(--pn-fg-muted)">
                          È nella proposta di scheda che PoliNetwork sta valutando: potrai modificarlo dopo la
                          decisione, o ritirando la proposta.
                        </p>
                      )}
                      {locked === "suspended" && (
                        <p className="text-xs text-(--pn-fg-muted)">
                          Con la gestione dell’associazione sospesa i contatti non si modificano.
                        </p>
                      )}
                    </div>
                    {!locked && (
                      <RowActions>
                        <IconButton
                          icon={Pencil}
                          label="Modifica"
                          ariaLabel={`Modifica ${c.label}`}
                          onClick={() => setEditing({ contact: withoutStale([c])[0], revision: a.revision })}
                        />
                        <IconButton
                          icon={Trash2}
                          tone="danger"
                          label="Rimuovi"
                          ariaLabel={`Rimuovi ${c.label}`}
                          onClick={() => setRemoving(withoutStale([c])[0])}
                        />
                      </RowActions>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm">Nessun contatto personale.</p>
          )}
          {stale.length > 0 && (
            <InlineAlert tone="warning">
              Aggiorna o rimuovi i contatti «Da aggiornare» prima di {progress.contacts ? "completare" : "confermare"}.
              {blocked.has("proposal") && (
                <>
                  {" "}
                  Alcuni sono nella proposta di scheda: si sbloccano quando PoliNetwork decide, o se ritiri la proposta.{" "}
                  {proposalLink}
                </>
              )}
              {blocked.has("suspended") &&
                " Con la gestione sospesa non si modificano: PoliNetwork deve prima riattivare l’associazione."}
            </InlineAlert>
          )}
          {unsent && (
            <InlineAlert tone="warning" action={proposalLink}>
              La proposta di scheda con le modifiche ai contatti non è ancora stata inviata: finché non la inviate e
              PoliNetwork non la approva, resta visibile la versione di prima.
            </InlineAlert>
          )}
          {error?.step === "contacts" && (
            <InlineAlert tone="danger">
              <Sensitive>{error.message}</Sensitive>
            </InlineAlert>
          )}
          {progress.contacts && h.contactsConfirmedAt ? (
            <p className={muted}>Controllati il {dateFormat.format(new Date(h.contactsConfirmedAt))}.</p>
          ) : (
            <div>
              <Button
                variant="outline"
                disabled={busy || stale.length > 0}
                onClick={() => void confirm({ step: "contacts", contactIds: handoverContactIds(checklist) })}
              >
                Ho controllato i contatti
              </Button>
            </div>
          )}
        </HandoverStep>
        <HandoverStep done={progress.openItems} number={3} title="Lavori aperti">
          <p className={muted}>
            Restano all’associazione: chi ti succede li ritrova. Ritira quelli che non servono più, completa gli altri o
            lasciali a chi resta.
          </p>
          {openItems.length ? (
            <ul className="space-y-1 text-sm">
              {openItems.map(({ key, label, status, ...link }) => (
                <li key={key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link {...link} className="underline">
                    {label}
                  </Link>
                  <span className="text-(--pn-fg-muted)">· {status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">Niente di aperto.</p>
          )}
          {error?.step === "openItems" && (
            <InlineAlert tone="danger">
              <Sensitive>{error.message}</Sensitive>
            </InlineAlert>
          )}
          {progress.openItems && h.openItemsReviewedAt ? (
            <p className={muted}>Controllati il {dateFormat.format(new Date(h.openItemsReviewedAt))}.</p>
          ) : (
            <div>
              <Button variant="outline" disabled={busy} onClick={() => void confirm({ step: "openItems" })}>
                Ho controllato
              </Button>
            </div>
          )}
        </HandoverStep>
      </ol>
      <div className="space-y-3 border-t border-(--pn-line) pt-4">
        {missing.length > 0 && <p className={muted}>Per completare servono {missing.join(", ")}.</p>}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!progress.complete || stale.length > 0}
            onClick={() => {
              setChoice(null)
              setCompleting(true)
            }}
          >
            Completa
          </Button>
          <ConfirmDialog
            title="Annullare il passaggio di consegne?"
            description="Il passaggio si chiude senza cambiare nulla: i passi confermati restano nello storico e potrai avviarne uno nuovo."
            confirmLabel="Annulla il passaggio"
            cancelLabel="Indietro"
            onConfirm={onCancel}
            trigger={<Button variant="ghost">Annulla il passaggio</Button>}
          />
        </div>
      </div>
      <FormDialog
        open={completing}
        onOpenChange={setCompleting}
        title="Completare il passaggio di consegne?"
        description="Gli altri responsabili ricevono un’email. Richieste, eventi, promozioni e storico restano all’associazione."
        noun="passaggio"
        locale="it"
        dirty={false}
        submitLabel="Completa il passaggio"
        canSubmit={choice !== null}
        onSubmit={async () => {
          if (!choice) return
          await onComplete(choice === "leave")
          setCompleting(false)
        }}
      >
        <RadioCardGroup<"leave" | "stay"> label="Dopo il passaggio" value={choice} onValueChange={setChoice}>
          <RadioCard
            value="leave"
            label="Lascio l’associazione adesso"
            description="La tua rappresentanza termina subito e si chiudono le tue richieste in sospeso, compresi gli inviti e le proposte sui referenti che hai fatto. Per tornare dovrai chiedere di nuovo l’accesso."
          />
          <RadioCard
            value="stay"
            label="Resto come referente"
            description="Resti responsabile insieme a chi ti succede. Potrai lasciare più tardi da Referenti."
          />
        </RadioCardGroup>
        {closing.length > 0 && choice !== "stay" && (
          <InlineAlert tone="warning">
            <p>Se lasci adesso si chiudono, anche se già accettati:</p>
            <ul className="list-disc pl-5">
              {closing.map((q) => (
                <li key={q.id}>
                  {q.what}: <Sensitive>{q.name}</Sensitive>
                </li>
              ))}
            </ul>
            <p>Per non perderli, resta come referente finché PoliNetwork non li ha decisi: potrai lasciare dopo.</p>
            {closing.some((q) => q.mayHaveExpired) && (
              <p>Un invito come collaboratore non accettato entro 14 giorni è scaduto: non serve aspettarlo.</p>
            )}
          </InlineAlert>
        )}
        {unsent && (
          <InlineAlert tone="warning" action={proposalLink}>
            La proposta di scheda con le modifiche ai contatti non è ancora stata inviata. Inviala prima di completare,
            o dovrà farlo chi resta.
          </InlineAlert>
        )}
      </FormDialog>
      {editing && (
        <ContactDialog
          contact={editing.contact}
          contacts={contacts}
          members={a.members}
          publicLocked={publicLocked}
          onClose={() => setEditing(null)}
          onSave={async (contact) => {
            if (!contacts.some((c) => c.id === contact.id)) {
              throw new Error("Questo contatto è stato rimosso nel frattempo. Chiudi la finestra per aggiornare.")
            }
            const next = withContact(contacts, contact)
            await onSaveContacts(next, contactSavedMessage(a, editing.contact, contact, next), editing.revision)
            setEditing(null)
          }}
        />
      )}
      <ContactRemovalDialog
        association={a}
        contact={removing}
        onClose={() => setRemoving(null)}
        contacts={contacts}
        onRemove={onSaveContacts}
      />
    </section>
  )
}
