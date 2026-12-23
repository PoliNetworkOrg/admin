import { Switch } from "@base-ui/react/switch"
import { Link } from "@tanstack/react-router"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { useId, useState } from "react"

import {
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  FormField,
  Hint,
  IconButton,
  InlineAlert,
  RowActions,
  SectionHeading,
  SelectField,
  Sensitive,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import {
  associationContacts,
  compareContacts,
  type ContactRow,
  contactFunctionLabel,
  approvedContacts,
  contactLimit,
  contactRemovalText,
  contactRemovedMessage,
  contactSavedMessage,
  isPublicContact,
  REMOVAL_PROPOSED,
  STALE_CONTACT_HINT,
  visibilityLabel,
  withContact,
  withoutStale,
  workingProposal,
} from "./portal-association-contacts"
import { ContactDialog } from "./portal-contact-dialog"
import { panelClass, PortalBadge } from "./portal-ui"
import type { Contact, Detail } from "./portal.contract"

const NO_CONTACT = "none"
const STILL_ONLINE_HINT =
  "La versione pubblica resta sul sito finché PoliNetwork non approva una proposta di scheda senza questo contatto"

/**
 * The Contatti tab: the association's contacts by function and its collaboration flag. `editable`: the viewer may
 * change the contacts (its representatives and the Direttivo, while the association is active); `collaborate`: the
 * collaboration flag too (its representatives only). `highlight` marks a contact, from a link (`?contact=`).
 * `onSaveContacts` sends the whole list with the message to confirm it; both callbacks throw an Italian message.
 */
export function ContactsTab({
  association: a,
  editable,
  collaborate,
  highlight,
  onSaveContacts,
  onCollaboration,
}: {
  association: Detail
  editable: boolean
  collaborate: boolean
  highlight?: string
  onSaveContacts: (contacts: Contact[], done: string) => Promise<void>
  onCollaboration: (open: boolean, contactId: string | null) => Promise<void>
}) {
  const rows = associationContacts(a)
  const contacts = withoutStale(rows)
  const proposal = workingProposal(a.requests)
  // While PoliNetwork reviews the proposal, the public contacts stay as they are in it.
  const publicLocked = proposal?.status === "submitted"
  const pending = proposal?.profile
    ? compareContacts(a.publishedProfile?.contacts ?? [], proposal.profile.contacts)
    : null
  const online = new Set((a.publishedProfile?.contacts ?? []).map((c) => c.id))
  const approved = new Set(approvedContacts(a).map((c) => c.id))
  // Made non-public, with the public copy still on the website.
  const stillOnline = (row: ContactRow) => !isPublicContact(row) && online.has(row.id)
  const [proposing, setProposing] = useState(false)
  async function proposeRemoval() {
    setProposing(true)
    try {
      // The same list: the public contacts it leaves out open a new proposal.
      await onSaveContacts(contacts, REMOVAL_PROPOSED)
    } catch (error) {
      console.error(error)
      appToast.error(error instanceof Error ? error.message : "Impossibile salvare. Riprova.")
    } finally {
      setProposing(false)
    }
  }
  const unpublished = new Set(
    [
      ...(pending?.added ?? []),
      ...(pending?.changed ?? []).map((c) => c.after),
      ...(pending?.relinked ?? []).map((c) => c.after),
    ].map((c) => c.id)
  )
  const [editing, setEditing] = useState<{ contact: Contact | null } | null>(null)
  const [removing, setRemoving] = useState<ContactRow | null>(null)
  const memberName = (sub: string) => a.members.find((m) => m.sub === sub)?.name ?? "Ex referente"
  const canChange = (row: ContactRow) => editable && !(publicLocked && row.visibility === "public")
  const full = contactLimit(contacts, "public") && contactLimit(contacts, "associations")
  const columns: DataTableColumn<ContactRow>[] = [
    {
      id: "function",
      label: "Funzione",
      cell: (row) => contactFunctionLabel[row.function],
      minWidth: 130,
      mobile: "meta",
    },
    {
      id: "label",
      label: "Etichetta",
      fill: true,
      mobile: "main",
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium wrap-anywhere">{row.label}</span>
          {row.stale && (
            <Hint label={STALE_CONTACT_HINT}>
              <span tabIndex={0} aria-label={`Da aggiornare: ${STALE_CONTACT_HINT}`} className="rounded-full">
                <PortalBadge tone="warning">Da aggiornare</PortalBadge>
              </span>
            </Hint>
          )}
          {unpublished.has(row.id) && <PortalBadge tone="brand">Nella proposta</PortalBadge>}
          {stillOnline(row) && (
            <Hint label={STILL_ONLINE_HINT}>
              <span tabIndex={0} aria-label={`Ancora sul sito: ${STILL_ONLINE_HINT}`} className="rounded-full">
                <PortalBadge tone="warning">Ancora sul sito</PortalBadge>
              </span>
            </Hint>
          )}
        </span>
      ),
    },
    {
      id: "email",
      label: "Email",
      minWidth: 220,
      priority: 1,
      mobile: "full",
      cell: (row) => (
        <span className="block min-w-0">
          <a href={`mailto:${row.email}`} className="wrap-anywhere text-(--pn-accent) underline">
            <Sensitive>{row.email}</Sensitive>
          </a>
          {(row.name || row.phone) && (
            <span className="block text-xs wrap-anywhere text-(--pn-fg-muted)">
              <Sensitive>{[row.name, row.phone].filter(Boolean).join(" · ")}</Sensitive>
            </span>
          )}
        </span>
      ),
    },
    {
      id: "visibility",
      label: "Visibilità",
      minWidth: 150,
      priority: 2,
      mobile: "meta",
      cell: (row) => visibilityLabel[row.visibility],
    },
    {
      id: "linked",
      label: "Collegato a",
      minWidth: 150,
      priority: 3,
      mobile: "meta",
      cell: (row) =>
        row.linkedSub ? (
          <span className={cn(row.stale && "text-(--pn-fg-muted)")}>
            <Sensitive>{memberName(row.linkedSub)}</Sensitive>
          </span>
        ) : (
          <span className="text-(--pn-fg-muted)">Nessuno</span>
        ),
    },
  ]
  return (
    <div className="space-y-5">
      <section className="space-y-4">
        <SectionHeading
          title="Contatti"
          description="Chi contattare per ciascuna funzione. I contatti pubblici vanno sul sito con la scheda, dopo l’approvazione di PoliNetwork; gli altri si salvano subito."
          action={
            editable && (
              <Hint label={full ?? ""}>
                <Button disabled={!!full} onClick={() => setEditing({ contact: null })}>
                  <Plus data-icon="inline-start" aria-hidden />
                  Aggiungi contatto
                </Button>
              </Hint>
            )
          }
        />
        {!editable && (
          <InlineAlert tone="neutral">
            {a.deletedAt
              ? "L’associazione è eliminata: i contatti si possono solo consultare."
              : a.status === "suspended"
                ? "La gestione è sospesa: i contatti si possono solo consultare."
                : a.status === "archived"
                  ? "L’associazione è archiviata: i contatti si possono solo consultare."
                  : "Solo i referenti dell’associazione e il Direttivo possono modificare i contatti."}
          </InlineAlert>
        )}
        {pending && (
          <InlineAlert
            tone="info"
            action={
              <Link
                to="/dashboard/associations/$id"
                params={{ id: a.id }}
                search={{ tab: "profile" }}
                className="text-[13px] font-medium underline"
              >
                Vai alla scheda pubblica
              </Link>
            }
          >
            {publicLocked
              ? "Le modifiche ai contatti pubblici sono nella proposta di scheda in revisione: finché PoliNetwork non decide, i contatti pubblici restano come sono."
              : a.canSubmit
                ? "Le modifiche ai contatti pubblici sono nella proposta di scheda: inviala a PoliNetwork, che la pubblica dopo l’approvazione."
                : "Le modifiche ai contatti pubblici sono nella proposta di scheda: un responsabile la invia a PoliNetwork, che la pubblica dopo l’approvazione."}
          </InlineAlert>
        )}
        {!proposal && editable && rows.some(stillOnline) && (
          <InlineAlert
            tone="warning"
            action={
              <Button variant="outline" size="sm" disabled={proposing} onClick={() => void proposeRemoval()}>
                Proponi la rimozione
              </Button>
            }
          >
            La versione pubblica di un contatto che avete reso non pubblico è ancora sul sito: toglierla richiede
            l’approvazione di una proposta di scheda.
          </InlineAlert>
        )}
        <DataTable
          label="Contatti dell’associazione"
          locale="it"
          columns={columns}
          rows={rows}
          getRowId={(row) => row.id}
          selectedRowId={highlight}
          actionsWidth={96}
          actions={
            editable
              ? (row) =>
                  canChange(row) && (
                    <RowActions>
                      <IconButton
                        icon={Pencil}
                        label="Modifica"
                        ariaLabel={`Modifica ${row.label}`}
                        onClick={() => setEditing({ contact: withoutStale([row])[0] })}
                      />
                      <IconButton
                        icon={Trash2}
                        tone="danger"
                        label="Elimina"
                        ariaLabel={`Elimina ${row.label}`}
                        onClick={() => setRemoving(row)}
                      />
                    </RowActions>
                  )
              : undefined
          }
          empty={<p className="p-4 text-sm text-(--pn-fg-muted)">Non ci sono contatti.</p>}
        />
      </section>
      <CollaborationPanel association={a} contacts={rows} enabled={collaborate} onSave={onCollaboration} />
      {editing && (
        <ContactDialog
          contact={editing.contact}
          contacts={contacts}
          members={a.members}
          publicLocked={publicLocked}
          onClose={() => setEditing(null)}
          onSave={async (contact) => {
            const previous = contacts.find((c) => c.id === contact.id)
            await onSaveContacts(withContact(contacts, contact), contactSavedMessage(previous, contact, online))
            setEditing(null)
          }}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title="Eliminare il contatto?"
        description={
          removing
            ? contactRemovalText(removing, {
                approved,
                online,
                collaboration: a.collaboration.contactId === removing.id,
              })
            : ""
        }
        confirmLabel="Elimina contatto"
        cancelLabel="Annulla"
        onConfirm={async () => {
          if (!removing) return
          await onSaveContacts(
            contacts.filter((c) => c.id !== removing.id),
            contactRemovedMessage(removing, online)
          )
          setRemoving(null)
        }}
      />
    </div>
  )
}

/**
 * Open to collaborations, and the contact other associations write to: saved at once. Other associations see the flag
 * in the portal's directory, and the contact only if its visibility lets them.
 */
function CollaborationPanel({
  association: a,
  contacts,
  enabled,
  onSave,
}: {
  association: Detail
  contacts: ContactRow[]
  enabled: boolean
  onSave: (open: boolean, contactId: string | null) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const switchId = useId()
  const selectId = useId()
  const { open, contactId } = a.collaboration
  const chosen = contacts.find((c) => c.id === contactId)
  // A public contact already approved, removed in the proposal, stays the contact for collaborations until the approval.
  const leaving = chosen ? undefined : approvedContacts(a).find((c) => c.id === contactId)
  const current = chosen ?? leaving
  const currentOnline = (a.publishedProfile?.contacts ?? []).some((c) => c.id === current?.id)
  async function save(nextOpen: boolean, nextContact: string | null) {
    if (saving) return
    setSaving(true)
    try {
      await onSave(nextOpen, nextContact)
    } catch (error) {
      console.error(error)
      appToast.error(error instanceof Error ? error.message : "Impossibile salvare. Riprova.")
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className={panelClass} aria-labelledby={`${switchId}-title`}>
      <div className="space-y-1">
        <h2 id={`${switchId}-title`} className="font-semibold">
          Collaborazioni
        </h2>
        <p className="text-[13px] text-(--pn-fg-muted)">
          Le altre associazioni lo vedono nell’elenco delle associazioni del portale, non sul sito.
          {!enabled && " Lo cambiano i referenti dell’associazione."}
        </p>
      </div>
      <label htmlFor={switchId} className="flex items-center gap-3 text-[14px] font-medium">
        <Switch.Root
          id={switchId}
          checked={open}
          disabled={!enabled || saving}
          onCheckedChange={(checked) => void save(checked, contactId)}
          className="relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border border-(--pn-line-strong) bg-(--pn-muted) p-0.5 transition-colors duration-120 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--pn-accent) data-checked:border-(--pn-accent-solid) data-checked:bg-(--pn-accent-solid) data-disabled:cursor-not-allowed data-disabled:opacity-60"
        >
          <Switch.Thumb className="size-4.5 rounded-full bg-(--pn-surface) shadow-sm transition-transform duration-120 data-checked:translate-x-4" />
        </Switch.Root>
        Aperta a collaborazioni
      </label>
      <FormField
        htmlFor={selectId}
        label="Contatto per le collaborazioni"
        hint={
          leaving
            ? "Questo contatto esce dalla scheda con la proposta: resta il contatto per le collaborazioni finché PoliNetwork non la approva."
            : current?.visibility === "polinetwork" && currentOnline
              ? "La versione pubblica di questo contatto è ancora sul sito: le altre associazioni la vedono finché PoliNetwork non approva la proposta di scheda che la toglie."
              : current?.visibility === "polinetwork"
                ? "Questo contatto lo vede solo PoliNetwork: le altre associazioni vedranno solo che siete aperte a collaborazioni."
                : "Le altre associazioni lo vedono se la sua visibilità lo permette."
        }
      >
        <SelectField
          id={selectId}
          value={contactId ?? NO_CONTACT}
          disabled={!enabled || !open || saving}
          options={[
            { value: NO_CONTACT, label: "Nessuno" },
            ...contacts.map((c) => ({ value: c.id, label: `${c.label} · ${c.email}`, sensitive: true })),
            // The select always shows what is chosen, even a contact no longer among the rows.
            ...(contactId && !chosen
              ? [
                  {
                    value: contactId,
                    label: leaving
                      ? `${leaving.label} · ${leaving.email} (in uscita con la proposta)`
                      : "Contatto non più disponibile",
                    sensitive: !!leaving,
                  },
                ]
              : []),
          ]}
          onChange={(next) => void save(open, next === NO_CONTACT ? null : next)}
        />
      </FormField>
    </section>
  )
}
