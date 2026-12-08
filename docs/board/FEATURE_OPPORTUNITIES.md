# Opportunità

> Tutte le proposte valutate dal consiglio il 2026-12-08, raggruppate per area del brief. Priorità e punteggi sono nella [matrice](FEATURE_PRIORITY_MATRIX.md), le motivazioni nel [verbale](BOARD_MEETING_MINUTES.md). «Condizionale» significa che compare solo se la casa ha le entità necessarie e queste rispondono.

## Panoramica intelligente della casa

| Opportunità | Proposta | Esito |
|---|---|---|
| Un solo motore proattivo per «Adesso»: aperture verificate, correlazioni, prossimo evento | CTX (C-P5, E-P2, F-P2, A-P1, D-P1) | P1 |
| Briefing mattutino e riepilogo serale come voci di «Adesso», non come schermate | parte di CTX | P1 |
| «Casa vuota» | E-P2 | Escluso finché non esiste una fonte di presenza valida: in questa casa tutti i localizzatori sono offline |
| Timeline con movimento, aperture e suonate | F-P1 | P1 (solo tipo e ora; chiusa agli ospiti) |
| Schermo attenuato leggibile | A-P2 | P1, nella forma «stessa Casa, ora grande» |

## Motore proattivo di widget

| Opportunità | Esito |
|---|---|
| Smart Stack o rotazione di tessere | Respinta: viola la geometria fissa |
| Proposte di HOME AI CORE in «Adesso» (E-P1) | P2, solo visualizzazione, con il core su dati reali |
| Abitudini per orario | Esiste già (`cardUsage.ts`) |
| Avvisi di sicurezza oltre il tetto (RT-4) | P0 |

## Multimedia

| Opportunità | Esito |
|---|---|
| Copertina corretta per ogni contenuto (RT-2, E-P4) | P0 sulla TV, poi suite di sequenze di eventi |
| Decodifica ridimensionata sulla TV (C-P4) | P0 |
| Multiroom con `group_members` (E-P3) | P3, condizionale: in casa c'è un solo lettore |
| Modalità cinema | P3, come scena dell'utente: oggi le scene in HA sono zero |
| Copertine da servizi esterni | Respinta: privacy e SSRF |

## Sicurezza

| Opportunità | Esito |
|---|---|
| Avviso critico a schermo intero sulla TV (F-P4) | P1 (fumo e intrusione, solo con l'app aperta) |
| Tessera «Protezione» che distingue «protetto» da «spento» (B-P1a) | P1 |
| Wall delle camere sulla TV | Esiste già (scheda Videocamere); ordine stabile in P2 (B-P5) |
| Modalità privacy separata | Respinta: duplica la modalità ospiti |
| Rete di test su ruoli, servizi e ospiti (F-P5) | P0 |

## Energia

| Opportunità | Esito |
|---|---|
| Consumo istantaneo e kWh del giorno (D-P3) | P2, condizionale, con ruoli dei misuratori per non contare due volte |
| Anomalie rispetto a una baseline (D-P4) | Respinta: lo storico arriva al massimo a 168 ore e solo 2 contatori su 13 hanno una serie |
| Fotovoltaico, auto elettrica, costi, previsioni | Condizionali: nessuna entità in questa casa. Le funzioni esistenti già tacciono senza dati |

## Comfort e clima

| Opportunità | Esito |
|---|---|
| Finestra aperta con clima acceso | Esiste già (`insights.ts`); entrerà nel modulo CTX |
| Umidità e qualità dell'aria per stanza | Condizionale: zero sensori in questa casa |

## Gestione domestica e salute del sistema

| Opportunità | Esito |
|---|---|
| Manutenzione nel Centro: raggruppata per dispositivo, senza localizzatori, archiviazione esplicita (D-P2) | P1 |
| Manutenzione come voce di «Adesso» (A-P5) | Respinta: rumore permanente |
| Calendario «Oggi» nel Centro (A-P6) | P1, nascosto agli ospiti |
| Fine ciclo degli elettrodomestici (D-P5) | P3, condizionale |
| Salute di HA corretta sulla TV (RT-1) | P0 |

## Assistente

| Opportunità | Esito |
|---|---|
| Domande predefinite sul Manuale della casa, senza LLM (E-P6) | P3 |
| Assistente LLM che propone azioni (F-P3) | Respinta senza ADR e richiesta esplicita |
| Codice Gemini non montato | Decisione dell'utente (verbale, §4) |

## Piattaforma

| Opportunità | Esito |
|---|---|
| Epoca negli id dello stream (C-P1) | P0 |
| Configurazione subito sulla TV e riallineamento al ritorno (C-P3) | P0 |
| Kernel TV con stato (C-P2) | P2, dopo una misura su Apple TV |
| Telemetria di budget (C-P6) | P1 |
| Gate visivo del laboratorio (B-P4) | P1 |
