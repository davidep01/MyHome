# ADR — S.I.M.I. come «HomeView»: quadranti, app Casa, Centro di controllo

Data: 2026-12-07 · Stato: **proposta** (da approvare) · Base: [PIANO_UX_KIOSK_2026-11-27.md](PIANO_UX_KIOSK_2026-11-27.md) §2, §4, §5, §7 · Inventario: [COMPONENT_INVENTORY.md](COMPONENT_INVENTORY.md) · TV: [tvos/README.md](tvos/README.md)

> **Aggiornamento 2026-12-08 — quadranti rimossi.** L'utente ha chiesto: «togli i quadranti, voglio solo una home ben strutturata; quando clicco su un widget non deve fuggire». Kiosk e Apple TV hanno ora una sola Casa a geometria fissa (header, striscia categorie+«Adesso», regione principale che scorre, stanze); niente carosello, gesti dai bordi né ritorno automatico al quadrante. Restano valide le parti su preferiti stabili per stanza, tessere, Centro di controllo, presenza e ospiti. Dettagli in `CLAUDE.md` §4.7 e `docs/DESIGN_SYSTEM.md` «Struttura Home».

## 0. Decisione e perimetro

**Decisione dell'utente (oggi):** «Voglio la stessa interfaccia di HomeView di Apple a livello di UI e UX». Il piano UX del 27/11 aveva escluso la *copia dell'aspetto* (§2.3). Questa ADR la sostituisce: **adottiamo struttura, navigazione, gesti, densità e modalità di resa di HomeView**, ma restano esclusi asset e marchi Apple (SF Symbols, Snoopy, nomi, icone HomeKit). Al loro posto usiamo l'iconografia animata di `src/components/icons/animated.tsx`.

Questa scelta chiude anche due decisioni ancora aperte nel piano del 27/11:
- **§7.1:** preferiti **stabili**. L'apprendimento non sposta più nulla. Cambia la scelta del 2026-10-08.
- **§7.2:** preferiti in **sezioni per stanza**, come nell'app Casa.

**Vincoli che restano fermi:**
- token semantici light/dark;
- target touch ≥ 44 px;
- animazioni solo con `transform`/`opacity`;
- prestazioni su GPU mid-range;
- azioni ottimistiche con rollback;
- un solo kernel di layout;
- HOME AI CORE non comanda nulla;
- nessun segreto nel frontend;
- pressione prolungata per serrature, cancelli e allarme;
- nessuna foto come sfondo delle card.

**Lavori già in corso** (si integrano, non si riprogettano):
- tessera stile Casa: `WidgetCardIconButton`, `holdController`;
- gruppi token `--tile-primary/-secondary/-accent/-on-bg/-off-bg`;
- scala tipografica per taglia (`getWidgetSizeConfig`, `typography.ts`);
- cancello momentaneo con hold;
- `displayName` (`src/lib/displayName.ts`);
- «Non raggiungibile da…» (`src/lib/cardAvailability.ts`);
- riassunti stanza (`src/lib/roomSummary.ts`);
- poll del layout a 60 s (`useTabletLayout.ts`).

### HIG locali usate (`~/.claude/skills/apple-hig/reference/`)

| Pagina | Regola applicata qui |
|---|---|
| `gestures.md` r. 25–36 | Gesti personalizzati solo se servono e facili da scoprire. Lo swipe è una **scorciatoia** che affianca un controllo visibile. Non va in conflitto con i gesti di sistema. |
| `page-controls.md` r. 15–19 | Indicatore di pagina centrato in basso, al massimo ~10 pagine, solo per una lista piatta e ordinata. |
| `always-on.md` r. 18–26 | A riposo: dati sensibili nascosti, layout costante, aggiornamenti rari, movimento che si ferma con calma. |
| `widgets.md` r. 90–152 | Aspetti chiaro / scuro / trasparente / tinta. Modalità full-color, accented e vibrant. Su HomeView il quadrante Modular in Night Mode è *vibrant* con tinta rossa. |
| `widgets.md` r. 216–232 | Testo ≥ 11 pt. Il significato non si affida mai al solo colore. Immagini a colori pieni solo per i media. |
| `widgets.md` r. 234–255 | Accented: gruppo primario e gruppo accento, ognuno a tinta piena. Vibrant: valori grigi opachi, non opacità del bianco. |
| `widgets.md` r. 294–321 | StandBy: testo più grande, meno colore, sfondo rimosso. Modular: massimo 4 widget, **uno per casa**. La Home Screen invece è per persona. |
| `homekit.md` r. 31, 41–47 | Stanza visibile nel dettaglio. La categoria segue l'accessorio comandato. |
| `sheets.md` r. 33 | Un solo sheet alla volta. |
| `controls.md` r. 35–39 | Il controllo riflette subito lo stato e anima solo il cambio di stato. |
| `live-activities.md` r. 79 | Solo compiti con inizio e fine, al massimo 8 h. |
| `layout.md` r. 55+ | Il layout segue lo spazio disponibile (size class), non il modello del dispositivo. |
| `focus-and-selection.md` r. 19–21; `designing-for-tvos.md`; `top-shelf.md` | Sulla TV: fuoco di sistema, ogni elemento raggiungibile, fuoco mai spostato da solo. |
| `motion.md` r. 15–23; `typography.md`; `reference/DIGEST.md` §2 | 44×44 pt, testo, contrasto, movimento breve. |

---

## 1. Modello di navigazione del kiosk

### 1.1 Le quattro superfici

| Superficie | HomeView | S.I.M.I. | Gesto (scorciatoia) | Alternativa a tocco, sempre visibile |
|---|---|---|---|---|
| **Quadranti** (radice) | Faces sfogliabili | `FaceCarousel`: un quadrante per pagina, scorrimento orizzontale | Swipe orizzontale | **Indicatore di pagina** in basso al centro: ogni pallino ha un'area di tocco da 44 px, al massimo 8 quadranti. Frecce ←/→ da tastiera. |
| **App Casa** | Swipe su → app Casa | L'attuale `LayeredHome` evoluta (§1.3) | Swipe su da una fascia vicina al bordo inferiore | Pulsante **«Casa»** (icona casa + etichetta) accanto ai pallini. Per tornare: pulsante **«Quadranti»** in alto a sinistra nella Casa, più Indietro e Esc. |
| **Centro di controllo** | Swipe giù dall'angolo in alto a destra | `ControlCenter`: sheet a destra | Swipe giù partendo dal quadrante in alto a destra | Pulsante **«Controlli»** (icona cursori) fisso in alto a destra, nei quadranti e nella Casa. |
| **Dettaglio** | Controllo grande | `GlassSheet` con `ContextualPanel` (resta invariato) | — | Tocco sulla zona testo della tessera |
| **Personalizza** | Pressione prolungata sul quadrante | `FaceCustomizer` (§4.3) | Pressione di 600 ms sul quadrante | Voce **«Personalizza quadrante»** nel Centro di controllo. Non disponibile in modalità ospiti. |

**Regole sui gesti:**
- Gli swipe si riconoscono solo se partono da una fascia **rientrata di 16–64 px** dal bordo (più `env(safe-area-inset-*)`). Così non si scontrano con i gesti di sistema Android / Fully Kiosk (`gestures.md` r. 36).
- Implementazione con `drag` di Framer Motion, che è già una dipendenza: track in `translateX` e snap alla pagina.
- Restano montati solo il quadrante corrente e i due vicini.
- Una sola superficie modale per volta (`sheets.md` r. 33): aprire il dettaglio dal Centro di controllo chiude il Centro.

### 1.2 Presenza, risveglio, densità: una macchina a stati

Stato puro in `src/lib/kioskPresence.ts` (reducer testabile). Il binding browser sta in `src/hooks/useKioskPresence.ts`. Il risveglio resta **unico**: `wakeKiosk`/`wakeAllowed` di `src/lib/kioskWakePolicy.ts`, senza cambiamenti.

| Stato | Si entra quando | Cosa si vede | Primo tocco |
|---|---|---|---|
| `near` | tocco; fronte di salita del sensore HA `kiosk.wakeEntityId`; `onMotion` di Fully; prossimità del WebView | Superficie corrente a densità **vicino** | agisce |
| `far` | nessun tocco da `nearSeconds` (default 45 s) e nessun segnale di prossimità | Superficie corrente a densità **lontano** (§5) | **solo sveglia** (passa a `near`) |
| `dim` | nessun tocco da `screensaver.idleSeconds` (180 s) e presenza HA assente | Si torna al **quadrante iniziale** a densità lontano, luminosità `screensaver.brightness` via Fully, aggiornamenti rari, anti burn-in `kiosk-burnin-shift` | **solo sveglia** |
| `off` | schermo spento da Fully o da `manualScreenOffUntil` | — | sveglia (policy esistente) |

- **Ritorno al quadrante:** dalla Casa si torna al quadrante dopo `returnToFaceSeconds` (default 120 s) senza tocchi, come su HomeView. Dettagli e sheet si chiudono.
- **WakeShield:** è un livello trasparente montato in `far`, `dim` e `off` sopra le superfici. Cattura il `pointerdown` in fase capture, chiama `wakeKiosk('touch')`, sopprime il `click` successivo e si toglie. Il tocco che sveglia **non aziona mai** la tessera sotto il dito.
- Le posizioni delle tessere sono identiche fra `far` e `near`, così il secondo tocco arriva dove l'utente si aspetta.
- **Allerte:** `forceWake`, cioè allerta critica o camera a schermo pieno, forza `near` e toglie lo shield. Doorbell, ConnectionOverlay e CriticalEventOverlay restano sopra a tutto, come oggi.

### 1.3 Cosa diventa cosa

| Oggi | Domani | Esito |
|---|---|---|
| `KioskShell` (`AppShell.tsx:221`) | Monta `HomeViewShell` al posto di `TabletDashboard`. Tiene GlassSheet di dettaglio, Doorbell, Connection, AddonUpdate, FullscreenCamera, CriticalEvent e gli hook kiosk. | **riuso**, il diff è piccolo |
| `TabletDashboard.tsx` | Sparisce il ramo `grid`. Il banner «Configurazione locale» passa nella shell. | **rimosso** in WP14 |
| `LayeredHome.tsx` | **App Casa:** barra categorie, fascia Adesso, preferiti per stanza, barra stanze | **evoluto** |
| `StatusHeader.tsx` | Orologio + **barra categorie** (piano §4.1). I suggerimenti (chip `alerts`) vanno in Adesso e nel Centro di controllo. | **evoluto** |
| `NowSection.tsx` (bento pieno, ordine appreso) | **`AdessoBand`:** al massimo 4 elementi (P0, palesate, attività, «di solito a quest'ora»). La griglia dei preferiti è `FavoritesSections`. | **ridotto** |
| `QuietSection` (in `LayeredHome`) | Meteo → quadrante Meteo. Energia → categoria Energia. Scene → Centro di controllo. | **rimosso** |
| `RoomsRow`, `SpacesCatalog`, `RoomDashboard` | Barra stanze, zoom-out, vista stanza (piano §4.4, K15) | **riuso** |
| `EntitySheet` | Elenco di un'allerta o di un gruppo dentro la Casa | **riuso** |
| `ContextualPanel` + dettagli | Il dettaglio di tutte le superfici. Il controllo grande arriva con il piano 2.5 (K12). | **riuso** |
| `AmbientLayer.tsx` | La logica idle/presenza va in `useKioskPresence`. Orologio, foto e Ken Burns vanno in `ClockFace` e `PhotoFace`. L'overlay nero `#070709` a z-80 sparisce: lo stato `dim` **è** il quadrante. | **smontato** |
| `AmbientAIRecap.tsx` | Complicazione facoltativa del quadrante Orologio. Nascosta in modalità ospiti. | **riuso** |
| `DuskLayer.tsx` | Resta solo sotto l'app Casa. Non va sui quadranti né in modalità notte. | **riuso** |
| `useAmbientNightMode.ts` | **Orfano:** nessun import in `src/`. La sua isteresi (lux < 10 / > 25) passa in `src/lib/nightRender.ts` (§9). | **rimosso** |
| `CameraMonitoringRow` + `useCameraRowVisibility` | La tendina videocamere della Casa resta. Il quadrante Videocamere è a parte (§6). | **riuso** |
| `SceneRow`, `QuickStats` («Spegni tutte») | Azioni del Centro di controllo e della categoria Luci | **riuso** |
| Griglia legacy: `KioskWidgetHome`, `HomeGridCanvas`, `MeasuredGridLayout`, `HomeWidgetView` + `home/widgets/*`, `src/lib/homeLayout.ts`, `homeEditSession.ts`, dipendenza `react-grid-layout` | — | **rimossa** in WP14, dopo una settimana sul tablet |

### 1.4 Contenuto del Centro di controllo

| Blocco | Contenuto |
|---|---|
| Notifiche | Raggruppate per sorgente (`useNotifications`). Il pulsante Controlli mostra il numero. |
| Schermo | Luminosità e spegnimento temporaneo (bridge Fully, `MANUAL_BRIGHTNESS_MS` / `MANUAL_SCREEN_OFF_MS`), «Pulisci schermo» (tocchi ignorati per 30 s), aspetto Chiaro / Scuro / Automatico (`store/theme`), **Aspetto widget** (§9) |
| Casa | «Spegni tutte le luci», scene (`SceneRow`), suggerimenti azionabili (`computeInsights`: il tocco è la conferma, come oggi) |
| Modalità | Ospiti (§5.2), Personalizza quadrante |

---

## 2. Modello dati persistito

### 2.1 Dove si salva

**Scelta:** il modello vive in `AppConfig.home`, che **diventa** la configurazione HomeView. Riusa l'unico percorso di scrittura già normato (CLAUDE.md §5: `/api/layout/home` con `layoutVersion`, CAS ripetuto dentro `db.write`) e la cronologia `homeRevisions` con rollback. Il blob resta unico (de-escalation §5).

- `HOME_SCHEMA_VERSION`: 3 → 4.
- I campi legacy `widgets/positions/order/lastValidPositions` si continuano a leggere per i backup v2, si ignorano in scrittura e si eliminano con WP14.

Tipi in `backend/src/db/types.ts`, riesportati da `src/api/backend.ts`:

```ts
export type FavoriteSize = 'S' | 'M' | 'L'              // span bento: 1×1, 2×1, 2×2
export interface HomeFavorite { id: string; size: FavoriteSize }   // entityId | `group:<id>`
export type FaceKind = 'homeModular' | 'modular' | 'clock' | 'photos' | 'weather' | 'calendar' | 'homeCamera'
export type ModularWidget = 'clock' | 'weather' | 'calendar' | 'waste' | 'energy' | 'timer' | 'media' | `sensor:${string}`
export interface FaceConfig {
  id: string; kind: FaceKind
  style?: 'analog' | 'digital'                 // clock
  slots?: string[]                             // homeModular: id preferiti, max 6
  widgets?: ModularWidget[]                    // modular: max 4, UNO per casa
  cameraIds?: string[]                         // homeCamera: max 9
}
export type TileAppearance = 'auto' | 'clear' | 'tinted'
export interface HomeViewDevicePrefs {         // per tablet/TV, chiave = deviceId della flotta
  faceIds?: string[]; startFaceId?: string; appearance?: TileAppearance; tint?: string
}
export interface HomeViewConfig {
  favorites: HomeFavorite[]                    // ordine = ordine dentro la sezione
  sectionOrder?: string[]                      // areaId | '_other'
  faces: FaceConfig[]                          // max 8 (page-controls)
  appearance?: TileAppearance; tint?: string; night?: 'auto' | 'off'
  nearSeconds?: number; returnToFaceSeconds?: number
  devices?: Record<string, HomeViewDevicePrefs> // max 12, id validato con DEVICE_ID_PATTERN
}
// HomeConfig += { homeView?: HomeViewConfig }  (layoutVersion/updatedAt/updatedBy già presenti)
// KioskSettings += { guestModeEntityId?: string }
```

### 2.2 Globale e per dispositivo

| Dato | Ambito | Perché |
|---|---|---|
| Preferiti, ordine delle sezioni, contenuto dei quadranti, quadrante **Modular** | **globale** | Una sola casa e una sola memoria spaziale. HIG `widgets.md` r. 320: un solo Modular per casa. |
| Quadranti attivi, quadrante iniziale, Aspetto widget, tinta | **per dispositivo** (`devices[deviceId]`, da `getKioskDeviceId()`), con il globale come ripiego | Il tablet in cucina può partire dal quadrante Videocamere, la TV da Casa. S.I.M.I. non ha persone: la «Home Screen personale» di HomeView qui diventa «per schermo». |
| `cardUsage` (uso appreso) | per dispositivo, in `localStorage`, **mai sul server** | Resta com'è |

### 2.3 Scrittura e concorrenza

- `PUT /api/layout/home` accetta un patch `{ homeView, layoutVersion }`.
- Validazione in un nuovo `backend/src/lib/home-view.ts`: limiti, id entità, niente duplicati, `slots` che appartengono ai preferiti.
- In caso di conflitto risponde 409 con lo stato corrente. Ogni scrittura registra una revisione con `recordHomeRevision`, quindi il rollback da regia (Sistema) vale anche per HomeView.
- `PUT /api/config` **non** tocca `home.homeView`. È lo stesso schema già usato per `home`.
- **Permessi:** oggi la PUT è `adminOnly`. Per permettere «Personalizza» dal tablet propongo che il ruolo kiosk possa scrivere **solo** `homeView.favorites/sectionOrder/faces` e `devices[<il proprio id>]`, mai `deviceOverrides`, `hiddenEntities` o altro. La scrittura è vietata in modalità ospiti e finisce nell'audit (`audit-log.ts`). → **escalation `security-auditor`** (decisione D2).

### 2.4 Migrazione dalla home appresa (senza perdere nulla)

1. Se `home.homeView` manca, il **primo kiosk** che si avvia calcola un seme con `seedHomeView()` (puro, in `src/lib/homeView/seed.ts`):
   - **preferiti** = le entità attive (`isDashboardCardEntity`) e i gruppi, nell'**ordine appreso attuale** di quel tablet (`rankBentoEntities` + `readUsage()`);
   - **taglia** = `deviceOverrides.cardSize` (XS/S → S, M → M, L/XL → L), altrimenti lo span che l'entità ha oggi nella bento (2 → M), altrimenti S;
   - `hero: 'always'` va in testa;
   - **quadranti** = `homeModular` (i primi 6 preferiti), `clock` (digitale), `photos` se `screensaver.source` ha foto, `homeCamera` se ci sono videocamere (`selectDashboardCameraIds`, limite 4), `weather`.
2. Il seme si scrive con `updatedBy: 'migration'` e CAS. Con un 409 si rilegge e si usa quello del server. In sola lettura resta solo in memoria.
3. Le impostazioni esistenti si conservano: `screensaver.idleSeconds` → soglia `dim`, `slideSeconds` → `PhotoFace`, `brightness` → luminosità `dim`, `wakeEntityId` → presenza, `deviceOverrides.hero: 'never'` → mai in Adesso.
4. In regia, una volta sola: «Home View creata dall'ordine che il tablet aveva imparato: rivedila».

### 2.5 Dove finisce l'apprendimento

L'apprendimento **non sposta mai** le tessere. Alimenta tre cose:
- la fascia **Adesso**: «Di solito a quest'ora: Luci cucina», con un pulsante. Serve estendere `UsageEntry` (`src/lib/cardUsage.ts`) con 24 contatori orari che decadono, più la funzione pura `usualNow()`;
- il **Centro di controllo** → «Suggeriti»;
- la regia: «Promuovi a preferito».

`rankBentoEntities`, `settleBentoOrder` e gli span automatici di `bentoLayout` escono dal percorso dei preferiti e si eliminano in WP14. `composeLiveHome` resta solo per allerte, palesate e P0. **HOME AI CORE non c'entra**: nessun nuovo percorso dal core verso un comando.

---

## 3. Geometria: una sola griglia, la bento

Tutto si dispone su **`.kiosk-bento`** (`src/index.css:1261`: colonne `--bento-cols`, righe `--bento-rows`, `grid-auto-flow: row dense`, span di colonna). Le uniche aggiunte sono lo **span di riga** (`data-row-span="2"`) per la taglia L e una tabella pura `FAVORITE_SPAN` / `faceLayout(sizeClass, kind, n)` in `src/lib/homeView/`. Nessuna quarta geometria. Dopo WP14 la griglia legacy di `home-layout.ts` sparisce e la bento resta l'unica.

> **Incongruenza da correggere:** CLAUDE.md §7 descrive la griglia legacy come «8 colonne, riga 64 px», ma il codice ha `HOME_COLS = 3` e `HOME_ROW_HEIGHT = 38` (`backend/src/lib/home-layout.ts:7-8`). Il paragrafo si riscrive comunque (§8).

**Size class**, decisa dalla superficie e non dal dispositivo (`layout.md`):

| Classe | Viewport di riferimento | Regola |
|---|---|---|
| `wide` | 1280×800 | larghezza ≥ 1100 e orizzontale |
| `short` | 1024×600 | orizzontale con altezza < 700 |
| `tall` | 800×1280 | verticale |

| Elemento | `wide` 1280×800 | `short` 1024×600 | `tall` 800×1280 |
|---|---|---|---|
| Quadrante **Home Modular** (≤ 6 celle: S=1, M=2×1) | 3×2 | 3×2 (righe ≈ 210 px) | 2×3 |
| Quadrante **Modular** (4 widget, **senza sfondo**) | 2×2 | 2×2 | 2×2 (celle alte: testo ridisposto, non stirato) |
| Quadrante **Videocamere** (1/4/6/9) | 1·2×2·3×2·3×3 | 1·2×2·3×2·3×3 | 1·2×2·2×3·3×3 (`object-fit: contain`, bande) |
| Orologio / Meteo / Agenda / Cornice | 1×1 a tutta superficie | idem | idem |
| **Preferiti** nella Casa: colonne | 4 | 4 | 2 |
| **Preferiti**: altezza riga | `clamp(120px,15vh,160px)`, fissa (memoria spaziale) | idem | idem |
| Taglie S / M / L | 1×1 / 2×1 / 2×2 | idem | idem. L su 2 colonne = riga intera. |

Una tessera non supera mai le colonne disponibili: lo span si limita a `min(span, cols)`.

**Spazio fisso dei quadranti:** il resto della superficie è occupato da tre elementi fissi:
- in alto, ora e attività in corso: 48 px;
- in basso, pallini e Casa: 56 px;
- in alto a destra, il pulsante Controlli: 44×44.

**Niente scroll nei quadranti.** La Casa scorre in verticale, mai in orizzontale.

---

## 4. Quadranti

### 4.1 Catalogo

| Quadrante | Contenuto | Interazione in `near` | Note |
|---|---|---|---|
| **Home Modular** (iniziale di default) | Fino a 6 tessere stile Casa scelte fra i preferiti: clima, luci, serratura/cancello (hold), scena, snapshot di una videocamera, orologio | **Comanda.** Zona icona = toggle; tessera M = controllo in linea (luminosità, ±°). Così è meglio di HomeView, che la luminosità non la regola. | Tessere con sfondo, aspetto secondo §9 |
| **Modular** | 4 widget informativi (ora, meteo, agenda, rifiuti, energia, timer, media, un sensore), ingranditi e **senza sfondo** | Il tocco apre la vista collegata nella Casa (deep link, `widgets.md` r. 200) | Uno per casa |
| **Orologio** | Analogico (lancette SVG ruotate con `transform`) o digitale; data, meteo, recap AI facoltativo | — | In `dim` la lancetta dei secondi si ferma con calma (`always-on.md` r. 26) |
| **Cornice** | `AmbientPhoto` di oggi (locale / Google Foto) | — | Mai in modalità ospiti né in notte |
| **Meteo**, **Agenda** | `/api/weather`, `/api/calendar` | — | Agenda: solo se `calendarFeedUrl` esiste; mai per gli ospiti |
| **Videocamere** | §6 | Tocco = live di una camera | — |

**Attività in corso:** robot, lavatrice, ricarica, timer, con durata ≤ 8 h (`live-activities.md` r. 79). Compaiono come una pillola nella fascia alta di ogni quadrante (massimo 2) e in Adesso. Se HA non fornisce una fine, si mostra solo «In corso da…».

### 4.2 Registro e prestazioni

- Il registro `faceRegistry` collega `kind` → componente lazy.
- Un quadrante fuori schermo non si abbona allo store: usa selettori per entità (K16) e niente timer.
- In `dim` ci sono al massimo 1 aggiornamento al minuto, tranne l'ora.

### 4.3 Personalizza

- Sheet a schermo intero (`sheets.md` r. 31) con anteprima del quadrante, stile e contenuti (slot / widget / camere), più aggiungi / riordina / rimuovi quadranti.
- Il riordino usa pulsanti «Sposta prima / dopo» da 44 px. Il trascinamento è un'aggiunta, mai l'unico modo.
- La scelta di colore di HomeView qui non è libera: c'è solo l'**Aspetto widget** e la palette delle tinte (§9, decisione D3).
- **Preferiti** si modificano dalla Casa con «Modifica» (taglia, ordine, sezione) e in regia (Funzioni → Kiosk → Home View).

---

## 5. Densità e modalità ospiti

### 5.1 Lontano e vicino

- Sull'elemento radice della shell c'è `data-density="far|near"`. In `far` i token tipografici della tessera passano alla scala lontano: valore 28–34 px, nome ≥ 17 px. Si nascondono i controlli in linea e le righe secondarie. **Posizioni e taglie restano identiche.**
- La transizione è una dissolvenza di 240 ms in `opacity` sul contenuto della tessera. Il cambio di `font-size` avviene sotto la dissolvenza, non viene animato.
- **Fonti di vicinanza**, tutte attraverso `wakeKiosk`: tocco, sensore HA, `onMotion` di Fully, `ProximitySensor` dove esiste.

### 5.2 Modalità ospiti

- **Fonte di verità:** un'entità HA (`kiosk.guestModeEntityId`, `input_boolean`), quindi automatizzabile e condivisa con la TV. Si attiva anche dalla regia e dal Centro di controllo. L'uscita è la decisione D1.
- **Nasconde:**
  - timeline (`TimelineSheet`);
  - quadranti Agenda, Cornice e Videocamere;
  - recap AI;
  - nomi dei volti conosciuti in `DoorbellAlert`, che mostra solo «Qualcuno alla porta»;
  - persone e presenza;
  - notifiche personali;
  - saluto con `userName`;
  - Personalizza, Memoria e link alla regia.
- **Resta:** tutti i comandi, meteo, timer, media, Modular senza Agenda.
- **Serrature, cancelli e disinserimento dell'allarme:** pressione prolungata **più** una conferma.
- **Implementazione:** `useGuestMode()` e il wrapper `<PersonalOnly>`. Lato server, la scrittura HomeView dal kiosk viene rifiutata.

---

## 6. Videocamere

| Aspetto | Decisione |
|---|---|
| Quadrante **Videocamere** | Griglia 1/4/6/9 di **snapshot** da `GET /api/ha/camera-proxy/:id`. Aggiornamento ogni 15 s, sfalsato, **solo** con quadrante visibile e stato `near`/`far`. In `dim` ogni 60 s. Schermo spento: fermo. |
| Live | Al tocco, **una camera per volta**, nella cella o con `FullscreenCameraOverlay`. Si ferma dopo 60 s senza tocchi o all'uscita dal quadrante. Usa `CameraStream` (HLS / MJPEG). |
| Ring e camere a batteria | Intervallo minimo per camera lato backend: cache nella route `camera-proxy` (`backend/src/routes/ha.ts:476`) di almeno 10 s per entità, condivisa fra tutti i client. Le camere a batteria (attributo / integrazione `ring`) danno snapshot **solo al tocco**. |
| GPU | Nessun live in parallelo. Snapshot `<img>` con `decoding="async"`. Nessun blur sopra le immagini. Nessun testo sopra l'immagine oltre al nome (`homekit.md`, sezione Cameras). |
| Nella Casa | La tendina (`CameraMonitoringRow`) resta l'unico posto del live dentro la Casa. Nel Home Modular uno slot camera è **solo snapshot**. |
| Notte e ospiti | Il quadrante viene sostituito dall'Orologio, perché le immagini non si ricolorano (§9). Il campanello vince sempre. |

**Regola di CLAUDE.md da aggiornare:** vedi §8.

---

## 7. Apple TV

| Tema | Decisione |
|---|---|
| Struttura | `TabView` con la barra in alto e quattro schede: **Casa** (default: sulla TV si arriva col telecomando in mano), **Quadranti**, **Videocamere**, **Controlli** |
| Quadranti | Pagine orizzontali con fuoco. Il fuoco si muove fra le tessere del Home Modular; al bordo passa al quadrante successivo; mai spostato da solo (`focus-and-selection.md` r. 19). Indicatore di pagina in basso. |
| Ambient / prossimità / dim / notte automatica | **Non sulla TV:** li governano il salvaschermo e lo standby di tvOS, e la TV non ha un sensore di luce. Riga «❌ con motivo» nella matrice. |
| Top Shelf | Resta **statica**: l'Apple Account gratuito non permette estensioni (README tvOS, Limiti). Niente quadranti nella Top Shelf. |
| Kernel condiviso (`src/platform/tvos/kernel.ts`) | Nuova `composeHomeView(input)` → `{ sections, adesso, categories, faces: FaceModel[], appearance }`, costruita sui moduli puri `src/lib/homeView/*`. `KERNEL_API_VERSION` 1 → 2; `composeTvHome` resta fino a WP14. |
| Resta in Swift | Disegno, fuoco e paginazione, player HLS, scaricamento degli snapshot, `HoldButton`, ambiente di resa (§9), telecomando (Back = livello superiore) |
| Ospiti | Stessa entità HA. La TV nasconde gli stessi dati. |
| Personalizza | **Non sulla TV** (si modifica da tablet o regia). La TV legge `devices[<id TV>]`. |

---

## 8. Regole da cambiare (testo proposto)

| Dove | Oggi | Testo proposto |
|---|---|---|
| CLAUDE.md §1, «Funzioni distintive» | «home kiosk **dinamica** … ordinate e dimensionate per uso appreso … niente tile da gestire» | «Home kiosk in stile **HomeView**: **quadranti** sfogliabili come schermata principale (Home Modular, Modular, Orologio, Cornice, Meteo, Agenda, Videocamere), **app Casa** con lo swipe su (categorie, fascia Adesso, **preferiti stabili per stanza** in ordine e taglia scelti dall'utente), **Centro di controllo** dall'angolo in alto a destra. L'uso appreso suggerisce (Adesso, Controlli, regia) e non sposta mai nulla. Due densità (lontano / vicino), modalità ospiti. Ogni gesto ha un pulsante visibile equivalente.» |
| CLAUDE.md §7, Griglia (due blocchi) | «Home widget grid (canonica) … 8 colonne, riga 64 px …» | «**Una sola griglia: la bento** (`.kiosk-bento`, colonne per size class, span di colonna e di riga). Taglie dei preferiti S 1×1, M 2×1, L 2×2 (`FAVORITE_SPAN`); geometria dei quadranti in `faceLayout()` (`src/lib/homeView/faces.ts`). La griglia `react-grid-layout` è rimossa. Il CSS premium cambia l'aspetto, mai l'ingombro.» |
| CLAUDE.md §7, Night mode | «scrim `rgba(8,6,20,.46)` `mix-blend-mode: multiply`» (descrive codice che non esiste più e contraddice §0) | «**Notte = rendering mode `night`** via token (`[data-render-mode="night"]` ridefinisce i gruppi `--tile-*`): monocromatica rossa sui quadranti, sotto la soglia di luce (lux < 10 entra, > 25 esce, `src/lib/nightRender.ts`). Mai scrim o filtri globali.» |
| CLAUDE.md §7, Kiosk | «idle dimming dopo 180 s» | «Presenza `near/far/dim/off` (`kioskPresence.ts`). In `far` e `dim` il primo tocco sveglia e basta (WakeShield). Dopo 120 s si torna al quadrante iniziale.» |
| CLAUDE.md §7, DA NON FARE | «❌ Card video fuori dalla tendina videocamere» | «❌ Video live fuori dalla tendina videocamere, dal quadrante Videocamere (una camera per volta, al tocco) e dal campanello. Le tessere mostrano solo snapshot.» |
| CLAUDE.md §7, DA NON FARE | — (nuove) | «❌ Gesti senza pulsante equivalente · ❌ Swipe che partono dal bordo fisico (fascia 16–64 px) · ❌ Significato affidato solo al colore (vale in ogni aspetto widget) · ❌ Immagini a colori pieni nei widget, tranne le copertine media · ❌ Scelte di colore libere: solo la palette tinte di §9» |
| CLAUDE.md §4.1 | `TabletDashboard → LayeredHome` | `KioskShell → HomeViewShell → {FaceCarousel, HomeApp (ex LayeredHome), ControlCenter}` |
| `docs/DESIGN_SYSTEM.md` r. 482, «4 · Ambient» | Overlay `#070709` con orologio 112 px | Sostituire con la tabella degli stati `near/far/dim/off` (§1.2) e dei quadranti (§4.1) |
| `docs/tvos/README.md`, matrice | — | Righe nuove: Quadranti ✅ (scheda), Centro di controllo ✅ (scheda Controlli), Personalizza ❌ (da tablet / regia), Prossimità / dim / notte ❌ (tvOS), Aspetto widget ✅ (tranne notte), Ospiti ✅ |
| Piano UX 27/11, §2.3 | «… una copia dell'interfaccia di HomeView: prendiamo i pattern, non l'aspetto» | Nota: «Superato dall'ADR HomeView del 2026-12-07: si adotta anche l'aspetto, senza asset Apple.» |

---

## 9. Rendering mode delle tessere («Aspetto widget»)

Requisito aggiunto dall'utente. Fonte: HIG `widgets.md` r. 90–152, 226–255, 294–321.

### 9.1 Contratto

L'altro agente sta strutturando i **gruppi token** della tessera, assegnati sulla shell e letti dai figli:

| Gruppo | Uso |
|---|---|
| `--tile-primary` | nome e valore |
| `--tile-secondary` | stato e etichette |
| `--tile-accent` | icona-pulsante, anello, riempimento della categoria |
| `--tile-on-bg` | fondo della tessera accesa |
| `--tile-off-bg` | fondo della tessera spenta |

Le rendering mode **ridefiniscono soltanto questi gruppi**, a scope di attributo. I componenti non conoscono la modalità. Niente `filter`, niente `mix-blend-mode`, niente scrim: rispetta la regola di §0 di CLAUDE.md.

| Modalità | Scope | Primario / secondario | Accento | Fondo on / off | Equivalente HIG |
|---|---|---|---|---|---|
| **Full-color** chiaro e scuro | default, segue `effectiveDark` | ink ladder del tema | colore della categoria | superficie piena chiara / vetro (tessera stile Casa) | `fullColor` |
| **Trasparente** | `[data-tile-appearance="clear"]` | ink del tema, desaturato | = primario | vetro più marcato / vetro (`--glass-*`; in `perf-lite` superficie solida) | `accented` + Liquid Glass |
| **Tinta** | `[data-tile-appearance="tinted"][data-tint="…"]` | ink del tema | tinta scelta, piena | fondo derivato dalla tinta, opaco / vetro | `accented` |
| **Notte** | `[data-render-mode="night"]` sulla superficie Quadranti | rosso opaco a gradini (es. primario `#ff453a`, secondario `#8a2a24`: valori opachi, non opacità) | = primario | **trasparente** (sfondo rimosso), canvas `#000` | `vibrant` con tinta rossa |
| **Modular** (quadrante) | `.hv-face--modular` | come la modalità attiva | come la modalità attiva | **trasparente** (widget senza sfondo, ingranditi) | Modular face |

### 9.2 Regole

- **Significato mai solo nel colore.** Acceso / spento, caldo / freddo e allerta si leggono sempre anche da testo («Accesa», «Riscalda»), forma (anello pieno / vuoto) o icona animata. Test: per ogni famiglia, la `aria-label` e il testo di stato sono diversi fra on e off.
- **Colori funzionali:** si conservano in full-color. In trasparente, tinta e notte vengono sostituiti da forma e testo. Le P0 (`CriticalEventOverlay`) non sono tessere e restano sempre a colori pieni, sopra a tutto.
- **Immagini a colori pieni** solo per copertine media, più piccole della tessera. In notte le copertine e i quadranti con immagini (Cornice, Videocamere) non si mostrano e si passa all'Orologio. Le immagini non si ricolorano mai: CLAUDE.md §0, foto e video inalterati.
- **Notte / StandBy:** testo di un gradino più grande (scala lontano forzata), meno colore, nessun movimento d'icona.

### 9.3 Notte automatica

- Il calcolo puro sta in `src/lib/nightRender.ts`: isteresi lux < 10 entra, > 25 esce, ripresa dal `useAmbientNightMode.ts` orfano.
- Il lux viene da `useThemeStore().lastLux`, già alimentato da `useAutoTheme`.
- Senza sensore non c'è notte automatica: niente ripiego sull'orologio, per non arrossare il pannello al tramonto senza motivo. L'impostazione `night: 'off'` la disattiva.
- Si applica **solo ai quadranti** in `far` e `dim`. Toccando si passa a `near` e si esce dalla notte; Casa e dettagli restano in Dark.

### 9.4 Impostazione e test

- **Impostazione:** «Aspetto widget» (Automatico / Trasparente / Tinta + tinta) globale in `homeView.appearance`, con override per dispositivo in `devices[id]`. Si cambia dal Centro di controllo e dalla regia.
- **Test di contrasto:** un nuovo `src/design/tileModes.test.ts` legge `src/index.css` (stesso parser di `scripts/gen-tvos-tokens.mjs`) e verifica, per ogni modalità × light/dark × ogni tinta:
  - primario su on/off-bg ≥ 4.5:1;
  - secondario ≥ 4.5:1 sotto 18 px, ≥ 3:1 sopra;
  - accento (icone) ≥ 3:1;
  - per la notte su `#000`, i rapporti più rigidi (primario ≥ 7:1, secondario ≥ 3:1).

### 9.5 TV

- `widgetRenderingMode` / `widgetAccentable` esistono solo in WidgetKit e l'app non è un widget.
- Equivalente proposto:
  - `scripts/gen-tvos-tokens.mjs` genera in `Tokens.generated.swift` un `enum TileRenderMode { fullColor, clear, tinted(TintID) }` con i cinque gruppi per ogni modalità, light e dark;
  - una `EnvironmentKey` `\.tileRenderMode` letta da `CardView`;
  - il trasparente usa il materiale Liquid Glass di tvOS 26 se disponibile (**da verificare** sull'SDK), altrimenti `Material`.
- Niente notte sulla TV (nessun sensore).
- Il test esistente `scripts/tvos-build.test.mjs` fallisce se i token generati non sono allineati.

---

## 10. Piano di implementazione (work package)

Taglie: S ≤ 1 giorno · M 2–4 giorni · L 1–2 settimane.

**Ogni WP si chiude con i gate DoD:** `npm run lint`, `npm test`, `npm run build:all`, `npm run --prefix backend typecheck`.

**Ogni WP di UI si chiude anche con:**
- screenshot light **e** dark a 1280×800, 800×1280 e 1024×600, prodotti dal QA con lo strumento browser e salvati in `output/` (mai in `docs/`, perché il repo è pubblico);
- misure DOM sugli stessi viewport: **nessun testo < 12 px** (valore principale ≥ 17 px), **nessun elemento oltre `innerWidth`/`innerHeight`** della sua superficie, **ogni target interattivo ≥ 44×44 px**.

**Regola sui file:** «un file = un agente». `src/index.css` si tocca solo in WP1 (che aggiunge gli `@import` dei parziali `src/styles/hv-*.css`, inizialmente vuoti) e in WP7 (blocco `.kiosk-bento`). Ogni altro WP scrive soltanto il proprio parziale.

| WP | Contenuto | File posseduti | Dipende da | Accettazione | Taglia |
|---|---|---|---|---|---|
| **WP0** Contratto doc | Testi del §8 | `CLAUDE.md`, `docs/DESIGN_SYSTEM.md`, `docs/tvos/README.md` (matrice), nota in `docs/PIANO_UX_KIOSK_2026-11-27.md` | approvazione ADR | Nessuna contraddizione residua (grep di «8 colonne», «scrim», «Card video fuori») | S |
| **WP1** Fondamenta | Tipi del §2.1; stub `useGuestMode()` che restituisce `false`; `@import` dei parziali CSS | `backend/src/db/types.ts`, `src/api/backend.ts`, `src/hooks/useGuestMode.ts` (stub), `src/index.css` (solo righe `@import`), `src/styles/hv-*.css` (vuoti) | — | typecheck verde; nessun cambio di comportamento | S |
| **WP2** Backend HomeView | Validazione, schema v4, PUT con CAS, permesso kiosk ristretto, revisioni, backup / restore, `guestModeEntityId` | `backend/src/lib/home-view.ts` (+test), `home-layout.ts`, `routes/layout.ts`, `home-revisions.ts`, `config-validation.ts`, route di backup | WP1 | Test: 409 su versione vecchia; il kiosk non scrive `deviceOverrides` (403); patch vietato in modalità ospiti; restore di un backup v2 senza perdita; header client forgiato senza effetto | M |
| **WP3** Kernel puro | `favorites.ts` (sezioni, `FAVORITE_SPAN`), `faces.ts` (`faceLayout`), `adesso.ts` (≤ 4, priorità), `categories.ts`, `seed.ts`; `kioskPresence.ts`; ore in `cardUsage.ts` + `usualNow`; `homeComposition.ts` (niente ordine se ci sono preferiti) | `src/lib/homeView/*` (+test), `src/lib/kioskPresence.ts` (+test), `src/lib/cardUsage.ts`, `src/lib/homeComposition.ts` | WP1 | Test: con i preferiti l'ordine non cambia per 1000 delta simulati; seme = ordine appreso + taglie da override; macchina `near→far→dim` e primo tocco = solo sveglia; nessuna geometria fuori dalla bento | M |
| **WP11** Rendering mode | Token per modalità (§9), notte automatica, «Aspetto widget», test di contrasto, token Swift per modalità | `src/styles/hv-tile-modes.css`, `src/lib/nightRender.ts` (+test), `src/hooks/useTileAppearance.ts`, `src/design/tileModes.test.ts`, `scripts/gen-tvos-tokens.mjs`, `scripts/tvos-build.test.mjs`; rimozione di `useAmbientNightMode.ts` | WP1 + contratto `--tile-*` dell'altro agente | Contrasto verde per tutte le combinazioni; nessun `filter` / `mix-blend` nel CSS kiosk (test grep); screenshot delle 4 modalità × 3 viewport | M |
| **WP4** Shell e presenza | `HomeViewShell`, `FaceCarousel` (drag + pallini), `WakeShield`, fasce dei gesti, pulsanti Casa / Controlli / Quadranti, ritorno al quadrante; AmbientLayer smontato | `src/components/homeview/{HomeViewShell,FaceCarousel,PageDots,WakeShield,EdgeGestures}.tsx`, `src/store/homeView.ts`, `src/hooks/useKioskPresence.ts`, `src/styles/hv-shell.css`, `AppShell.tsx` (solo `KioskShell`), `TabletDashboard.tsx`, `AmbientLayer.tsx` | WP3 | Ogni swipe ha un pulsante equivalente (test RTL); il primo tocco in `far` / `dim` non chiama `callService` (test); 3 quadranti montati al massimo; swipe dal bordo fisico ignorato | L |
| **WP5** Quadranti informativi | Home Modular, Modular, Orologio, Cornice, Meteo, Agenda, registro, pillola attività | `src/components/homeview/faces/*` (tranne Camera), `AmbientAIRecap.tsx`, `src/lib/screensaverPhoto.ts`, `src/styles/hv-faces.css` | WP4 | Home Modular comanda con ottimismo e rollback (test); Modular senza sfondo, massimo 4; in `dim` ≤ 1 aggiornamento al minuto (test con timer finti) | L |
| **WP6** Videocamere | Quadrante, snapshot sfalsati, live singolo, cache backend | `faces/HomeCameraFace.tsx`, `src/hooks/useCameraSnapshots.ts`, `backend/src/routes/ha.ts` (solo `camera-proxy`) + test | WP4 | Mai 2 live insieme (test); cache ≥ 10 s per entità (test backend); camere a batteria solo al tocco; fermo fuori schermo | M |
| **WP7** App Casa | `LayeredHome` → HomeApp: preferiti per stanza, `AdessoBand`, span di riga nella bento, editor «Modifica» | `LayeredHome.tsx`, `NowSection.tsx` → `AdessoBand.tsx`, `src/components/home/FavoritesSections.tsx`, `useComposedHome.ts`, `src/index.css` (blocco `.kiosk-bento`) | WP2, WP3 | Ordine stabile dopo riavvio e delta; palesate solo in Adesso; L = 2×2, M a 2 colonne = riga intera; nessun ritaglio ai 3 viewport | L |
| **WP8** Categorie e stanza | Barra categorie, viste Luci / Clima / Sicurezza / Energia, intestazione di stanza | `StatusHeader.tsx`, `src/components/home/categories/*`, `RoomDashboard.tsx`, `RoomsRow.tsx`, `SpacesCatalog.tsx` | WP3 | Categorie solo se c'è un dispositivo; «Spegni tutte» conta anche i relè-luce; nessun neutro inline (test lint esistente K10) | L |
| **WP9** Centro di controllo | Sheet, notifiche raggruppate, schermo, scene, suggerimenti, voci Ospiti / Personalizza | `src/components/homeview/ControlCenter.tsx`, `SceneRow.tsx`, `useNotifications.ts`, `src/styles/hv-control.css` | WP4 | Un solo sheet per volta; luminosità e «Pulisci schermo» via bridge Fully (test con bridge finto) | M |
| **WP10** Personalizza e regia | `FaceCustomizer`, editor dei preferiti, card regia, «Promuovi a preferito», banner della migrazione | `src/components/homeview/customize/*`, `src/components/settings/HomeViewSettingsCard.tsx`, `FunctionsPage.tsx` (solo montaggio), `EntitiesPage.tsx` (solo azione) | WP2, WP5, WP7 | Riordino senza trascinamento (pulsanti); 409 gestito con ricarica e messaggio; revisione visibile e ripristinabile in Sistema | L |
| **WP12** Ospiti | `useGuestMode` reale, `<PersonalOnly>`, conferme extra | `src/hooks/useGuestMode.ts`, `src/lib/guestMode.ts`, `src/components/homeview/PersonalOnly.tsx`, `TimelineSheet.tsx`, `DoorbellAlert.tsx` | WP5, WP9, WP2 | Con l'entità `on`: nessun nome di persona o volto, niente agenda / cornice / timeline nel DOM (test); serratura con hold + conferma | M |
| **WP13** Apple TV | Kernel v2 `composeHomeView`; schede Casa / Quadranti / Videocamere / Controlli; `\.tileRenderMode` | `src/platform/tvos/kernel.ts`, `apps/tvos/MyHomeTV/Core/{KernelModels,AppModel}.swift`, `Views/{HomeView,CardView}.swift`, nuove `Views/{FacesView,ControlsView}.swift` | WP3, WP11, WP0 | Test del kernel v2 (`npm test`); `xcodebuild … 'generic/platform=tvOS Simulator' build` verde; ogni elemento raggiungibile col fuoco | L |
| **WP14** Rimozione legacy | Griglia legacy, `react-grid-layout`, `manualChunks`, ordine e span appresi, kernel v1, campi `widgets/positions` (solo lettura dei backup) | `src/components/home/widgets/*`, `src/lib/homeLayout.ts`, `homeEditSession.ts`, `bentoHome.ts` (parti), `package.json`, `vite.config.ts`, `backend/src/lib/home-layout.ts` | tutti, più 1 settimana sul tablet | Nessun chunk `grid-*` nel build (test sull'HTML, K17); restore di un backup v2 ok | M |

**Parallelismo** (con `isolation: "worktree"` quando più agenti scrivono):
1. WP1;
2. poi in parallelo **WP0 ∥ WP2 ∥ WP3 ∥ WP11**;
3. dopo WP3: **WP4 ∥ WP8 ∥ WP13** (WP13 aspetta anche WP11);
4. dopo WP4: **WP5 ∥ WP6 ∥ WP9**; WP7 parte appena ci sono WP2 + WP3, in parallelo a WP4;
5. poi WP10 e WP12;
6. infine WP14.

**Integrazione con il lavoro in corso:** WP5 e WP7 *consumano* tessera stile Casa, scala tipografica, `displayName`, `availabilityLabel` e `roomSummary` senza modificarli. Se quei lavori non sono ancora stati integrati, WP5 e WP7 partono dopo.

---

## 11. Rischi

| Rischio | Impatto | Mitigazione |
|---|---|---|
| Gesti dai bordi in conflitto con Android / Fully | Swipe che aprono la tendina di sistema o il menu di Fully | Fascia rientrata, pulsanti equivalenti, prova sul tablet reale prima di WP5 |
| Doppio tocco percepito come lentezza (`far` → `near`) | Frustrazione | `nearSeconds` configurabile, vicinanza da sensore HA / Fully, posizioni identiche fra le densità |
| Scrittura dal kiosk (D2) | Chiunque davanti al tablet riordina | Endpoint ristretto, audit, revisioni con rollback, vietato agli ospiti, `security-auditor` |
| Migrazione da più tablet insieme | Due semi diversi | CAS: vince il primo, gli altri rileggono |
| Carico snapshot su Ring / cloud | Rate limit, batterie | Cache backend ≥ 10 s, batteria solo al tocco, fermo fuori schermo e a schermo spento |
| Prestazioni del carosello sulla GPU mid-range | Scatti | 3 quadranti montati, solo `transform`, niente blur durante il drag, `perf-lite` senza vetro |
| Burn-in con un quadrante fisso tutto il giorno | Ombre sullo schermo | `kiosk-burnin-shift` attivo in `dim`, notte senza fondi |
| Testi legali / marchi | Somiglianza con HomeView | Nessun asset, nome o icona Apple; nomi italiani propri («Quadranti», «Controlli») |
| Lavori paralleli non ancora integrati (tessera, token `--tile-*`) | Conflitti | WP5, WP7 e WP11 dipendono esplicitamente da quei contratti |

---

## 12. Decisioni dell'utente (prese il 2026-12-07)

> **Esito:** D1 pressione di 2 s · D2 anche dal tablet, con il permesso ristretto del §2.3 · D3 5 tinte neutre. Tutte come raccomandato.

1. **D1 — Uscire dalla modalità ospiti dal tablet.** **Raccomando:** entrata libera dal Centro di controllo; uscita dal tablet con pressione prolungata di 2 s, oppure da regia o HA. È una cortesia di privacy, non una protezione. Alternativa: uscita solo da regia o HA.
2. **D2 — Modifica di quadranti e preferiti dal tablet.** **Raccomando:** sì, con il permesso ristretto del §2.3, revisionabile e vietato agli ospiti. Alternativa: solo dalla regia. Più semplice e senza escalation di sicurezza, ma diverso da HomeView.
3. **D3 — Palette della modalità Tinta.** **Raccomando:** 5 tinte non funzionali (Action Blue predefinita, grafite, salvia, sabbia, lavanda), escludendo rosso, arancio e verde che sono riservati agli stati. Alternativa: solo Action Blue, più rigida con la regola «un solo accento».

---

## 13. Mappa condivisa: ruoli e responsabili dei file (aggiornata 2026-12-07)

Un file = un responsabile alla volta. Chi deve toccare un file altrui lo chiede all'orchestratore.

| Ruolo | Possiede | Contratti che pubblica |
|---|---|---|
| **Design system e card** | `src/components/widgets/**`, `src/components/contextual/**`, `src/index.css`, `src/design/**`, `StatusHeader.tsx`, `RoomDashboard.tsx`; censimento in `docs/COMPONENT_INVENTORY.md` | token `--tile-*` (gruppi primario/secondario/accento, superfici on/off); stati della tessera (spenta, accesa, non raggiungibile, sconosciuto, comando in corso, esito, dato non aggiornato) |
| **Kiosk** | `src/components/homeview/**`, `src/store/homeView.ts`, `src/hooks/useKioskPresence.ts`, `src/styles/hv-*.css`, `AppShell.tsx` (KioskShell), `TabletDashboard.tsx`, `AmbientLayer.tsx`; pipeline comandi: `src/api/ha-websocket.ts` (`callService`), store comandi | `useCommandState(entityId)`: `idle · sent · confirmed · failed`; dedup delle richieste in volo; riallineo dopo riconnessione e risveglio |
| **TV** | `apps/tvos/**`, `src/platform/tvos/**`, `docs/tvos/README.md` | contratto JSON del kernel (`KERNEL_API_VERSION`) |
| **Telecamere e media** | `backend/src/routes/ha.ts` (camera/media proxy), moduli puri `src/lib/media*.ts` / `src/lib/camera*.ts`, `src/components/widgets/CameraStream.tsx`, `MediaArtwork.tsx`, `MediaCardContent.tsx` | modello «In riproduzione» (player, titolo, sottotitolo, episodio/canale, artwork con chiave di contenuto, avanzamento, controlli supportati); stato flusso camera (`live · snapshot(ora) · connecting · lost`) |
| **Kernel HomeView** (chiuso) | `src/lib/homeView/**`, `src/lib/kioskPresence.ts`, `src/lib/cardUsage.ts`, `src/lib/homeComposition.ts` | §2–§4 |
| **Backend HomeView** (chiuso, in audit) | `backend/src/lib/home-view.ts`, `routes/layout.ts` | `PUT /api/layout/home` + header `X-MyHome-Device` |
| **Revisore indipendente** | sola lettura; banco di prova in scratchpad (mock HA + Playwright, simulatore tvOS) | report dei difetti riproducibili |
