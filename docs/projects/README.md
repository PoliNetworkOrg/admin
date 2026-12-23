# Portale progetti

Il Portale progetti (`/dashboard/projects`) permette alla community di gestire i progetti mostrati su `/progetti` del sito. Ogni persona accede a `admin.polinetwork.org` con il proprio account e può chiedere di gestire un progetto esistente, proporne uno nuovo o, se ne è già responsabile, proporre modifiche. Decide solo l’IT Lead, con `admin:access` e `projects:review`; `web:content:write` non decide nulla qui. Web › Projects resta l’editor diretto dei contenuti del sito.

Il backend controlla a ogni richiesta chi è responsabile di cosa: PoliNetwork Auth non assegna nessun ruolo ai responsabili dei progetti. L’accesso parte appena l’IT Lead approva, senza dover uscire e rientrare.

## Tre richieste distinte

1. **Gestione di un progetto esistente**: la persona sceglie il progetto, scrive un messaggio privato per l’IT Lead e indica come verificare il proprio ruolo (un messaggio a uno dei Recapiti, oppure essere contattata via email o telefono). Con l’approvazione diventa responsabile.
2. **Nuovo progetto**: «Proponi un nuovo progetto» apre `/dashboard/projects/new`, con titolo, indirizzo suggerito, descrizioni italiana e inglese, link, logo e link alle risorse (download, codice, pagine). La proposta si salva come bozza in qualsiasi momento, anche senza verifica; per inviarla servono entrambe le descrizioni, un messaggio per l’IT Lead e la verifica. Con l’approvazione il progetto va online nella categoria News, in fondo, e chi l’ha proposto ne diventa responsabile. Al massimo 10 proposte aperte per persona.
3. **Modifica di un progetto**: dalla pagina del progetto un responsabile sceglie «Modifica» e prepara la nuova versione nello stesso editor, senza categoria né indirizzo, che restano all’IT Lead. Un progetto ha al più una proposta aperta, condivisa da tutti i suoi responsabili: ognuno la vede, la modifica e la invia con «Invia per la revisione». Il sito non cambia finché l’IT Lead non approva. Finché è una bozza, i campi che non cambia seguono le modifiche fatte nel frattempo da Web › Projects: a ogni salvataggio l’editor manda anche la versione pubblicata da cui è partito, così il backend distingue i campi modificati da quelli rimasti com’erano. Anche per inviare una modifica servono entrambe le descrizioni. Chi lascia il progetto non vede più la proposta aperta, nemmeno se l’ha inviata.

L’editor non chiede la categoria: la sceglie l’IT Lead da Web › Projects. Titolo e descrizioni hanno gli stessi limiti di Web › Projects (160 e 5000 caratteri): un testo già online più lungo va accorciato prima di salvare la bozza. Il logo è un PNG o JPEG fino a 1 MiB caricato dal portale dopo il primo salvataggio della bozza (per questo serve almeno il titolo); il backend non accetta URL esterni, così un logo approvato non può cambiare in seguito. I link alle risorse si riordinano trascinandoli, come in Web › Projects.

## Stati

- **Bozza**: visibile solo a chi la prepara (per una modifica, a tutti i responsabili). Si può scartare: se non è mai stata inviata, l’IT Lead non la vede nemmeno dopo.
- **Inviata**: aspetta l’IT Lead e non si può più modificare. «Ritira» riporta una modifica in bozza; una proposta di nuovo progetto o una richiesta di gestione ritirate si chiudono.
- **Rifiutata**: una modifica rifiutata torna in bozza con la motivazione dell’IT Lead in cima, da correggere e inviare di nuovo; un nuovo progetto rifiutato si chiude con la motivazione.
- **Approvata**: il sito mostra la nuova versione.

Ogni salvataggio porta la revisione della richiesta. Se qualcuno l’ha cambiata nel frattempo (un altro responsabile, o la stessa persona da un’altra scheda), la pagina lo dice e chiede di ricaricare invece di sovrascriverla. L’ID di una nuova proposta nasce quando si apre il modulo, quindi un nuovo tentativo dopo un errore ritrova la stessa bozza.

I dati per la verifica (email, telefono o Recapito scelto) sono personali: il backend li elimina subito quando la richiesta è ritirata o chiusa, e 30 giorni dopo l’approvazione o il rifiuto. La pagina della richiesta lo dice.

## Revisione dell’IT Lead

Richieste (`/dashboard/projects/requests`) elenca richieste di gestione, nuovi progetti e modifiche. Il dettaglio di ognuna offre:

- **Nuovo progetto**: anteprima della scheda, verifica e messaggio. «Approva» chiede l’indirizzo definitivo: resta quello proposto, se c’è, altrimenti viene ricavato dal titolo; «Rifiuta» chiede una motivazione; «Duplicato di…» sceglie il progetto già esistente, chiude la proposta e apre al suo posto una richiesta di gestione di quel progetto con la stessa verifica (a meno che la persona non ne sia già responsabile o non l’abbia già chiesta).
- **Modifica**: il confronto campo per campo tra la versione da cui è partita la proposta e quella proposta, con i link aggiunti, tolti, modificati o riordinati. Se nel frattempo il progetto è cambiato online (per esempio da Web › Projects), il confronto lo segnala con «Il progetto è cambiato dopo l’invio» e indica quali campi l’approvazione sovrascriverebbe. L’approvazione applica solo i campi che la proposta cambia: le modifiche dirette agli altri campi restano. I link alle risorse contano come un unico campo.

## Home

Ognuno trova ciò che riguarda i propri progetti separato da quello che riguarda le associazioni, e solo se ne ha:

- **I tuoi progetti**, in My area (Account › My area) o, per chi non ha My area come quasi tutti i responsabili dei progetti, in Account › Sign-in & security: le prime tre cose da fare, i progetti che la persona gestisce con lo stato della loro proposta di modifica (online, in bozza, in revisione, da correggere) e, per l’IT Lead, quante richieste di gestione, nuovi progetti e modifiche aspettano una decisione, ognuna con il link a Richieste già filtrato. Chi non gestisce, non ha chiesto né revisiona progetti non vede la scheda.
- **Da fare**, in cima a Progetti: tutte le cose da fare sui propri progetti e sulle proprie richieste, le più urgenti prima (una proposta rimandata indietro, poi le bozze da finire, poi ciò che aspetta l’IT Lead e le richieste rifiutate negli ultimi 30 giorni), e le richieste che aspettano l’IT Lead.
- **Home del progetto**, la prima scheda della pagina di un progetto per i suoi responsabili e per l’IT Lead (poi Scheda, Owner e, per i responsabili, Richieste con la proposta aperta): cosa seguire su quel progetto, il link alla pagina pubblica, lo stato della proposta e i responsabili.

Ogni voce è una frase in italiano che porta dove si risolve (`project-home.ts`); un tipo di voce che la dashboard non conosce ancora compare con una frase generica invece di sparire. Se le voci non si caricano, la pagina lo dice: non mostra mai «Al momento è tutto in ordine» al loro posto.

## Inviti

Un responsabile può invitare altri responsabili dalla scheda Owner del progetto con «Invita un owner»: basta l’indirizzo email, a cui arriva un link valido 14 giorni. L’IT Lead invita allo stesso modo dalla scheda Owner di qualsiasi progetto. Gli inviti in attesa compaiono nella stessa scheda, con chi ha invitato e la scadenza, e chiunque gestisca il progetto può revocarli. Se l’IT Lead rimuove un responsabile, gli inviti ancora aperti per il progetto che questi ha mandato, o mandati al suo indirizzo, vengono revocati; se il responsabile lascia il progetto da solo, restano validi. Chi diventa responsabile in un altro modo (aggiunto dall’IT Lead, o con una richiesta approvata) prende il posto dell’invito mandato al suo indirizzo, che viene revocato. Gli inviti aperti occupano un posto tra i 10 responsabili di un progetto; un indirizzo si invita al massimo una volta al giorno per progetto, e ogni account invia al massimo 20 inviti al giorno.

Il link porta a `/projects/invite`, fuori dalla dashboard: anche un account senza permessi può aprirlo. Prima dell’accesso la dashboard scambia il link con un cookie sigillato valido un’ora, così l’invito sopravvive al login e non resta nell’indirizzo della pagina; poi la pagina mostra l’account con cui si è entrati prima di accettare. Se intanto, in un’altra scheda, si entra con un altro account, l’invito non viene accettato: la pagina si aggiorna con quell’account e chiede di confermare di nuovo.

- **Stesso indirizzo dell’invito**: «Accetta con questo account» rende subito responsabili, senza passare dall’IT Lead; un’eventuale richiesta di gestione dello stesso progetto ancora in attesa viene approvata.
- **Un altro account**: la pagina offre «Usa un altro account», che esce (poi va riaperto il link dall’email), e spiega che l’IT Lead esaminerà l’accettazione come una richiesta di gestione e chiede come verificare il ruolo, come nella richiesta di gestione. Nel dettaglio della richiesta l’IT Lead vede a quale indirizzo era stato mandato l’invito e da chi, con l’avviso di verificare che sia la stessa persona.
- **Un responsabile rimosso dopo l’invio dell’invito**: anche con l’indirizzo invitato, accettare apre una richiesta di gestione. La pagina lo spiega e il dettaglio della richiesta lo segnala all’IT Lead. Un invito mandato dopo la rimozione funziona come gli altri.

Chi è stato invitato e non ha ancora accettato trova l’invito tra le cose da fare. Un invito scaduto, revocato o già usato mostra «Invito non disponibile», tranne a chi gestisce già il progetto: legge che è già suo, con il link per aprirlo; se invece è passata l’ora del cookie, la pagina chiede di riaprire il link dall’email. Se la pagina non riesce a verificarlo lo dice, con «Riprova». Se l’account non risulta più quello dell’indirizzo invitato (per esempio l’email è cambiata nel frattempo), accettando la pagina passa alla richiesta di gestione, con la scelta della verifica.

## Anteprima locale

`AGENT_PROJECT_ROLE` sceglie il ruolo dell’account di prova in agent mode:

| Valore               | Cosa si vede                                                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reviewer` (default) | L’IT Lead con `projects:review`: in Richieste le richieste di gestione, un nuovo progetto («Orari PoliMi») e una modifica di Polimappe inviata prima di una modifica diretta; con `AGENT_PERMISSIONS=admin:access,projects:review` la scheda I tuoi progetti mostra i contatori |
| `owner`              | Responsabile di PoliNetwork Bot, con una proposta di modifica rifiutata e tornata in bozza e un nuovo progetto non ancora inviato: la scheda I tuoi progetti, Da fare e la Home del progetto                                                                                    |
| `none`               | Una richiesta di gestione di Polimappe in attesa (la scheda I tuoi progetti scompare quando la si ritira)                                                                                                                                                                       |

Gli ultimi due vanno usati con `AGENT_PERMISSIONS=none`. In ogni ruolo ci sono inviti di prova: `/projects/invite?token=agent-preview-project-invite-same-address` invita l’account di prova a Polimappe con il suo indirizzo, `/projects/invite?token=agent-preview-project-invite-other-address` ad Appunti condivisi con un altro indirizzo (l’accettazione diventa una richiesta per l’IT Lead). Il link di ogni nuovo invito si legge nel log del server (`[agent] Mail progetti`). Il finto backend (`project-portal.fake.server.ts`) applica le stesse regole e gli stessi errori del backend; il logo caricato è sostituito dall’icona della dashboard.

## Rilascio

Prima il backend con la migrazione `0078_project_portal` (PoliNetworkOrg/backend#269), le proposte (PoliNetworkOrg/backend#270), la Home (PoliNetworkOrg/backend#272) e gli inviti con la migrazione `0080_project_invites` (PoliNetworkOrg/backend#273), poi la dashboard (PoliNetworkOrg/admin#251, PoliNetworkOrg/admin#252, PoliNetworkOrg/admin#253 e gli inviti). Il permesso `projects:review` si crea a mano in PoliNetwork Auth e si assegna al ruolo dell’IT Lead, che ha già `admin:access`.
