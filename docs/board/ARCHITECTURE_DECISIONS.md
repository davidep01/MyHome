# Decisioni architetturali del consiglio

> Registro delle decisioni prese dal consiglio di prodotto. Le ADR di dominio restano dove sono: per la Casa vedi [HOMEVIEW_ADR_2026-12-07.md](../HOMEVIEW_ADR_2026-12-07.md), per HOME AI CORE [docs/home-ai/](../home-ai/README.md). Qui si registrano solo le decisioni nate dal consiglio, ciascuna con alternative e dissensi.

## AD-1 · Niente sottosistemi per i «motori condivisi»

- **Decisione:** Widget Registry, Entity Registry, Artwork Engine, Proactive Context, Device State, User Preferences, Scene, Permission, Media Session e Camera Stream restano moduli TypeScript puri in `src/lib/*`. La TV li esegue tramite il kernel di JavaScriptCore. Nessun registry a plugin, nessun event bus generico, nessuna classe «manager».
- **Perché:** undici motori su dodici esistono già e sono condivisi. Un livello di registrazione aggiungerebbe un secondo contratto da versionare senza aggiungere funzioni; il costo stimato è di due o tre settimane.
- **Alternative scartate:**
  - pacchetti separati per motore;
  - un event bus con sottoscrizioni tipizzate.
- **Dissensi:** nessuno.

## AD-2 · Un solo modulo di contesto per «Adesso»

- **Decisione:** tutte le regole proattive producono voci per «Adesso» passando da un solo modulo, deterministico e puro: un solo ordinamento, una sola isteresi, un solo tetto di quattro voci. Il modulo non produce mai posizioni né cambi di schermata.
- **Regole del modulo:**
  - parte con al massimo cinque regole;
  - ogni regola tratta `unavailable` come «non verificabile», mai come «ok»;
  - nessuna regola usa i localizzatori;
  - ogni regola rispetta la modalità ospiti.
- **Perché:** sei proposte volevano spazio nella stessa striscia. Moduli separati con soglie proprie sono il debito di manutenzione più alto del progetto.
- **Alternative scartate:**
  - Smart Stack che riordina le tessere;
  - contesto globale visibile (mattina, sera, fuori) come stato dell'interfaccia.
- **Dissensi:** A contesta anche il contesto come solo input; il Chairman lo accetta purché resti invisibile.
- **Stato:** P1. L'ordine tra le fonti attende conferma dell'utente.

## AD-3 · Gli id dello stream portano un'epoca di avvio

- **Decisione:** gli eventi SSE hanno id nella forma `<bootId>:<seq>`. `bootId` è casuale a ogni avvio. Un `Last-Event-ID` assente, malformato o di un'altra epoca riceve uno snapshot completo.
- **Perché:** con id solo numerici, un client che si riconnette dopo un riavvio del backend può saltare lo snapshot.
- **Alternativa scartata:** svuotare il buffer all'avvio, che non basta perché i numeri ricominciano comunque.
- **Sicurezza:** `bootId` non è un segreto e non concede privilegi (verificato da F).

## AD-4 · La configurazione raggiunge la TV come ping nello stream esistente

- **Decisione:** quando la configurazione cambia, lo stream HA invia `{"type":"config"}` senza contenuto. La TV rilegge il layout dalla rotta già autorizzata. L'evento è fuori dal buffer e non è riprendibile. Il poll ogni 60 s resta come rete di sicurezza.
- **Perché:** la TV resta con una sola connessione, e la configurazione (che include campanelli e URL) non viaggia su un canale nuovo.
- **Alternativa scartata:** una seconda connessione SSE a `/api/config/stream`.

## AD-5 · La TV conserva la geometria dei preferiti

- **Decisione:** il kernel TV tiene al suo posto un preferito la cui entità non esiste, e lo mostra «non disponibile», come già fa il kiosk. Si rimuove solo ciò che l'utente ha nascosto.
- **Perché:** la regola del 2026-12-08 dice che nulla si sposta per lo stato dei dispositivi. Un'entità assente è uno stato.

## AD-6 · Le copertine sono legate al contenuto

- **Decisione:** su ogni piattaforma, la chiave di cache di una copertina include la revisione o il contenuto, non solo l'URL. Sulla TV la decodifica è ridimensionata, a circa 1200 px sul lato lungo, e la cache scende da 8 a 3 immagini.
- **Perché:** mostrare la copertina sbagliata è peggio di non mostrarla, e una copertina da 12 megapixel decodificata intera pesa decine di MB.
- **Alternative scartate:**
  - ridimensionamento nel backend, che richiede una dipendenza nativa o costa CPU sul server;
  - copertine da servizi esterni, che pongono problemi di privacy e SSRF.

## AD-7 · Peso tipografico sulla TV

- **Decisione:** orologio e valori grandi passano da Light (300) a Regular (400). Il peso 500 resta vietato anche sulla TV.
- **Perché:** la HIG sconsiglia i pesi leggeri a distanza; il 400 risolve senza deroghe al design system.
- **Dissensi:** B preferiva gli stili di sistema tvOS (Medium).

## AD-8 · Nessun LLM nuovo, nessun comando dal core

- **Decisione:** questo ciclo non aggiunge interfacce verso LLM. HOME AI CORE resta «osserva → impara → propone». Mostrarne le proposte in «Adesso» è P2, e un pulsante che le esegue richiede una nuova ADR e una richiesta esplicita dell'utente.
- **Perché:** il vincolo vigente (CLAUDE.md §4.5) e i rilievi del Red Team. Il destino del codice Gemini non montato è una decisione dell'utente.
