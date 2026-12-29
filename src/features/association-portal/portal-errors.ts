const messages = new Map([
  [
    "This registration has no applicant to redirect",
    "Questa registrazione non ha una persona richiedente da trasferire.",
  ],
  ["Active representative not found", "Referente attivo non trovato."],
  ["Already registered", "L’associazione è già registrata."],
  ["An invitation is already pending for this address", "C’è già un invito in attesa per questo indirizzo."],
  [
    "Approve a replacement responsible first; use explicit revocation for urgent removal",
    "Approva prima un nuovo responsabile; per una rimozione urgente usa la revoca.",
  ],
  ["Association not found", "Associazione non trovata."],
  ["No responsible is available for confirmation", "Nessun responsabile è raggiungibile. Scegli come contattarti."],
  ["Only an active responsible can answer this access request", "La richiesta non attende più la tua conferma."],
  ["Choose a different association", "Scegli un’altra associazione."],
  ["Reactivate the association first", "Riattiva prima l’associazione."],
  ["The representative already has this role", "Il referente ha già questo ruolo."],
  ["Name another responsible first", "Nomina prima un altro responsabile."],
  [
    "Name another responsible before leaving",
    "Sei l’ultimo responsabile: nomina prima un altro responsabile. Per chiudere l’associazione, scrivi al Direttivo.",
  ],
  [
    "No account uses this address: send an invitation instead",
    "Nessun account usa questo indirizzo: invia un invito per email.",
  ],
  ["This account already represents the association", "Questo account rappresenta già l’associazione."],
  [
    "More than one account uses this address: send an invitation instead",
    "Più di un account usa questo indirizzo: invia un invito per email.",
  ],
  ["The account directory is unavailable", "L’elenco degli account non è disponibile. Riprova tra poco."],
  ["Only a registered association can be merged", "Si può unire solo un’associazione registrata."],
  [
    "Merge into a registered association that is not archived",
    "Scegli un’associazione registrata e non archiviata in cui unirla.",
  ],
  ["Restore the association first", "Ripristina prima l’associazione."],
  [
    "An association can have at most 10 representatives. Remove one first.",
    "Un’associazione può avere al massimo 10 referenti. Rimuovine prima uno.",
  ],
  [
    "An association can have at most 10 representatives. Remove some first.",
    "Insieme le due associazioni superano i 10 referenti. Rimuovine prima qualcuno.",
  ],
  [
    "An association can have at most 10 representatives.",
    "L’associazione esistente ha già 10 referenti, tra attivi e in attesa: non può accogliere la richiesta.",
  ],
  ["The association is not deleted", "L’associazione non è eliminata."],
  ["A merged association cannot be restored", "Un’associazione unita a un’altra non si può ripristinare."],
  [
    "Complete both descriptions before submitting the public profile",
    "Completa entrambe le descrizioni prima di inviare la scheda.",
  ],
  ["Explain the request before submitting", "Spiega la richiesta prima di inviarla."],
  ["Invitation expired or revoked", "Invito scaduto o revocato."],
  ["Only a responsible can propose representatives", "Solo un responsabile può proporre referenti."],
  [
    "Only an unapproved registration can be redirected to an active association",
    "Solo una registrazione non approvata può essere trasferita a un’associazione attiva.",
  ],
  ["Only the applicant can answer a request for information", "Solo chi ha fatto la richiesta può rispondere."],
  ["Only the applicant can edit this request", "Solo chi ha fatto la richiesta può modificarla."],
  ["PoliNetwork approval is required", "Serve l’approvazione di PoliNetwork."],
  ["Reactivate the association before approving changes", "Riattiva l’associazione prima di approvare modifiche."],
  ["Register the association first", "Registra prima l’associazione."],
  ["Send the registration first", "Invia prima la registrazione: la scheda la segue."],
  ["Reload the request before continuing", "Ricarica la richiesta prima di continuare."],
  ["Representative not found", "Referente non trovato."],
  ["Request not found", "Richiesta non trovata."],
  ["Review registration first", "Esamina prima la registrazione."],
  ["The applicant already has access", "La persona ha già accesso."],
  [
    "Your account was merged. Sign in again before continuing.",
    "Il tuo account è stato unito a un altro. Accedi di nuovo per continuare.",
  ],
  [
    "The association changed. Reload before continuing.",
    "L’associazione è cambiata. Ricarica la pagina prima di continuare.",
  ],
  ["The invited person must accept before approval", "La persona invitata deve accettare prima dell’approvazione."],
  ["The request is not awaiting review", "La richiesta non è in attesa di revisione."],
  ["There is already a working profile", "C’è già una proposta di scheda in corso."],
  [
    "This association is not available for an access request",
    "Non è possibile richiedere accesso a questa associazione.",
  ],
  ["This request cannot be submitted", "Questa richiesta non può essere inviata."],
  ["This request has no editable profile", "Questa richiesta non ha una scheda modificabile."],
  ["This request is already closed", "Questa richiesta è già chiusa."],
  ["Withdraw the submitted request before editing", "Ritira la richiesta inviata prima di modificarla."],
  ["You already have an open access request", "Hai già una richiesta di accesso aperta."],
  ["You already represent this association", "Rappresenti già questa associazione."],
  ["You cannot edit this association", "Non puoi modificare questa associazione."],
  ["You cannot submit this request", "Non puoi inviare questa richiesta."],
  ["The association is not active", "L’associazione non è attiva."],
  ["The applicant already has an open access request", "La persona ha già una richiesta di accesso aperta."],
  [
    "Too many requests today. Contact PoliNetwork.",
    "Hai raggiunto il limite di richieste per oggi. Contatta PoliNetwork.",
  ],
  [
    "You already have ten registration drafts or requests. Contact PoliNetwork.",
    "Hai raggiunto il limite di bozze o richieste di registrazione aperte. Contatta PoliNetwork.",
  ],
  ["Too many open registration drafts", "Hai raggiunto il limite di bozze di registrazione aperte."],
  [
    "An invitation was recently sent to this address",
    "È già stato inviato un invito a questo indirizzo nelle ultime 24 ore.",
  ],
  [
    "Only an authorized participant can answer a request for information",
    "Soltanto una persona coinvolta può rispondere.",
  ],
  ["Only an active responsible can manage this proposal", "Solo un responsabile attivo può gestire questa proposta."],
  [
    "Only a responsible or approver can propose representatives for an active association",
    "Solo un responsabile o PoliNetwork può proporre referenti per un’associazione attiva.",
  ],
  ["The proposer is no longer a responsible", "Chi ha fatto la proposta non è più responsabile."],
  [
    "Choose one of PoliNetwork's contacts",
    "Questo recapito di PoliNetwork non è più disponibile. Ricarica la pagina e scegline un altro.",
  ],
  [
    "Use an explicit role change for an existing representative",
    "Proponi un cambio di ruolo per la persona che è già referente.",
  ],
  ["The target is no longer a representative", "La persona non è più referente."],
  ["This representative already has a pending request", "C’è già una richiesta aperta per questa persona."],
  ["You already have an open representation request", "Hai già una richiesta di rappresentanza aperta."],
  [
    "This command ID was already used. Reload before continuing.",
    "Operazione già usata. Ricarica la pagina prima di continuare.",
  ],
  [
    "This registration command ID was already used.",
    "La registrazione precedente è già stata elaborata. Controlla le tue richieste.",
  ],
  [
    "Choose a valid PNG or JPEG logo up to 1 MiB and 4 megapixels",
    "Scegli un PNG o un JPEG valido, fino a 1 MiB e 4 megapixel.",
  ],
  ["Too many logo uploads. Try later.", "Troppi caricamenti del logo. Riprova più tardi."],
  // Refusals without a message of their own, and a notification that could not be queued (the change is rolled back).
  ["FORBIDDEN", "Non hai i permessi per questa operazione."],
  ["NOT_FOUND", "Associazione non trovata."],
  [
    "Could not queue the notification",
    "Impossibile preparare l’email di notifica: la modifica non è stata salvata. Riprova.",
  ],
  // Calendar events (`src/associations/events.ts`, `events-pg.ts` and `events-router.ts` in the backend).
  ["The event cannot end before it starts", "L’evento non può finire prima di iniziare."],
  ["An event can last at most a month", "Un evento può durare al massimo un mese."],
  ["Choose each co-organizer once", "Scegli ogni co-organizzatore una volta sola."],
  [
    "Each co-organizer needs an active responsible",
    "Ogni associazione invitata deve avere almeno un responsabile attivo.",
  ],
  [
    "Only a responsible of the invited association can respond",
    "Solo un responsabile dell’associazione invitata può rispondere.",
  ],
  ["The collaboration invitation is no longer open", "L’invito alla collaborazione è già chiuso."],
  [
    "All co-organizers must confirm before publication",
    "Tutti i co-organizzatori devono confermare prima della pubblicazione.",
  ],
  [
    "Explain why the event is published without every co-organizer's confirmation",
    "Spiega perché pubblichi l’evento senza la conferma di tutti i co-organizzatori.",
  ],
  [
    "Choose co-organizers among the other active associations",
    "Scegli i co-organizzatori tra le altre associazioni attive.",
  ],
  // The Direttivo's own events.
  ["Choose an active association as the organizer", "Scegli un’associazione attiva come organizzatrice."],
  ["The organizing association is no longer active", "L’associazione organizzatrice non è più attiva."],
  [
    "The organizing association needs an active responsible",
    "L’associazione organizzatrice deve avere almeno un responsabile attivo.",
  ],
  [
    "The organizing association declined the event",
    "L’associazione organizzatrice ha rifiutato l’evento: non può andare online come suo.",
  ],
  [
    "Every association must answer before the event is published",
    "Tutte le associazioni coinvolte devono rispondere prima che l’evento sia pubblicato.",
  ],
  [
    "Only PoliNetwork publishes its own events directly",
    "Solo il Direttivo può pubblicare direttamente i propri eventi.",
  ],
  [
    "The Direttivo's own events are not reviewed: publish the event directly",
    "Gli eventi del Direttivo non passano dalla revisione: pubblicali direttamente.",
  ],
  [
    "The Direttivo's own events are not reviewed: withdraw the event to change it",
    "Gli eventi del Direttivo non passano dalla revisione: ritira l’evento per modificarlo.",
  ],
  [
    "The Direttivo's own events are not reviewed: withdraw or delete the event",
    "Gli eventi del Direttivo non passano dalla revisione: ritira o elimina l’evento.",
  ],
  [
    "Add a title and both descriptions before submitting",
    "Aggiungi il titolo e le due descrizioni prima di inviare l’evento.",
  ],
  ["Choose when the event starts", "Scegli quando inizia l’evento."],
  ["The event has already started", "L’evento è già iniziato."],
  ["Add the venue, or mark the event as online", "Indica il luogo, oppure segna l’evento come online."],
  ["Event not found", "Evento non trovato."],
  [
    "Only the representatives of an active association can propose an event",
    "Solo i referenti di un’associazione attiva possono proporre un evento.",
  ],
  ["Only the owner association can change the event", "Solo l’associazione che organizza l’evento può modificarlo."],
  ["The event changed. Reload before continuing.", "L’evento è cambiato. Ricarica la pagina prima di continuare."],
  ["The event is not awaiting review", "L’evento non è in attesa di revisione."],
  ["You cannot edit this event", "Non puoi modificare questo evento."],
  ["Only a responsible can send the event to PoliNetwork", "Solo un responsabile può inviare l’evento a PoliNetwork."],
  ["You cannot withdraw this event", "Non puoi ritirare questo evento."],
  ["Reactivate the association before approving", "Riattiva l’associazione prima di approvare."],
  ["You cannot cancel this event", "Non puoi annullare questo evento."],
  ["You cannot delete this event", "Non puoi eliminare questo evento."],
  ["You cannot comment on this event", "Non puoi commentare questo evento."],
  ["This event ID is already in use. Reload and try again.", "Questo evento esiste già. Ricarica la pagina e riprova."],
  [
    "Choose a valid PNG or JPEG poster up to 5 MiB and 16 megapixels",
    "Scegli un PNG o un JPEG valido, fino a 5 MiB e 16 megapixel.",
  ],
  ["Too many uploads. Try later.", "Troppi caricamenti. Riprova più tardi."],
  ["The event is already over", "L’evento è già finito."],
  ["Upload the poster through the portal", "Carica la locandina dal portale."],
  ["Upload the logo through the portal", "Carica il logo dal portale."],
  [
    "The event was already saved. Reload it before changing it.",
    "L’evento era già stato salvato. Riaprilo dalla lista degli eventi per modificarlo.",
  ],
  ["Poster upload is temporarily unavailable", "Il caricamento della locandina non è disponibile. Riprova tra poco."],
  ["Logo upload is temporarily unavailable", "Il caricamento del logo non è disponibile. Riprova tra poco."],
  // Courses and campuses on the profile (`src/associations/courses.ts` and the profile schema in the backend).
  [
    "A cross-programme association lists no courses",
    "Un’associazione trasversale a tutti i corsi non indica corsi di studio: togli i corsi o la spunta «Trasversale».",
  ],
  ["List each course once", "Indica ogni corso di studio una volta sola."],
  ["List each campus once", "Indica ogni sede una volta sola."],
  // Contacts and the collaboration flag (backend#277).
  [
    "Contact linked to someone who doesn't represent the association",
    "Il contatto è collegato a una persona che non rappresenta più l’associazione: scegli un referente attivo o nessuno.",
  ],
  [
    "Choose one of the association's contacts",
    "Scegli uno dei contatti dell’associazione. Ricarica la pagina e riprova.",
  ],
  ["List each contact once", "Ogni contatto può comparire una volta sola. Ricarica la pagina e riprova."],
  // Promotion requests (backend#279).
  ["Promotion not found", "Richiesta di promozione non trovata."],
  [
    "Promotion review permission is required",
    "Serve il permesso di valutare le promozioni (associations:promotions:review).",
  ],
  [
    "Only the representatives of an active association can request a promotion",
    "Solo i referenti di un’associazione attiva possono chiedere una promozione.",
  ],
  [
    "This promotion ID is already in use. Reload and try again.",
    "Questa richiesta esiste già. Ricarica la pagina e riprova.",
  ],
  [
    "The promotion was already saved. Reload it before changing it.",
    "La richiesta era già stata salvata. Riaprila dalla scheda Promozioni per modificarla.",
  ],
  ["The promotion changed, reload it", "Nel frattempo la richiesta è cambiata. Ricarica la pagina e riprova."],
  [
    "A message with a poster is at most 1024 characters",
    "Con la locandina il testo diventa la didascalia della foto: al massimo 1024 caratteri. Accorcialo o togli la locandina.",
  ],
  ["Choose each group once in a request", "Indica ogni gruppo una volta sola nella richiesta."],
  [
    "One of the groups is not available: choose another one",
    "Uno dei gruppi scelti non è più disponibile: toglilo e scegline un altro.",
  ],
  ["Choose a WhatsApp group of the directory", "Scegli un gruppo WhatsApp dell’elenco di PoliNetwork."],
  [
    "Confirm a Telegram group and a WhatsApp one separately",
    "Conferma un gruppo Telegram e uno WhatsApp separatamente.",
  ],
  ["List each target once", "Indica ogni destinatario una volta sola."],
  ["The deadline cannot be before the desired date", "La scadenza non può essere prima della data desiderata."],
  [
    "Promote an event of the association or one it confirmed as co-organizer",
    "Puoi promuovere solo un evento dell’associazione o uno che ha confermato come co-organizzatrice.",
  ],
  ["Only a published event can be promoted", "Si può promuovere solo un evento pubblicato sul sito."],
  ["A cancelled event cannot be promoted", "Un evento annullato non si può promuovere."],
  ["Only the association's representatives can do this", "Solo i referenti dell’associazione possono farlo."],
  [
    "The association is not active: its representatives can only withdraw and comment",
    "L’associazione non è attiva: si può solo ritirare la richiesta o commentarla.",
  ],
  ["This promotion can no longer be changed", "La richiesta non si può più modificare. Ricarica la pagina."],
  [
    "Only a responsible can send a promotion to PoliNetwork",
    "Solo un responsabile può inviare la richiesta a PoliNetwork.",
  ],
  ["This promotion can no longer be sent", "La richiesta non si può più inviare. Ricarica la pagina."],
  ["Choose a desired date at least 3 days ahead", "Scegli una data desiderata ad almeno 3 giorni da oggi."],
  ["This promotion can no longer be withdrawn", "La richiesta non si può più ritirare. Ricarica la pagina."],
  [
    "Only a responsible can withdraw this promotion",
    "Solo un responsabile può ritirare la richiesta; chi l’ha scritta può ritirare solo la propria bozza.",
  ],
  ["Only reviewers can write internal notes", "Solo chi valuta le promozioni può scrivere note interne."],
  [
    "Only the association's representatives and the reviewers can comment",
    "Possono commentare solo i referenti dell’associazione e chi valuta le promozioni.",
  ],
  ["The promotion is not waiting for a decision", "La richiesta non aspetta più una decisione. Ricarica la pagina."],
  [
    "Confirm the groups of the promotion's own targets",
    "Conferma i gruppi dei destinatari della richiesta. Ricarica la pagina e riprova.",
  ],
  [
    "Choose a Telegram group the bot knows for each group target",
    "Per ogni destinatario che è un gruppo scegli un gruppo dall’elenco: su Telegram, uno in cui c’è il bot.",
  ],
  ["Choose each group once for a target", "Scegli ogni gruppo una sola volta per destinatario."],
  [
    "Confirm at least one group or channel for each target",
    "Conferma almeno un gruppo o canale per ogni destinatario.",
  ],
  [
    "A group already has a promotion within 15 days",
    "Uno dei gruppi ha già una promozione a meno di 15 giorni: controlla i conflitti e scegli un’altra data.",
  ],
  ["This promotion can no longer be rejected", "La richiesta non si può più rifiutare. Ricarica la pagina."],
  ["Approve the promotion before scheduling it", "Approva la richiesta prima di programmarla."],
  ["Choose a time in the future", "Scegli una data e un’ora future."],
  ["Schedule the promotion before its deadline", "Programma la promozione entro la scadenza indicata."],
  ["Approve the promotion before marking it published", "Approva la richiesta prima di segnarla come pubblicata."],
  ["The publication time cannot be in the future", "La data di pubblicazione non può essere nel futuro."],
  ["The publication can't be before the approval", "La pubblicazione non può essere prima dell’approvazione."],
  ["Give one link for each confirmed group", "Indica un link (o nessuno) per ogni gruppo confermato."],
  // Posts by the bot (backend#322).
  [
    "The message and its link are at most 4096 characters, or 1024 with a poster",
    "Testo e link insieme sono troppo lunghi per un messaggio: al massimo 4096 caratteri, 1024 con la locandina. Accorcia il testo.",
  ],
  [
    "The bot's posts are turned off",
    "La pubblicazione con il bot è spenta: ricarica la pagina e programma la promozione a mano o, se in qualche gruppo è già uscita, pubblica tu negli altri e segnala come pubblicata.",
  ],
  [
    "The bot posts only in Telegram groups, and none is confirmed",
    "Il bot pubblica solo nei gruppi Telegram, e qui non ne è confermato nessuno: programma la promozione a mano.",
  ],
  [
    "The bot can only post a poster uploaded through the portal",
    "Il bot può pubblicare solo una locandina caricata dal portale: programma la promozione a mano.",
  ],
  [
    "The bot has already posted in a group, or may have: mark the promotion published instead",
    "Il bot ha già pubblicato in un gruppo, o potrebbe averlo fatto: la richiesta si può solo segnare come pubblicata.",
  ],
  ["The promotion is not scheduled", "La promozione non è più programmata. Ricarica la pagina."],
  [
    "Only a group the bot did not post in can be tried again",
    "Si può riprovare solo in un gruppo in cui il bot non ha pubblicato. Ricarica la pagina.",
  ],
  [
    "The promotion's deadline has passed",
    "La scadenza della promozione è passata: il bot non può più pubblicarla. Segna la promozione come pubblicata.",
  ],
  [
    "Only a group in doubt can be settled",
    "Questo gruppo non è più da verificare: nel frattempo il suo stato è cambiato. Ricarica la pagina.",
  ],
  [
    "The bot is still posting, or a group has to be checked first",
    "Il bot sta ancora pubblicando, o c’è un gruppo da verificare: aspetta o verificalo, poi segna la promozione come pubblicata.",
  ],
  [
    "Leave out only groups the bot did not post in, and not every destination",
    "Si possono lasciare fuori solo i gruppi in cui il bot non ha pubblicato, e non tutti i destinatari.",
  ],
  // Promotion credits (backend#280).
  [
    "Not enough credits for this request",
    "I crediti disponibili non bastano per questa richiesta, contando quelle già inviate: togli qualche destinatario o aspetta il prossimo semestre.",
  ],
  [
    "Not enough credits",
    "L’associazione non ha abbastanza crediti per questa promozione: chiedi modifiche o rifiutala.",
  ],
  ['Give a price for every "other" target', "Indica il costo di ogni destinatario «Altro»."],
  ['Only "other" targets take a price', "Solo i destinatari «Altro» hanno un costo da indicare. Ricarica la pagina."],
  ["Credit management permission is required", "Serve il permesso di gestire i crediti (associations:credits:manage)."],
  ["Only registered associations have credits", "Solo le associazioni registrate hanno crediti."],
  ["A balance cannot go below zero", "Il saldo non può scendere sotto zero."],
  [
    "Turn credits on before opening a semester",
    "I crediti sono spenti: si apre il semestre dopo che sono stati attivati.",
  ],
  [
    "Turn credits on and off in Switches",
    "I crediti si attivano e si spengono in Switches, non dalle regole. Ricarica la pagina e riprova.",
  ],
  ["Choose the first day of a semester in the rules", "Scegli il primo giorno di un semestre previsto dalle regole."],
  ["This semester has not started yet", "Il semestre non è ancora iniziato."],
  ["A later semester is already open", "È già aperto un semestre successivo."],
  [
    "This semester is already open, from its start before the rules changed",
    "Questo semestre è già aperto, con la data di inizio di prima che cambiassero le regole.",
  ],
  [
    "The credit rules changed in the meantime",
    "Nel frattempo qualcuno ha cambiato le regole dei crediti. Ricarica la pagina, controllale e riprova.",
  ],
  [
    "This adjustment was already recorded with other values",
    "Questa rettifica è già stata registrata, con altri valori. Chiudi, controlla i movimenti e fanne un’altra se serve.",
  ],
  [
    "This sanction was already recorded with another reason",
    "Questa sanzione è già stata registrata, con un altro motivo. Chiudi e controlla i movimenti.",
  ],
  ["Semester starts must be different", "Le date di inizio dei semestri devono essere diverse."],
  ["Give an amount", "Indica un importo diverso da zero."],
  ["Choose a day every year has", "Scegli un giorno che esiste in ogni anno (non il 29 febbraio)."],
  // The guided handover (backend#281).
  [
    "Only an active responsible can start a handover",
    "Solo un responsabile attivo può avviare il passaggio di consegne.",
  ],
  [
    "Reactivate the association before starting a handover",
    "Il passaggio di consegne si avvia solo con l’associazione attiva: la gestione è sospesa.",
  ],
  ["A handover is already in progress", "C’è già un passaggio di consegne in corso. Ricarica la pagina."],
  ["No handover is in progress", "Non c’è più un passaggio di consegne in corso. Ricarica la pagina."],
  [
    "Only the outgoing responsible can continue the handover",
    "Solo il responsabile che ha avviato il passaggio di consegne può portarlo avanti.",
  ],
  [
    "Update the stale contacts before confirming the handover",
    "Alcuni contatti sono collegati a chi non è più referente: aggiornali o rimuovili, poi conferma.",
  ],
  [
    "The contacts changed. Review them again before confirming.",
    "Nel frattempo i contatti sono cambiati: ricontrollali e conferma di nuovo.",
  ],
  [
    "Get a new responsible approved before completing the handover",
    "Per completare il passaggio serve un altro responsabile attivo, approvato da PoliNetwork.",
  ],
  [
    "Confirm both steps before completing the handover",
    "Prima di completare conferma i contatti personali e i lavori aperti.",
  ],
  ["Give a reason for closing the handover", "Indica perché chiudi il passaggio di consegne."],
])

/**
 * Refusals that name a course code, a campus or a limit: one Italian sentence each, whatever they name (`$1` for the
 * group a request names, which its author has to find among many).
 */
const patterns: [RegExp, string][] = [
  [
    /^Choose at most \d+ groups in one request$/,
    "Una richiesta può indicare al massimo 100 gruppi: togline qualcuno e riprova.",
  ],
  [
    /^The group "(.*)" is not available: choose another one$/s,
    "Il gruppo «$1» non è più disponibile: toglilo e scegline un altro.",
  ],
  // The sentence above, already translated.
  [/^(Il gruppo «.*» non è più disponibile: toglilo e scegline un altro\.)$/s, "$1"],
  [
    /^Unknown course \S+$/,
    "Uno dei corsi di studio scelti non è nel catalogo del Politecnico. Ricarica la pagina e riprova.",
  ],
  [
    /^Course \S+ is no longer offered$/,
    "Uno dei corsi di studio scelti non è più attivo e non si può aggiungere di nuovo: toglilo e riprova.",
  ],
  [/^Unknown exam \S+$/, "Uno degli esami scelti non è nell’elenco di quest’anno. Cercalo di nuovo e riprova."],
  [/^Unknown campus .+$/, "Una delle sedi scelte non è più disponibile: toglila e riprova."],
  // The limits on contacts, whatever number the backend names.
  [/^An association can have at most \d+ public contacts$/, "Hai raggiunto il numero massimo di contatti pubblici."],
  [
    /^An association can have at most \d+ non-public contacts$/,
    "Hai raggiunto il numero massimo di contatti non pubblici, contando quelli in attesa di diventare pubblici.",
  ],
]

const translated = new Set([...messages.values(), ...patterns.map(([, italian]) => italian)])

/**
 * The Italian for a backend refusal, or `fallback` for any other message, which may carry implementation details. A
 * message a server function already translated passes unchanged, so the browser may translate it again.
 */
export function portalSubmissionError(message: string, fallback: string) {
  const known = messages.get(message)
  if (known) return known
  const named = patterns.find(([pattern]) => pattern.test(message))
  if (named) return message.replace(...named)
  return translated.has(message) ? message : fallback
}

/**
 * For an association command that failed for a reason the backend doesn't name: it may have been applied all the
 * same, and most commands are sent with a fresh ID, so the next step is to look rather than to repeat it.
 */
export const PORTAL_COMMAND_FALLBACK =
  "Impossibile completare l’operazione. Ricarica la pagina per vedere se è stata applicata."
