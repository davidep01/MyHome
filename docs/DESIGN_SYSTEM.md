# MyHome — Design System

> Versione: 1.1 · Ultimo aggiornamento: luglio 2026

---

## Filosofia

Dashboard domotica **semplice, funzionale e visivamente coerente**.  
Il design deve sparire: l'interfaccia serve i dispositivi, non si mette in mostra.  
Ispirazione primaria: **Apple Liquid Glass** — superfici semantiche, tipografia pulita, interazioni fisiche. Light e Dark sono due appearance complete dello stesso design.

---

## Brand

Il logo è la **scimmietta con le cuffie** (master: [docs/brand/simi-logo-master.webp](brand/simi-logo-master.webp); asset UI `public/brand/simi-logo.webp`, favicon `public/favicon.png`, icone app `public/icons/*`, icone add-on `ha-addon/icon.png`/`logo.png`). Va **sempre** in coppia con il nome **S.I.M.I. scritto sotto**, e si rende **solo** tramite [BrandMark](../src/components/ui/BrandMark.tsx) (`BRAND_LOGO_SRC` in `src/lib/brand.ts`): mai il nome da solo dove prima c'era il marchio, mai il logo senza nome. Il logo è un'illustrazione a colori fissi — non si ricolora col tema, non si filtra, non si deforma. Compare solo nella sidebar della regia, nel favicon e nelle icone app/add-on: **sul kiosk non c'è** (intestazione, ambient e schermata di aggiornamento ne sono prive, 2026-10-09). `tone="light"` resta disponibile per superfici sempre scure.

## Palette

Un solo accento interattivo. Nessun secondo colore brand.  
I colori funzionali (rosso caldo, blu freddo, verde OK, arancio alert) esistono solo per lo stato dei dispositivi.

### Canvas e superfici

| Token | Light | Dark | Uso |
|---|---|---|---|
| `canvas-page` | `#f5f5f7` | `#000000` | Base dell'app |
| `canvas-card` | bianco 72% | `#1c1c1e` 78% | Card/materiale frosted |
| `surface-solid` | `#ffffff` | `#1c1c1e` | Input e superfici opache |
| `surface-elevated` | `#ffffff` | `#2c2c2e` | Sheet e controlli elevati |
| `hairline` | nero 8% | bianco 10% | Bordi card |
| `hairline-strong` | nero 12% | bianco 16% | Bordi in evidenza |

### Testo

| Token | Light | Dark | Uso |
|---|---|---|---|
| `ink` | `#1d1d1f` | `#f5f5f7` | Testi primari |
| `ink-secondary` | ink 60% | label chiara 68% | Sottotitoli, label |
| `ink-tertiary` | ink 42% | label chiara 46% | Metadati e placeholder |
| `ink-quaternary` | ink 28% | label chiara 30% | Disabled e micro-info |

### Contratto Light / Dark

- Dark Mode non usa `filter`, `opacity`, `mix-blend-mode` o pseudo-elementi fullscreen per scurire la UI.
- Canvas, superfici, fill, hairline e testo cambiano tramite token semantici; layout, spaziatura e gerarchia restano identici.
- Foto, stream video, artwork, gradienti immersivi e colori di stato conservano luminosità e gamut originali.
- Ogni nuova card o controllo deve essere verificato in entrambe le appearance, incluso hover/focus, disabled, errore e stato attivo.
- Nei componenti usare `var(--ink)`, `var(--canvas-card)`, `var(--fill-subtle)` e i token TypeScript; non introdurre nuovi `text-black/*`, `bg-white` o hex neutri.
- `theme-color` del browser segue l'appearance (`#f5f5f7` / `#000000`) e `color-scheme` rende nativi anche input e select.

### Accento e stato

| Token | Hex | Uso |
|---|---|---|
| `action-blue` | `#0066cc` | CTA, focus, AI, link, accento unico interattivo |
| `action-blue-dark` | `#2997ff` | Link su superfici scure (overlay campanello) |
| `hot-red` | `#dc2626` | Riscaldamento attivo, temperatura ≥ 24 °C |
| `cold-blue` | `#0066cc` | Raffreddamento attivo, temperatura ≤ 18 °C |
| `ok-green` | `#15803d` | Stato OK, lock sbloccato, sensore stabile |
| `alert-orange` | `#c2410c` | Avvisi non critici, batteria bassa |
| `danger-red` | `#dc2626` | Allarme attivo, errori critici |

---

## Tipografia

Font: **SF Pro** su macOS/iOS (risolto automaticamente dal sistema), **Inter** come fallback su altri sistemi.

```css
font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif;
```

| Ruolo | Size | Weight | Letter-spacing | Uso |
|---|---|---|---|---|
| Titolo pagina | 28–32px | 600 | −0.374px | H1 di ogni vista |
| Intestazione sezione | 16px | 600 | −0.224px | Label di sezione |
| Body card | 17px | 400 | −0.374px | Testo principale card |
| Label widget | 14px | 400 | −0.224px | Nomi dispositivi |
| Micro / badge | 11–12px | 500 | 0 | Chip, badge, counter |

**Regole invariabili**

- Body sempre a **17px**, non 16px.
- Pesi: 300 / 400 / 600 — il 500 non esiste nel sistema.
- Tracking negativo su tutti i titoli (firma "Apple tight").
- Line-height body: **1.47**.

---

## Spaziatura

Griglia a 8px. Le card usano padding interno `16–24px`.

| Token | Valore |
|---|---|
| `xs` | 8px |
| `sm` | 12px |
| `md` | 16px |
| `lg` | 24px |
| `xl` | 32px |
| `section-gap` | 20px (gap verticale tra sezioni) |

---

## Raggi (border-radius)

| Token | Valore | Uso |
|---|---|---|
| `radius-card` | 18px | Card bento, GlassSheet, pannello |
| `radius-inner` | 11px | Elementi interni alle card |
| `radius-sm` | 8px | Bottoni utility, chip compatti |
| `radius-pill` | 999px | CTA primarie, input ricerca, badge |

---

## Elevazione

**Nessuna ombra su card o bottoni.**  
L'elevazione viene dal cambiamento di superficie (glass su parchment) e dal `backdrop-filter`.

| Livello | Trattamento | Dove |
|---|---|---|
| Flat | Nessuna ombra, nessun bordo | Sezioni, background |
| Frosted glass | `rgba(255,255,255,0.72)` + `blur(20px)` + hairline `rgba(0,0,0,0.08)` | Tutte le card |
| Product shadow | `rgba(0,0,0,0.22) 3px 5px 30px` | Solo immagini prodotto/video su superficie |
| Glow | `rgba(accent, 0.20–0.35)` spread `24px` | Card clima attive (caldo/freddo) |
| Fuoco tvOS | scala 1,06 + bordo accento + ombra | **Solo** card/bottoni a fuoco nell'app Apple TV |

**Deroga Apple TV (2026-12-05).** Su tvOS il fuoco *è* l'elevazione (HIG → Focus and selection): l'elemento a fuoco si solleva con ombra, gli altri restano piatti. Fuori dal fuoco vale "nessuna ombra". Tipografia tvOS dagli stili di sistema (HIG → Typography: Title1 76, Title2 57, Headline 38, Body 29, Caption 23 pt), margini sicuri 60 pt sopra/sotto e 80 pt ai lati (HIG → Layout), stessi token generati da `src/index.css`. Dettagli: [docs/tvos/README.md](tvos/README.md).

---

## Layout

### Regia amministrativa (2026-10-02)

```
┌──────────────────┬────────────────────────────────────────┐
│ S.I.M.I. · Regia  │ Attività della casa / stato connessione │
│                  ├────────────────────────────────────────┤
│ Stato            │ Titolo e descrizione della vista        │
│ Entità           │ Sottosezioni quando necessarie          │
│ Funzioni         │                                        │
│ Memoria          │ Contenuto adattivo, scorrimento interno  │
│ Sistema          │                                        │
│                  │                                        │
│ Apri dashboard   │ Dettagli dispositivo in un pannello      │
└──────────────────┴────────────────────────────────────────┘
```

- **Mobile** (`<768px`): contenuto a tutta larghezza e barra inferiore fissa con le quattro destinazioni. La posizione `fixed` va preservata anche con `glass-border`.
- **Tablet / regia** (`768–1023px`): sidebar 204px con icone ed etichette; contenuto a una colonna quando necessario.
- **Desktop** (`≥1024px`): sidebar 232px, contenuto a due colonne da 1280px; dettagli on-demand, nessuna terza colonna permanente.
- Il kiosk mantiene la propria shell e la propria home. Si apre dalla regia tramite il collegamento esplicito alla dashboard.

### Navigazione della regia

Un solo catalogo definisce Stato, Entità, Funzioni, Memoria e Sistema per sidebar e barra mobile. L'etichetta è sempre visibile e la destinazione attiva usa `aria-current`; un tooltip non è necessario per comprenderla. In fondo alla sidebar: stato HA, collegamento al kiosk, notifiche, versione e logout soltanto con autenticazione richiesta.

Le sottosezioni sono linkabili con `?section=…` e seguono back/forward e refresh. Le modifiche non salvate dei form restano al cambio di sottosezione. I video diagnostici vengono chiusi, evitando sessioni cloud lasciate attive dietro la pagina. HA offline mostra un avviso senza impedire la navigazione della regia.

### Vista Memoria (HOME AI CORE, 2026-10-08)

Otto sottosezioni (`?section=`): Adesso · Cosa ho osservato · Abitudini · Manuale della casa · Raccolta differenziata · Simulazioni · Impostazioni e privacy · Stato del sistema. Regole specifiche:

- **Onestà dello stato**: sotto il titolo, badge sempre visibili per modalità (`Suggerimenti`/`In ombra`/`Sola osservazione`), `Demo · dati sintetici` quando attiva, `Esecuzione fisica disattivata`. Ogni proposta o abitudine demo porta il badge *Demo*; ogni simulazione il badge *Simulazione · nessun effetto fisico*.
- **Numeri, non percentuali di "intelligenza"**: un'abitudine mostra campione (k su n rientri osservabili), controesempi, giorni, periodo, Wilson, copertura e baseline — mai un "92% sicuro" senza denominatore.
- **Azioni di una proposta** (pill da 44px): *Perché me lo proponi?*, *Salva come preferenza*, *Simula*, *Non utile*, *Contesto sbagliato*, *Più tardi*, *Non suggerire più*, *Dimentica questi dati*. Nessun bottone "Esegui"/"Applica".
- **Manuale della casa**: ogni fatto mostra titolo, testo, affidabilità (*Certo* neutro · *Osservato* blu · *Dichiarato da te* verde · *Da verificare* arancio) e fonte; "Cosa riceverebbe il modello" mostra la selezione con i caratteri usati sul budget e il badge *Sempre incluso* sul limite di sistema.
- **Colori**: stessi token della regia; badge demo in `alert` (arancio), simulazione in Action Blue, nessun nuovo colore.
- Light e Dark verificati a 390/768/1024/1440px senza scroll orizzontale.

---

## Struttura Home

Il kiosk è **una sola Casa** (2026-12-08: i quadranti dell'ADR `docs/HOMEVIEW_ADR_2026-12-07.md` sono rimossi su richiesta dell'utente):

```
HomeViewShell
├─ Casa           — LayeredHome a quattro regioni fisse
│   ├─ header 64px     ora e data (tap → timeline) · capsula di stato · bottone Centro di controllo
│   ├─ striscia 56px   chip categorie (156px, stabili) │ «Adesso» (184px, dinamiche) · «Modifica»
│   ├─ principale      l'unica regione che scorre: riga videocamere (opzionale), preferiti, stanza o categoria
│   └─ riga stanze     RoomsRow
└─ ControlCenter  — notifiche, «Spegni tutte le luci», scene, suggerimenti, schermo, «Aspetto della casa»
```

**Geometria fissa.** Un tocco cambia solo il contenuto della tessera, mai la sua posizione o quella delle vicine. Header e striscia hanno la stessa altezza vuoti o pieni; le chip hanno larghezza fissa e le voci dinamiche stanno in coda, dopo quelle stabili. I preferiti si filtrano solo per configurazione, mai per stato: una tessera irraggiungibile resta al suo posto con «Non raggiungibile». Ogni preferito ricorda anche la sua stanza (`areaId`, annotata dal kiosk mentre l'entità esiste): se l'entità sparisce da HA, la tessera resta nella stessa sezione e le vicine non scorrono. Niente cambia schermata da solo: il reset avviene solo entrando in `dim`. Il banner «Attiva audio allarmi» galleggia in basso al centro e non sposta il layout.

La home si **auto-configura** dal flusso di HA. Con i **preferiti** l'ordine è dell'utente e non si sposta mai; senza, vale il composer (uso appreso + attività). Se ci sono **Aree** in HA, la vista Stanze genera una plancia per stanza.

**Avvisi oltre il tetto (2026-12-08).** «Adesso» mostra al massimo 4 voci. Se gli avvisi di sicurezza sono più di quanti ne entrano, l'ultima chip diventa «Altri N avvisi» e apre il Centro di controllo, dove il gruppo «Sicurezza» si apre per intero con «Mostra tutte»: un avviso non sparisce mai senza traccia. Sulla TV la striscia scorre e non c'è un Centro di controllo: lì ogni avviso di sicurezza è una voce a fuoco che apre il dettaglio, senza tetto; il limite di 4 vale solo per le altre voci. Nessuna chip rassicurante («Tutto chiuso»): con sensori offline mentirebbe.

**TV: peso e spazi (2026-12-08).** Orologio e valori grandi della TV usano il peso Regular (400), non Light: a distanza il Light si assottiglia (HIG Typography). Il 500 resta vietato anche sulla TV. Tra il titolo di una sezione e le sue card ci sono 24 pt, perché una card alta a fuoco si solleva di circa 18 pt per lato. Con Riduci movimento la card a fuoco non cambia scala: resta l'anello.

**Card che si palesano (kiosk, 2026-10-09; dal 2026-12-08 nella striscia «Adesso», non più nella bento).** Oltre ai dispositivi scelti nel wizard, la striscia mostra per il tempo necessario quelli che *stanno facendo qualcosa*: un dispositivo comandabile o un'apertura che si accende o cambia stato compare subito come chip (tap → dettaglio), resta finché è acceso e per 10 minuti dopo l'ultimo cambio, poi esce. Mai sensori, movimento o videocamere. Il kiosk non mostra barre di scorrimento: lo scorrimento è solo col dito.

---

## Bento Grid

Le card entità auto-scoperte usano CSS Grid con:

```css
grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
grid-auto-rows: 112px;
grid-auto-flow: row dense;
```

`dense` incastra le tessere eliminando i buchi. Ogni card ha `height: 100%` per riempire la sua cella.

### Footprint per tipo di dispositivo

| Tipo | Colonne × Righe | px (appross.) | Motivo |
|---|---|---|---|
| 📹 Camera | 2 × 3 | 300×336 | Video ha bisogno di spazio |
| 🎵 Media | 2 × 2 | 300×224 | Art + now-playing |
| 🌡️ Clima | 2 × 2 | 300×224 | Dial radiale + controlli |
| 🛡️ Allarme | 2 × 1 | 300×112 | Due bottoni affiancati |
| 💡 Luce | 1 × 2 | 150×224 | Toggle + slider brightness |
| 🤖 Robot | 1 × 2 | 150×224 | Stato + chip info |
| 🔒 Serratura | 1 × 2 | 150×224 | Press-and-hold verticale |
| 🪟 Tapparella | 1 × 2 | 150×224 | Slider apertura |
| 🔌 Switch | 1 × 1 | 150×112 | Toggle compatto |
| 🎬 Scena | 1 × 1 | 150×112 | Tap immediato |
| 📊 Sensore | 1 × 1 | 150×112 | Valore + sparkline |

---

## Card per tipo

### 💡 Luce
- **Tap** sull'icona → toggle on/off istantaneo (ottimistico).
- Card accesa: tint ambra `rgba(234,179,8,0.10)`, glow giallo.
- **Slider brightness inline** visibile solo quando la luce è accesa.
- Chevron `›` → apre pannello contestuale dx con DragSlider + preset 25/50/75/100%.

### 🌡️ Clima (2026-12-07, `ClimateCard.tsx` + `src/styles/tile-climate.css`)
- **La temperatura attuale è la zona icona** (come l'app Casa): «19,5°» 28px peso 600, cifre tabulari; toccarla accende/spegne (≥44px, `aria-pressed`). Tono: `--hot-red` solo se riscalda, `--cold-blue` solo se raffresca, neutro altrimenti.
- Stato in una riga: «Riscalda a 21°», «Raffresca a 24° · In pausa», «Spento» (`climateSummary` in `src/lib/climate.ts`).
- M/L: stepper `−`/`+` e setpoint **solo da acceso**; L aggiunge il segmented delle sole modalità in `hvac_modes` (selezione nel tono della modalità) e l'umidità.
- **Click sulla card** → pannello con dial, modalità, ventola (invariato).

### 📊 Sensore temperatura
- Valore grande: **rosso ≥ 24 °C, blu ≤ 18 °C**, neutro tra 18–24 °C.
- Sparkline storico 6h con lo stesso colore del valore.
- Usa solo °C e normalizza internamente per la soglia.

### 🔒 Serratura
- **Press-and-hold** (900ms): anello di progresso SVG animato.
- Nessun toggle accidentale: serve intenzione esplicita.
- Icona cambia: `Lock` chiuso → `LockOpen` aperto.

### 🤖 Robot
- Stato: In Carica / In Pulizia / Rientro / In Pausa.
- Chip: area m², durata, velocità.
- Pulsante: Start / Dock.
- Animazione rotazione quando in pulizia.

### 📹 Camera
- **Miniatura live**: snapshot → fallback automatico a MJPEG se la camera non supporta still (es. Scrypted).
- Badge **Offline** giallo se `state === 'unavailable'`.
- **Tap → fullscreen**: stream adattivo:
  - `web_rtc` se `frontend_stream_type === 'web_rtc'` → bassa latenza.
  - MJPEG altrimenti → fallback immediato.
  - Pulsante 🎤 **push-to-talk** (WebRTC con back-channel).
- Upgrade automatico: MJPEG visibile subito, sostituito da WebRTC appena la traccia arriva.
- **Tessera (2026-12-07, `src/styles/tile-camera.css`)**: immagine a tutta superficie, nessuna intestazione; in basso a sinistra nome (15/600) ed età del fotogramma (13, «In diretta» con pallino solo se il flusso avanza, altrimenti «Istantanea hh:mm») su scrim funzionale; filo di contorno interno anche in Dark.

### 🎵 Media — «In riproduzione» (2026-12-07, `nowplaying/NowPlayingCard.tsx` + `src/styles/tile-media.css`)
- Compare **solo con una sessione viva** (playing/paused/buffering); da fermo la tessera è discreta come le altre.
- **Artwork protagonista, mai deformato né ritagliato**: il riquadro prende la forma reale misurata sull'immagine caricata (`artworkShape`: quadrata, locandina, fotogramma) e si dimensiona sull'altezza della tessera.
- **Fondo ambientale**: il colore dominante della cover (`dominantFromPixels`, media pesata per saturazione) scurito finché il testo bianco ha contrasto ≥ 7:1 (`artworkAmbient`, `src/lib/artworkPalette.ts`, test). Come le foto, identico in Light e Dark. Senza cover: superficie standard e ripiego con il glifo del **formato** (`nowPlayingFormat`: brano, podcast, audiolibro, radio, film, episodio, video, canale), mai spacciato per copertina.
- Taglie autonome: **S** cover 60px + play, titolo e artista in basso · **M** cover all'altezza della tessera, stato, titolo, artista, avanzamento, ◀◀ ▶︎ ▶▶ (solo se dichiarati da `supported_features`) · **L** cover grande, titolo su due righe, avanzamento con tempo trascorso/residuo, trasporto, «Anche» con le miniature delle altre sessioni (max 3 + «+N»; un tocco apre quel player).
- Copertina: macchina a stati `artworkLoader` (niente cover del contenuto precedente, risposte tardive scartate); campionamento dall'immagine già caricata, cache limitata a 48 voci.

### 🛡️ Allarme
- **Pattern d'emergenza unico (2026-12-07)**: allarme scattato, perdita d'acqua, fumo/gas/CO rilevati → superficie piena `--danger-solid`, testo e icona `--on-danger`, stato 17px/600. In condizioni normali la tessera resta discreta («Nessun fumo», «Nessuna perdita»).
- Stato corrente (Disinserito / Inserito / Allarme!).
- Due bottoni: **Disins.** / **Inser.** con colori dinamici stato.

### 🔌 Switch / 🎬 Scena
- Compatti, tap immediato, `scale(0.95)` on press.
- Switch: toggle con stato cromatico (verde on, grigio off).
- Scena: colore personalizzato per scene (icona + pill).

---

## Pannello contestuale (destra)

**Aperto solo su richiesta**. Default: Meteo + News.

```
Header: [icona dominio]  Nome entità     [✕ chiudi]
               Sottotitolo stato

Body: controlli specifici per tipo
      (clima → dial + mode + fan)
      (luce  → toggle + slider + preset)
      (altro → info base)
```

Animazione: `x: 16px → 0, opacity: 0 → 1` (spring).  
Su mobile/tablet → `GlassSheet` bottom invece del pannello laterale.

---

## Overlay di sistema

### HA non disponibile

```
Background: rgba(245,245,247,0.86) + blur(24px)
Icona:      WifiOff, animazione pulse
Titolo:     "Home Assistant non disponibile"
Azione:     Pulsante "Riprova adesso" → reconnect manuale
```

- Grace period: **2 secondi** prima di mostrarlo (evita flash su reconnect rapido).
- **Si chiude automaticamente** quando `connectionStatus === 'connected'`.

### Campanello → fullscreen

```
Background: nero pieno
Contenuto:  stream video fullscreen (WebRTC → MJPEG)
Top bar:    icona campanello animata + "Qualcuno alla porta" + ora + ✕
Bottom:     pill "Riconoscimento volto" (placeholder) + Ignora / Visto
```

- Auto-dismiss: **60 secondi** se il sensore rimane attivo.
- Pulsante 🎤 talk-back se la camera supporta WebRTC + audio.

### Notte (stato: non implementata)

La notte automatica si applica alla Casa in `far` e `dim` con isteresi del sensore (entra sotto 10 lux, esce sopra 25 lux). `data-render-mode="night"` usa token rossi su tela nera. Vetro, foto, copertine e riga videocamere vengono sospesi in questa modalità.

---

## Interazioni

| Gesto | Effetto |
|---|---|
| Tap | Azione primaria (toggle, scena, CTA) |
| Press | `scale(0.95)` — Apple universal micro-interaction |
| Long-press | Sblocco serrature (press-and-hold con anello progress) |
| Click card clima/luce | Apre pannello contestuale dx |
| Swipe bottom sheet | Chiude il pannello su mobile |

Tutte le azioni verso HA usano **stato ottimistico**: UI aggiornata istantaneamente, rollback automatico se HA risponde con errore.

---

## Intelligenza Artificiale (Gemini 2.5 Flash)

- **Chiave esclusivamente backend** (`GEMINI_API_KEY` senza prefisso `VITE_`).
- **Grounded** sullo stato live di HA (fino a 120 entità nel contesto).
- Due endpoint:
  - `/api/ai/chat` — chat in linguaggio naturale.
  - `/api/ai/suggest` — 3 automazioni proattive contestuali.
- UI: pannello sheet laterale accessibile dall'icona ✦ nella rail.

### Comportamento atteso
- Risponde **solo su entità esistenti** (non inventa dispositivi).
- Lingua: italiano.
- Tono: conciso e pratico.
- Per le automazioni: formato `trigger → condizione → azione`.

---

## PWA (Progressive Web App)

| Voce | Valore |
|---|---|
| `theme-color` | `#f5f5f7` |
| `background-color` | `#f5f5f7` |
| `display` | `standalone` |
| Icone | 192px, 512px, 512px maskable |
| Offline | Shell cached, stati last-known |
| Precache | 13 entry (JS + CSS + icone + manifest) |

**Requisiti per il tablet Android**

- HTTPS obbligatorio per: autoplay video, `AmbientLightSensor`, microfono (talk-back), installabilità PWA.
- Keep-awake via **Wake Lock API** (da aggiungere).
- Target di tocco minimo: **44 × 44px** su tutti i controlli interattivi.

---

## Regole "da non fare"

- ❌ Gradienti decorativi come sfondo (solo parchment piatto `#f5f5f7`).
- ❌ Ombre su card o bottoni (solo glow funzionale per clima attivo).
- ❌ Secondo colore brand accento.
- ❌ Peso 500 (la scala è 300 / 400 / 600).
- ❌ Sezioni sempre espanse con molti dispositivi (usare "Mostra tutti N").
- ❌ Entità diagnostica/sistema visibili in dashboard (gestirle via Admin PIN 8999).
- ❌ Chiave API nel bundle frontend.
- ❌ Toggle per sblocco serrature (solo press-and-hold).

---

## File chiave

| File | Ruolo |
|---|---|
| `src/design/tokens.ts` | Tutti i token colore, raggio, spring |
| `src/index.css` | Canvas, glass utilities, tipografia base |
| `src/components/homeview/HomeViewShell.tsx` | Shell kiosk: la Casa, Centro di controllo, presenza |
| `src/components/widgets/WidgetGrid.tsx` | Spans per tipo di entità |
| `src/lib/homeView/*` | Preferiti (`FAVORITE_SPAN`), Adesso, categorie, seme |
| `src/components/widgets/CameraStream.tsx` | WebRTC adattivo + MJPEG fallback + talk-back |
| `src/components/contextual/ClimateDetail.tsx` | Pannello clima (dial + MODE + FAN) |
| `src/components/system/ConnectionOverlay.tsx` | HA-down fullscreen |
| `src/components/system/DoorbellAlert.tsx` | Campanello fullscreen |
| `src/lib/kioskPresence.ts` | Macchina di presenza `near/far/dim/off` |
| `src/hooks/useDiscoveredEntities.ts` | Auto-discovery live da HA |
| `src/hooks/useAreas.ts` | Planche per area (registry HA) |
| `src/config/doorbell.ts` | Config campanello → camera |
| `docs/SMART_FUNCTIONS_ROADMAP.md` | Feature da deployare (Frigate, WebRTC audio, ecc.) |

---

## Laboratorio widget (`/lab`, 2026-12-07)
Tessere reali (`EntityCard` → `WidgetCardFactory`) nella bento dei preferiti, alimentate da entità **simulate** `*.simi_lab_*` (`src/lab/labFixtures.ts`). I comandi passano dal sandbox di `callService` (`setServiceSandbox`) e non raggiungono mai backend né Home Assistant; un comando che mescola entità reali e simulate è rifiutato. Parametri per screenshot ripetibili: `appearance=dark`, `sector=<settore>`, `only=<chiavi>`, `context=regia`. «Simula un errore» fa fallire il comando successivo per verificare il rollback.

## Matrice famiglie widget (canone implementativo — 2026-06-10)

Il sistema card è **uno solo**: `WidgetCardFactory` (azioni) + `mapEntityToWidgetCard` (design per
famiglia) + `WidgetCardBase` (shell e primitive) + `utils/stateLabel.ts` (stati in italiano).
Le vecchie card standalone per dominio sono state eliminate (codice morto).

### Stati universali (valgono per OGNI famiglia, presente e futura)
- **Loading** → skeleton shimmer · **Unavailable/Unknown** → card desaturata, "Non disponibile" ·
  **Offline** → idem con WifiOff · **Errore azione** → rollback + shake + haptic heavy
  (`useActionFeedback`, helper `act()` nel factory) · **Editing** → overlay tratteggiato con grip.

### Famiglie

| Famiglia | Domini HA | Icona | Tono | Primario | Anim. (solo se attiva) | Azioni |
|---|---|---|---|---|---|---|
| light | light | Lightbulb | light | luminosità % | softGlow | tap=toggle · slider |
| switch / smartPlug | switch, input_boolean | Power/PlugZap | ok/energy | ON-OFF / W | energyFlow (plug) | tap=toggle |
| climate / thermostat | climate, water_heater | Flame/Wind/Thermometer | temperatureTone | target °C | heat/snow/fanSpin | ±temp · power · dial |
| fan | fan | Fan | cool | velocità % | fanSpin | tap=toggle · slider |
| humidifier | humidifier | Droplets | water | umidità target % | waterWave | tap=toggle · slider umidità |
| cover/curtain/gate/garage | cover | Blinds/Home | energy | posizione % | blindMove/gateSlide | apri · stop · chiudi |
| lock | lock | Lock | securityTone | Aperta/Chiusa | alarmPulse se aperta | press-and-hold (mai toggle) |
| alarm/smokeGasCo/waterLeak | alarm_control_panel, siren, binary_sensor | Shield(Alert) | ok/critical | OK / ! | alarmPulse se critico | arm/disarm |
| motion/presence/doorWindow | binary_sensor, person, device_tracker | Activity/UserRound/Home | cool/ok/security | Sì-No / Casa-Fuori / Aperta-Chiusa | ripple se attivo | — |
| sensori (temp/humidity/airQuality/battery/energy/solar/water/pool/network) | sensor, air_quality | per famiglia | scale dedicate | valore + unità | energyFlow/waterWave | — |
| weather | weather | CloudSun | light/cool | °C | rain/softGlow | — |
| camera/doorbell | camera | Camera/Bell | cool | Live | liveBlink | snapshot nel ring |
| media/speaker/tv | media_player | Music2/Radio/Tv | media | Play/Pausa/Off | pulse se playing | play/pause · volume |
| vacuum / mower | vacuum, lawn_mower | Bot | ok/critical | batteria % | rotate se al lavoro | start / dock |
| scene/script/automation/timer | scene, script, automation, timer, button, remote | Sparkles/ListChecks/Timer | media | Vai / ON-OFF | sparkle solo se attiva | esegui/toggle |
| update | update | CircleArrowUp | warning/ok | versione | — | nessuna (no install da kiosk); fuori dalla discovery |
| water (valvole) | valve | Droplets | water | stato | — | apri/chiudi valvola |
| **generic (fallback)** | qualsiasi dominio ignoto | per dominio | neutral | stato tradotto + unità | — | — |

**Regola fallback:** un dominio mai visto non deve mai rompere la dashboard → famiglia `generic`,
stato tradotto, tono neutro. La discovery resta una **allowlist** (`DOMAIN_TYPE`): i domini rumore
(sun, zone, tts, update, …) restano fuori di proposito.

### Lingua e tipografia delle card
- Ogni stato HA passa da `stateLabel()` → italiano. Mai snake_case all'utente.
- Temperature sempre `°C`; numeri `tabular-nums`; accenti corretti (Luminosità, Velocità, Qualità, Umidità).

### Checklist nuovo dominio
1. `DOMAIN_TYPE` + `DOMAIN_META` (`useDiscoveredEntities.ts`) riusando un `EntityType` affine.
2. Famiglia in `WidgetFamily` + caso in `mapEntityToWidgetCard.ts` (tono da `widgetTones`, animazione solo se attiva).
3. Stati nuovi in `stateLabel.ts`.
4. Azioni nel factory sempre dentro `act()`; haptic: light=toggle, medium=azione, heavy=sicurezza.
5. Touch ≥44px, niente hover-only; aggiorna questa matrice.

---

## Home a strati (DOMINICA, 2026-06-10) — canone

La home kiosk **si compone da sola**: nessuna tile da disporre. Quattro strati:

| Strato | Componente | Contenuto | Regole |
|---|---|---|---|
| 1 · Stato | `StatusHeader` | ora 56px/300 tabular + saluto, presenza, meteo chip, punto connessione, **chip-anomalia** | sempre presente; chip: danger `#dc2626`/bg red-12, warn `#c2410c`/bg orange-12, info ink-55/bg black-6; azione proposta = bottone bianco inline (il tap è la conferma) |
| 2 · Adesso | `NowSection` (con i preferiti: solo attività e card palesate) | 3–6 card scelte dal composer (`src/lib/composer.ts`) | griglia 2/3 col, righe 170px, prima card prioritaria = col-span-2 taglia L; ingressi `.card-enter` stagger 35ms; MAI FLIP su elementi col blur |
| 2b · Quiete | `QuietSection` | meteo esteso (2 col) + `layers/EnergyCard` (se sensori) + Momenti/SceneRow | compare solo a hero vuoto |
| 3 · Stanze | `RoomsRow` + `EntitySheet` | chip pill 48px dalle aree HA, badge = attivi; sheet centrato con griglia card 150px, cap 24 + "Mostra tutte" | fallback senza registry: una chip "Tutti i dispositivi" |
| 4 · Presenza | `useKioskPresence` (`src/lib/kioskPresence.ts`) | `near` (vicino, densità piena) · `far` (dopo 45 s senza tocchi: densità lontana) · `dim` (dopo 180 s, nessuna presenza HA: ≤ 1 aggiornamento/min, solo istantanee, `kiosk-burnin-shift`) · `off` (schermo spento) | fuori da `near` il primo tocco sveglia soltanto (`WakeShield`); allerte e campanello forzano `near`; entrando in `dim` si chiudono dettaglio e Centro e la Casa torna in cima; tempi da `screensaver`/`kioskPresence` |

**Composer**: priorità 0 sicurezza (triggered, serratura aperta di notte, smoke/water) → 1 media playing → 2 clima con `hvac_action` attiva → 3 robot/cover in movimento → 4 luci accese aggregate per area (gruppo sintetico). Isteresi: dwell 45s, max 1 swap/30s, P0 bypassa; tie-break per `entity_id` (composizione identica su ogni schermo). Spiegabilità: `reason` su ogni slot (title).

**Timeline** (`TimelineSheet`): tap sull'orologio → "Oggi a casa" (logbook filtrato: person/alarm/lock/automation + eventi campanello), righe 52px, orari tabular.

**Dusk shift** (`DuskLayer`): velo `#ff9a3c` multiply, opacità 0→6% per elevazione solare 10°→−6°, transizione 2s. Se banda su pannelli scadenti → si elimina senza rimpianti.

**Regia desktop** (4 viste): Stato (salute, problemi e backup), Entità (workbench con anteprima live card), Funzioni (Preferenze, Tablet e aspetto, Campanelli, Suoni e sicurezza), Sistema (Connessione, Tablet, Video e Ring, Cronologia). Sidebar con icone ed etichette 204px / 232px; sottosezioni linkabili via `?section=…`, con back/forward e refresh. Le bozze dei form restano montate al cambio di sottosezione; i video diagnostici vengono invece chiusi. Palette semantica nativa Light/Dark, touch target ≥44px. HA offline mostra un avviso senza bloccare la regia; il kiosk mantiene il proprio overlay. Autenticazione locale opzionale secondo il backend, nessun PIN frontend.

**Diagnostica video:** avvio esplicito di una camera alla volta, selezione dalle entità HA, capacità live dichiarate, stato della riproduzione e arresto. LIVE solo dopo il primo frame; foto, sospensione e autoplay da sbloccare con un tocco sono stati distinti. Una camera WebRTC nativa senza HLS non può ripiegare su una registrazione MJPEG presentandola come diretta.

> La "premium widget card" e le card di dominio restano il mattone invariato (vedi matrice famiglie sopra): è cambiato il contenitore, non il mattone. La griglia widget corrente usa schema 3: 3 colonne × 38px, taglie xs 1×2, sm 1×3, md 2×3, lg 3×6, wide 3×3. Si seleziona in Funzioni tramite `kiosk.homeMode`; localStorage resta solo un override diagnostico.

---

## Icone animate + catalogo Spazi (2026-06-11)

### Icone animate (`src/components/icons/animated.tsx`)
23 icone SVG multi-parte in stile lucide (viewBox 24, stroke 2, cap arrotondati), drop-in al posto delle icone statiche nel mapping delle card. La **parte** giusta si muove, mai l'icona intera:

| Icona | Parte animata | Quando |
|---|---|---|
| `AnimFan` | rotore (3 lobi pieni) gira, mozzo fermo | fan on |
| `AnimLightbulb` | 3 raggi + alone respirano sfalsati | luce accesa |
| `AnimFlame` | guizzo dalla base (scaleY+rotate) | heating |
| `AnimSnowflake` | rotazione lentissima (14s) | cooling |
| `AnimEqualizer` / `AnimTv` | barre che danzano sfalsate | playing |
| `AnimSpeaker` | woofer che pulsa | playing |
| `AnimLock` | gancio che si solleva (posa con spring, non loop) + keyhole pulse | sbloccata |
| `AnimBlinds(Moving)` | stecche che ondeggiano | solo opening/closing |
| `AnimBot` | occhi che sbattono + corpo che ondeggia | cleaning/mowing |
| `AnimShield` | eco che si propaga + "!" pulsante | triggered |
| `AnimRadar` | anelli che si propagano | motion rilevato |
| `AnimCamera` | iride viva + REC blink | online |
| `AnimMist` | fili di vapore che salgono | umidificatore on |
| `AnimZap`/`AnimWind`/`AnimDroplet`/`AnimCloudSun`/`AnimSparkles`/`AnimPower`/`AnimBell` | flicker/flusso/bob/twinkle sobri | attivi |

**Regole.** (1) Attivazione SOLO via contesto CSS: `.widget-card-icon-active` (puck card) o `.ai-active` (wrapper libero) — niente prop drilling; fuori contesto l'icona è una posa statica corretta. (2) `transform-box: fill-box` su ogni `.ai-part` (origini locali). (3) Solo transform/opacity. (4) **Mai loop su sensori passivi** (termometro, droplet-umidità statici di proposito). (5) Tutto spento in `perf-lite` e `prefers-reduced-motion`. CSS nella sezione "Animated icons" di `index.css`.

### Catalogo "Spazi" (`SpacesCatalog`)
Zoom-out della casa in stile rivista: overlay fullscreen su parchment pieno, titolo 44px/300, sottotitolo riassuntivo, grab-handle con **drag-down elastico** per chiudere. Card stanza (glass, 22px radius, min 164px, enter stagger `.card-enter`): puck 56px con icona-attività animata (o glifo della stanza da `roomGlyph`), badge temperatura, nome 19px/600, fatti vivi max 2 ("3 luci accese · Serratura aperta"), strip 28px delle altre attività in corso. Sezione "Automazioni attive" con sparkle animato solo se scattate da <1h. Il tap su una stanza apre l'EntitySheet SOPRA il catalogo (drill-down). Chip Stanze: stesso linguaggio — glifo→icona attività con pop spring (`ACTIVITY_META`).

### Fix di sistema
- I preset `widget-anim-*` non vanno MAI sulla shell della card (la ruotavano/lampeggiavano): vivono nel motion-layer e nelle parti delle icone.
- `.widget-card-motion-layer` dichiara `position:absolute` DOPO i preset: quelli con `position:relative` (energyFlow/ripple/shimmer) lo collassavano a misura zero.

---

## Card entità — anatomia definitiva (2026-06-13)

Il sistema card è stato riscritto contro il look "AI slop" (gradienti generici,
glitch di layout, ring decorativi). Canone attuale:

```
┌──────────────────────────────┐
│ [icona 34-44px]   [controllo]│  ← toggle iOS / ± / ↑■↓ / play / hold-lock
│        …spazio flessibile…   │
│ (valore grande, solo misure) │  ← 22/28/36px tabular, solo sensori/clima/meteo
│ Nome dispositivo             │  ← 13/15/17px·600, 2 righe (1 se slider/valore)
│ Stato · dettaglio            │  ← 13px·400 inchiostro muto; accent solo se significativo
│ [slider inline se attiva]    │  ← track 5px + knob bianco 26px, custom
└──────────────────────────────┘
```

Regole dure:
- **Vetro neutro identico per ogni famiglia**: `rgba(255,255,255,0.44)` + blur;
  attiva = layer `.widget-card-fill` (bianco 0.78) che fa SOLO fade di opacity.
- Il **colore vive nell'icona** (cerchio piatto: accent 15% + glifo accent da
  attiva, nero 5% + glifo muto da spenta) e nella riga di stato quando
  significativo (riscalda/allarme/sbloccata). Mai come lavaggio di fondo.
- **Niente**: ring/dial, gradienti per famiglia e gloss animato; sono ammesse solo ombre statiche
  condivise nei token Liquid Glass (aggiornamento 2026-10-03), badge ridondanti, footer di bottoni 48px,
  viola (l'accento è uno: `#0066cc`; l'ambra è delle lampadine).
- **Serrature**: anche sulla card lo sblocco è hold 900ms (disco che si riempie,
  transform-only); il blocco è un tap.
- Le uniche animazioni di card: shimmer (loading) e errorShake (rollback).
  Il movimento è delle icone animate (`.widget-card-icon-active`).


## Liquid Glass a più livelli — riferimento corrente, 2026-10-03

L’utente ha richiesto profondità e tridimensionalità. Questa decisione aggiorna le precedenti regole di assenza totale di ombre: si usano ombre condivise, leggere e statiche, mai un tema diverso per ogni famiglia. Il fondale resta semantico e stabile; il tramonto riguarda soltanto il fondale, senza velo sopra testo, foto o video.

| Piano | Superficie e regola |
| --- | --- |
| Fondale | `--canvas-page`; nessun mesh animato o filtro notturno globale |
| Card | `--widget-base`, `--widget-fill`, `--glass-edge`, `--glass-depth-shadow`; raggio `--radius-card` 22px |
| Controllo | `--widget-control`, `--glass-control-shadow`; area effettiva almeno 44×44px |
| Sheet | `--surface-elevated`, `--glass-sheet-shadow`; backdrop con `--glass-backdrop-blur` |
| Alert | Priorità già assegnate agli eventi critici; CTA audio in uno spazio riservato, senza coprire header/orologio |

Blur normale 12px, backdrop 8px; entrambi 0 in `perf-lite` o riduzione trasparenza. Nessuna animazione del blur. La classe `html.dark` è l’unica autorità cromatica: anche Tailwind la usa. Testo utile delle card almeno 13px, numeri italiani con separatori; dati mancanti e zero reale restano distinti.

Footprint schema 3: XS 90px, S/M/XL 142px, L 298px a gap 14px. M e XL dispongono identità e controllo affiancati. I pannelli di dettaglio ospitano le funzioni che non entrano nella card; le piccole card informative possono scorrere senza cambiare footprint. Gli elenchi estesi dei gruppi sono riservati a L. Le luci espongono un accesso al dettaglio indipendente dal toggle; XS apre direttamente il dettaglio.

Il documento operativo completo e lo stato delle correzioni sono in `docs/AUDIT_GRAFICO_KIOSK_TABLET_2026-10-02.md`. Non aggiungere grafici o telemetria inventati per riempire gli spazi; il modello dati HA resta invariato.

### Adattamento DomusUI 1.4 — 4 ottobre 2026

La home resta Liquid Glass a strati con token semantici Light/Dark e griglia schema 3. L'editor aggiunge guida contestuale, controlli Annulla/Ripeti da almeno 44px e banner di recupero bozza; la toolbar va a capo nei tablet stretti. Solo Salva pubblica il layout. Bozze obsolete mostrano un avviso e conservano la versione iniziale.

Il foglio inventario presenta ricerca, selettore Tutti/Disponibili/Non disponibili, conteggio risultati e stato vuoto esplicito. I filtri si azzerano al cambio stanza; la prima pagina contiene al massimo 24 card. Tutti i controlli adottano inchiostri, riempimenti e superfici semantiche. Le nuove funzioni fan/humidifier riusano la plancia esistente e l'ottimismo con rollback.

I pannelli contestuali si caricano quando aperti; durante il caricamento il titolo e il pulsante Chiudi restano disponibili. Un errore di caricamento/rendering offre Riprova nel solo pannello. Non aggiungere un loader fullscreen o un nuovo percorso dati HA.

### Card: gerarchia e interazioni DomusUI — 4 ottobre 2026

Superficie = dettagli, controllo esplicito = comando; pulsanti con nome italiano e stato selezionato, mai azioni nascoste dietro hover. Le card misura privilegiano valore/unità, quelle dispositivo nome/stato/controllo. Stato non disponibile resta consultabile; pending ed errore sono visibili. XS/S essenziali, M/XL orizzontali, L con una seconda zona scorrevole per controlli e informazioni reali. Le superfici rispettano i livelli Liquid Glass esistenti e i token Light/Dark, perf-lite e reduced-motion.

Stack = card glass con nome, conteggio, icone e stati dei membri; tap apre il foglio condiviso di card, senza accendere/spegnere un insieme misto. Contenuto piatto, 2..24 dispositivi, nessuna camera. Le anteprime 600/1024/1280 nell'editor cambiano solo il canvas, mantenendo tre colonne e bersagli touch reali.

## Interazioni dinamiche card — 2026-10-05

Raccolte con card live sfogliabili: swipe orizzontale o drag desktop solo sulle superfici libere; frecce >=44px, indicatore pagina, pannello inventario esplicito. Non intercettare slider/pulsanti o scroll verticale. Il membro attivo mantiene tutti i controlli del renderer condiviso, senza doppi blur o seconda geometria. Slide e ritorno a riposo animano soltanto transform; reduced-motion/perf-lite disattivano la transizione.

Serratura M/L/XL: scorrimento protetto fino alla fine per sbloccare; tastiera con hold 900ms e cancellazione su blur/cancel. XS/S restano hold. Controlli aggiunti per luce, media, tapparelle e robot rimangono semantici Light/Dark, touch >=44px e capability-gated.

La home in sola lettura proietta con lo stesso kernel a 1/2 colonne quando lo slot scenderebbe sotto circa 170px. Salva riceve sempre la geometria canonica dell'editor; nessuna variante mobile viene persistita. Le animazioni delle pagine possono attraversare il clip orizzontale per 160ms; la geometria e i bersagli si verificano a riposo oppure in perf-lite.

La proiezione stretta conserva l'ordine di lettura canonico, anche quando le card hanno larghezze e altezze diverse. Una card successiva non risale per riempire un buco sopra una precedente.

### Toggle — 6 ottobre 2026

Unica geometria per card, gruppi e dettagli: pista ovale 56×32px dentro il pulsante 56×44px; cursore 26px con inset 3px e corsa derivata 24px. Margini uguali sopra/sotto e ai due estremi. La pista è lo pseudo-elemento del pulsante; l'area touch non ne modifica la proporzione. Dimensioni e colore funzionale del cursore usano token condivisi; Light/Dark mantengono la stessa forma.

## HomeView, tessera stile Casa e stati (2026-12-07)

Fonti: `docs/HOMEVIEW_ADR_2026-12-07.md`, `docs/COMPONENT_INVENTORY.md`, token in `src/index.css` (blocco «Tessera stile Casa · CONTRATTO DEI TOKEN»). Questa sezione **prevale** sull'anatomia 2026-06-13 dove diverge (niente switch iOS nelle tessere).

### Anatomia
- **Zona icona = comando**: `WidgetCardIconButton`, bersaglio ≥ 44 px, `aria-pressed` per i toggle. **Zona testo = dettaglio**: apre il pannello contestuale. Niente switch iOS nelle tessere (i toggle 56×32 restano nei pannelli e nei fogli).
- **Spenta** = vetro grigio neutro (`--tile-off-bg`). **Accesa** = superficie piena chiara, **anche in dark** (`--tile-on-bg`, strato `.widget-card-fill`: off→on anima solo `opacity`, mai il `backdrop-filter`). Dentro la tessera accesa inchiostro e colori funzionali passano alla tavolozza chiara.
- **Un colore per categoria**, assegnato sulla shell come `--tile-accent` e uguale su ogni superficie (tessera, striscia, TV). Il significato non è mai solo nel colore: stato scritto + glifo.
- **Cancello a impulso** (`interaction: 'momentary-hold'`): pressione prolungata che manda un impulso, mai toggle.

### Token `--tile-*` (da `src/index.css`)
| Token | Light | Dark | Uso |
|---|---|---|---|
| `--tile-off-bg` | `rgba(120,120,128,.16)` | `var(--widget-base)` = `rgba(35,38,45,.86)` | fondo spenta |
| `--tile-off-solid` | `#e1e1e4` | `var(--surface-elevated)` = `#2c2c2e` | fondo spenta in `perf-lite`/senza trasparenza |
| `--tile-on-bg` | `rgba(255,255,255,.97)` | `#f2f2f7` | fondo accesa |
| `--tile-primary` | `#1d1d1f` | `#f5f5f7` | testo principale, spenta |
| `--tile-secondary` | `#535b68` | `#c0c7d2` | testo secondario, spenta |
| `--tile-tertiary` / `--tile-icon-off` | `#5a616c` | `#b3bbc8` | terziario e glifo spenta |
| `--tile-on-primary` | `#1d1d1f` | `#1d1d1f` | testo su accesa |
| `--tile-on-secondary` | `#535b68` | `#4f5560` | secondario su accesa |
| `--tile-on-tertiary` | `#646b76` | `#5a616c` | terziario su accesa |
| `--tile-accent` | colore della categoria (assegnato sulla shell) | idem | icona, anello, riempimento |

`src/styles/hv-tile-modes.css` ridefinisce i gruppi per Trasparente, Tinta e Notte. Le cinque tinte sono blu, grafite, salvia, sabbia e lavanda. Il generatore tvOS legge la stessa palette per Trasparente e Tinta.

### Scala tipografica (specchio in `src/design/typography.ts`, `cardTypeScale`)
Per **taglia** (`data-widget-size`): XS/S valore 17/22, nome 15/20, stato 14/20 · M valore 20/28 · L/XL valore 24/34, nome 17/24, stato 15/22. Per **altezza reale** (container query): tessera ≤ 84 px scende a valore 17/22; una S ≥ 150 px sale a 20/28. Minimo assoluto 12 px sul kiosk (`CARD_LABEL_MIN_PX`). Pesi 300/400/600.

### Stati
- **Comando** (`src/lib/commandState.ts`, `src/store/commands.ts`, hook `useCommandState`): `idle · sent · confirmed · failed`. `confirmed` resta 1,5 s, `failed` 6 s; senza conferma entro 10 s il messaggio è «Nessuna risposta dal dispositivo». Le richieste identiche in volo sono deduplicate; dopo riconnessione o risveglio lo stato si riallinea a HA. L'ottimismo resta (aggiornamento immediato, rollback se HA fallisce).
- **Disponibilità** (`src/lib/cardAvailability.ts`): «Non raggiungibile da 12 min / 3 h / 2 giorni» (il problema è il dispositivo), «Stato sconosciuto» (HA non ha lo stato). Esclusi i domini senza stato: `button`, `input_button`, `scene`. «Aggiornato alle hh:mm» compare solo a connessione caduta.
- **Camere** (`src/lib/cameraFeed.ts`): stati `connecting · live · snapshot · lost · paused`; badge «In diretta» solo dopo un avanzamento verificato del flusso, altrimenti «Istantanea hh:mm»; «Connessione…», «Segnale perso», «In pausa». Un flusso perso non contagia le altre camere. Budget di flussi live in griglia: **tablet 2, TV 3** (+1 a schermo intero), da misurare su hardware. Ring solo-WebRTC: mai live in griglia, sulla TV solo istantanee. Il backend coalizza gli snapshot (cache 10 s, header `X-Snapshot-At`); un MJPEG con frame fermi non è «live».

### «In riproduzione» (`src/lib/nowPlaying.ts`, `artworkLoader.ts`)
Copertina, titolo, episodio o canale/programma, riga «stanza · dispositivo», scelta del player, avanzamento, controlli supportati dal player. La copertina vecchia sparisce subito al cambio di contenuto e le risposte tardive vengono scartate. Immagini a colori pieni ammesse solo per le copertine media.

### Home Apple TV (`apps/tvos/MyHomeTV/Views/HomeView.swift`, dettagli in `docs/tvos/README.md`)
Prima schermata a tre sezioni: **Telecamere** (video vero, muto, entro il budget, con badge di stato; il resto istantanee), **In riproduzione**, **In casa** (avvisi, aperture, luci accese, scena); sotto, dispositivi e stanze. Header «Connesso». Focus con id stabili e ritorno alla tessera di partenza; unica deroga alle ombre: l'elemento **a fuoco** si solleva con ombra (HIG Focus and selection).
