# CLAUDE.md — MyHome / S.I.M.I.

> Documento sorgente unico (grafico + tecnico) per lo sviluppo di MyHome. Il nome prodotto mostrato all'utente è **S.I.M.I. — Sistema Integrato di Monitoraggio Intelligente**; “MyHome” resta il nome tecnico di repository, package e chiavi di compatibilità.
> Versione doc: 2.3 · Allineato a app `2.2.x` · Aggiornato: 2026-12-07 · Lingua: italiano (identificatori in inglese).
>
> Questo file ha **precedenza** sulle assunzioni generiche. `docs/DESIGN_SYSTEM.md` resta il riferimento grafico esteso; questo file lo riassume e ne risolve le incongruenze. Quando i due divergono, **vince questo file** e va aggiornato `docs/DESIGN_SYSTEM.md` di conseguenza.

---

## 0. Istruzioni operative per gli agenti (Claude Code, Codex, …)

- **Refactor evolutivo, non rewrite.** Lo stack è sano (vedi §5). Non riscrivere l'app da zero; consolida i layer divergenti.
- **Prima leggi, poi tocca.** Prima di modificare un'area, leggi i "file chiave" della sezione corrispondente. Non duplicare logica già esistente.
- **Una sola fonte di verità per ogni cosa.** Token in `src/design/tokens.ts` + `src/index.css`. Griglia home nel modello di `backend/src/lib/home-layout.ts`. Tipi condivisi in `backend/src/db/types.ts`.
- **Niente segreti nel bundle frontend.** Chiavi (`GEMINI_API_KEY`, `OPENWEATHER_API_KEY`) **solo** lato backend, senza prefisso `VITE_`.
- **Italiano nell'UI**, sempre. Tono conciso.
- **Ottimismo obbligatorio** per ogni azione verso HA: UI aggiorna subito, rollback se HA fallisce.
- **Target primario = tablet a muro** (Fully Kiosk, Android). Ogni scelta UX si valuta prima lì: touch ≥ 44×44px, niente hover-only, performance su GPU mid-range.
- **Due appearance, un solo sistema.** Ogni modifica UI deve essere progettata e verificata sia in Light sia in Dark Mode. Usare esclusivamente i token semantici di `src/index.css` / `src/design/tokens.ts`: niente nuovi neutri hardcoded (`text-black/*`, `bg-white`, `#1d1d1f`) e mai filtri/scrim globali per simulare la notte. Foto, video e colori funzionali non vanno alterati dal tema.
- **Due client della casa: kiosk e Apple TV.** Ogni nuova funzione del kiosk si valuta anche per l'app tvOS (compatibilità, design, riuso del kernel, prestazioni, sicurezza, distribuzione) e l'esito va nella matrice di [docs/tvos/README.md](docs/tvos/README.md). La logica condivisa sta in moduli TypeScript puri (`src/lib/*`, `src/platform/tvos/kernel.ts`) che la TV esegue in JavaScriptCore: non duplicarla in Swift.
- **Questo file è caricato in ogni sessione e in ogni subagente: tienilo snello.** Il registro dei lavori conclusi ("Risolti (data) — …") va in [docs/STORIA_IMPLEMENTAZIONE.md](docs/STORIA_IMPLEMENTAZIONE.md), non qui. Qui solo regole, architettura vigente, residui aperti.
- **Verifica prima di dire "fatto".** `npm run lint`, `npm test`, `npm run build:all` e `npm run --prefix backend typecheck` devono passare. Non dichiarare completato senza output di verifica.

---

## 1. Cos'è S.I.M.I.

Dashboard domotica personale per **Home Assistant**, estetica **Apple "Liquid Glass"** con due appearance native: Light su parchment `#f5f5f7`, Dark su base nera con superfici elevate `#1c1c1e`, zero ombre decorative e un solo accento blu. Non sono due prodotti: condividono gerarchia, layout e semantica.

| Contesto | Dispositivo | Shell | Scopo |
|---|---|---|---|
| **Kiosk** | Tablet Android a muro (Fully Kiosk) | `KioskShell` → `HomeViewShell` (§4.7) | Una sola Casa a geometria fissa, Centro di controllo; sempre acceso, touch |
| **Desktop / Regia** | Browser desktop | `DesktopShell` | Regia in 5 viste: Stato, Entità, Funzioni, Memoria, Sistema |
| **Apple TV** | Apple TV 4K, tvOS ≥ 26 | app nativa SwiftUI `apps/tvos` | La home del kiosk sul televisore, Siri Remote; distribuita con tvsign (§4.6) |

La home si **auto-configura** dallo stream live di HA (entità raggruppate per dominio/area). Zero setup manuale per l'utente finale.

**Funzioni distintive:** una sola Casa a geometria fissa (niente quadranti dal 2026-12-08, vedi §4.7) e Centro di controllo. La Casa raggruppa i preferiti per stanza in ordine e taglia scelti dall'utente, mostra le categorie disponibili e raccoglie in Adesso le allerte, le attività, le card che si palesano e i suggerimenti d'uso. Il primo tablet salva via CAS il seme derivato dall'ordine appreso. Presenza `near/far/dim/off`, modalità ospiti condivisa tramite HA, aspetti delle tessere, timeline e campanello a schermo intero.

---

## 2. Stack tecnologico

**Frontend** — React 19 · Vite 8 · TypeScript 6 · Tailwind 4 (`@tailwindcss/vite`, niente `tailwind.config`, token in `@theme`) · Zustand 5 (stato) · TanStack Query 5 (fetch/cache) · Framer Motion 12 · `hls.js/light` (camere) · `lucide-react` (icone). `home-assistant-js-websocket` fornisce soltanto i tipi HA usati nel frontend: la connessione autenticata è esclusivamente backend.

**Backend** — Hono 4 su `@hono/node-server` · TypeScript 5 · `tsup` (build) / `tsx` (dev) · persistenza file atomica · `rss-parser` (news). Serve **sia** l'API JSON **sia** la SPA buildata.

**Deploy** — esclusivamente in LAN: add-on Home Assistant (immagine Docker `ghcr.io/davidep01/myhome`, persistenza su `/data`) oppure container Docker standalone. API e SPA condividono sempre la stessa origine.

---

## 3. Comandi

```bash
# Sviluppo (frontend + backend insieme)
npm run dev:all          # concurrently: backend :3001 + vite :5173
npm run dev              # solo frontend
npm --prefix backend run dev   # solo backend

# Build
npm run build            # tsc -b + vite build  → dist/
npm run build:backend    # tsup                 → backend/dist/
npm run build:all        # entrambi (usare questo prima di considerare "fatto")

# Qualità
npm run lint             # eslint
npm test                 # vitest
npm --prefix backend run typecheck
```

**Proxy dev** (`vite.config.ts`): soltanto `/api` → backend `:3001`. `VITE_BACKEND_URL` può cambiare questo target in sviluppo, ma non è una credenziale e non viene usato nel container.
**Variabili backend** principali: `HA_URL`/`HA_TOKEN`, `MYHOME_ADMIN_TOKEN`, `MYHOME_KIOSK_TOKEN`, `MYHOME_AUTH_MODE`, `OPENWEATHER_API_KEY`, `GEMINI_API_KEY`, `MYHOME_DB_PATH`, `MYHOME_READ_ONLY`, `MYHOME_HA_POLL_MS` (poll fallback, default 1500), `MYHOME_HA_STREAM=poll` (forza il fallback). Nessun segreto può usare prefisso `VITE_`.

---

## 4. Architettura attuale (mappa)

### 4.1 Shell e routing
`AppShell` (`src/components/layout/AppShell.tsx`) sceglie la shell dal **pathname**:
- `/kiosk`, `/tablet`, `/dashboard` **oppure** non-desktop → `KioskShell` → `HomeViewShell` → {`LayeredHome` (la Casa), `ControlCenter`}.
- Resto su desktop → `DesktopShell` = **la regia, 5 viste**: Stato (`/`), Entità (`/entities`), Funzioni (`/functions`), Memoria (`/memoria`, HOME AI CORE), Sistema (`/system`); alias legacy `/settings`→Sistema. Il controllo della casa da desktop è il kiosk stesso (`/kiosk`, linkato in sidebar).
- La vista attiva (`useUIStore().activeView`) è **sincronizzata bidirezionalmente con l'URL** (`useViewRouting` in `AppShell.tsx` + `VIEW_PATHS`/`viewFromPath` in `src/store/ui.ts`): deep-link, back/forward e refresh funzionano. Nessun router library (scelta deliberata).

> ✅ **Risolto (P6, 2026-06-09):** routing ibrido chiuso con il sync URL↔store di cui sopra. Le viste desktop sono inoltre **lazy** (un chunk per pagina) e `hls.js` è caricato on-demand solo quando parte uno stream.

### 4.2 Connessione a Home Assistant (`src/api/ha-websocket.ts`)
**Un solo percorso dati per tutti i client (M0/DOMINICA, 2026-06-10).** Il backend tiene **l'unica** connessione autenticata a HA e fa fan-out via SSE:
- **Bridge backend** (`backend/src/lib/ha-ws.ts` + `ha-stream.ts`): WebSocket nativo Node (zero dipendenze) con `subscribe_entities` (delta push compressi; codec puro testato in `ha-ws-codec.ts`); heartbeat ping 30s, reconnect con backoff; **downgrade automatico al poll** `/api/states` (`MYHOME_HA_POLL_MS`, default 1500ms) quando il WS è giù; `MYHOME_HA_STREAM=poll` forza il solo poll.
- **Client** (`connectHAStream` — kiosk **e** desktop): SSE `GET /api/ha/stream` con resume `Last-Event-ID` (ring buffer server-side, niente full snapshot su micro-disconnessioni); fallback automatico a `connectHAProxy` (poll REST 4s). `localStorage['myhome.haStream']='off'` forza il poll in diagnostica.
- **Azioni**: `callService` passa **sempre** dal proxy backend (`/api/ha/services/...`, allowlist per il tablet). Il token **non arriva mai** nel browser e non esiste un endpoint che lo esponga. Registry HA proxato: `GET /api/ha/registry` (cache 60s, ora disponibile anche sul kiosk). HLS camere firmato dal backend: `GET /api/ha/camera-hls-url/:id` (WebRTC/talk-back rimossi insieme al WS in browser; torneranno con un signaling proxy backend).

Stato entità in `useEntityStore` (Zustand): i delta sono **coalescenti** (finestra 50ms, un solo set per batch, riferimenti stabili per le entità non toccate → `useHAEntity` non ridisegna ciò che non cambia). Update ottimistici via `setOptimisticState` / `patchEntity`.

### 4.3 Backend (`backend/src/`)
Hono con route montate in `app.ts`: `config`, `layout`, `rooms`, `entities`, `weather`, `news`, `ha`, `ai` + `/api/health` + `/api/home-ai/v1` (HOME AI CORE, §4.5). `index.ts` serve la SPA da `dist/` con cache-control studiata per il kiosk (entry-point `no-store`, asset hashati `immutable`), e fa SPA fallback **escludendo** `/api/*`.

**Persistenza** (`backend/src/db/client.ts`): un unico documento locale `DbStore` (`{ config, rooms, entities }`) scritto atomicamente in `data/db.json` (add-on HA: `/data/db.json`). Con `MYHOME_READ_ONLY=true` nessuna scrittura è consentita.

Ogni `write` fa read-modify-write dell'intero blob. La route `layout` usa **concorrenza ottimistica** (`layoutVersion`). Config live propagata a tutti i client via **SSE** (`/api/config/stream`, `useConfigSync`).

**Credenziali HA** (`backend/src/lib/ha-config.ts`): precedenza `env` > `db` > default; se da env sono **locked** (non sovrascrivibili da UI). Il token è mascherato come `***` in `/api/config` e non esiste alcun endpoint che lo consegni al browser.

**Autenticazione locale** (`backend/src/lib/security.ts`, `routes/auth.ts`): **login OFF di default** (`mode: 'disabled'`) — MyHome è una dashboard di casa in LAN e l'accesso è immediato su ogni dispositivo. In `disabled` il ruolo si deriva dal contesto client (desktop→admin, tablet→kiosk) e la SPA non mostra alcuna schermata di login. L'auth si riaccende **solo** con `MYHOME_AUTH_MODE=required` (l'add-on la abilita quando l'operatore imposta `admin_token`; `run.sh` altrimenti esporta `disabled`): allora il login scambia il codice admin/kiosk con una sessione firmata in cookie `HttpOnly`, `SameSite=Strict`, il ruolo viene ricavato esclusivamente dalla sessione, e `/api/health` + `/api/auth/*` restano pubblici mentre il resto richiede la sessione.

### 4.4 Deployment LAN
- **Add-on HA** — `Dockerfile` (artefatti pre-buildati in CI), `run.sh` legge `/data/options.json` (Supervisor) e avvia il backend come utente non-root. Se `admin_token`/`kiosk_token` sono vuoti genera codici casuali, li stampa una volta nei log e li persiste in `/data` con permessi `0600`.
- **Container LAN standalone** — [docker-compose.yml](docker-compose.yml) usa la stessa immagine, pubblica la porta `3001` e persiste `/data` in un volume nominato. URL canonici: `/` per admin e `/kiosk` per il tablet.
- **Healthcheck** — `GET /api/health` restituisce `200` solo con autenticazione e storage validi; è usato sia dal Docker `HEALTHCHECK` sia dal watchdog del Supervisor.
- **Backup portatile** — export versione 2 con `secretsIncluded:false`; token HA e chiavi d'installazione non sono inclusi e il restore conserva le credenziali locali.
- **Release** — il workflow su `main` esegue lint/test/build/audit, pubblica il manifest multi-arch e allinea automaticamente `ha-addon/config.yaml` alla versione `2.2.<run_number>`. Non fare bump manuali concorrenti.
- **Nessun Service Worker**: Fully Kiosk carica direttamente l'URL LAN. La freschezza è gestita dagli header cache-control del backend, evitando shell obsolete sul tablet.

### 4.5 HOME AI CORE — Memoria (`backend/src/home-ai/`)
Modulo **osserva → impara → propone**, mai esegue. Docs complete in [docs/home-ai/](docs/home-ai/README.md); contratti/schemi in `domain/contracts.ts` → [schemas/home-ai/](schemas/home-ai).
- **Confine inderogabile**: nessun percorso verso comandi fisici, `call_service`, `fire_event`, MQTT, notifiche o LLM. Gateway HA = allowlist di **sola lettura** (`adapters/ha-gateway.ts`); il core si iscrive allo stream del ponte esistente (`adapters/ha-feed.ts`), non apre un secondo canale. Config: `physical_execution`/`external_notifications`/`reasoner.adapter` sono letterali `disabled`; env `HOME_AI_PHYSICAL*|EXECUT*|NOTIFY*|LLM*|MODEL*|REASONER*` rifiuta l'avvio; il router blocca `/execute`, `/call-service`, `/publish-mqtt`, `/ha/*`. Approvazioni = solo `save_preference` | `simulate_once`. **Non allentare mai questi vincoli senza una richiesta esplicita e una nuova ADR.**
- **Archivio separato** `home-ai.sqlite` (`node:sqlite`, Node ≥ 22.13) accanto a `db.json`: un guasto del core lo mette *disattivo/degradato*, mai la dashboard. `HOME_AI_CORE=off` lo spegne.
- **Telemetria dei click**: `callService` registra l'intenzione su un canale separato (`src/lib/manualTelemetry.ts`) e il proxy servizi correla l'esito (`X-MyHome-Operation`); il comando parte identico anche se la telemetria fallisce.
- **Opt-in e consensi**: entità osservate scelte in Memoria → Impostazioni; tre consensi distinti (osservazione, apprendimento, profili personali). Oblio con tombstone (anche dopo restore), backup AES-256-GCM con chiave separata.
- **Default**: `runtime.demo: true` + modalità `shadow` — la demo (dataset sintetico `demo-home-v1`) gira senza token/HA/Internet.
- **Manuale della casa** (`knowledge/`, Memoria → Manuale): base di conoscenza per il futuro LLM locale. Fatti *generati* a ogni lettura dallo stato del core (mai salvati, quindi l'oblio vale anche qui) + *note utente* (`knowledge_notes`, migrazione v2). Contratto `knowledge-fact.v1` con fonte, affidabilità e validità; selezione deterministica entro un budget di caratteri con il limite "non comanda nulla" sempre primo; export `home-ai-knowledge/v1`. **Sono dati, non istruzioni**: niente credenziali (note con token/password rifiutate), nessun accesso a `redact.ts`/env (test dei confini), solo regia.

### 4.6 App Apple TV (`apps/tvos/`, dettagli in [docs/tvos/README.md](docs/tvos/README.md))
- **Nativa SwiftUI** (tvOS non ha WebKit), progetto generato da `apps/tvos/project.yml` (XcodeGen). Bundle id **fisso** `io.github.davidep01.simi.tv`: cambiarlo crea un'altra app e perde le preferenze.
- **Kernel condiviso**: `scripts/build-tvos-kernel.mjs` impacchetta `src/platform/tvos/kernel.ts` (composizione home, card, etichette, stanze, campanelli) per JavaScriptCore; contratto JSON `KERNEL_API_VERSION` 2 (`composeHomeView`). Token Swift generati da `src/index.css` (`scripts/gen-tvos-tokens.mjs`, controllati da `npm test`).
- **Stesse API del kiosk** (`X-MyHome-Client: tablet`, SSE, servizi in allowlist, ottimismo); heartbeat della flotta con versione e date della firma. Unico endpoint nuovo `GET /api/tvos/status` (sola lettura; con login attivo anche `Authorization: Bearer <codice>`, solo lì).
- **Distribuzione**: add-on `ha-addon-tvsign/` (tvsign 1.0.2 fissato per digest) firma con Apple Account gratuito e rinnova da solo; `apps/tvos/scripts/build-ipa.sh` + `deploy.sh` dal Mac (release GitHub `tvos-v*` o upload). Monitoraggio HA: `docs/tvos/homeassistant/`. Verifica: `xcodebuild … -destination 'generic/platform=tvOS Simulator' build`.

### 4.7 Kiosk HomeView (`src/components/homeview/`)
`HomeViewShell` → `LayeredHome` (la Casa), `ControlCenter`. **Niente quadranti (decisione utente 2026-12-08, supera l'ADR su questo punto).** La Casa ha quattro regioni a dimensione fissa: header 64px (ora, capsula di stato, bottone Centro di controllo) · striscia 56px (chip categorie stabili, poi «Adesso» dinamico, bottone «Modifica») · regione principale, l'unica che scorre (preferiti, stanza o categoria) · riga stanze. **Regola: un tocco cambia solo il contenuto della tessera, mai la sua posizione né quella delle vicine; nulla sopra i preferiti cambia altezza per lo stato dei dispositivi.** Il reset (chiude dettaglio, Centro, stanza/categoria, scroll in cima) avviene solo entrando in `dim`. Presenza `near/far/dim/off` in `src/lib/kioskPresence.ts`: fuori da `near` il primo tocco sveglia soltanto (`WakeShield`). Persistenza in `HomeConfig.homeView` via `PUT /api/layout/home` (CAS; il kiosk scrive solo il proprio sottoinsieme, vedi `backend/src/lib/home-view.ts`); ogni preferito ricorda la sua stanza (`areaId`, `useFavoriteAreaMemory`) così un'entità sparita non sposta le vicine. Comandi: `src/store/commands.ts`; disponibilità: `cardAvailability.ts`; ospiti: `useGuestMode` e `guestMode.ts`; camere: `cameraFeed.ts` + cache snapshot backend. Dettagli: [ADR](docs/HOMEVIEW_ADR_2026-12-07.md) §1–§6, [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), [COMPONENT_INVENTORY.md](docs/COMPONENT_INVENTORY.md).

---

## 5. Valutazione architettura + target (LA RISTRUTTURAZIONE)

### Verdetto
**Lo stack non va cambiato.** React + Vite + Tailwind + Zustand + TanStack Query + Hono + HA-WS è la combinazione giusta per questo prodotto. I problemi reali sono **incongruenze strutturali e duplicazioni**, non scelte di framework. → **Refactor evolutivo in fasi**, non rewrite.

> **Storia e diagnosi originale** (problemi P1–P7, §5.bis "cosa ho ritrattato", piano a fasi, registro completo dei "Risolti"): [docs/STORIA_IMPLEMENTAZIONE.md](docs/STORIA_IMPLEMENTAZIONE.md) — solo quando serve il *perché* di una scelta.

### Architettura target
- **Una shell, un router URL-based** (kiosk = stessa app con chrome ridotto + wake lock).
- **Un layer dati HA**: realtime via bridge SSE/WS backend, polling solo fallback; `useEntityStore` unica fonte.
- **Un kernel di composizione**: `src/lib/homeView/*` + composer (anche tvOS/JSCore), griglia bento unica. Scritture HomeView via `PUT /api/layout/home` con `layoutVersion`; `home-layout.ts` conserva il decoder dei dati precedenti.
- **Backend Hono** con persistenza a documento singolo; segreti solo backend.

> **De-escalato (non toccare):** persistenza a blob singolo, RMW dell'intero documento; niente router pesante.

**Da verificare sul tablet reale:** stream `GET /api/ha/stream` sul kiosk (diagnostica in §4.2).

**Residui noti:** test su Fully Kiosk e Apple TV reali, misura del budget video, collaudo di una settimana sul tablet prima del rilascio della rimozione legacy. Talk-back via signaling proxy e AI write-back automazioni restano nella roadmap delle funzioni smart.

---

## 6. Struttura cartelle

```
src/
  api/ hooks/ store/ config/ pages/   # client HTTP/SSE · hook · Zustand (entities, ui, theme) · config · regia + kiosk
  components/
    homeview/   # shell kiosk (§4.7)      home/  # Casa, preferiti, Adesso, categorie e stanze
    widgets/    # CARD ENTITÀ: WidgetCardFactory + WidgetCardBase + utils/mapEntityToWidgetCard
    contextual/ glass/ system/ icons/ layout/ …   # pannelli, primitive vetro, overlay, icone animate, chrome
  design/       # tokens.ts, typography.ts
  lib/          # utils puri (kernel condiviso con tvOS): homeView/*, composer, kioskPresence, cardAvailability, commandState, cameraFeed, nowPlaying
  lab/          # Laboratorio widget `/lab`: tessere reali su entità simulate `*.simi_lab_*`, comandi nel sandbox di callService (mai verso HA)
  index.css     # token CSS + glass + animazioni + dark/kiosk
backend/src/    # app.ts, index.ts, routes/, lib/ (home-view.ts, home-layout.ts compatibilità backup, ha-config.ts, security.ts), db/ (types.ts = TIPI CONDIVISI), home-ai/ (§4.5)
docs/ · schemas/home-ai/ · ha-addon/ · ha-addon-tvsign/ · apps/tvos/ · src/platform/tvos/ (kernel JSC)
```

---

## 7. Design system — grafica (canon condensato)

> Esteso e autorevole: `docs/DESIGN_SYSTEM.md`. Qui l'essenziale + le decisioni di consolidamento.

### Filosofia
Il design deve **sparire**: l'interfaccia serve i dispositivi. Vetro chiaro su parchment piatto, tipografia pulita, interazioni fisiche. Ispirazione: Apple Liquid Glass.

### Brand — il volto di S.I.M.I. (regola permanente)
Il logo è la **scimmietta con le cuffie** (master: [docs/brand/simi-logo-master.webp](docs/brand/simi-logo-master.webp); asset UI `public/brand/simi-logo.webp`, favicon `public/favicon.png`, icone app `public/icons/*`, icone add-on `ha-addon/icon.png`/`logo.png`). Va **sempre** in coppia con il nome **S.I.M.I. scritto sotto**, e si rende **solo** tramite [BrandMark](src/components/ui/BrandMark.tsx) (`BRAND_LOGO_SRC` in `src/lib/brand.ts`): mai il nome da solo dove prima c'era il marchio, mai il logo senza nome. Il logo è un'illustrazione a colori fissi — non si ricolora col tema, non si filtra, non si deforma. **Dove compare (2026-10-09, su richiesta dell'utente):** solo nella sidebar della regia, nel favicon e nelle icone app/add-on. **Sul kiosk non compare** (né intestazione, né ambient, né schermata di aggiornamento): il tablet a muro resta pulito.

### Token (fonte: `src/design/tokens.ts` + `src/index.css`)
- **Canvas:** pagina `#f5f5f7`; card `rgba(255,255,255,0.72)` + `blur(20px) saturate(180%)`; hairline `rgba(0,0,0,0.08)`.
- **Testo (ink ladder):** primario `#1d1d1f` · secondario `rgba(29,29,31,.60)` · terziario `rgba(29,29,31,.42)`.
- **Accento unico interattivo:** Action Blue `#0066cc` (su scuro `#2997ff`). Gradiente AI `#0066cc→#7c3aed` **solo** per il bottone AI.
- **Colori funzionali (solo stato dispositivo):** caldo `#dc2626` · freddo `#0066cc` · ok `#15803d` · alert `#c2410c` · pericolo `#dc2626` · offline `#b45309`.
- **Raggi:** card 18px · inner 11px · sm 8px · pill 999px.
- **Motion:** spring `cubic-bezier(0.32,0.72,0,1)`; durate 140/240/380ms; framer spring stiffness 400 / damping 30.
- **Elevazione:** **nessuna ombra** su card/bottoni. L'elevazione nasce dal vetro su parchment. Glow funzionale solo per clima attivo. Unica deroga: sull'Apple TV l'elemento **a fuoco** si solleva con ombra (HIG Focus and selection).

### Tipografia (fonte: `src/design/typography.ts`)
Font: `-apple-system, "SF Pro Display/Text", Inter, system-ui`. Body **17px** (mai 16), line-height 1.47, tracking negativo. Pesi **300/400/600** — il **500 non esiste**.

### Griglia — una sola, la bento
Il composer (`src/lib/composer.ts`, `homeComposition.ts`) alimenta Adesso; per i **preferiti** ordine e taglia (S 1×1, M 2×1, L 2×2, `FAVORITE_SPAN`) sono dell'utente e fissi; Card entità in bento (`auto-fill`, `row dense`; footprint in `docs/DESIGN_SYSTEM.md`).

La Casa e le stanze condividono la bento. I campi della griglia precedente restano leggibili per migrazione e restore.

### Tessera, stati, camere (valori in `docs/DESIGN_SYSTEM.md`)
- Zona icona = comando (≥44px, `aria-pressed`), zona testo = dettaglio; niente switch iOS nelle tessere.
- Solo token `--tile-*` (gruppi primario/secondario/accento, on/off); accesa = superficie chiara piena anche in dark.
- Ogni comando mostra `idle/sent/confirmed/failed` (`useCommandState`); ottimismo con rollback visibile.
- Disponibilità onesta: «Non raggiungibile da…» / «Stato sconosciuto»; mai stato «ok» da dispositivo irraggiungibile.
- Camere: «In diretta» solo se il flusso avanza, altrimenti «Istantanea hh:mm»; Ring solo-WebRTC mai live in griglia.
- Cancelli a impulso (`momentary-hold`) e serrature: pressione prolungata, mai toggle.

### Pannello contestuale, overlay, modalità
- **Pannello contestuale** aperto **on-demand** (chevron/click su card): controlli specifici per tipo. Su desktop pannello dx (spring `x:16→0`); su mobile/kiosk → `GlassSheet` centrato/bottom.
- **HA-down** (`ConnectionOverlay`): overlay frosted, `WifiOff` pulse, "Riprova adesso", grace **2s**, auto-chiusura su reconnect.
- **Campanello** (`DoorbellAlert`): fullscreen nero, stream WebRTC→MJPEG, auto-dismiss 60s, talk-back se disponibile.
- **Aspetto widget**: Automatico, Trasparente o Tinta con cinque tinte. In `far` e `dim`, la notte automatica usa la lettura in lux e applica il rosso monocromatico via token. Di notte le videocamere restano al loro posto ma sospese (nessun flusso).
- **Kiosk:** presenza `near/far/dim/off` (§4.7; `dim` dopo 180 s di quiete), anti-burn-in (`kiosk-burnin-shift`), niente pinch-zoom, wake lock.
- **Perf mode** (`perf-lite`): su GPU deboli / `prefers-reduced-transparency` disattiva blur e animazioni ambient (sostituite da superficie frosted solida).

### Interazioni
Tap = azione primaria · Press = `scale(0.985–0.95)` · Long-press = sblocco serrature · Click card clima/luce = pannello contestuale. **Tutte** le azioni HA sono **ottimistiche** con rollback.

### Regole "DA NON FARE"
❌ Gradienti decorativi di sfondo (solo parchment `#f5f5f7`) · ❌ Ombre su card/bottoni (solo glow funzionale clima; deroga: l'elemento **a fuoco** sull'Apple TV) · ❌ Secondo colore brand · ❌ Peso 500 · ❌ Toggle per serrature · ❌ Mostrare in modo permanente entità non configurate (la visibilità è **opt-in**: si sceglie nel wizard; unica eccezione, le card che si **palesano**: un dispositivo comandabile o un'apertura che si accende/cambia stato compare nella striscia «Adesso» finché è acceso e per 10 minuti dopo, mai sensori, videocamere, entità escluse in HA o marcate "Mai") · ❌ Video live fuori dalla tendina videocamere, dalla riga videocamere della Casa, dal campanello e (TV) dalla sezione Telecamere della prima schermata, sempre entro il budget camere; nelle tessere solo istantanee · ❌ Gesti senza pulsante equivalente · ❌ Significato affidato solo al colore · ❌ Switch iOS nelle tessere · ❌ Chiavi API nel bundle frontend · ❌ Introdurre una quarta geometria di griglia.

---

## 8. Convenzioni tecniche (codice)

- **TypeScript ovunque.** Tipi di dominio condivisi in `backend/src/db/types.ts` (riusati lato frontend dove serve). Niente `any` non giustificato.
- **Componenti**: funzionali, named export, un componente per file (eccetto piccoli helper colocati). Aderire allo stile dei file vicini (densità commenti, naming, idiomi).
- **Stato**: Zustand per stato globale (`entities`, `ui`, `theme`); TanStack Query per dati remoti backend (config, layout, weather, news). Non duplicare lo stato entità HA fuori da `useEntityStore`.
- **Azioni HA**: passare sempre da `callService` (`src/api/ha-websocket.ts`) — gestisce WS/proxy + fallback REST. Applicare `setOptimisticState` prima della chiamata.
- **Hooks**: un hook per responsabilità (`useDiscoveredEntities`, `useAreas`, `useTabletLayout`, `useConfigSync`…). Niente fetch diretti nei componenti se esiste un hook.
- **Styling**: utility Tailwind + classi semantiche in `index.css` (`.glass`, `.lg-slider`, `.widget-card-shell`…). Colori e raggi **solo** dai token, mai hex hard-coded in JSX (eccetto i pochi già normati nel design system).
- **Animazioni**: solo `transform`/`opacity`. Mai animare un elemento con `backdrop-filter` (re-render del blur per frame). Rispettare `prefers-reduced-motion` e `perf-lite`.
- **Error boundaries**: i widget montano dentro `WidgetErrorBoundary` — un widget rotto non deve far cadere la dashboard.
- **Lazy load** delle viste pesanti (es. `SettingsPage`).
- **Niente nuove dipendenze** senza necessità reale; preferire ciò che è già nel `package.json`.

---

## 9. Flusso dati

```
Home Assistant ──WS autenticato──▶ backend HA bridge ──SSE──▶ useEntityStore ──▶ UI
       ▲                                  ▲                        │
       │  proxy servizi allowlisted       │                        │ update ottimistico
       └──────────── backend API ◀────────┴──── azione utente ◀────┘

Backend (config/layout) ──SSE config──▶ useConfigSync ──▶ refetch (TanStack Query)
```

- **Optimistic update**: `setOptimisticState(entityId, state, attrs)` immediato; se `callService` fallisce, lo stato reale di HA riallinea al prossimo evento (o si forza rollback).
- **Config globale**: ogni modifica admin chiama `emitConfigChange()` → SSE → ogni client refetcha. Niente polling.
- **Layout home**: salvataggi con `layoutVersion` (concorrenza ottimistica); conflitto → 409 con lo stato corrente.

---

## 10. Sicurezza

- **LAN-only, login opt-in**: di default l'accesso è diretto (nessun codice), scelta deliberata per la casa in rete locale. L'auth si abilita solo con `MYHOME_AUTH_MODE=required` + `MYHOME_ADMIN_TOKEN` (add-on: impostando `admin_token`); allora admin e kiosk hanno codici e ruoli distinti e un token mancante/duplicato tiene il servizio `misconfigured`.
- Quando l'auth è attiva: login con rate limit; sessione HMAC firmata in cookie `HttpOnly`, `SameSite=Strict`, `Secure` quando l'origine è HTTPS. Gli header client non conferiscono privilegi.
- Tutte le API, eccetto `/api/health` e `/api/auth/*`, richiedono la sessione. Config, sistema, entità gestite e operazioni distruttive richiedono il ruolo admin.
- Segreti **solo backend**, senza prefisso `VITE_`; il token HA non viene mai consegnato al browser ed è mascherato in `/api/config`.
- I backup portatili hanno `secretsIncluded:false`, redigono il token HA e non ripristinano credenziali legate all'installazione.
- Le chiamate HA usano una allowlist di domini/servizi e validano entity ID e percorsi media. URL HA e feed sono limitati alle destinazioni previste per evitare proxy arbitrari/SSRF.
- API e SPA sono same-origin; non viene abilitato CORS permissivo. CSP, `frame-ancestors 'none'`, `X-Content-Type-Options`, limiti body e risposte API `no-store` sono applicati globalmente.
- Credenziali HA da env sono **locked** e non sovrascrivibili dall'UI (`ha-config.ts`).

---

## 11. Definition of Done (checklist)

- [ ] `npm run build:all` verde (frontend + backend).
- [ ] `npm run lint` senza nuovi errori.
- [ ] Provato su **kiosk** (touch, ≥44px, no hover-only) **e** desktop.
- [ ] Valutato per l'**Apple TV** e annotato nella matrice di `docs/tvos/README.md`; se tocca l'app tvOS, `xcodebuild` verde.
- [ ] Azioni HA ottimistiche con rollback verificato.
- [ ] Nessun hex/raggio hard-coded fuori dai token; nessuna quarta griglia.
- [ ] Nessun segreto nel bundle frontend.
- [ ] Login admin e kiosk verificati; un header client forgiato non amplia i permessi.
- [ ] `GET /api/health` restituisce `200` nel container finale e il volume `/data` sopravvive al restart.
- [ ] Backup esportato con `secretsIncluded:false`; restore conserva token e URL HA locali.
- [ ] Animazioni solo `transform`/`opacity`; rispettano reduced-motion / perf-lite.
- [ ] Se cambia la geometria (bento, preferiti, regioni della Casa): aggiornati `src/lib/homeView/*` **e** `docs/DESIGN_SYSTEM.md` **e** questo file (la compatibilità backup resta in `home-layout.ts`).

---

## 12. Roadmap funzioni smart

Vedi `docs/SMART_FUNCTIONS_ROADMAP.md`: campanello (✅, two-way audio 🔜 via signaling proxy), riconoscimento per nome via Gemini Vision + volti di riferimento (✅ — foto in Funzioni→Campanelli→Volti conosciuti; Frigate/Double-Take scartato deliberatamente), AI write-back automazioni (🔜), dashboard per-area dal registry HA (✅ chip Stanze, DOMINICA M1), presence wake (✅ M7), home auto-composta (✅ M1 — sostituisce i widget riordinabili), timeline di casa (✅ M4), suggerimenti azionabili (✅ M6), energia onesta (✅ M5), Web Push per alert in background (🔜).

**Redesign HomeView (2026-12-07):** [ADR](docs/HOMEVIEW_ADR_2026-12-07.md) e resoconto in `docs/STORIA_IMPLEMENTAZIONE.md`; residui in §5.

**Consiglio di prodotto (2026-12-08):** [docs/board/](docs/board/BOARD_CHARTER.md) — statuto, verbale, matrice delle priorità, roadmap a cicli (1 verità · 2 attenzione · 3 misura), decisioni AD-1…AD-8. Decisioni in attesa dell'utente nel verbale §4.

**Piano UX kiosk (2026-11-27):** [docs/PIANO_UX_KIOSK_2026-11-27.md](docs/PIANO_UX_KIOSK_2026-11-27.md) — registro K01–K20; Fase 1 e parte di 2–3 superate dall'ADR HomeView.

---

*Architettura o design cambiati → aggiorna prima QUESTO file, poi `docs/DESIGN_SYSTEM.md`; il resoconto del lavoro va in `docs/STORIA_IMPLEMENTAZIONE.md`.*
