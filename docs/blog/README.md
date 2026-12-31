# Blog

Il blog di PoliNetwork si scrive da Web › Blog (`/dashboard/web/blog`), in italiano e in inglese. Un post salvato non va
online da solo: lo pubblica chi ne ha il permesso.

## Chi può fare cosa

| Permesso            | Cosa permette                                                    |
| ------------------- | ---------------------------------------------------------------- |
| `web:posts:write`   | Creare post, vedere e modificare i propri                        |
| `web:posts:publish` | Aprire i post di tutti e pubblicarli, senza modificarne il testo |
| `web:posts:manage`  | Modificare ed eliminare i post di tutti, gestire i tag           |

`web:content:write`, che apre il resto di Web, qui non dà nulla. L’autore è l’account che crea il post, con il nome che
ha in PoliNetwork Auth: se è sbagliato si corregge lì, non nel post.

## Scrivere un post

1. **Nuovo post** apre una bozza vuota, che vedono solo il suo autore e chi pubblica.
2. Scrivi titolo, riassunto e testo in ogni lingua. Sulla scheda di ogni lingua c’è scritto cosa manca. Puoi lavorare su
   una sola lingua e lasciare l’altra a metà: servono entrambe solo per pubblicare. Un testo inglese identico
   all’italiano conta come da tradurre.
3. Imposta l’**indirizzo** (`/blog/festa-di-primavera`), suggerito dal titolo italiano. Dopo la prima pubblicazione lo
   cambia solo chi pubblica, e il vecchio indirizzo porta al nuovo.
4. Aggiungi le **immagini** e la **copertina**, come spiegato sotto.
5. Scegli i **tag**, al massimo 10.

Il post si salva da solo poco dopo l’ultima modifica: in alto trovi lo stato.

- **La connessione cade**: il testo resta nella pagina e il salvataggio riprova da solo. Tieni aperta la scheda finché non
  leggi «Salvato».
- **Il testo contiene qualcosa che non è ammesso**: il post non viene salvato finché non lo correggi. L’avviso elenca le
  righe, e ognuna porta al punto da correggere.
- **Il post è cambiato altrove** (un’altra scheda, un’altra persona): il salvataggio si ferma e non sovrascrive nulla.
  Copia il tuo testo, ricarica il post e riporta le tue modifiche.

## Dalla bozza al sito

I comandi sono in alto nella pagina del post, gli altri sotto **⋮**.

1. L’autore preme **Pronto per la revisione**. Se manca qualcosa, la dashboard dice che cosa e porta al punto; si può
   chiedere la revisione lo stesso, ma per pubblicare servirà tutto. Intanto può continuare a scrivere, o ritirare la
   richiesta.
2. Chi pubblica trova il post tra le cose da fare (**To do**) e nel conteggio accanto a Blog. Lo legge, anche con
   **Apri anteprima**, che mostra la bozza sul sito vero.
3. Se va bene lo pubblica. Se no **Rimanda all’autore**, con una nota che resta in cima al post fino alla pubblicazione.

Chi pubblica può pubblicare anche i propri post, senza passare dalla revisione.

### Pubblicare

**Pubblica** mostra che cosa manca, il nome dell’autore come comparirà e l’indirizzo. Poi scegli:

- **Ora**: il post è subito online, in italiano e in inglese.
- **A una data e un’ora**: va online da solo. L’ora è quella italiana, anche se il computer è altrove. Per spostarla usa
  **Cambia data**, per rinunciare **Annulla la programmazione**.

Un post già online resta com’è mentre ne modifichi il testo, finché non premi **Pubblica le modifiche**. Prima vedi le
differenze con la versione online, e un avviso se è cambiata una lingua sola. Lo stesso vale per un post programmato:
esce la versione che era stata programmata.

Se il testo cambia mentre lo stai guardando, la dashboard non lo pubblica. Se sei tu che hai scritto ancora, lo salva e
ti chiede di riguardarlo; se è cambiato altrove, chiede di ricaricare.

**Togli dal sito** toglie la pagina: i link al post non funzionano più. Il testo resta come bozza.

### Condividere un post

Un post online ha due link brevi su polinet.cc, uno per l’italiano e uno per l’inglese. Li trovi nel riquadro **Sul
sito** della sua pagina, anche subito dopo la pubblicazione, e nel menu **⋮** della sua riga nell’elenco.

Il link breve arriva poco dopo la pubblicazione: intanto la dashboard dice che è in preparazione e dà l’indirizzo
completo. Se i link brevi non sono attivi c’è solo l’indirizzo completo. Un post tolto dal sito conserva i suoi link, che
però portano a una pagina che non esiste.

### Far leggere una bozza

**Copia link di anteprima** crea un link che mostra la bozza sul sito a chiunque lo abbia, anche senza un account, per
7 giorni. Mostra sempre l’ultimo testo salvato. Dalla stessa finestra puoi disattivare tutti i link del post.

### Eliminare

L’autore elimina i propri post finché non sono stati pubblicati; dopo, solo chi ha `web:posts:manage`. Se il post è
stato pubblicato bisogna scriverne il titolo. Un post eliminato non si recupera.

## Tag

Chi ha `web:posts:manage` li gestisce con **Tag**, sopra l’elenco dei post: nome italiano, nome inglese e quanti post li
usano. Un nome nuovo compare subito anche nei post già online. Eliminare un tag lo toglie da tutti i post.

## Formattare il testo

Il testo è in Markdown, e l’editor lo mostra già formattato: i segni ricompaiono dove metti il cursore. I pulsanti sopra
l’editor li scrivono al posto tuo; su Mac usa ⌘ al posto di Ctrl.

- **#**, l’ultimo pulsante, mostra tutto il Markdown com’è scritto, e poi di nuovo il testo formattato. Il testo non
  cambia, e il browser ricorda la scelta.
- Un clic su un link ci mette il cursore; Ctrl+clic lo apre.
- Le caselle delle cose da fare si spuntano con un clic.
- Con un testo lungo l’anteprima si aggiorna quando smetti di scrivere per un momento.

| Cosa                     | Come si scrive                                                  | Scorciatoia                                         |
| ------------------------ | --------------------------------------------------------------- | --------------------------------------------------- |
| Titolo, sottotitolo      | `## Titolo`, `### Sottotitolo`                                  | Ctrl+Alt+2, Ctrl+Alt+3                              |
| Grassetto, corsivo       | `**testo**`, `*testo*`                                          | Ctrl+B, Ctrl+I                                      |
| Barrato                  | `~~testo~~`                                                     |                                                     |
| Link                     | `[testo](https://…)`                                            | Ctrl+K, o incolla l’indirizzo sul testo selezionato |
| Codice                   | `` `codice` ``, o un blocco tra due righe ` ``` `               | Ctrl+E                                              |
| Elenco puntato, numerato | `- voce`, `1. voce`                                             | Ctrl+Maiusc+8, Ctrl+Maiusc+7                        |
| Lista di cose da fare    | `- [ ] da fare`, `- [x] fatto`                                  |                                                     |
| Citazione                | `> testo`                                                       | Ctrl+Maiusc+9                                       |
| Tabella                  | `\| a \| b \|`, poi `\| --- \| --- \|` e una riga per ogni riga |                                                     |
| Nota                     | `testo[^1]`, e in fondo `[^1]: la nota`                         |                                                     |
| Separatore               | `---` tra due righe vuote                                       |                                                     |

Lascia una riga vuota tra un paragrafo e l’altro. In un elenco Invio continua con la voce successiva.

Non sono ammessi:

- i titoli di livello 1 (`# Titolo`): è il titolo del post;
- l’HTML: per mostrare un tag scrivi `\<` o usa il codice;
- i link che non iniziano con `https://`, `http://`, `mailto:` o `/` (una pagina del sito, come `/progetti`);
- le immagini prese da altri siti.

## Immagini

Incolla un’immagine nel testo, trascinala dove la vuoi o usa **Carica immagini** sopra l’editor. Vanno bene PNG e JPEG
fino a 10 MB, anche più di una alla volta; le foto fatte col telefono si raddrizzano da sole. Si caricano una dopo
l’altra, e intanto puoi continuare a scrivere.

- **Un caricamento non riesce**: al posto dell’immagine leggi perché. Se è caduta la connessione, **Riprova** la carica di
  nuovo.
- **Esci prima che finisca**: la dashboard te lo chiede. Se esci, quell’immagine non entra nel post e nel testo non resta
  nulla.

Ogni immagine ha un **testo alternativo**, che dice cosa si vede a chi non vede l’immagine, e una didascalia facoltativa.
Puoi scriverli subito o dopo, con **Descrivi** sotto l’immagine, ma il testo alternativo serve in tutte e due le lingue
per pubblicare.

Per mettere la stessa immagine nel testo inglese non serve caricarla di nuovo: **Usa un’immagine di questo post** mostra
quelle che ci sono già, e mentre la descrivi leggi i testi dell’altra lingua. Un’immagine che togli da tutto il post
resta tra queste solo finché non chiudi la pagina.

Nel testo un’immagine è `![testo alternativo](image:12 "didascalia")`: puoi spostare la riga come ogni altra.

La **copertina** è una sola per le due lingue, con un testo alternativo in ognuna. La scheda Copertina mostra come viene
tagliata nell’elenco del blog e nell’anteprima di un link: tieni al centro quello che conta.

## Con un agente

Attraverso l’[MCP della dashboard](../mcp.md) un agente può fare le stesse cose, con i permessi di chi lo usa: preparare
una bozza (`blog.posts.create`, `blog.posts.saveDraft`), caricare le sue immagini (`blog.images.upload`), chiederne la
revisione, pubblicarla. Pubblicare, togliere dal sito, rimandare ed eliminare sono operazioni distruttive, che chiedono
conferma. Rileggi il testo nell’editor prima di farlo pubblicare.
