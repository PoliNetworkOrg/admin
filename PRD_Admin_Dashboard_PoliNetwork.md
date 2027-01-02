# PRD — Admin Dashboard PoliNetwork

**Versione:** 4.2 · **Aggiornamento:** 22 dicembre 2026 · **Stato:** proposta di prodotto aggiornata per revisione.

Documenti: [classificazione e prossime attività](PRD_Classificazione_Feature.md), [MVP](MVP.md),
[People](Persone_Volontari_Soci.md), [permessi](RBAC_Ruoli_Permessi.md),
[design IdP](IdentityProvider_Design.md), [modello dati](IdentityProvider_DataModel.md),
[checklist sito](Checklist_Sito_Web.md).

## 0. Scopo e metodo

Dare al team una base attuale per decidere e assegnare il lavoro. Prima gli strumenti interni, poi i servizi
per soggetti esterni. Questa revisione sostituisce le ipotesi di agosto–ottobre, in particolare il registro
unico persone/soci/censimento e i collegamenti automatici delle identità.

**Presente in main** significa codice integrato, non deploy o collaudo certificato. **In PR** significa lavoro
non integrato. **Da progettare** significa che il requisito non è un contratto da implementare subito.
Le decisioni People del 29 ottobre in [admin#146](https://github.com/PoliNetworkOrg/admin/issues/146)
prevalgono sui vecchi documenti e sulle descrizioni delle PR #132/#136. Le fonti fissate sono in §21.

### 0.1 Stato attuale

**In main admin** (`89b72dd`):

- People: operazioni massive e Add people (#219), identità e join Socio (#220), checklist (#221), fusione duplicati
  e cancellazione di schede mai collegate (#222), approvazioni dei ruoli (#206).
- Soci: registro, ammissione, quote, bonifici e area personale (#158–#163). Censimento resta un mockup.
- Regolamenti (#150/#151, #172–#178), eSign (#214/#216/#218), audit admin (#123), MCP (#137).
- **Portale associazioni** (#210), eventi e calendario (#226/#227), eventi del Direttivo e menu Gestione (#228),
  registrazione e richieste più chiare (#231), conferma dei responsabili e recapiti (#232).
- Ringraziamenti per progetto (#223), conteggi Overview dal backend (#248/#260).

**In PR, non integrato** (§20):

- Estensioni del portale associazioni, sei PR in pila (#249 → #250 → #255 → #256 → #257 → #258).
- Portale Progetti, quattro PR in pila (#251 → #252 → #253 → #254), con backend#269–#273.
- Ciclo di cessazione Soci (#169, bozza), firme email (#204), correzione dei log degli inviti (#261).

**Il punto più urgente:** cinque delle sei PR associazioni (#250, #255–#258) dipendono da API backend che non hanno
né codice in main né una PR aperta (backend#241, #242, #243, #245, #246). La PR backend precedente, #158, è chiusa
senza merge. Solo #249 ha la controparte aperta (backend#247).

## 1. Persone, ruoli e gerarchie

Socio, Group Admin e membro di team sono categorie indipendenti. Essere admin di un gruppo Telegram non
costituisce la fonte dei ruoli organizzativi. Telegram collegato non è necessario per entrare nella dashboard.

La direzione approvata in #146 separa:

1. **People:** Group Admin, Capo Admin e membri/Lead dei team, collegati ai ruoli Auth.
2. **Soci:** utenti Entra ID, quote e rinnovi, separati dai record People.
3. **Censimento:** conferma periodica degli admin, costruita dopo la fase 1.

Una persona non collegata vive soltanto nel backend. Nessun utente preliminare in Auth, nessun matching
per nome, email o Telegram. Sono previsti solo invito accettato e collegamento manuale autorizzato.

## 2. Fondamenta

### 2.1 Autorizzazione

Implementata: `me.access`, permessi esatti, middleware BFF e controllo indipendente nel backend.
`/dashboard` ammette `admin:access` oppure `people:self`; quest'ultimo apre la vista limitata.
Un’assegnazione o delega Regolamenti consente inoltre il solo accesso alle Bozze, verificato dal backend.
In main gli incarichi delle schede collegate sono sincronizzati con Auth; quelli senza account restano pending.

Implementati in Auth#73: binding predeterminati `admin`, `capo`, `team:<key>:member`, `team:<key>:lead`.
Auth controlla delega, autorizzazione corrente e divieto di autoassegnazione. Ruoli con permessi `idp:*`
non sono associabili a People. Un Lead può gestire i membri del proprio team, senza promuovere Lead.
Il Capo Admin consulta i propri admin; la loro gestione resta futura.

### 2.2 Audit amministrativo

Il backend registra le mutazioni e offre `audit.list` (backend#90); la pagina in sola lettura è integrata
in admin#123, protetta da `audit:read`. Il permesso esiste nell'Auth di produzione ed è assegnato a ruoli
(verificato il 22 dicembre); Auth#76, che lo proponeva nel codice, è chiusa senza merge. Resta da verificare la copertura degli eventi
Auth: il middleware backend da solo non dimostra che le modifiche avviate nell'IdP compaiano nella vista comune.
Ricerca, filtri e dettaglio dipendono dai dati effettivamente raccolti; non includere segreti o contenuti dei file.

### 2.3 Ricerca

La palette ⌘K esiste: naviga alle sezioni e avvia ricerche tramite `?q=`. Una ricerca unica che restituisca
record di più domini resta futura; non ricostruire la palette per implementarla.

### 2.4 Overview

Conteggi (dalle procedure di conteggio del backend, admin#248/#260), segnalazioni, grant e andamento della creazione
utenti Telegram sono implementati secondo i permessi. Quest'ultimo non misura utenti attivi o audience. Indicatori aggregati People/quote restano un incremento da definire sui domini attuali.

**Richiesto: «Da fare» unico (N1, P0).** Overview deve mostrare in un solo elenco ciò che attende chi la apre: bonifici
da rivedere, domande di iscrizione, incarichi rifiutati, segnalazioni, richieste di associazioni e progetti, firme in
attesa. Ogni voce porta alla pagina dove si agisce e compare solo a chi ha il permesso per farlo. I pannelli di
admin#253 e #255 confluiscono qui.

### 2.5 Consensi

La prima iterazione People non costituisce il contratto corrente né certifica un processo definitivo di informative,
consensi versionati e retention. Il cleanup ha tolto i flussi collegati al censimento. Progettare il processo futuro
con testi, prova di accettazione, revoca e destinatari prima di collegarlo a eSign. Una firma PDF generica non
completa da sola il processo privacy.

### 2.6 Identity Provider

Auth è autonomo; admin è un consumer OIDC con sessioni Redis dedicate e token solo server-side.
Google/Entra, passkey, Telegram collegato e verifica studente vivono nell'IdP. Socio/Direttivo derivano da Entra.
Il sito usa credenziali di servizio per le letture: questo non è login personale dei visitatori.
Non ricostruire autenticazione o RBAC dentro admin.

### 2.7 eSign

La firma CIE passa dall'app locale: il PIN resta nella sua pagina, mai nel BFF. Da telefono/tablet si consulta;
la firma richiede computer e lettore. La dashboard non permette upload di un PDF firmato altrove nel flusso generico.
Riusare viewer, compositore, firma multipla e gestione drive. Il ponte ricevute People è stato rimosso; il design Soci del 9 novembre esclude ricevute associative e firma CIE.
Prima di dichiarare il servizio operativo, raccogliere evidenza di configurazione Graph/drive, permessi,
installazione dell'agent e firma con CIE reale sui sistemi supportati ([tracker](docs/esign/TRACKER.md)).

## 3. People: fase 1 integrata

La roadmap [#146](https://github.com/PoliNetworkOrg/admin/issues/146) resta il riferimento di separazione dei domini.
Cleanup #147, ruoli #148 e collegamenti #149 sono in main con Auth#73 e backend#105/#106/#109.
[Specifica e stato dettagliati](Persone_Volontari_Soci.md).

Le schede richiedono nome/cognome; incarichi `pending`, `sent`, `applied`, `refused` distinguono attesa e rifiuto.
Invito e link manuale sono gli unici collegamenti; `/people/invite` è fuori dalla shell protetta.
Non creare placeholder Auth o ripristinare matching automatico e tracciamento gruppi Telegram. La fusione autorizzata di schede duplicate è invece disponibile con anteprima (#222).
**Onboarding dei Group Admin ([admin#189](https://github.com/PoliNetworkOrg/admin/issues/189)).** Secondo la checklist
dell'issue, tutte le sotto-issue sono chiuse, il permesso `people:delete` è configurato, i dati sono stati ripuliti,
i soci già registrati sono stati collegati a mano e il pilota con 3–5 inviti è concluso. Restano l'invio massivo degli
altri inviti e, dopo sette giorni, il reinvio di quelli scaduti e il richiamo a chi non ha collegato Telegram. Al 27
novembre erano 113 gli admin non collegati. Questa revisione non ha controllato se l'invio sia partito.

L'import generale originario (#141/backend#103) è stato stralciato; Add people supporta ora righe incollate o CSV con anteprima e risultato per riga (#219).
La PR #153 per il seed una tantum è chiusa senza merge. La preview locale CSV del Libro Soci è un filone separato
(backend#152/admin#173).

## 4. Governance e Regolamenti

Regolamenti è ora un'area implementata (admin#150/#151), inizialmente per la Raccolta dei Regolamenti Interni.
Comprende bozze, assegnazioni viewer/commenter/editor, collaborazione CodeMirror/Yjs, PDF, commenti, storico,
differenze, merge, approvazione, emanazione tramite GitHub App e notifiche Soci con copia a Direttivo/Probiviri.
Auth#82 aggiunge Presidente e Segretario. Permessi e deleghe sono descritti nel documento RBAC.

Verificare worker LaTeX isolato, servizio collab, repository legal, GitHub App e destinatari prima del rilascio operativo.
Sono integrati il catalogo di più documenti, upload, creazione/rinomina/eliminazione bozze, aggiunta e rimozione
dei sorgenti e bozze segrete (admin#172/#174–#178, backend#153–#156). Il bot riceve il comando di pubblicazione
dei regolamenti (telegram#161). Fonte implementativa: [Regolamenti](docs/regulations/README.md).

## 5. Admin e Capo Admin

Pagine ricostruite in #148 sui ruoli Auth e sulla relazione «Capo di riferimento»; nessuna dipendenza dai gruppi Telegram.
Il Capo consulta solo i propri admin; gestione e approvazione ingressi restano fuori scope.
Verificare lo scoping anche chiamando il backend direttamente.

## 6. Soci e quote

Il [design approvato il 9 novembre](docs/people/soci.md) sostituisce le ipotesi precedenti della fase 2 #144.
Entra è fonte dell'appartenenza corrente; object ID collega il registro e `employeeId` conserva il numero.
`soci:read` / `soci:write` sono attivi. Registro, ammissione, registrazione soci Entra esistenti, modifica dati e numero
sono integrati; Microsoft 365 non offre più scritture.

Quote: 5 euro, annualità settembre–agosto, scadenza rinnovo 31 dicembre ed esenzione dell'annualità successiva
per ammissioni giugno–agosto. Il socio carica la prova bonifico PDF/PNG/JPEG (10 MB); il Direttivo conferma,
rifiuta con motivo o segna pagato manualmente. My area funziona anche senza scheda People, tramite `people:self`
e object ID Entra nello snapshot Auth#86. Nessuna ricevuta associativa numerata o firma CIE in questa fase.

Backend#129 e admin#163 implementano quote e self-service; backend#130 compleanni e template italiani.
Cessazione/ripristino, anteprima della decadenza e cancellazione di un account in attesa sono in admin#169, in bozza.
La controparte backend#151 è chiusa senza merge. La revisione ha rilevato che la decadenza automatica al 1° gennaio
contrasta con lo Statuto, art. 11.1(a): la perdita della qualità di socio per quota non pagata è deliberata
dall'Assemblea su proposta del Consiglio Direttivo, non prima di un mese dal mancato pagamento. **Confermato in
revisione il 22 dicembre:** la decadenza è deliberata dall'Assemblea e gestita con N5 (§19), non da un job automatico.
Cambiano quindi anche la UI (motivo `lapsed` manuale, niente cancellazione di un espulso prima dell'efficacia, niente
ripristino di se stessi) e il [design Soci](docs/people/soci.md), che descrive ancora il job automatico. La preview
locale CSV del Libro Soci è integrata (backend#152, admin#173).

### 6.1 Iscrizione a socio dalla dashboard

**Da progettare.** Oggi la richiesta di ammissione avviene fuori dalla dashboard: il Direttivo ammette chi ha già
pagato e la prima quota risulta saldata (Soci › Admit socio). L'obiettivo è gestire l'intero rapporto in dashboard,
dalla domanda al recesso, seguendo lo Statuto (artt. su Ammissione e Recesso), che mette il pagamento **dopo**
l'accettazione.

| Passo            | Chi                      | In dashboard                                                                                                                                     | Termine da Statuto                                                                             |
| ---------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| 1. Accesso       | Candidato                | Accede con Google, senza permessi né account PoliNetwork, come nel portale associazioni                                                          | —                                                                                              |
| 2. Domanda       | Candidato                | Dati del Libro Soci, canale di contatto, impegno a rispettare Statuto, regolamenti e delibere, presa visione dell'informativa per candidati soci | —                                                                                              |
| 3. Istruttoria   | Direttivo o delegato     | Coda delle domande; richiesta di integrazioni o documenti                                                                                        | La decisione ha il limite del passo 4                                                          |
| 4. Delibera      | Consiglio Direttivo      | Accetta o rigetta, con riferimento alla delibera                                                                                                 | 30 giorni, 90 per domande di gennaio, febbraio e giugno–settembre                              |
| 5a. Rigetto      | Direttivo                | Motivazione inviata al candidato e all'Assemblea; richiesta di riesame e suo esito                                                               | Motivazione entro 7 giorni; riesame chiesto entro 30/90 giorni, deciso nella seduta successiva |
| 5b. Accettazione | Segretario               | Email con la decisione e le istruzioni di pagamento                                                                                              | Entro 10 giorni                                                                                |
| 6. Quota         | Candidato, poi Direttivo | Carica la ricevuta del bonifico; conferma o rifiuto con motivo                                                                                   | —                                                                                              |
| 7. Iscrizione    | Segretario               | Crea l'account PoliNetwork (o aggiunge quello esistente), assegna il Numero di Socio e scrive il registro                                        | Entro 7 giorni dal pagamento: da quel momento è socio                                          |
| 8. Conferma      | Automatica               | Email con il codice di iscrizione e primo accesso                                                                                                | Entro 7 giorni dall'iscrizione                                                                 |
| Poi              | Socio                    | My area: quota annuale, dati, recesso per iscritto                                                                                               | Recesso immediato, con copia ai Probiviri                                                      |

**Riuso.** Il flusso di creazione account di `members.admit`/`admitExisting`, il caricamento e la revisione dei
bonifici, l'outbox email, la pagina fuori shell degli inviti e l'accesso senza permessi del portale associazioni.
Admit socio resta per i casi gestiti a mano.

**Regole.** Il candidato vede solo la propria domanda; nessuno decide sulla propria. La domanda conserva le versioni
dei documenti accettati. Le domande rigettate o abbandonate hanno una scadenza di conservazione. Il limite di 30/90
giorni e gli altri termini compaiono nella coda con la data di scadenza.

**Minorenni.** In linea di principio possono iscriversi. Lo Statuto e il RRI non ne parlano, quindi le regole vanno
definite prima di aprire le domande. Proposta: la domanda chiede la data di nascita e, sotto i 18 anni, i dati di un
genitore o tutore, che conferma il consenso da un link ricevuto via email prima che la domanda arrivi al Direttivo.
Restano da verificare il consenso privacy e il pagamento da parte del genitore, il voto in Assemblea e l'accesso alle
cariche.

**Fasi.** (1) Domanda, coda e delibera; (2) quota e iscrizione; (3) recesso, riesame ed espulsione con opposizione
dell'Assemblea. La decadenza per quota non pagata è la proposta N5 (§19).

**Da decidere:** chi registra la delibera (permesso nuovo o `soci:write`); se la presa d'atto in pagina basta o serve
una firma; le regole per i minorenni; se un candidato può pagare prima della delibera (lo Statuto dice dopo).

## 7. Team

UI, vista Lead, binding e stati degli incarichi sono in main. Chiavi del contratto People:
`it`, `hr`, `design` (Design & Marketing), `events`. Il team International è stato rimosso (admin#184/backend#160). Un ruolo senza binding non è assegnabile.
Il Lead gestisce i membri del proprio team, non promuove Lead. Il catalogo pubblico del sito non determina i binding.
Tool specifici dei team restano backlog.

## 8. Censimento e onboarding

[Fase 3 #145](https://github.com/PoliNetworkOrg/admin/issues/145): design necessario dopo la fase 1.
Chiede ai Group Admin se continuano; chi non è collegato riceve prima un invito. L'uscita usa lo stesso
comando di revoca ruolo della fase 1. Il vecchio wizard Forms non è il contratto futuro.
Candidature, colloqui HR, richieste ai gruppi e firma dei documenti restano processi da definire separatamente.

## 9. Email di compleanno

Backend#130 ha implementato job e template italiani per i soci attivi, indirizzati alla casella PoliNetwork.
Verificare dati di nascita, pianificazione, outbox e recapito nell'ambiente target; non aggiungere date alla scheda
People per questa funzione e non equipararla a una newsletter.

## 10. FAQ

CRUD bilingue e categorie sono presenti. Matricole seleziona cinque FAQ dal catalogo.
Il riordino di FAQ e categorie è integrato (admin#198/backend#176). Import da file e popolamento editoriale restano da fare; bozza/pubblicazione è un’estensione
futura da validare anche sul contratto backend, non blocchi automatici del lancio.

## 11. Aree operative e CMS

- **Telegram/WhatsApp:** gruppi, visibilità, etichette e pubblicazione sono presenti. Telegram non crea gruppi
  dalla dashboard. Grant attivi/programmati esistono; storico completo e reminder restano backlog.
- **Microsoft 365:** directory (`azure:members:read`) e gruppi (`azure:groups:read`) in sola lettura.
  Ammissione e cambio numero passano da Soci con `soci:write`; niente gestione libera di utenti/licenze/membership.
- **Matricole:** risorse, hub Telegram, cinque FAQ e tab Guida; vecchio URL guide rediretto.
  Titoli/struttura restano fissi. Verificare il ciclo admin → backend → web con dati effettivi.
- **Progetti/associazioni:** CRUD interno disponibile. Risorse per piattaforma, editor admin, lettura web e slug sono integrati (backend#72, admin#209/#212, web#277/#310).

## 12. Associazioni partner

Il portale è in main: registrazione, richiesta di rappresentanza, inviti, approvazione del Direttivo, scheda pubblica,
menu Gestione (modifica diretta, referenti, unione, eliminazione logica) e recapiti. L'accesso del referente dipende
dalla rappresentanza approvata nel backend, non da un ruolo Auth. I permessi `associations:review`,
`associations:override` e `associations:credits:manage` esistono in Auth. Il sito mostra link e portale (web#226).
Dettagli: [docs/associations](docs/associations/README.md). Restano le prove con login Google, email e storage reali.

### 12.1 Estensioni del portale ([admin#235](https://github.com/PoliNetworkOrg/admin/issues/235))

| Funzione                                  | PR admin | Backend               | Stato                                                                            |
| ----------------------------------------- | -------- | --------------------- | -------------------------------------------------------------------------------- |
| Corsi e sedi                              | #249     | backend#247           | Entrambe aperte                                                                  |
| Contatti con visibilità, collaborazioni   | #250     | backend#241           | Backend senza PR; poi web#335                                                    |
| «Da fare», contatori e Home               | #255     | backend#242           | Backend senza PR                                                                 |
| Richieste di promozione                   | #256     | backend#243, auth#120 | Backend senza PR; il permesso `associations:promotions:review` non esiste ancora |
| Crediti (RRI art. 4.7, spenti di default) | #257     | backend#245           | Backend senza PR; il permesso in Auth esiste                                     |
| Passaggio di consegne                     | #258     | backend#246           | Backend senza PR                                                                 |
| Gruppi Telegram suggeriti                 | —        | backend#244           | Dopo backend#208                                                                 |
| Invio automatico delle promozioni         | —        | telegram#177          | Da sviluppare; dipende dal sistema broadcast                                     |

Le PR admin usano contratti copiati a mano dalle issue: ogni contratto va riconfrontato con il backend quando esiste.
[admin#183](https://github.com/PoliNetworkOrg/admin/pull/183), la vecchia PR unica, ha conflitti ed è sostituita dalla
pila: proposta di chiuderla.

### 12.2 Consegna Telegram

Fino a telegram#177 l'operatore pubblica a mano e incolla l'URL con «Segna come pubblicata» (in admin#256). Il bot
riceve già comandi via socket per pubblicare i regolamenti (telegram#161, backend#117): il comando per le promozioni
deve avere destinazione risolta, testo, link, eventuale locandina, chiave per invio, gestione del rate limit, risposta
con ID o errore e retry senza doppioni anche dopo un riavvio. Segnare come pubblicate solo le consegne confermate.

## 13. Eventi / PoliTamTam

Gli eventi delle associazioni e del Direttivo sono in main (admin#226–#228, backend#201–#203) con co-organizzatori,
conferme, versione pubblicata e coda di revisione; il sito li mostra (web#252, web#330). PoliTamTam, come servizio
più ampio, rimane in backlog.

## 13.1 Progetti ([admin#80](https://github.com/PoliNetworkOrg/admin/issues/80))

Chi gestisce un progetto della community lo rivendica, propone modifiche e nuovi progetti, invita altri owner; l'IT Lead
approva prima della pubblicazione. Tutto in PR: admin#251–#254 con backend#269, #270, #272, #273 ed email in #271.
Il permesso `projects:review` esiste in Auth, assegnato all'IT Lead. Ordine di rilascio: backend, poi admin, partendo
dalla base della pila.

## 14. Aziende

Da progettare con un referente di prodotto; nessun incremento assegnabile finché manca lo scope.

## 15. Casa e coinquilini

Backlog esterno: definire identità degli inserzionisti, moderazione e ciclo di vita degli annunci.

## 16. Newsletter

Backlog: segmenti, consensi, disiscrizione e invio. Non usare automaticamente contatti People come mailing list.

## 16.1 Gruppi: ricerca, suggerimenti e link brevi

La ricerca ordinata dei gruppi per sito e bot è integrata (backend#224, #262); il backend importa il catalogo esami del
Politecnico (#234/#235). Restano:

- suggerimenti di etichette ed esami con pagina di revisione (backend#208–#210, admin#230);
- link brevi `polinet.cc/g/<codice>` (backend#145–#149, admin#167, web#225/#326, telegram#162/#163);
- segnali di attività e raccomandazioni (backend#211–#214, telegram#166/#167), che per i dati del bot richiedono prima
  la [decisione privacy del Direttivo](https://github.com/PoliNetworkOrg/backend/issues/205).

## 16.2 Broadcast Telegram

Annunci programmati ai gruppi: backlog (admin#26–#28, telegram#120–#124). È anche la base di telegram#177.

## 16.3 Sicurezza, privacy ed esercizio

Il backend ha ricevuto il rilascio di scaling (backend#253–#268, #275): migrazioni, consegna recuperabile delle email,
telemetria e runbook in [docs/operations](https://github.com/PoliNetworkOrg/backend/tree/main/docs/operations).
La cifratura dei messaggi Telegram è stata sostituita (backend#221/#225/#226). Restano aperti:

- header di sicurezza, token in chiaro nelle sessioni Redis, hardening di agent mode e CI (admin#164–#166);
- rate limit, tipo dei file caricati, schemi dei link, default insicuri (backend#138–#141, #144, #216);
- dati personali nei log e negli URL, cifratura a riposo, retention e cancellazione (backend#137, #142, #143, #220);
  admin#261 toglie i token di invito dai log della dashboard;
- audit coerente con Auth e letture per area (backend#119/#120);
- errore «Too many requests» intermittente in dashboard (admin#77).

## 17. Vincoli e verifica

Permessi puntuali su UI/BFF/backend, dati personali limitati allo scopo, nessun token nel client.
Le mutazioni ricaricano i loader prima di chiudere/toast; errore di reload dopo salvataggio non invita a ripetere.
Nessuna azione distruttiva su più righe senza istruzione esplicita dell'utente (AGENTS.md).
La cancellazione dei dati di test pianificata dal cleanup è lavoro della PR backend, non di questi documenti.

Agent mode non prova autenticazione o accesso al backend reale: People usa il fake; gli altri domini possono
ricevere `UNAUTHORIZED` dal backend main. Per integrazioni usare staging con token reali e fixture isolate.
Verificare anche ruoli limitati, desktop/mobile e failure di Auth, non solo l'account con tutti i permessi.
UI admin prevalentemente inglese, Regolamenti in italiano; localizzazione generale IT/EN resta futura.

## 18. Fuori scope del ciclo

Contabilità completa, gateway pagamenti, modifica dello statuto, gestione libera dei gruppi Entra e migrazione
dei dati People di test. MCP admin ([#137](https://github.com/PoliNetworkOrg/admin/pull/137)) è integrato, con OAuth
personale e permessi correnti: restano configurazione e collaudo nell'ambiente target.

## 19. Proposte di nuove funzionalità

Idee non ancora coperte da un'issue, approvate in revisione il 22 dicembre; N1 è indispensabile. Nessuna è assegnata. L'iscrizione a socio dalla dashboard è nel §6.1.

| ID  | Proposta                                                                                                                                                                         | Problema che risolve                                                              | Priorità suggerita                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------- |
| N1  | **«Da fare» unico in Overview**: bonifici da rivedere, incarichi rifiutati, segnalazioni, richieste di associazioni e progetti, firme in attesa; con riepilogo email facoltativo | Le code sono divise per area; admin#253 e #255 creano due pannelli separati       | P0: riusare il formato di quelle PR |
| N2  | **Passaggio di consegne interno e revisione accessi**: ruoli a scadenza, elenco periodico di chi ha cosa, conferma o revoca                                                      | Al cambio di Direttivo servono ruoli temporanei che oggi non scadono da soli      | P1; richiede supporto in Auth       |
| N3  | **Stato delle consegne email**: fallite o con esito ignoto, con motivo e reinvio confermato                                                                                      | Oggi il recupero delle email delle associazioni si fa in SQL seguendo un runbook  | P1                                  |
| N4  | **Richieste privacy**: vista dei dati di una persona tra i domini, esportazione e cancellazione tracciata                                                                        | Non c'è un percorso per le richieste di accesso o cancellazione (backend#137)     | P1, dopo la policy di retention     |
| N5  | **Soci per l'Assemblea**: elenco dei morosi da proporre, esito della delibera registrato sulla scheda, esportazione del Libro Soci                                               | La decadenza passa dall'Assemblea (§6); l'esportazione è solo prevista nel design | P0                                  |
| N6  | **Stato integrazioni**: bot, servizio collaborativo, worker LaTeX, Graph, posta, con ultimo controllo riuscito                                                                   | I guasti si scoprono dalle pagine che non rispondono                              | P2                                  |

## 20. Decisioni aperte e prossimo ordine

**Decisioni da prendere**

1. Direttivo: regole per i minorenni e domande aperte sull'iscrizione (§6.1); consenso ai segnali per le
   raccomandazioni (backend#205).
2. Ordine tra admin#229 (tipi dal pacchetto backend, ha conflitti) e le due pile: integrarla in mezzo obbliga a
   ribasare tutte le PR e a riscrivere i contratti copiati.
3. Chiudere le PR superate: admin#183, #75 (template email) e #53 (Better Auth, che admin non usa).

**Ordine proposto**

1. Integrare admin#261; concludere l'invio massivo degli inviti People (admin#189).
2. Associazioni: #249 con backend#247; poi aprire le PR backend #241, #242, #243 (con auth#120), #245, #246, ciascuna
   prima della PR admin corrispondente.
3. Progetti: revisionare e integrare la pila a partire dalla base, backend prima.
4. «Da fare» in Overview (N1), a partire dalle code esistenti; le altre si aggiungono quando arrivano.
5. Soci: backend sostitutivo di #151, admin#169 con la decadenza manuale (N5); poi l'iscrizione dalla dashboard (§6.1).
6. Collaudi reali: Soci, Regolamenti, eSign, MCP, audit, portale associazioni, Documenti.
7. Sicurezza e privacy (§16.3), censimento #145, consensi, localizzazione.

## 21. Fonti della revisione

Snapshot del **22 dicembre 2026**: codice e documentazione di admin `89b72dd`; stato GitHub di PR e issue di admin,
backend, web, telegram, auth e polinetwork-cd; lettura del catalogo permessi dell'Auth di produzione. Non sono stati
provati i flussi, né verificati deploy, dati o invii. Il merge non certifica il deploy.

| Repository                                                                                     | Baseline  |
| ---------------------------------------------------------------------------------------------- | --------- |
| [admin](https://github.com/PoliNetworkOrg/admin/tree/89b72dd95e7a7db4211f65e96dce7fc0f8edd491) | `89b72dd` |
| [backend](https://github.com/PoliNetworkOrg/backend/commit/0b92624)                            | `0b92624` |
| [web](https://github.com/PoliNetworkOrg/web/commit/e00ad9c)                                    | `e00ad9c` |
| [telegram](https://github.com/PoliNetworkOrg/telegram/commit/c45def8)                          | `c45def8` |
| [auth](https://github.com/PoliNetworkOrg/auth/commit/131d984)                                  | `131d984` |

Fonti di prodotto: roadmap [People #146](https://github.com/PoliNetworkOrg/admin/issues/146),
[Associazioni #235](https://github.com/PoliNetworkOrg/admin/issues/235),
[Progetti #80](https://github.com/PoliNetworkOrg/admin/issues/80), [contratto People](docs/people/contract.md),
[design Soci](docs/people/soci.md), [Regolamenti](docs/regulations/README.md). Il design Soci include operazioni non
ancora distribuite. Inventario PR nella [classificazione](PRD_Classificazione_Feature.md).
