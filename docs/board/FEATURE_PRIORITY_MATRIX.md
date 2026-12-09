# Matrice delle priorità

> Delibera del 2026-12-08. Punteggio pesato su 100: ogni criterio vale da 1 a 5, poi si applicano i pesi dello [statuto](BOARD_CHARTER.md). I punteggi li ha assegnati il Chairman, dopo i report dei membri, la cross-examination e il Red Team. Lo script di calcolo è ripetibile, ma i giudizi di partenza restano giudizi.

## Come si legge

- **La classe non coincide sempre con il punteggio.** I difetti verificati (RT-*) sono P0 anche quando il loro punteggio è più basso di quello di una funzione nuova. L'assenza di regressioni è un requisito, non un criterio: si corregge ciò che mente prima di aggiungere ciò che manca.
- **Il modulo di contesto (CTX) e la manutenzione (D-P2) hanno punteggi alti ma restano P1.** Il primo richiede una scelta dell'utente sull'ordine tra le fonti di «Adesso» e i test del contratto ospiti. Il secondo arriva dopo che la TV dice la verità sullo stato di HA.
- **«Requisiti obbligatori»** sono le condizioni poste da sicurezza e privacy (membro F) e dal Red Team. Una proposta che non le rispetta non entra, qualunque sia il punteggio.

| ID | Proposta | Utilità 25 | Esperienza 20 | Grafica 15 | Intelligenza 15 | Fattibilità 10 | Affidabilità 10 | Efficienza 5 | Punteggio | Classe | Requisiti obbligatori |
|---|---|---|---|---|---|---|---|---|---|---|---|
| RT-1 | TV: salute HA corretta (evento error, ripristino dopo snapshot) | 4 | 4 | 2 | 1 | 5 | 5 | 5 | 70 | P0 | ok |
| RT-2 | TV: copertine per contenuto e revisione, non solo URL + downscale (E-P4, C-P4) | 4 | 4 | 4 | 1 | 5 | 5 | 4 | 75 | P0 | ok |
| RT-3 | TV: preferito assente resta al suo posto come «non disponibile» | 4 | 5 | 3 | 1 | 5 | 5 | 5 | 77 | P0 | ok |
| C-P1 | Epoca di avvio negli id dello stream | 3 | 3 | 1 | 1 | 5 | 5 | 5 | 58 | P0 | ok, bootId casuale, parsing rigoroso |
| C-P3 | TV: cambi di configurazione subito + riallineamento al ritorno in primo piano | 3 | 4 | 1 | 1 | 5 | 4 | 5 | 60 | P0 | ok, solo ping di versione |
| RT-4 | Adesso non nasconde avvisi di sicurezza oltre il tetto di 4 | 3 | 4 | 2 | 2 | 5 | 5 | 5 | 68 | P0 | ok |
| F-P5 | Rete di test: ruoli×servizi, contratto ospiti, test dei difetti corretti | 2 | 2 | 1 | 1 | 4 | 5 | 3 | 45 | P0 | prerequisito |
| B-P2 | TV: pesi Light → Regular su orologio e valori; focus con Riduci movimento | 3 | 3 | 4 | 1 | 5 | 4 | 5 | 65 | P0 | ok, senza peso 500 |
| CTX | Modulo di contesto unico per Adesso (C-P5+E-P2+F-P2+A-P1+D-P1) | 4 | 4 | 2 | 5 | 3 | 3 | 3 | 72 | P1 | ospiti-aware, aperture a tre stati |
| D-P2 | Manutenzione nel Centro: per dispositivo, senza localizzatori, archiviazione esplicita | 4 | 4 | 3 | 3 | 4 | 4 | 4 | 74 | P1 | ok |
| F-P4 | TV: avviso critico a schermo intero (fumo, intrusione) con app in primo piano | 3 | 4 | 4 | 2 | 4 | 4 | 3 | 68 | P1 | ok, dichiarare il limite |
| F-P1 | Cronologia sicurezza dal logbook (movimento e aperture: solo tipo e ora) | 3 | 3 | 3 | 2 | 4 | 4 | 3 | 61 | P1 | ospiti = chiusa |
| A-P4 | Pulsante Ospiti nell'header (icona 44 px, uscita con hold) | 3 | 4 | 3 | 1 | 5 | 4 | 5 | 66 | P1 | freno, non confine |
| A-P6 | Calendario «Oggi» nel Centro, nascosto in ospiti | 3 | 3 | 3 | 2 | 5 | 4 | 5 | 65 | P1 | filtro ospiti sul feed |
| B-P1a | Tessera Protezione: «protetto» distinto da «spento» | 3 | 4 | 5 | 1 | 4 | 4 | 4 | 69 | P1 | ok |
| A-P2 | Attenuato leggibile: ora grande, stessa Casa, niente calendario | 3 | 4 | 4 | 2 | 4 | 4 | 4 | 69 | P1 | nessun dato personale in dim |
| B-P4 | Gate visivo del lab (stati×taglie×aspetto), non bloccante in CI | 1 | 2 | 4 | 1 | 5 | 4 | 4 | 50 | P1 | evidenze in output/ |
| C-P6 | Telemetria di budget (solo conteggi) | 1 | 1 | 1 | 1 | 5 | 4 | 5 | 38 | P1 | solo conteggi |
| D-P3 | Energia minima: istantaneo e kWh del giorno, ruoli dei misuratori | 3 | 3 | 3 | 2 | 3 | 3 | 3 | 57 | P2 | nascosta in ospiti |
| C-P2 | Kernel TV v3 con stato, dopo misura su hardware | 1 | 3 | 1 | 1 | 3 | 3 | 2 | 37 | P2 | test kernel invariati |
| B-P5 | Videocamere TV: ordine stabile, focus iniziale deterministico | 2 | 3 | 3 | 1 | 5 | 4 | 4 | 56 | P2 | ok |
| E-P1 | Proposte di HOME AI CORE visibili in Adesso (solo vista, core su dati reali) | 3 | 3 | 2 | 4 | 3 | 3 | 2 | 59 | P2 | «Fallo» richiede ADR |
| B-P1b | Tessera Misura con micro-storico | 2 | 3 | 4 | 2 | 3 | 3 | 2 | 54 | P2 | ok |
| E-P3 | Multiroom (group_members) | 1 | 2 | 3 | 2 | 3 | 3 | 2 | 42 | P3 | allowlist join/unjoin |
| A-P3/E-P5 | Scene e cinema: scoperta e configurazione, nessuna nuova sezione | 1 | 2 | 2 | 1 | 4 | 3 | 4 | 40 | P3 | hold per scene con aperture |
| D-P5 | Fine ciclo elettrodomestici (condizionale) | 1 | 2 | 2 | 2 | 4 | 3 | 4 | 43 | P3 | ok |
| E-P6 | Domande predefinite sul Manuale della casa (senza LLM) | 1 | 2 | 2 | 3 | 3 | 3 | 2 | 42 | P3 | ok |
| D-P4 | Anomalia di consumo vs baseline a 14 giorni | 2 | 2 | 2 | 4 | 1 | 1 | 2 | 42 | Respinta | storico max 168 h |
| F-P3 | Assistente LLM che propone azioni | 2 | 2 | 2 | 4 | 2 | 2 | 1 | 45 | Respinta | richiede ADR e decisione utente |
| A-P5 | Manutenzione come voce di Adesso | 2 | 2 | 2 | 2 | 5 | 3 | 5 | 51 | Respinta | rumore permanente, va nel Centro |
| SMART | Smart Stack / rotazione di tessere | 2 | 1 | 3 | 3 | 3 | 2 | 2 | 44 | Respinta | viola la geometria fissa |
| TVMODES | Modalità TV automatiche (Ambient, Night, risveglio, overlay) | 1 | 1 | 3 | 2 | 1 | 1 | 1 | 29 | Respinta | non esistono API pubbliche |

## Legenda degli ID

| Prefisso | Chi l'ha proposta |
|---|---|
| A | prodotto, esperienza, innovazione |
| B | design e Apple |
| C | tecnologia, prestazioni, efficienza |
| D | domotica, energia, gestione domestica |
| E | intelligenza e multimedia |
| F | sicurezza e qualità |
| RT | Red Team (Codex): difetti verificati nel codice |
| CTX | sintesi del Chairman: C-P5 + E-P2 + F-P2 + A-P1 + D-P1 in un solo modulo |
| SMART, TVMODES | richieste del brief valutate e respinte |

Le motivazioni di ogni decisione e i dissensi sono nel [verbale](BOARD_MEETING_MINUTES.md).
