# Registro e portale delle associazioni

Ogni persona accede a `admin.polinetwork.org` con il proprio account, di solito Google: i referenti in genere non hanno un account PoliNetwork, che hanno solo i soci. Chiunque abbia fatto l'accesso può chiedere di registrare un'associazione o di rappresentarne una già presente. Approvano le persone del Direttivo con `admin:access` e `associations:review`.

Il referente gestisce un'associazione solo grazie al collegamento approvato a quella associazione, che il backend controlla a ogni richiesta: PoliNetwork Auth non assegna nessun ruolo ai referenti. L'accesso parte appena la richiesta viene approvata, senza dover uscire e rientrare, e finisce con la revoca, l'uscita o l'archiviazione dell'associazione. Anche i collaboratori passano dall'approvazione, al massimo 10 referenti per associazione.

## Tre decisioni distinte

1. **Registrazione**: la persona propone nome, sigla, informazioni e motivazione privata del proprio ruolo. PoliNetwork verifica e approva l'associazione e il primo responsabile. Una registrazione inserita direttamente da un operatore può rimanere senza referenti.
2. **Rappresentanza**: una persona richiede accesso a un'associazione esistente, oppure riceve un invito. L'invito si accetta con un account personale e PoliNetwork approva esattamente quell'account. Nome ed email non assegnano mai automaticamente accesso.
3. **Pubblicazione**: responsabili e collaboratori preparano una proposta; il responsabile la invia. Solo l'approvazione PoliNetwork cambia la scheda pubblicata. Registrare un'associazione non la pubblica.

Una richiesta duplicata di registrazione può essere trasferita da PoliNetwork al record esistente come richiesta di accesso, senza attribuire automaticamente alcun ruolo.

## Ruoli e schermate

| Persona                        | Funzioni                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Autenticata senza collegamenti | Registra un'associazione, cerca le associazioni pubblicate per nome, chiede accesso, segue le proprie richieste |
| Collaboratore                  | Legge la propria associazione e prepara modifiche della scheda                                                  |
| Responsabile                   | Anche invio per pubblicazione, inviti e proposte di modifica dei referenti                                      |
| Direttivo (operatore)          | Registro completo, richieste, approvazioni, note interne, sospensione, oscuramento, archiviazione e revoca      |

`/dashboard/associations` presenta le associazioni accessibili, le richieste e la ricerca per chiedere accesso. Il dettaglio separa scheda, richieste, referenti e attività. L'invito atterra su `/associations/invite`, conserva il ritorno dopo il login e mostra l'account prima dell'accettazione. I link `?token=` e `#token=` vengono scambiati con un riferimento in un cookie cifrato di un’ora prima del login. Il BFF verifica l’invito con la query `associationPortal.invitation`. Il backend esclude le query string dai log di sviluppo. Anche i proxy davanti ad Admin e al backend devono escludere le query string dai log delle richieste di invito.

La scheda comprende nome, sigla, descrizioni italiana e inglese, email pubblica, logo e fino a 30 link con piattaforma, etichetta e URL. Si possono inserire più link Telegram, Twitch o altri canali della stessa piattaforma. Il logo è un PNG/JPEG fino a 1 MiB caricato dal portale dopo il salvataggio iniziale: il backend non accetta URL esterni, così un’immagine approvata non può cambiare in seguito. Un logo già presente (per esempio importato dal vecchio sito) resta finché non viene sostituito o tolto. Motivazioni di rappresentanza, email degli inviti e note interne non finiscono sul sito pubblico.

## Stati e gestione dei referenti

Le richieste passano per bozza, invio, eventuali integrazioni, approvazione/rifiuto o ritiro. Le modifiche inviate restano separate dalla versione pubblicata, anche durante un rifiuto. La scheda richiede entrambe le descrizioni per essere pubblicata.

Gli inviti scadono dopo 14 giorni, sono monouso e sono invalidati dal ritiro. Ogni nuovo collegamento e ogni cambio di ruolo richiede approvazione. La rimozione ordinaria dell'ultimo responsabile richiede prima un sostituto; l'abbandono personale o una revoca esplicita PoliNetwork sono immediati e lasciano il record segnalato come privo di responsabile.

La sospensione blocca le modifiche dei referenti e può mantenere visibile la scheda; l'oscuramento la rimuove dal sito. L’archiviazione conserva registro e storico, oscura la scheda, termina le rappresentanze e chiude le richieste di accesso e gli inviti. La riattivazione non ripristina le rappresentanze terminate. Le note interne sono visibili solo al Direttivo; se un’altra persona le cambia mentre le modifichi, la pagina mostra il conflitto e chiede quale versione tenere. Ogni richiedente vede soltanto le proprie evidenze; i referenti vedono anche le proposte di contenuto della propria associazione.

## Eventi del calendario

Le associazioni propongono eventi per il calendario del sito (`associationEvents.*` del backend, copiato in `portal.contract.ts`; funzioni in `event.functions.ts` e, per il Direttivo, in `portal-review.functions.ts`). La scheda Eventi del dettaglio elenca gli eventi propri e quelli co-organizzati; ogni evento ha la sua pagina in `/dashboard/associations/events/<id>`, e il Direttivo ha la coda in `/dashboard/associations/events`, filtrata per stato (di default "In revisione").

- **Stati:** bozza → in revisione → modifiche richieste, approvato o respinto; un evento approvato si può annullare e, finché non è finito, resta sul sito segnato come "Annullato". Il sito mostra solo gli eventi delle associazioni con un profilo pubblicato. Se un responsabile modifica un evento approvato, l’evento torna in revisione e sparisce dal sito finché non viene riapprovato: il modulo lo avvisa prima di salvare.
- **Chi fa cosa:** la pagina mostra le azioni secondo i flag `can*` della risposta del backend. I referenti salvano, inviano, ritirano, annullano, eliminano e commentano; il Direttivo chiede modifiche (con motivazione), approva, respinge (con motivazione), annulla, elimina e commenta, anche con note interne visibili solo al Direttivo. L’eliminazione nasconde l’evento a tutti e chiede conferma.
- **Co-organizzatori:** altre associazioni attive scelte dall’elenco (`associationPortal.directory`); i loro referenti vedono l’evento senza poterlo modificare.
- **Date:** inizio e fine si inseriscono e si leggono nell’ora italiana (`portal-dates.ts`), qualunque sia il fuso del browser. Giorno e ora vanno indicati insieme; la fine è facoltativa e si può togliere. Il Direttivo può approvare un evento già iniziato finché non è finito. Il luogo è testo libero, con l’opzione "Evento online".
- **Locandina:** solo PNG/JPEG caricati dal portale (fino a 5 MiB e 16 megapixel); `src/start.ts` rifiuta le richieste più grandi prima di leggerle, come per il logo.
- **Ripetizioni:** l’ID dell’evento nasce nel browser all’apertura del modulo, quindi un nuovo tentativo dopo un errore ritrova l’evento già creato (se nel frattempo il modulo è cambiato, il backend lo segnala invece di ignorare le modifiche); i comandi portano la revisione dell’evento e, se l’evento è cambiato nel frattempo, chiedono di ricaricare la pagina.

In anteprima locale il registro di esempio contiene anche Associazione Beta (co-organizzatrice) e alcuni eventi in stati diversi (`portal.fake-events.server.ts` copia le regole del backend).

## Contratto e rilascio

Il backend espone `associationPortal.*`. Il BFF valida tutte le risposte con `portal.contract.ts`, copia del contratto backend. Login OIDC, sessioni Redis e controllo Origin restano quelli esistenti. L'accesso alla shell è aperto agli account autenticati con una risposta fresca di `me.access`; i singoli servizi interni continuano a richiedere i propri permessi.

Il backend conserva registro, richieste, storico e collegamenti in un aggregato transazionale PostgreSQL. Revisioni ottimistiche, blocchi di riga e chiavi di idempotenza proteggono da approvazioni concorrenti e retry. Le email usano una coda durevole con retry; lo stato è consultabile anche nel portale. Nessuna modifica deve essere ripetuta solo perché il successivo aggiornamento della pagina fallisce.

Le tre PR vanno coordinate: migrazione e backend, poi admin; il sito supporta sia la vecchia risposta sia `extraLinks`. Durante il breve intervallo tra backend e admin, il vecchio editor rifiuta le scritture. La migrazione conserva identificativi e schede pubbliche esistenti, senza assegnare referenti. Verificare `ESIGN_DASHBOARD_URL=https://admin.polinetwork.org`, configurazione email e storage Azure del backend. Prima va rilasciato il backend (PoliNetworkOrg/backend#186), poi la dashboard (PoliNetworkOrg/admin#210). Gli eventi del calendario seguono lo stesso ordine: prima il backend con `associationEvents.*` e la sua migrazione `0063_association_events` (PoliNetworkOrg/backend#201), poi questa dashboard (PoliNetworkOrg/admin#226), infine il sito (PoliNetworkOrg/web#226). PoliNetwork Auth non cambia: `associations:review` si crea a mano in Auth e si assegna al ruolo Direttivo, che ha già `admin:access`. La migrazione del backend è `0061_association_portal`.

Il rilascio richiede backup e normale procedura di migrazione del backend. Queste PR non eseguono migrazioni né deployment in produzione. Dopo il rilascio verificare login reale, consegna invito via email e caricamento logo contro i servizi configurati; la prova automatizzata locale usa account e recapiti fittizi.

## Anteprima locale

Con `AGENT_MODE=true` e senza `AGENT_BACKEND_TOKEN`, il portale usa un registro di esempio in memoria. Scegli `AGENT_ASSOCIATION_ROLE=operator` per le approvazioni oppure `responsible`, `collaborator` o `none` per simulare un referente o un nuovo richiedente. Per i ruoli senza permessi amministrativi, usa anche `AGENT_PERMISSIONS=none`. Nel registro di esempio un referente approvato gestisce subito l'associazione, uno revocato perde l'accesso. Il pilota con Google e Auth reale va verificato separatamente in staging.
