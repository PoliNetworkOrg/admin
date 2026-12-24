# Verifica delle richieste per diventare referente

## Flusso deciso

Chi valuta legge nel dettaglio della richiesta nome e cognome dell’account, l’indicazione di Auth sulla provenienza del nome e l’email di contatto, quando disponibile. Le richieste già inviate mostrano i dati conservati e indicano quando un dato manca. Nome ed email aiutano a identificare e contattare la persona. Il ruolo nell’associazione si verifica separatamente.

Il modulo chiede quale ruolo ricopre la persona e come verificarlo. Un menu offre le opzioni pertinenti alla situazione dell’associazione:

- **Chiedi conferma a un responsabile dell’associazione.** Disponibile se il backend trova almeno un responsabile attivo con un recapito. Prima di inviare, il richiedente vede che i responsabili potranno leggere nome, cognome ed email nel portale. L’email di notifica contiene il link al dettaglio, dove il responsabile accede con il proprio account e può confermare o rifiutare. La conferma attiva subito l’accesso. Il rifiuto chiude la richiesta come respinta: il richiedente lo vede e riceve un’email, e può inviarne una nuova con un altro metodo. Chi valuta può chiedere un’altra prova in caso di mancata risposta.
- **Contattami via email.** Il modulo mostra il recapito proposto e permette di indicarne un altro. Un indirizzo inserito a mano è un recapito dichiarato. Il richiedente può aggiungere un link alla pagina dell’associazione o un altro elemento che documenti il ruolo.
- **Contattami per telefono.** Il modulo chiede un numero soltanto per questa opzione. Il recapito è visibile a chi valuta la richiesta.

Un invito di un responsabile attivo vale come conferma del ruolo e attiva subito l’accesso quando viene accettato dall’account atteso. Un invito accettato da un account con un indirizzo diverso resta in revisione. «Aggiungi referente» rimane l’operazione diretta già disponibile per PoliNetwork.

Il portale mostra lo stato della richiesta e le integrazioni. Per assistenza indica i recapiti che il Direttivo imposta nel portale (Recapiti) e chiede di riportare il nome dell’associazione.

## Permessi e recapiti

La conferma è riservata ai responsabili attivi dell’associazione. Se ce ne sono più di uno, la proposta è notificare quelli raggiungibili via email e acquisire la prima risposta valida. Un rifiuto respinge la richiesta e lo vedono tutti i responsabili coinvolti. Chi sceglie email o telefono entra in valutazione manuale. Un contatto riuscito conferma il recapito. L’accesso si attiva quando viene accertato il ruolo.

## Implementazione e verifiche

1. **Identità nella richiesta.** Il backend consegna al dettaglio le informazioni già lette da Auth e conserva la distinzione tra email dell’account e recapito dichiarato. Admin mostra le informazioni a chi valuta e al richiedente. Verificare richieste vecchie, account senza recapito, nomi autodichiarati e accesso negato a un utente estraneo.
2. **Metodo e recapito.** Estendere il contratto condiviso con il metodo scelto e con il recapito pertinente, opzionali sui record esistenti. Validare le combinazioni nel backend e nel modulo. Mostrare al revisore il metodo e il recapito nel dettaglio, evitando di aggiungere recapiti a note o storico condiviso. Verificare ogni scelta, l’indirizzo mancante, il telefono mancante e la disponibilità dell’opzione «Chiedi conferma».
3. **Conferma del responsabile.** Usare l’outbox del portale per le notifiche e registrare la risposta sulla richiesta. Controllare al momento della lettura e della risposta che la persona sia ancora responsabile dell’associazione interessata e che la richiesta sia aperta. Registrare la prima risposta valida e, se positiva, attivare la rappresentanza nella stessa transazione con i controlli già usati per le approvazioni. Per gli inviti, verificare l’associazione con l’indirizzo invitato usando i dati di Auth. Verificare inviti accettati dall’account atteso e da account con altro indirizzo, conferme e rifiuti, risposte simultanee, revoche e richieste ritirate. Verificare che un collaboratore e un responsabile di un’altra associazione non possano vedere o confermare la richiesta.
4. **Testi e rilascio.** Aggiornare Admin, i dati di anteprima e le email. Verificare in locale i percorsi richiedente, responsabile e revisore, con recapiti fittizi. Rilasciare il backend compatibile prima di Admin.

## Recapiti di PoliNetwork

I recapiti a cui scrivere non sono nel codice. Chi ha `associations:review` li imposta da Associazioni › **Recapiti**: fino a 5 email e 5 numeri WhatsApp, uno per riga, i numeri con il prefisso internazionale. Il backend li conserva in `web_association_settings` (migrazione 0068) e li registra nell’audit. Finché non vengono impostati, l’elenco è vuoto.

Ogni recapito diventa un’opzione del modulo, «Scrivo a …» o «Scrivo su WhatsApp al …». Scegliere l’opzione la seleziona soltanto: il messaggio già pronto si apre dal link sotto le opzioni, «Apri l’email per …» (`mailto:`) o «Apri WhatsApp per …» (`wa.me`), che resta anche nella pagina della richiesta finché è aperta. La richiesta registra il metodo `message` con il canale e il recapito scelto. Il backend accetta soltanto un recapito presente in quel momento nell’elenco. Le stesse informazioni formano la riga «Per assistenza scrivi a …» nella richiesta. Con «Contattami via email» e «Contattami al mio numero» siamo noi a scrivere alla persona; non la chiamiamo.
