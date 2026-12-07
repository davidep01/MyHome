# Inventario componenti — card e tile

Data: 2026-12-07 · Base del redesign · Stato: ricognizione sul codice (working tree con il redesign in corso: tessera stile Casa, disponibilità, cancello a impulso).

## Scopo

Elencare ogni card, tile, pannello, overlay e variante (anche da configurazione) di kiosk, regia e Apple TV: cosa mostra, a quale domanda risponde, quali stati gestisce, come si usa, cosa non va e chi la possiede nel redesign. Registro K01–K20: [PIANO_UX_KIOSK_2026-11-27.md](PIANO_UX_KIOSK_2026-11-27.md) §3.

## Legenda

- **Superfici**: K = kiosk, R = regia, TV = Apple TV.
- **Stati** (verificati nel codice): `att` attivo · `off` spento · `load` loading · `una` non raggiungibile · `unk` stato sconosciuto · `err` errore · `trans` in transizione · `vec` dato vecchio. **✗** = mancante. `?` = non verificato. `n/a` = non applicabile per scelta documentata.
- **Resp.**: responsabile proposto nel redesign.
- **Domanda**: la domanda dell'utente a cui la card deve rispondere a colpo d'occhio.
- Le righe di §1.1 e §1.3 sono varianti dello stesso componente (`WidgetCardFactory`): non entrano nel conteggio.

## Cambi del redesign già nel codice (da non riproporre)

| Cambio | Evidenza |
|---|---|
| Tessera stile Casa (K11): l'icona è il toggle, il testo apre il dettaglio, niente switch iOS nelle card | `WidgetCardIconButton` in [WidgetCardBase.tsx:239](../src/components/widgets/WidgetCardBase.tsx); test `WidgetCardIconButton.test.tsx` |
| Disponibilità: «Non raggiungibile da N min/h/giorni» e «Stato sconosciuto» con glifo | [cardAvailability.ts](../src/lib/cardAvailability.ts), [entityCard.ts:136-142](../src/lib/entityCard.ts), Factory:104-106,368-370 |
| Cancello/portone a impulso (K08): `interaction: 'momentary-hold'`, tap non agisce, 900 ms invia | `WidgetCardHoldIconButton`, entityCard.ts:146-154, Factory:110,353 |
| Famiglia da categoria del wizard per `switch`/`input_boolean`/`button` (luce, ventilatore, presa, cancello) | `relayFamily`, entityCard.ts:252-259 |
| Orfani eliminati: ClimateSummaryCard, home/EnergyCard, MediaNowPlayingCard, SectionBand, WidgetCardPreview | `git status`: `D` |
| «Comando in corso» | **In arrivo**: oggi c'è «Invio comando…» (`isPending`, WidgetCardBase.tsx) |
| Lo stato «dato vecchio» per i sensori è **escluso per scelta** (HA aggiorna `last_updated` solo al cambio) | entityCard.ts:136-139 |

## Conteggio

| Area | Componenti | Varianti (non contate) |
|---|---|---|
| 1. Card entità (infrastruttura) | 12 | 17 famiglie + 10 da configurazione |
| 2. Home kiosk | 30 | — |
| 3. Dettagli | 6 | — |
| 4. Sistema e overlay | 12 | — |
| 5. Regia | 30 | — |
| 6. Apple TV | 14 | — |
| **Totale** | **104** | **27** |

---

## 1. Card entità

Dispatch: [WidgetCardFactory.tsx](../src/components/widgets/WidgetCardFactory.tsx) → `describeEntityCard` ([entityCard.ts](../src/lib/entityCard.ts)) → guscio [WidgetCardBase.tsx](../src/components/widgets/WidgetCardBase.tsx) (`WidgetCardShell`: skeleton, errore, tessera muta con etichetta di disponibilità, «Invio comando…»). Una sola azione in volo per card, ottimistica, errore «Comando non eseguito · riprova».

### 1.1 Famiglie (`WidgetFamily`, entityCard.ts:66-114)

Comuni: `una`/`unk` (tessera muta con testo, WidgetCardBase.tsx:628), `trans`, `err`. `vec` n/a.

| Famiglia | Domanda | Dominio/fonte | Controllo | Note / problemi | Resp. |
|---|---|---|---|---|---|
| `light` | Quante accese, come le spengo? | `light` | icona = toggle, slider luminosità (M+) | Colore luce diverso nel dettaglio (K11) | Card Lighting |
| `switch`, `smartPlug`, `automation` | È acceso? Quanto consuma? | `switch`, `input_boolean`, `automation` | icona = toggle | Presa se misura la potenza; `automation` come interruttore | Card Lighting / Card Scenes |
| `climate`, `thermostat` | Quanti gradi? Sta scaldando? | `climate`, `water_heater` | `ClimateCard`: ± setpoint | Nome grezzo se non disponibile (K09) | Card Climate |
| `fan`, `humidifier` | Gira? A che velocità? | `fan`, `humidifier` | icona toggle + slider | Oscillazione solo in `DeviceCardExtras` (L) | Card Climate |
| `cover`, `curtain`, `garage` | Aperta o chiusa? A che punto? | `cover`, `valve` | su/stop/giù | `opening/closing` gestiti (Factory ~352) | Card Shutters |
| `gate` | È chiuso? Apri | `cover` gate, relè/button categoria `lock` | pressione 900 ms (`momentary-hold`) | Mai toggle (K08) | Card Security |
| `lock` | Chiusa a chiave? | `lock` | hold / `SlideToUnlock` (M/XL) | `jammed/locking/unlocking` bloccano il tasto | Card Security |
| `alarm` | Allarme inserito? Suona? | `alarm_control_panel`, `siren` | siren: hold; allarme: apre dettaglio | Nessun comando in card per l'allarme | Card Security |
| `motion`, `presence`, `doorWindow`, `waterLeak`, `smokeGasCo` | C'è qualcosa? Aperto? | `binary_sensor`, `person`, `device_tracker` | solo dettaglio | Classificazione per `device_class` + sottostringhe ID | Card Security |
| `temperature`, `humidity`, `airQuality`, `battery` | Quanti gradi? Che umidità? Quanta batteria? | `sensor` | solo dettaglio | Soglie colore ≥24/≤18 °C | Home Status |
| `energy`, `solar`, `water`, `pool`, `network` | Quanto consuma/produce? | `sensor` (sottostringa ID/classe) | solo dettaglio | Classificazione per nome nell'ID | Card Energy |
| `weather`, `calendar` | Che tempo fa? Cosa c'è oggi? | `weather`, `calendar` | solo dettaglio | `news` e `reminder` non prodotte da `describeEntityCard` (da verificare) | Home Status |
| `camera` | Cosa succede lì adesso? | `camera` | live inline XS–XL | Card video fuori tendina vietate | Card Camera |
| `media`, `speaker`, `tv` | Cosa sta suonando? | `media_player` | play/pausa, copertina | Famiglia per sottostringa (K14) | Card Media |
| `vacuum`, `mower` | Sta pulendo? Dov'è? | `vacuum`, `lawn_mower` | avvia / rientra | Pausa e «Trova» solo in L | Card Vacuum |
| `scene`, `script`, `timer`, `update` | Attiva. Quanto manca? | `scene`, `script`, `button`, `remote`, `timer`, `update` | play / pausa timer | Domini senza stato: usa «ultimo uso» (`STATELESS_DOMAINS`, entityCard.ts:271) | Card Scenes |
| `system`, `generic` | Cosa non va? | tipo `security`, fallback | solo dettaglio | `roomSummary` e `doorbell` non prodotte (da verificare) | Home Status |

### 1.2 Infrastruttura

| Nome | Domanda | Funzione | Superfici | Dati | Stati | Interazione | Problemi noti | Resp. |
|---|---|---|---|---|---|---|---|---|
| [WidgetCardFactory](../src/components/widgets/WidgetCardFactory.tsx) | — | Dispatch entità → card, azioni ottimistiche con rollback | K | tutti i domini | att, off, una, unk, trans, err; vec n/a | tap testo = dettaglio, icona = azione | K05, K16 | Home Status |
| [WidgetCardShell + primitive](../src/components/widgets/WidgetCardBase.tsx) | — | Guscio, icona, identità, slider, hold, tessera muta | K, R | — | load, err, una, unk, trans | overlay su tutta la card | testi 11 px (WidgetCardBase.tsx:108,529) K05 | Home Status |
| [WidgetCardIconButton / HoldIconButton](../src/components/widgets/WidgetCardBase.tsx) | Come lo accendo/apro? | Icona-pulsante 44×44 della tessera; variante hold 900 ms | K | — | att/off, `una` (`aria-disabled`), `disabled` in volo | tap = toggle; hold = impulso | Nuovo (K11): verificare su tablet reale | Home Status |
| [ClimateCard](../src/components/widgets/ClimateCard.tsx) | Quanti gradi? | Card clima, ± setpoint, tint heat/cool | K | `climate` | att, off, una, err, trans | ± , tap = `ClimateDetail` | K09 | Card Climate |
| [CameraStream](../src/components/widgets/CameraStream.tsx) | Cosa succede lì adesso? | Live: connecting → webrtc/hls/mjpeg/snapshot | K, R | `camera`, HLS firmato | load (`connecting`), una→`error`, err, `paused`; frame fermo ✗ | tap = pieno schermo | — | Card Camera |
| [MediaCardContent](../src/components/widgets/MediaCardContent.tsx) + [MediaArtwork](../src/components/widgets/MediaArtwork.tsx) | Cosa suona? | Copertina, titolo, avanzamento | K | `media_player` | att, off, una, err | play/pausa | «Pronto · Nessuna riproduzione · Pronto» (K14) | Card Media |
| [DeviceCardExtras](../src/components/widgets/DeviceCardExtras.tsx) | Posso regolare altro? | Controlli estesi L (modi, colore, traccia, volume, timer) | K | light, fan, media, vacuum, timer | disabled se busy | select, bottoni, colore | «Ultimo aggiornamento» (riga 98) solo senza controlli | Card Lighting / Media |
| [GroupCard](../src/components/widgets/GroupCard.tsx) | Quante accese? Spegni tutte | Gruppo con azione collettiva | K | gruppi (auto «Luci <area>» o configurati) | una parziale («N non disponibili»), tutte una, trans, err, «solo stato», misto | icona-pulsante (niente switch dal redesign) + tap dettaglio | Switch in card (K11), da allineare alla tessera | Card Lighting |
| [WasteCollectionCard](../src/components/widgets/WasteCollectionCard.tsx) | Cosa si ritira oggi? | Prossimi ritiri | K | calendario rifiuti | variante per taglia; una/err ? | tap = elenco | Badge con colori propri e `shadow-[inset…]` (riga 69) | Home Status |
| [SlideToUnlock](../src/components/widgets/SlideToUnlock.tsx) | — | Sblocco serratura a scorrimento | K | `lock` | disabled | drag con soglia | Solo M/XL | Card Security |
| [CardPager](../src/components/widgets/CardPager.tsx) | — | Carosello di card con inventario | K | elenco ID | prima/ultima disabilitate | swipe, frecce | Usato solo da `StackCard` | Home Status |
| [WidgetGrid](../src/components/widgets/WidgetGrid.tsx) | — | Griglia card entità (bento) | K, R | entità | — | — | K04 | Home Status |

### 1.3 Varianti generate da configurazione (non contate)

| Variante | Origine | Differenza visibile | Evidenza | Resp. |
|---|---|---|---|---|
| Luce da `switch` | tipo `light` nel wizard | ambra, «Accesa», conta tra le luci | entityCard.ts:253-256 | Card Lighting |
| Ventilatore da `switch` | tipo `fan` | icona fan, velocità | entityCard.ts:257 | Card Climate |
| Presa | tipo senza categoria + potenza | «Acceso · N W» | entityCard.ts:259 | Card Lighting |
| Cancello a impulso | tipo `lock` su `switch`/`button` | bottone hold, verbo «Apri», mai toggle | entityCard.ts:258,306; Factory:110 | Card Security |
| Gruppo luci automatico | composer, ≥2 luci per area | «Luci <area>», taglia M, `GroupCard` | composer.ts:352; NowSection.tsx:61 | Card Lighting |
| Gruppo configurato | widget `group` (id `group:*`) | `GroupCard` da config | api/backend.ts:215-218 | Home Status |
| Card palesata | composer, `surfaced: on/changed` | in fascia Adesso, «Appena acceso»; 10 min | homeComposition.ts:136-145 | Home Status |
| P0 di sicurezza | allarme in corso, sirena, serratura aperta di notte, sensore di sicurezza | taglia L, sempre davanti, esente da opt-in | composer.ts:126,214-236,360 | Card Security |
| Media collegato | `linkedMediaPlayerEntityId` | la card mostra il media player al posto dell'entità | Factory:69-77 | Card Media |
| Dominio senza stato | `button`, `input_button`, `scene` | «ultimo uso» invece dello stato | entityCard.ts:271 | Card Scenes |

---

## 2. Home kiosk

Percorso attivo: `TabletDashboard` → [LayeredHome](../src/components/home/LayeredHome.tsx). La griglia manuale (`KioskWidgetHome`) è solo fallback legacy.

| Nome | Domanda | Funzione | Superfici | Dati | Stati | Interazione | Problemi noti | Resp. |
|---|---|---|---|---|---|---|---|---|
| [LayeredHome](../src/components/home/LayeredHome.tsx) | Come sta la casa? | Home a strati | K | store intero, layout, config | vuota (`EmptyHomeHint`), quieta; load/err/vec ✗ | tap chip/stanze | K04, K16, K17, K18 | Home Status |
| EmptyHomeHint / QuietSection (inline) | Perché è vuota? | Stato vuoto e «niente in corso» | K | config | vuoto spiegato | — | Passo successivo da verificare sul tablet (K02) | Home Status |
| [StatusHeader](../src/components/home/layers/StatusHeader.tsx) | Che ora è, che tempo fa, è tutto a posto? | Orologio, meteo, allarme, temperature, kW, wallbox, camere, campanella | K | meteo, allarme, clima, potenza, ID wallbox (riga 27) | una (rank allarme), att/risk; load/err ✗ | tap chip | K05 (9 px riga 397), K19, K10 | Home Status |
| Chip: AlarmStatus, StatusTemperature, StatusPower, WallboxStatus | Allarme? Quanti gradi? Quanti kW? | Riassunti nel header | K | idem | att/risk, `connected/charging` | tap → sheet | K05, K19 | Card Security / Card Energy |
| [NowSection](../src/components/home/layers/NowSection.tsx) | Cosa succede ora? | Hero + palesate + apprese | K | composizione | reason solo `title` (riga 45) | tap dettaglio | K03, K06, K13 | Home Status |
| [RoomsRow](../src/components/home/layers/RoomsRow.tsx) | Che c'è in ogni stanza? | Chip stanze con conteggio | K | rooms overview | «attivi» vs «totale» ambiguo | tap stanza | K10 (riga 139), K14 | Home Status |
| [RoomDashboard](../src/components/home/layers/RoomDashboard.tsx) | Cosa c'è in questa stanza? | Vista stanza | K | entità per area | vuota | tap card | K15 | Home Status |
| [SpacesCatalog](../src/components/home/layers/SpacesCatalog.tsx) | Quali stanze ho? | Panoramica stanze | K | registry | — | tap | K10 (riga 154) | Home Status |
| [EntitySheet](../src/components/home/layers/EntitySheet.tsx) | Quali dispositivi? Quali sono giù? | Elenco con ricerca e filtro disponibilità | K | store | una (filtro) | ricerca/select | Nome grezzo (K09) | Home Status |
| [TimelineSheet](../src/components/home/layers/TimelineSheet.tsx) | Cosa è successo? | Timeline (logbook) | K | logbook | load, vuoto; err ✗ | scroll | K14; `text-black/35` senza dark (righe 74-90) | Notifications |
| [EnergyCard](../src/components/home/layers/EnergyCard.tsx) | Quanto consumo ora? | Potenza e storico | K | sensore potenza, storico | assente se manca il sensore (riga 63); load/err ✗ | tap = dettaglio | K19 | Card Energy |
| [EnergyStatusDetails](../src/components/home/layers/EnergyStatusDetails.tsx) | Chi consuma? L'auto carica? | Sheet energia, wallbox, toast rischio | K | ID wallbox/auto (righe 18-23) | att/risk | tap, grafico | K19 | Card Energy |
| [CameraMonitoringRow](../src/components/home/layers/CameraMonitoringRow.tsx) | Cosa succede fuori? | Fila camere in tendina | K | `camera` | via `CameraStream` | tap = pieno schermo | — | Card Camera |
| [DuskLayer](../src/components/home/layers/DuskLayer.tsx) | È sera? | Ambiente al tramonto | K | `sun.sun` | — | nessuna | — | Home Status |
| [AmbientLayer](../src/components/home/layers/AmbientLayer.tsx) | (a riposo) Ora, meteo, notizie | Ambient su idle, presence-wake, night | K | meteo, luce | idle/attivo | tap = sveglia | Perf-lite ? | Home Status |
| [AmbientAIRecap](../src/components/home/layers/AmbientAIRecap.tsx) | Cosa ha imparato la casa? | Riepilogo AI in ambient | K | HOME AI | ? | — | — | Notifications |
| [WeatherWidget](../src/components/weather/WeatherWidget.tsx) | Che tempo fa? | Meteo corrente + previsioni | K | `/api/weather` | load, err (pulsante riprova); vec ✗ | riprova | — | Home Status |
| [SceneRow](../src/components/layout/SceneRow.tsx) | Quali scene posso attivare? | Fila scene | K | `scene` | vuoto («Nessuna scena configurata»), trans (`phase pending/done`), una (`unavailableReason`, non connesso) | tap = attiva | — | Card Scenes |
| [KioskWidgetHome](../src/components/home/widgets/KioskWidgetHome.tsx) | — | Home a griglia legacy | K (flag) | layout persistito | load; err ? | tap, modifica | K17 | Home Status |
| [HomeWidgetView + HomeGridCanvas](../src/components/home/widgets/HomeWidgetView.tsx) | — | Dispatch widget legacy (tipi in `WidgetType`) | K, R | per widget | `WidgetErrorBoundary` | tap | Legacy | Home Status |
| [ClockWidget](../src/components/home/widgets/ClockWidget.tsx) | Che ore sono? | Orologio + saluto | K (legacy) | `useClock`, nome utente da config | load/una n/a | tap = attività di casa | — | Home Status |
| [CalendarWidget](../src/components/home/widgets/CalendarWidget.tsx) | Cosa c'è in agenda? | Prossimo evento, agenda | K (legacy) | calendario collegato | err (pulsante riprova), vuoto, «Collega un calendario da Funzioni» | tap = agenda | — | Home Status |
| [SecurityWidget](../src/components/home/widgets/SecurityWidget.tsx) | Chi ha suonato? | Ultimi eventi campanello | K (legacy) | store campanelli | vuoto («Nessun evento recente») | tap | — | Card Security |
| [StatusWidget](../src/components/home/widgets/StatusWidget.tsx) | È tutto ok? | Stato casa sintetico | K (legacy) | `useHomeStatus` | stati di `useHomeStatus`, ? | — | — | Home Status |
| [SystemStatusWidget](../src/components/home/widgets/SystemStatusWidget.tsx) | Il sistema è connesso? | Stato connessione, n. entità, suoni | K (legacy) | `connectionStatus` | connesso/errore | toggle suoni (lg) | Hex `#dc2626` nel codice (riga 13) | Notifications |
| [QuickInsightWidget](../src/components/home/widgets/QuickInsightWidget.tsx) | Cosa devo sapere? | Insight a rotazione | K (legacy) | luci, clima, tapparelle, T media, campanello | — | rotazione | — | Home Status |
| [StackCard](../src/components/home/widgets/StackCard.tsx) | — | Raccolta di dispositivi in carosello | K (legacy) | store entità | ? | sheet + `CardPager` | — | Home Status |
| [WidgetPicker](../src/components/home/widgets/WidgetPicker.tsx) | Cosa aggiungo? | Editor: aggiunta widget, raccolta | K (editor legacy) | discovered entities | ricerca, già presenti | tap = aggiungi | — | Home Status |
| [PeopleCard](../src/components/home/PeopleCard.tsx) | Chi è in casa? | Persone e stato | K (legacy) | `person` | vuoto; una ? | tap, sheet | — | Home Status |
| [QuickStats](../src/components/home/QuickStats.tsx) | Quante luci accese? Spegni tutte | Riepilogo luci + azione | K (legacy) | `light` | ottimistico; err ? | tap = spegni tutte | Conta solo `light` (K08) | Card Lighting |

---

## 3. Dettagli

Aperti da [ContextualPanel](../src/components/contextual/ContextualPanel.tsx). Comuni: `una` disabilita i controlli, `trans` con `aria-busy`, `err` con messaggio. Nessuno mostra «da quando» né eventi recenti (K12).

| Nome | Domanda | Funzione | Superfici | Dati | Stati | Interazione | Problemi noti | Resp. |
|---|---|---|---|---|---|---|---|---|
| [ContextualPanel](../src/components/contextual/ContextualPanel.tsx) + [DetailLoader](../src/components/contextual/DetailLoader.tsx)/[DetailBoundary](../src/components/contextual/DetailBoundary.tsx) | — | Contenitore, lazy-load, riprova | K, R | qualunque entità | una («Non disponibile»), load, err + riprova | chiudi | K12 | Home Status |
| [LightDetail](../src/components/contextual/LightDetail.tsx) | Come la regolo? | Toggle, luminosità, colore | K, R | `light` | una, trans, err | slider, toggle | K11, K12 | Card Lighting |
| [ClimateDetail](../src/components/contextual/ClimateDetail.tsx) | A quanto lo imposto? | Dial, modi, ventola | K, R | `climate` | una, trans, err | dial, ± | — | Card Climate |
| [MediaDetail](../src/components/contextual/MediaDetail.tsx) | Cosa suona, come lo controllo? | Trasporto, volume, sorgente | K, R | `media_player`, `remote` | una, off, trans, err | bottoni, slider | — | Card Media |
| [AlarmDetail](../src/components/contextual/AlarmDetail.tsx) | Come armo/disarmo? Quali zone? | Arma/disarma, bypass | K, R | `alarm_control_panel` | trans (anche per zona), err | codice, bypass | — | Card Security |
| [GenericDetail](../src/components/contextual/GenericDetail.tsx) | Come lo comando? | Switch, siren, fan, humidifier, cover/valve, lock, vacuum/mower, scene/script, button, select, number, water_heater, camera | K, R | molti domini | una, trans, err | per dominio; lock hold | 14 rami in un file (≈620 righe) | Card Shutters / Security / Vacuum / Scenes |

---

## 4. Sistema e overlay

| Nome | Domanda | Funzione | Superfici | Dati | Stati | Interazione | Problemi noti | Resp. |
|---|---|---|---|---|---|---|---|---|
| [ConnectionOverlay](../src/components/system/ConnectionOverlay.tsx) | Perché non va? | «Home Assistant non disponibile», grace 2 s | K, R | stato stream | una, trans, chiusura automatica | «Riprova adesso» | Non distingue HA giù da backend giù (?) | Notifications |
| [AddonUpdateOverlay](../src/components/system/AddonUpdateOverlay.tsx) | Si sta aggiornando? | Schermo di aggiornamento | K | versione add-on | load (barra) | — | — | Notifications |
| [CriticalEventOverlay](../src/components/system/CriticalEventOverlay.tsx) | Cosa è successo di grave? | Allerte critiche, azioni in hold, suono | K | `criticalAlerts`, shortcut | att, minimizzata | hold | — | Notifications / Card Security |
| [DoorbellAlert](../src/components/system/DoorbellAlert.tsx) | Chi è alla porta? | Video fullscreen, riconoscimento volto, apri (hold) | K | evento campanello, camera, Gemini | load (riconoscimento), auto-dismiss 60 s; una/err ? | hold sblocco | Talk-back assente | Card Camera |
| [FullscreenCameraOverlay](../src/components/system/FullscreenCameraOverlay.tsx) | Cosa vedo da vicino? | Camera a pieno schermo | K | `camera` | via `CameraStream` | chiudi | — | Card Camera |
| [KioskAlarmAudioChannel](../src/components/system/KioskAlarmAudioChannel.tsx) | — | `<audio>` statico per l'allarme | K | — | armato/non | nessuna UI | Invisibile | Notifications |
| [AppErrorBoundary](../src/components/system/AppErrorBoundary.tsx) | — | Errore globale React | K, R | — | err | riprova | — | Notifications |
| [CameraDiagnostics](../src/components/system/CameraDiagnostics.tsx) | La camera funziona? | Capacità e prova | R | camera capabilities | load, err ? | avvia | — | Card Camera |
| [AttentionCard](../src/components/system/AttentionCard.tsx) | Cosa non va? | Allarmi, offline, batterie, config | R | entità + offline | allerte | tap → entità | Nomi in inglese (K09); K01 | Notifications |
| [OfflineDevicesCard](../src/components/system/OfflineDevicesCard.tsx) | Quali dispositivi sono giù? | Guasti per integrazione | R | `useOfflineReport` | una (scopo) | espandi | Nessun «offline da» per riga (?) | Notifications |
| [ServiceHealthCard](../src/components/system/ServiceHealthCard.tsx) | Il sistema regge? | Uptime, cadute, versione | R | `/api/health`, update | load; err ? | — | — | Notifications |
| [SuggestionCard](../src/components/memory/SuggestionCard.tsx) | Cosa propone la casa? | Proposta HOME AI | R | HOME AI | trans, err, simulata | accetta/rifiuta | Solo `save_preference`/`simulate_once` | Notifications |

---

## 5. Regia (desktop)

Stati comuni verificati nei pannelli Memoria: `load`/`err` con messaggio (`Failure` + riprova nel `NowPanel`). Pagine Sistema: `isPending` → `role="status"`, `isError` → `role="alert"`.

| Nome | Domanda | Funzione | Superfici | Dati | Stati | Interazione | Problemi noti | Resp. |
|---|---|---|---|---|---|---|---|---|
| [StatusPage](../src/pages/StatusPage.tsx) | Com'è la casa? | Stato: metriche, attenzione, backup | R | `/api/status`, entità | load, err, fetching | link a viste | K01 | Home Status |
| Metric · InfoRow (StatusPage.tsx:161,176) | Quanto? | Tessere etichetta/valore | R | — | — | — | — | Home Status |
| BackupCard (StatusPage.tsx:185) | Ho un backup? | Export/restore | R | `/api/backup` | `readOnly`, err | scarica/carica | — | Home Status |
| [EntitiesPage](../src/pages/EntitiesPage.tsx) | Quali dispositivi uso? | Elenco, attivazione, wizard | R | registry, entità | load, err | selezione | K02, K09 | Home Status |
| EntityRow (EntitiesPage.tsx:520) | Come si chiama, è attivo? | Riga entità | R | entità | una | tap | — | Home Status |
| EntityDetail (EntitiesPage.tsx:625) | Come lo configuro (tipo, stanza)? | Configurazione dispositivo | R | entità | err (`AlertMessage`) | form | Il tipo scelto decide la card (K08) | Home Status |
| GroupEditor (EntitiesPage.tsx:872) | Quali raggruppo? | Editor gruppi | R | entità | err | form | — | Card Lighting |
| [FunctionsPage](../src/pages/FunctionsPage.tsx) | — | Contenitore sezioni Funzioni | R | `/api/config` | load/err (`PageError`), `ReadOnlyNotice` | tab | 1223 righe | Notifications |
| PreferencesCard (FunctionsPage.tsx:93) | Come voglio la casa? | Preferenze | R | config | salvataggio ok/err | form | — | Home Status |
| ThemeCard (FunctionsPage.tsx:182) | Chiaro o scuro? | Tema | R | config | salvataggio | form | — | Home Status |
| DoorbellsCard + KnownFacesRow + FacePhotoButton (FunctionsPage.tsx:227,504,614) | Chi riconosco? | Campanelli, volti | R | config, foto | err, upload | upload | — | Card Camera |
| SoundsCard (FunctionsPage.tsx:649) | Quali suoni? | Suoni | R | config | salvataggio | form | — | Notifications |
| KioskCard (FunctionsPage.tsx:671) | Come si comporta il tablet? | Idle, home, kiosk | R | config.kiosk | salvataggio | form | `homeMode` ignorato dal tablet | Home Status |
| EmergencyCard (FunctionsPage.tsx:1049) | Cosa fare in emergenza? | Scorciatoie | R | shortcut | salvataggio | form | — | Card Security |
| IntegrationsCard (FunctionsPage.tsx:1170) | Quali servizi sono attivi? | Gemini, meteo | R | env | on/off | — | — | Home Status |
| [SystemPage](../src/pages/SystemPage.tsx) | — | Contenitore Sistema | R | `/api/system` | load/err | — | — | Home Status |
| HomeVersionsCard (SystemPage.tsx:57) | Posso tornare indietro? | Versioni salvate | R | revisioni | load, err | ripristina | — | Home Status |
| KioskFleetCard + FleetActions + FleetButton (SystemPage.tsx:146,219,293) | Il tablet è online? | Flotta e comandi remoti | R | `/api/kiosk/devices` | load, err, online/offline | comandi | K01 (fase 0 da verificare sul campo) | Home Status |
| AuditCard (SystemPage.tsx:311) | Chi ha fatto cosa? | Audit | R | `/api/audit` | load, err | — | — | Notifications |
| ConnectionCard (SystemPage.tsx:365) | A cosa sono connesso? | Credenziali HA | R | `/api/config` | `env/db/default/missing/invalid` | form | — | Home Status |
| [MemoryPage](../src/pages/MemoryPage.tsx) | — | Contenitore HOME AI CORE | R | `/api/home-ai/v1` | disattivo/degradato | tab | — | Notifications |
| [NowPanel](../src/components/memory/NowPanel.tsx) | Cosa propone adesso? | Suggerimenti | R | HOME AI | load, err + riprova | — | — | Notifications |
| [HabitsPanel](../src/components/memory/HabitsPanel.tsx) | Quali abitudini ha imparato? | Abitudini | R | HOME AI | load, err | — | — | Notifications |
| [ManualPanel](../src/components/memory/ManualPanel.tsx) | Cosa sa la casa di sé? | Manuale della casa, note | R | `knowledge` | load, err | note | Note con segreti rifiutate | Notifications |
| [ObservedPanel](../src/components/memory/ObservedPanel.tsx) | Cosa osserva? | Entità osservate | R | HOME AI | load, err | opt-in | — | Notifications |
| [SettingsPanel](../src/components/memory/SettingsPanel.tsx) | Cosa consento? | Tre consensi, oblio | R | HOME AI | load, err, salvataggio | form | — | Notifications |
| [SimulationsPanel](../src/components/memory/SimulationsPanel.tsx) | Cosa farebbe? | Simulazioni | R | HOME AI | load, err | — | — | Notifications |
| [StatusPanel](../src/components/memory/StatusPanel.tsx) | Il core funziona? | Salute core | R | HOME AI | load, err, off/degradato | — | — | Notifications |
| [WastePanel](../src/components/memory/WastePanel.tsx) | Quando passano i rifiuti? | Calendario rifiuti | R | HOME AI waste | load, err, off | form | — | Home Status |
| [TabletDashboard](../src/pages/TabletDashboard.tsx) | — | Ingresso kiosk | K | flag home | — | — | K17 | Home Status |

---

## 6. Apple TV (`apps/tvos/MyHomeTV/Views/`)

Il kernel condiviso compone le card; Swift le disegna. L'etichetta di disponibilità (`cardAvailability.ts`) **non è usata** dal kernel o dalle viste TV (grep): `CardView` mostra solo opacità .55.

| Nome | Domanda | Funzione | Superfici | Dati | Stati | Interazione | Problemi noti | Resp. |
|---|---|---|---|---|---|---|---|---|
| [CardView](../apps/tvos/MyHomeTV/Views/CardView.swift) | Cosa fa questo dispositivo? | Tessera universale | TV | `TvCard` | att, off, una (opacità, riga 65), err (bordo+shake); load/trans/unk/vec ✗ | select = azione o dettaglio | Nessuna card specializzata; no «Non raggiungibile da…» | TV |
| [HomeView](../apps/tvos/MyHomeTV/Views/HomeView.swift) | Come sta la casa? | Home: header, adesso, stanze | TV | kernel | load («Carico la casa…»), err kernel | focus, sheet | — | TV |
| [StatusHeaderView](../apps/tvos/MyHomeTV/Views/StatusHeaderView.swift) | Sono connesso? | Header e chip | TV | kernel + connessione | offline («Server non raggiungibile») | focus | — | TV |
| [EntityDetailView](../apps/tvos/MyHomeTV/Views/EntityDetailView.swift) | Come lo comando? | Dettaglio per dominio: light, switch/input_boolean/automation, siren, fan, humidifier, climate, water_heater, cover, valve, lock, media_player, vacuum, lawn_mower, scene/script, button, alarm_control_panel, camera | TV | entità | una (`disabled`, riga 147), err (riga 26); trans ? | stepper, hold | Gate `momentary-hold` non gestito come eccezione (?) | TV |
| Stepper2 (EntityDetailView.swift:249) | — | Stepper per valori numerici | TV | — | — | ± | — | TV |
| HoldButton (EntityDetailView.swift:279) | — | Pressione prolungata (lock) | TV | — | trans ? | hold | — | TV |
| [CamerasView](../apps/tvos/MyHomeTV/Views/CameraViews.swift) | Quali camere ho? | Griglia camere | TV | `camera` | vuoto («Nessuna videocamera scelta in regia.») | select = live | — | TV |
| CameraSnapshotView (CameraViews.swift:53) | Cosa si vede? | Foto aggiornata periodicamente | TV | snapshot | segnaposto icona se manca l'immagine; err non distinto | — | — | TV |
| CameraLiveView (CameraViews.swift:80) | Cosa succede lì adesso? | Video HLS | TV | HLS firmato | `failed` → resta la foto | select | — | TV |
| [ConnectionOverlay (TV)](../apps/tvos/MyHomeTV/Views/OverlayViews.swift) | Perché non va? | Offline dopo 2 s | TV | `offlineSince` | una | — | — | TV |
| [DoorbellOverlay (TV)](../apps/tvos/MyHomeTV/Views/OverlayViews.swift) | Chi è alla porta? | Campanello | TV | SSE | att | chiudi | — | TV |
| [SetupView / LoginView](../apps/tvos/MyHomeTV/Views/SetupViews.swift) | Come mi collego? | Indirizzo server, codice | TV | — | load (`busy`), err | testo | — | TV |
| SettingsView (SetupViews.swift:86) | Stato dell'app? | Impostazioni, stato, kernel | TV | — | offline («Non raggiungibile»), err kernel | — | — | TV |
| RoomDetailView (SetupViews.swift:162) | Cosa c'è in questa stanza? | Griglia card stanza | TV | kernel | vuoto → «Stanza»; card assente ? | select = azione o dettaglio, menu contestuale | K15 | TV |

---

## Lacune di stato trasversali

| Lacuna | Evidenza | Impatto |
|---|---|---|
| **Dato vecchio**: per i sensori è escluso per scelta; resta scoperto per fonti non-HA (meteo, storico energia, camere a frame fermo, agenda). | entityCard.ts:136-139; `WeatherWidget`, `CameraStream` senza età | Meteo/energia possono essere vecchi senza segnale |
| **`err` mancante**: header, home, energia, timeline. | `StatusHeader.tsx` (nessun load/err), `TimelineSheet.tsx:33-76`, `layers/EnergyCard.tsx:63` (`return null`) | Schermata vuota senza motivo |
| **«Comando in corso»**: oggi «Invio comando…» a 11 px. | `WidgetCardBase.tsx` (`isPending`) | In arrivo col redesign |
| **ID dell'installazione nel codice.** | `StatusHeader.tsx:27`, `EnergyStatusDetails.tsx:18-23`, `statusBarEnergy.ts` | K19 |
| **Tipografia sotto soglia.** | `StatusHeader.tsx:397` (9 px), 352–377 (10–11 px), `WidgetCardBase.tsx:108,529` | K05 |
| **Neutri e hex fuori token.** | `TimelineSheet.tsx:74-90`, `RoomsRow.tsx:139`, `SpacesCatalog.tsx:154`, `SystemStatusWidget.tsx:13`, `WasteCollectionCard.tsx:69` | K10, regola «Due appearance» |
| **Classificazione per sottostringa nell'ID** (sensori, media, binari). | entityCard.ts:179-205,243-249 | Famiglie sbagliate su nomi atipici |
| **Motivo della card palesata solo in tooltip.** | `NowSection.tsx:45` | K13 |
| **Abbonamento all'intero store.** | `LayeredHome.tsx`, `NowSection.tsx`, `StatusHeader.tsx`, `makeRoomEntity.ts` | K16 |
| **TV: una sola `CardView`**, nessun `load/trans/unk`; matrice da aggiornare. | `CardView.swift:6-70` | Parità col kiosk (docs/tvos/README.md) |
| **Dettagli senza contesto** (stanza, da quando, eventi). | `LightDetail.tsx`, `GenericDetail.tsx` | K12 |

## Ancora «?» (non verificabile senza esecuzione o lettura più profonda)

`StatusWidget` (stati di `useHomeStatus`), `StackCard`, `PeopleCard` (una), `QuickStats` (err), `AmbientAIRecap`, `AmbientLayer` (perf-lite), `DoorbellAlert` (una/err), `ConnectionOverlay` (HA vs backend), `OfflineDevicesCard` («offline da»), `ServiceHealthCard`/`CameraDiagnostics` (err), `WasteCollectionCard` (una/err/vec), `EntityDetailView`/`HoldButton` TV (trans, cancello), famiglie `news`/`reminder`/`roomSummary`/`doorbell` (non prodotte da `describeEntityCard`), esito di K01/K02 sul tablet reale.
