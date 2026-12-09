# S.I.M.I. per Apple TV (tvOS)

App nativa SwiftUI che porta la home del kiosk sul televisore: stessa casa,
stesse card, stessi dati, comandata col Siri Remote. Distribuita senza App
Store e senza Apple Developer Program, con un Apple Account gratuito e
[tvsign](https://github.com/esalwey/tvsign) che la ri-firma ogni settimana dal
Raspberry di Home Assistant, a Mac spento.

> Stato al 2026-12-07: app, add-on, pipeline e pacchetto Home Assistant scritti
> e verificati come descritto in [Verifiche](#verifiche-eseguite-e-non-eseguite).
> **Provati sul simulatore**: build, kernel JavaScriptCore, unit test Swift e
> navigazione HomeView con telecomando in light/dark. **Non ancora provati**:
> TV reale, firma con Apple Account e ciclo di rinnovo di 7 giorni.

## Architettura

```
                       ┌───────────── Raspberry (Home Assistant OS) ─────────────┐
 Mac (solo per i rilasci)  │                                                        │
 build-ipa.sh ─► IPA   │  add-on S.I.M.I. Dashboard :3001 ◄── SSE/REST ── App tvOS  │
 deploy.sh ─► GitHub   │     │  /api/tvos/status ◄─ heartbeat (versione, firma)     │
   release tvos-v*  ───┼──►  add-on tvsign :8765 ── firma (Apple, anisette) ──────► │ Apple TV
                       │     │  /api/health 200|503 ──► /api/tvos/status ──► sensori HA│
                       └────────────────────────────────────────────────────────────┘
```

- **Niente WebKit su tvOS**: l'app non può ospitare la PWA del kiosk. È nativa
  SwiftUI e **riusa la logica del kiosk invece di riscriverla**: il kernel
  TypeScript puro (composizione della home, descrizione delle card, etichette
  in italiano, uso appreso, stanze, campanelli) viene impacchettato da
  `scripts/build-tvos-kernel.mjs` in un IIFE e gira in **JavaScriptCore**
  (`apps/tvos/MyHomeTV/Core/KernelBridge.swift`, contratto JSON,
  `KERNEL_API_VERSION = 2`, facade `composeHomeView`). Una regola del kiosk cambiata in
  `src/lib/homeComposition.ts` arriva alla TV alla build successiva.
- **Token generati**: `scripts/gen-tvos-tokens.mjs` scrive
  `Design/Tokens.generated.swift` da `src/index.css` e `src/styles/hv-tile-modes.css`
  (Light e Dark, cinque tinte, `TileRenderMode`). Un token
  cambiato nel CSS senza rigenerare fa fallire `npm test`
  (`scripts/tvos-build.test.mjs`).
- **Stesse API del kiosk, nessun endpoint nuovo per i dati**: stream SSE
  `/api/ha/stream` con `Last-Event-ID` (poll `/api/ha/states` come ripiego),
  `/api/layout/home`, `/api/ha/registry`, servizi `/api/ha/services/...` con
  `X-MyHome-Client: tablet` (allowlist kiosk) e azioni ottimistiche con
  rollback, HLS camere firmato dal backend, login col codice kiosk se attivo.
- **Flotta kiosk**: l'Apple TV manda l'heartbeat (`platform: tvos`) con versione,
  build, tvOS, modello, scadenza e data della firma lette da
  `embedded.mobileprovision`. Compare in Sistema → Tablet a muro ed esegue i
  comandi `reload`, `say`, `audioTest`.
- **Unico endpoint nuovo**: `GET /api/tvos/status` (sola lettura, nessun
  segreto), che unisce gli heartbeat con `/api/livez` e `/api/health` di tvsign.
  Con il login attivo accetta anche `Authorization: Bearer <codice kiosk>` (solo
  questa GET, stesso limite di tentativi del login) per il sensore REST di HA.

File principali: `apps/tvos/project.yml` (XcodeGen, la fonte del progetto),
`apps/tvos/MyHomeTV/{App,Core,Design,Views}`, `src/platform/tvos/kernel.ts`,
`backend/src/lib/tvos-status.ts`, `ha-addon-tvsign/`, `apps/tvos/scripts/`.

## Compatibilità Kiosk ↔ Apple TV

| Funzione | Kiosk (tablet) | Apple TV | Note |
|---|---|---|---|
| Preferiti stabili per stanza, taglie S/M/L e gruppi | ✅ | ✅ | `groupFavoritesBySection`, posizione bento dal kernel; taglia L occupa due righe. Senza config HomeView: seme dall'ordine esistente |
| Fascia Adesso e categorie | ✅ | ✅ | `buildAdesso` / `buildCategories`; le palesate non spostano i preferiti |
| Quadranti | ❌ rimossi | ❌ rimossi | 2026-12-08, richiesta utente: una sola home; il kernel non emette più `faces` (dati legacy ignorati), la TV non scarica più meteo/agenda/foto |
| Tessere ridisegnate (2026-12-07): In riproduzione con fondo ambientale, Clima con temperatura nella zona icona, videocamere a tutta superficie, emergenze in rosso pieno | ✅ | ⚠️ parziale | Il modello `nowPlaying` aggiunge `format` (campo nuovo, la TV lo ignora finché non lo usa); `artworkPalette.ts` è puro e riusabile dal kernel per il fondo ambientale TV. Le 11 nuove chiavi icona (`Sun`, `Battery*`, `DoorOpen/Closed`, `Columns2`, `Warehouse`, `Fence`, `ScrollText`, `Activity`) hanno il simbolo SF in `CardIcon.swift`. La composizione delle tessere TV non è cambiata |
| Schede Casa / Videocamere / Controlli | ✅ shell | ✅ TabView nativa | Casa iniziale; focus nativo |
| Centro di controllo: luci, scene, suggerimenti, ospiti | ✅ | ✅ | servizi allowlisted, ottimismo e rollback |
| Personalizza (preferiti, aspetto) | ✅ tablet e regia | ❌ sola lettura | editing dal tablet/regia; TV legge `devices[deviceId]` |
| Striscia categorie + «Adesso» a geometria fissa | ✅ 56px, chip a larghezza fissa | ✅ `StatusStrip` alta 120pt | «Adesso» apre il dettaglio, non comanda: la voce a fuoco non sparisce e i preferiti sotto non si spostano |
| Preferito la cui entità non esiste più | ✅ resta al suo posto e nella sua stanza, «non disponibile» | ✅ idem (2026-12-08, RT-3) | La stanza è `HomeFavorite.areaId`, annotata dal kiosk mentre l'entità c'è (`useFavoriteAreaMemory`). Esce solo ciò che l'utente nasconde; in ospiti escono anche persone e camere |
| Avvisi di sicurezza oltre il tetto di «Adesso» | ✅ ultima chip «Altri N avvisi» → Centro di controllo, dove ogni gruppo si apre per intero | ✅ nessun tetto per la sicurezza: ogni avviso è una voce a fuoco che apre il dettaglio | `SAFETY_MORE_KEY` in `adesso.ts` (solo kiosk); il composer non taglia più le P0, quindi il conteggio è completo |
| Salute di HA (backend su, HA giù) | ✅ overlay «HA non raggiungibile» | ✅ evento `error` gestito, ritorno a connesso su snapshot/delta e sul ripiego REST | 2026-12-08, RT-1 |
| Config cambiata dal tablet o dalla regia | ✅ `/api/config/stream` | ✅ ping `{"type":"config"}` nello stream HA, poll 60 s come riserva; ricarichi in fila | Il ping non porta dati (ADR del consiglio AD-4) |
| Copertine | ✅ chiave per contenuto | ✅ richiesta immutabile (URL finale con revisione), revisione nuova = contenuto nuovo, decodifica ImageIO ≤1200 px, cache 3 | 2026-12-08, RT-2 + C-P4 |
| Aspetto widget: automatico / trasparente / cinque tinte | ✅ | ✅ | token CSS generati in Swift, immagini inalterate; Riduci trasparenza rispettato |
| Notte automatica e prossimità/dim | ✅ | ❌ | TV senza sensore di luce; standby e salvaschermo gestiti da tvOS |
| Modalità ospiti | ✅ | ✅ | stessa entità HA, regole pure `guestMode.ts`: nasconde dati personali/camere/agenda/foto/impostazioni; uscita hold 2 s; serrature/cancelli hold + conferma |
| Card per dominio (luce, clima, media, cover, serratura…) | ✅ | ✅ | Select = azione primaria, pressione lunga/menu = dettaglio |
| Serrature, cover, sirene: pressione prolungata | ✅ 900 ms | ✅ 900 ms | `HoldButton` |
| Allarme: inserimento/disinserimento | ✅ | ❌ sola lettura | il codice non si digita sul televisore |
| Chip di stato e suggerimenti azionabili | ✅ | ✅ | |
| Stanze (registry HA) | ✅ | ✅ | |
| Categoria scelta nel wizard decide la card (K08): switch/input_boolean come luce o ventilatore | ✅ | ✅ | stesso kernel (`entityCard.ts`); icone: tutte le chiavi di `CARD_ICON_KEYS` hanno un SF Symbol in `CardIcon.swift` |
| Nomi puliti: stanza tolta dal titolo (K09) | ✅ | ✅ | stesso kernel |
| Cancello/portone a impulso (K08): mai un toggle, «Apri · tieni premuto» | ✅ hold 900 ms | ✅ hold 900 ms | `primary.hold`: il Select singolo NON invia il servizio, apre il dettaglio con `HoldButton` (`actionLabel`) |
| Disponibilità: «Non raggiungibile da 3 h» / «Stato sconosciuto» | ✅ | ✅ | `availabilityText` dal kernel (`cardAvailability.ts`); sulla TV icona + testo + opacità 0,7, mai solo opacità |
| Riassunto parlante della stanza (K14): «2 luci · 21°», «Tutto spento» | ✅ | ✅ | `rooms[].summary` dal kernel (`roomSummary.ts`); opzionale: senza, la TV ricade sul testo locale |
| Home TV a sezioni: Telecamere · In riproduzione · In casa nella prima schermata (2026-12-07) | — | ✅ | sotto, con scorrimento, dispositivi e stanze; margini sicuri 60/80 pt |
| Video camere in home | ✅ tendina | ✅ in home, muto | AVPlayer HLS, budget `cameraBudget('tv')` = 3 in griglia + 1 a schermo intero; fuori vista, home coperta o app in secondo piano → flusso sospeso e istantanea fino al primo fotogramma |
| Badge camera onesto («In diretta» / «Istantanea hh:mm» / «Connessione…» / «Non disponibile») | ✅ | ✅ | stato e transizioni da `cameraFeed.ts` via kernel (`cameraFeedReduce`, `cameraBadge`); «In diretta» solo con tempo AVPlayer che avanza; ritentativi con l'attesa del modulo condiviso (12 s → 60 s) |
| Camere Ring solo-WebRTC (`*_live_view`) | 🟡 istantanee | 🟡 «Istantanea hh:mm» | AVPlayer non fa WebRTC; anteprima `*_snapshot` dalla regola del kiosk (`getCameraPreviewEntityId`, esposta dal kernel) |
| Camera a schermo intero | ✅ | ✅ | Seleziona dalla tile; audio spento, «Attiva l'audio»; Indietro torna alla stessa tile |
| «In riproduzione»: copertina/locandina/fotogramma, titolo, episodio, canale/programma, stanza · dispositivo, avanzamento | ✅ | ✅ | `nowPlaying.ts` via kernel; copertina con le regole di `artworkLoader.ts` (vecchia immagine via subito, risposte tardive scartate) |
| Più player attivi: scelta e controlli supportati | ✅ | ✅ | dettaglio: player attivi, play/pausa, precedente/successivo, ±15/30 s, stop, muto, volume (solo se dichiarati da `supported_features`, servizi `media_player` in allowlist) |
| «In casa»: avvisi/suggerimenti, aperture aperte, luci accese, scena serale | ✅ (chip/Adesso) | ✅ | `homeInfo` del kernel (`buildTvHomeInfo`: insights del composer, `buildCategories`, `buildAdesso` + `usualNow`); scena = Seleziona la attiva, il resto apre il dettaglio con l'azione proposta |
| Focus stabile e ritorno dal dettaglio | — | ✅ | id stabili, `@FocusState` per bersaglio, focus iniziale sulla prima camera (o «In riproduzione»), ripristino all'uscita da dettagli e schermo intero |
| Campanello: avviso a schermo intero | ✅ | ✅ | + annuncio vocale di sistema |
| Talk-back / WebRTC | ❌ (anche sul kiosk) | ❌ | attende il signaling proxy backend |
| Overlay HA giù e riconnessione | ✅ | ✅ | |
| Light / Dark | ✅ automatico | ✅ aspetto di sistema | niente sensore di luce sulla TV |
| Ambient, salvaschermo, presence wake, wake lock | ✅ | ❌ | li governa tvOS (salvaschermo e standby) |
| Meteo, agenda, energia, timer, rifiuti | 🟡 meteo ed energia nella Casa vuota (QuietSection) | 🟡 capsula di stato | i widget informativi dei quadranti (`buildModularWidgets`) sono rimossi con loro |
| Notizie, timeline e AI | ✅ | ❌ | restano kiosk/regia; fuori dallo scope HomeView TV |
| Comandi remoti dalla regia | ✅ (Fully) | `reload`, `say`, `audioTest` | schermo e riavvio sono di tvOS |
| Aggiornamenti | ricarica pagina | tvsign (GitHub release o upload) | |

**Regola**: ogni nuova funzione del kiosk va valutata anche per la TV
(compatibilità, design, riuso del kernel, prestazioni, sicurezza,
distribuzione). Se non viene portata, aggiungila qui con il motivo.

## Design sulla TV

HIG di riferimento (copia locale `~/.claude/skills/apple-hig/`):
`designing-for-tvos.md`, `layout.md` (safe area 60 pt sopra/sotto, 80 pt ai
lati), `typography.md` (stili tvOS: Title1 76, Title2 57, Headline 38, Body 29,
Caption 23), `focus-and-selection.md`, `remotes.md` (Back = livello superiore,
Play/Pausa sui media), `app-icons.md` (icona a strati 400×240 pt).

- Stessi token, stessa gerarchia, stesso accento Action Blue.
- **Unica deroga al canone "nessuna ombra"**: la card **a fuoco** si solleva
  (scala 1,06, bordo accento, ombra) perché su tvOS il fuoco *è* l'elevazione
  (HIG Focus and selection). A riposo nessuna ombra.
- **Tile media (camere, «In riproduzione»)**: il fuoco resta visibile anche sopra
  il video con anello d'accento esterno + cornice chiara + sollevamento (1,05) e
  ombra. Tutto ciò che si legge dal divano è ≥ 29 pt (Body tvOS); le righe «In
  casa» sono alte 66 pt (area minima tvOS, `DIGEST.md`).
- Icone animate → SF Symbols con effetti (rotazione, colore variabile, respiro)
  solo quando il dispositivo è attivo e Riduci movimento è spento.
- Icona e Top Shelf statico generati dal marchio (`apps/tvos/scripts/gen-icons.swift`):
  il logo non si ricolora, sulla Top Shelf ha il nome S.I.M.I. sotto.

## Distribuzione con tvsign

Analisi di tvsign 1.0.2 (ultima release stabile; la 1.1 con webhook JSON e
"Replace IPA" non è pubblicata): uso **solo** ciò che la 1.0.2 fa.

- **Add-on** `ha-addon-tvsign/`: immagine ufficiale fissata per digest, arm64 e
  amd64, rete host (serve a mDNS `_remotepairing._tcp` e all'abbinamento),
  nessun altro privilegio, utente non root senza capability, watchdog su
  `/api/livez`, backup `cold`, password in un file 0600. Dettagli: `ha-addon-tvsign/DOCS.md`.
- **Primo collegamento (fatto dall'utente)**: accesso all'Apple Account con 2FA
  e abbinamento dell'Apple TV col PIN, nell'interfaccia di tvsign. Nessuno
  script li fa al posto tuo.
- **Rinnovo**: tvsign ri-firma 60 h prima della scadenza (opzione
  `renew_before_hours`, 12–150), riprova con attese crescenti, riparte da solo
  dopo riavvii. Se l'app è aperta sulla TV l'installazione attende la sua
  chiusura (fino a 30 min, poi riprova): con lo standby di tvOS attivo succede
  da sé.
- **Dati e preferenze**: stesso bundle id `io.github.davidep01.simi.tv` e
  stesso account a ogni firma → `UserDefaults` (server, nome, id dispositivo,
  uso appreso) sopravvive a rinnovi e aggiornamenti.

### Pipeline dal Mac

```bash
apps/tvos/scripts/build-ipa.sh            # IPA non firmata + controlli
apps/tvos/scripts/deploy.sh               # release GitHub tvos-v<versione>-<build>
apps/tvos/scripts/deploy.sh --via upload  # in alternativa: carica in tvsign
```

`build-ipa.sh`: token allineati, `xcodegen`, `xcodebuild archive` Release per
`generic/platform=tvOS` senza firma, poi verifica bundle id, versione (quella
dell'add-on) e build (data UTC), `MinimumOSVersion` 26.0, solo Apple TV, solo
arm64, kernel incluso, nessuna estensione, profilo o entitlement a pagamento.

`deploy.sh` (via GitHub, consigliato): rifiuta modifiche non committate e
commit non pubblicati, **chiede conferma** prima di creare la release pubblica,
poi (se trova la password di tvsign nel Portachiavi, servizio `simi-tvsign`)
avvia subito il rinnovo in tvsign e ne segue le fasi; altrimenti tvsign la
prende entro 30 minuti. Via upload: tvsign 1.0.2 non sostituisce l'IPA di una
voce esistente, quindi lo script la rimuove e la riaggiunge con lo stesso
dispositivo e account (l'app resta installata). In entrambi i casi aspetta che
l'app sulla TV confermi la nuova build via heartbeat.

## Monitoraggio in Home Assistant

tvsign 1.0.2 notifica solo via ntfy (testo libero) e non ha webhook. Il
pacchetto `docs/tvos/homeassistant/simi_tvos.yaml` legge `GET /api/tvos/status`
e crea sensori (versione, ultima firma, scadenza, ore alla scadenza, ultimo
contatto, tvsign raggiungibile/problemi) e avvisi:

| Avviso | Segnale | Limite |
|---|---|---|
| Rinnovo non riuscito / nuovo accesso Apple | tvsign `/api/health` 503 per 10 min | non distingue i due casi: il dettaglio è nell'interfaccia di tvsign |
| tvsign non risponde | `/api/livez` irraggiungibile 15 min | |
| Scadenza vicina (< 48 h, < 12 h) | heartbeat dell'app | solo con l'app aperta (dato fresco) |
| Apple TV scollegata | heartbeat assente 10 min | solo se "App sempre aperta" è attivo: tvOS sospende le app chiuse |
| Aggiornamento completato | build riportata dall'app cambiata | alla prima apertura dopo l'installazione |

Vista dashboard pronta: `docs/tvos/homeassistant/dashboard.yaml`.

## Limiti noti

- Apple Account gratuito: 7 giorni di firma, 3 app per dispositivo, 10 App ID
  ogni 7 giorni, niente push, iCloud, estensioni (quindi Top Shelf statica).
- Una sola istanza di tvsign per Apple Account; anisette da server di terzi
  (sostituibile con `anisette_url`).
- Interfaccia di tvsign solo in inglese o francese.
- Apple TV e Raspberry nella stessa rete/VLAN (mDNS).
- tvsign 1.1 (webhook JSON, Replace IPA, più TV) andrà adottata quando sarà
  una release stabile: oggi non lo è.

## Verifiche eseguite e non eseguite

HomeView v2 (2026-12-07), verificata su Xcode 27.2 / simulatore tvOS 27.2:

- Build `generic/platform=tvOS Simulator` riuscita.
- 23 test TypeScript del kernel/bundle/token e 15 test Swift riusciti: sezioni e
  taglia L, privacy ospiti, preferenze per dispositivo, gruppi, modular condiviso,
  bridge JSC e fallback Ring nel campanello.
- Smoke test `HomeViewNavigationUITests` riuscito in light e dark: quattro schede
  raggiungibili, nessuna scheda Quadranti, focus sulla barra delle schede.
  Screenshot e risultati sotto `output/tvos-wp13/` (ignorati da Git).
- Corretti nel collaudo: colore secondario ricorsivo sulle card spente; HLS
  presunto sulle camere Ring del campanello; flussi che potevano riattivarsi in
  una scheda nascosta dopo il ritorno dell'app in primo piano.

Per ripetere lo smoke senza alterare preferenze persistenti:
`TEST_RUNNER_SIMI_QA_SERVER=http://127.0.0.1:<porta-backend-di-prova>` e
`TEST_RUNNER_SIMI_APPEARANCE=light|dark`, con
`-only-testing:MyHomeTVUITests/HomeViewNavigationUITests`. Lo smoke non invia comandi HA.

Home a sezioni precedente: Prove col telecomando in `apps/tvos/MyHomeTVUITests` (XCUIRemote):
servono un backend di prova con HA simulato salvato nell'app e, per gli
scenari, `TEST_RUNNER_SIMI_QA_MOCK=<url mock>` (le prove che lo richiedono si
saltano se manca). Il budget video (3 + 1) è un'ipotesi del modulo condiviso,
**da misurare su Apple TV reale**.

Eseguite il 2026-12-05 su Mac (Xcode 27.2, SDK tvOS 27.2):

- `xcodebuild` per il simulatore tvOS: build senza errori.
- `build-ipa.sh`: archivio Release per dispositivo, tutti i controlli superati;
  l'IPA (≈1,9 MB) è letta dal parser di tvsign 1.0.2 come `appletvos`, bundle e
  versione corretti, tvOS minimo 26.0.
- Add-on tvsign costruito ed eseguito in Docker arm64: `livez`/`health` 200,
  login giusto/sbagliato, `/api/state` protetto, persistenza dopo il riavvio,
  processo uid 1000 senza capability.
- `deploy.sh --via upload` contro un tvsign 1.0.2 usa e getta (senza Apple
  Account né TV): login, password errata, nessuna TV, rimozione e riaggiunta
  della voce, attesa delle fasi ed errore di tvsign riportato. Via GitHub: solo
  il blocco su modifiche non committate (nessuna release pubblicata).
- Test JavaScript/TypeScript del kernel, del bundle JavaScriptCore, dei token,
  dello stato tvOS e del Bearer di sola lettura (`npm test`).
- Pacchetto HA: riferimenti alle entità e delimitatori dei template controllati
  con uno script.

**Non eseguite** (servono risorse o azioni che non ci sono state):

- App sulla TV reale, firma con Apple Account, abbinamento, rinnovo dopo 7
  giorni, ripresa dopo riavvio del Raspberry o della TV.
- Installazione dell'add-on dal Supervisor di Home Assistant.
- Pacchetto HA caricato da un Home Assistant reale (controllo configurazione).
- Release GitHub reale e aggiornamento via tvsign.
