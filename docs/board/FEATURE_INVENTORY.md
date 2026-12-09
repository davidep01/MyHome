# Inventario delle funzioni

> Stato al 2026-12-08, dopo la PR #11 («una sola Casa»). Compilato dal consiglio di prodotto e verificato sul codice: ogni voce indica dove vive. «Kiosk» è il tablet a muro, «TV» l'app tvOS, «Regia» il desktop.

## Casa e navigazione

| Funzione | Kiosk | TV | Dove |
|---|---|---|---|
| Una sola Casa a geometria fissa (header, striscia, contenuto, stanze) | ✅ | ✅ (schede Casa, Videocamere, Controlli) | `src/components/home/LayeredHome.tsx`, `apps/tvos/MyHomeTV/Views/HomeViewShell.swift` |
| Preferiti per stanza, ordine e taglia S/M/L scelti dall'utente | ✅ | ✅ | `src/lib/homeView/favorites.ts`, kernel |
| Categorie stabili nella striscia | ✅ | ✅ | `src/components/home/categories/` |
| «Adesso»: sicurezza → card che si palesano → attività → abitudini, massimo 4 voci, non comanda | ✅ | ✅ (apre il dettaglio) | `src/lib/homeView/adesso.ts` |
| Abitudini apprese per orario (emivita 7 giorni), solo sul dispositivo | ✅ | ✅ | `src/lib/cardUsage.ts` |
| Centro di controllo (scene, ospiti, non raggiungibili, batterie) | ✅ | ✅ (scheda Controlli) | `src/components/homeview/ControlCenter.tsx`, `controlCenterModel.ts` |
| Presenza vicino/lontano/attenuato/spento, primo tocco che sveglia soltanto | ✅ | — (nessun sensore) | `src/lib/kioskPresence.ts` |
| Notte automatica da lux, rosso monocromatico via token | ✅ | — | `src/lib/nightRender.ts` |
| Modalità ospiti condivisa tramite HA | ✅ | ✅ | `src/lib/guestMode.ts` |
| Anti burn-in | ✅ | n/a | `index.css` (`kiosk-burnin-shift`) |
| Laboratorio delle tessere su entità simulate | ✅ `/lab` | — | `src/lab/` |

## Tessere

| Famiglia | Stato | Note |
|---|---|---|
| Luci, interruttori, ventole | dedicate | zona icona = comando, ciclo `idle/sent/confirmed/failed` |
| Clima | dedicata | temperatura come protagonista, stepper, modalità |
| In riproduzione | dedicata | copertina, colore dominante, tre taglie davvero diverse |
| Videocamere | dedicata | «In diretta» solo se il flusso avanza, altrimenti «Istantanea hh:mm» |
| Serrature, cancelli | dedicate nel comando | pressione prolungata, mai interruttore |
| Sensori, energia, elettrodomestici, allarme | **generiche** | stessa forma icona + testo. Lo stato «protetto» non si distingue dallo «spento» (rilievo del consiglio) |
| Raccolta rifiuti | dedicata | `WasteCollectionCard.tsx` |

## Dati, sicurezza e intelligenza

| Funzione | Stato | Dove |
|---|---|---|
| Un solo collegamento autenticato a HA nel backend, stream SSE con ripresa | ✅ | `backend/src/lib/ha-ws.ts`, `ha-stream.ts` |
| Ottimismo con rollback visibile | ✅ kiosk · parziale TV (solo on/off, errore per 2,5 s) | `src/lib/commandState.ts`, `AppModel.predict` |
| Disponibilità onesta («Non raggiungibile da…») | ✅ | `src/lib/cardAvailability.ts` |
| Elenco attenzione: sicurezza, disponibilità, batterie, configurazione; posticipabile | ✅ | `src/lib/attention.ts`, `AttentionCard.tsx` |
| Allarmi critici (intrusione, sirena, fumo, CO, gas, acqua) a schermo intero | ✅ kiosk · ❌ TV | `src/lib/criticalAlerts.ts` |
| Suggerimento «porta o finestra aperta col clima acceso» con azione confermata da un tocco | ✅ kiosk | `src/lib/insights.ts` |
| Campanello a schermo intero, riconoscimento volti su consenso | ✅ (TV solo con app in primo piano) | `src/lib/doorbell*.ts` |
| Timeline di casa (logbook 24 h) | ✅ — esclude movimento, aperture e campanello | `TimelineSheet.tsx`, `backend/src/routes/ha.ts` |
| Energia onesta (nessun dato → nessun avviso) | ✅ | `src/lib/consumptionInsights.ts`, `statusBarEnergy.ts` |
| Copertine: fonti ordinate, scarto delle risposte tardive, timeout con fonte successiva | ✅ kiosk e TV | `src/lib/mediaArtwork.ts`, `artworkLoader.ts` |
| Multiroom (`group_members`) | ❌ non modellato | — |
| HOME AI CORE: osserva → impara → propone, mai esegue | ✅ solo nella regia (Memoria) | `backend/src/home-ai/` |
| Assistente in chat e riepilogo AI (Gemini) | ⚠️ **codice presente ma non montato** da nessun componente | `src/components/ai/AIAssistant.tsx`, `src/components/home/layers/AmbientAIRecap.tsx` |
| Calendario | ⚠️ modello presente, nessuna interfaccia | `src/lib/calendarAgenda.ts` |

## Che cosa offre questa casa

Conteggi aggregati, rilevati in sola lettura il 2026-12-08:

- 308 entità; circa 130 non disponibili o sconosciute, tra cui tutti i 25 localizzatori.
- **Ci sono:** 20 luci, 8 sensori di potenza, 7 di energia (solo 2 con una serie storica utile), 7 di temperatura, 4 aperture (3 non disponibili), 7 sensori di movimento o presenza, 5 videocamere (3 con flusso), 2 pannelli d'allarme, 3 climatizzatori, 2 calendari, 1 meteo, 1 lettore multimediale, 1 robot, 22 aggiornamenti (9 disponibili).
- **Non ci sono:** fotovoltaico, ricarica auto, umidità e qualità dell'aria interne, serrature, tapparelle, scene, script, automazioni, elettrodomestici con ciclo.

**Conseguenza per il prodotto:** ogni funzione legata a un tipo di dispositivo deve comparire solo se quel dispositivo esiste e risponde. Non si costruiscono schermate per dati che la casa non ha.
