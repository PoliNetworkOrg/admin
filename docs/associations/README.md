# Registro e portale delle associazioni

Ogni persona accede a `admin.polinetwork.org` con il proprio account, di solito Google: i referenti in genere non hanno un account PoliNetwork, che hanno solo i soci. Chiunque abbia fatto l'accesso può chiedere di registrare un'associazione o di rappresentarne una già presente. Approvano le persone del Direttivo con `admin:access` e `associations:review`.

Quando una richiesta viene approvata, il backend chiede a PoliNetwork Auth di assegnare il ruolo «Referente associazione» (`associations:manage`). Il referente gestisce un'associazione solo con entrambe le cose: il collegamento approvato a quella associazione e il ruolo in Auth. Il ruolo viene tolto quando la persona non rappresenta più nessuna associazione (revoca, uscita, archiviazione). Se Auth rifiuta un cambio di ruolo, o non risponde dopo 3 tentativi, il Direttivo lo vede in cima al registro con il nome della persona e il motivo (o l’ultimo errore e i tentativi). La voce resta finché qualcuno del Direttivo non la riprova (un rifiuto viene inviato di nuovo a suo nome, un cambio bloccato subito con lo stesso identificativo) o la segna come risolta dopo averla sistemata a mano in Auth. Finché un cambio è bloccato, i successivi per la stessa persona aspettano: segnarlo come risolto li sblocca. Anche i collaboratori passano dall'approvazione, al massimo 10 referenti per associazione.

## Tre decisioni distinte

1. **Registrazione**: la persona propone nome, sigla, informazioni e motivazione privata del proprio ruolo. PoliNetwork verifica e approva l'associazione e il primo responsabile. Una registrazione inserita direttamente da un operatore può rimanere senza referenti.
2. **Rappresentanza**: una persona richiede accesso a un'associazione esistente, oppure riceve un invito. L'invito si accetta con un account personale e PoliNetwork approva esattamente quell'account. Nome ed email non assegnano mai automaticamente accesso.
3. **Pubblicazione**: responsabili e collaboratori preparano una proposta; il responsabile la invia. Solo l'approvazione PoliNetwork cambia la scheda pubblicata. Registrare un'associazione non la pubblica.

Una richiesta duplicata di registrazione può essere trasferita da PoliNetwork al record esistente come richiesta di accesso, senza attribuire automaticamente alcun ruolo.

## Ruoli e schermate

| Persona                        | Funzioni                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Autenticata senza collegamenti | Registra un'associazione, cerca il registro per nome, chiede accesso, segue le proprie richieste           |
| Collaboratore                  | Legge la propria associazione e prepara modifiche della scheda                                             |
| Responsabile                   | Anche invio per pubblicazione, inviti e proposte di modifica dei referenti                                 |
| Direttivo (operatore)          | Registro completo, richieste, approvazioni, note interne, sospensione, oscuramento, archiviazione e revoca |

`/dashboard/associations` presenta le associazioni accessibili, le richieste e la ricerca per chiedere accesso. Il dettaglio separa scheda, richieste, referenti e attività. L'invito atterra su `/associations/invite`, conserva il ritorno dopo il login e mostra l'account prima dell'accettazione.

La scheda comprende nome, sigla, descrizioni italiana e inglese, email pubblica, logo e fino a 30 link con piattaforma, etichetta e URL. Si possono inserire più link Telegram, Twitch o altri canali della stessa piattaforma. Il logo può essere un URL HTTP/S oppure un PNG/JPEG fino a 1 MiB caricato dopo il salvataggio iniziale. Motivazioni di rappresentanza, email degli inviti e note interne non finiscono sul sito pubblico.

## Stati e gestione dei referenti

Le richieste passano per bozza, invio, eventuali integrazioni, approvazione/rifiuto o ritiro. Le modifiche inviate restano separate dalla versione pubblicata, anche durante un rifiuto. La scheda richiede entrambe le descrizioni per essere pubblicata.

Gli inviti scadono dopo 14 giorni, sono monouso e sono invalidati dal ritiro. Ogni nuovo collegamento e ogni cambio di ruolo richiede approvazione. La rimozione ordinaria dell'ultimo responsabile richiede prima un sostituto; l'abbandono personale o una revoca esplicita PoliNetwork sono immediati e lasciano il record segnalato come privo di responsabile.

La sospensione blocca le modifiche dei referenti e può mantenere visibile la scheda; l'oscuramento la rimuove dal sito. L'archiviazione conserva registro e storico, blocca la gestione e oscura la scheda. Le note interne sono visibili solo al Direttivo; se un’altra persona le cambia mentre le modifichi, la pagina mostra il conflitto e chiede quale versione tenere. Ogni richiedente vede soltanto le proprie evidenze; i referenti vedono anche le proposte di contenuto della propria associazione.

## Contratto e rilascio

Il backend espone `associationPortal.*`. Il BFF valida tutte le risposte con `portal.contract.ts`, copia del contratto backend. Login OIDC, sessioni Redis e controllo Origin restano quelli esistenti. L'accesso alla shell è aperto agli account autenticati con una risposta fresca di `me.access`; i singoli servizi interni continuano a richiedere i propri permessi.

Il backend conserva registro, richieste, storico e collegamenti in un aggregato transazionale PostgreSQL. Revisioni ottimistiche, blocchi di riga e chiavi di idempotenza proteggono da approvazioni concorrenti e retry. Le email usano una coda durevole con retry; lo stato è consultabile anche nel portale. Nessuna modifica deve essere ripetuta solo perché il successivo aggiornamento della pagina fallisce.

Le tre PR vanno coordinate: migrazione e backend, poi admin; il sito supporta sia la vecchia risposta sia `extraLinks`. Durante il breve intervallo tra backend e admin, il vecchio editor rifiuta le scritture. La migrazione conserva identificativi e schede pubbliche esistenti, senza assegnare referenti. Verificare `ESIGN_DASHBOARD_URL=https://admin.polinetwork.org`, configurazione email e storage Azure del backend. Prima va rilasciato PoliNetwork Auth con il ruolo collegato `association` e i permessi `associations:manage` e `associations:review` (PoliNetworkOrg/auth#116), poi il backend (PoliNetworkOrg/backend#186), poi la dashboard (PoliNetworkOrg/admin#210). La migrazione del backend è `0061_association_portal`.

Il rilascio richiede backup e normale procedura di migrazione del backend. Queste PR non eseguono migrazioni né deployment in produzione. Dopo il rilascio verificare login reale, consegna invito via email e caricamento logo contro i servizi configurati; la prova automatizzata locale usa account e recapiti fittizi.

## Anteprima locale

Con `AGENT_MODE=true` e senza `AGENT_BACKEND_TOKEN`, il portale usa un registro di esempio in memoria. Scegli `AGENT_ASSOCIATION_ROLE=operator` per le approvazioni oppure `responsible`, `collaborator` o `none` per simulare un referente o un nuovo richiedente. Per i ruoli senza permessi amministrativi, usa anche `AGENT_PERMISSIONS=none`. Nel registro di esempio conferme e revoche aggiornano i ruoli simulati. Il pilota con Google e Auth reale va verificato separatamente in staging.
