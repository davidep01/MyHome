# L'esperienza sul kiosk

> 2026-12-08. Il kiosk, cioè il tablet a muro con Fully Kiosk, è il centro operativo quotidiano della casa. La struttura della Casa è descritta in [CLAUDE.md §4.7](../../CLAUDE.md) e [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md). Qui ci sono le decisioni di esperienza prese dal consiglio.

## Struttura (invariata dal 2026-12-08)

La Casa ha quattro regioni a dimensione fissa:
1. **Intestazione da 64 px:** ora, capsula di stato con temperatura esterna e meteo, pulsante del Centro di controllo.
2. **Striscia da 56 px:** categorie stabili, poi «Adesso» in coda, poi «Modifica».
3. **Regione principale:** l'unica che scorre.
4. **Riga delle stanze.**

Un tocco cambia il contenuto di una tessera, mai le posizioni.

## Le «modalità» del brief

Il consiglio ha deciso di non aggiungere modalità: quelle richieste esistono già come stati.

| Modalità chiesta | Dove esiste già |
|---|---|
| Always-on / Interactive | Presenza `near`, wake lock |
| Ambient | Presenza `far` e `dim`. Il contenuto di `dim` diventa più leggibile in P1: ora grande, stessa Casa, nessun dato personale |
| Night | Notte automatica da lux, rosso monocromatico via token. Camere al loro posto ma sospese |
| Guest | Modalità ospiti condivisa tramite HA. In P1 un pulsante a icona nell'intestazione, con uscita a pressione prolungata |
| Event | Il campanello e gli allarmi critici svegliano lo schermo (`forceWake`) e vanno a schermo intero |
| Risveglio contestuale | Il primo tocco fuori da `near` sveglia soltanto (`WakeShield`) |
| Burn-in | `kiosk-burnin-shift` |
| Funzionamento degradato | Overlay «HA non raggiungibile» con «Riprova adesso», ripiego automatico al poll, disponibilità onesta |

## «Adesso»: una sola striscia, un solo ordine

- Al massimo quattro voci. Le fonti, in ordine: sicurezza → card che si palesano → (P1) correlazioni del modulo di contesto → attività in corso → abitudini.
- Se gli avvisi di sicurezza sono più di quanti ne entrano, l'ultima voce diventa «Altri N avvisi» e apre il Centro di controllo, dove il gruppo «Sicurezza» si apre per intero (P0). Sulla TV, che non ha un Centro, ogni avviso è una voce a sé.
- La manutenzione non entra mai in «Adesso»: sta nel Centro di controllo.
- Nessuna voce rassicurante del tipo «Tutto chiuso»: si mostra solo ciò che è aperto ed è verificato.

## Centro di controllo

Raccoglie ciò che serve ma non deve stare sulla Casa:
- scene;
- ospiti;
- non raggiungibili e batterie, che in P1 diventano manutenzione raggruppata per dispositivo, senza localizzatori, con archiviazione esplicita;
- calendario «Oggi» (P1, nascosto agli ospiti);
- cronologia della sicurezza (P1).

## Comandi

- Ottimismo con rollback visibile: `idle/sent/confirmed/failed`.
- Serrature e cancelli a pressione prolungata.
- Il kiosk oggi può aprire serrature e disinserire l'allarme. È una scelta per la casa in LAN, documentata nei test (P0). Se va ristretta è una decisione dell'utente (verbale, §4).

## Da verificare sul tablet reale

- Fluidità con la casa attiva: undici componenti della Casa si aggiornano a ogni delta. Oggi non è un problema, con 0,06 delta al secondo, ma va misurato prima di ottimizzare.
- Il watchdog del blur si ferma dopo circa 15 secondi: da rivedere con la telemetria di budget (P1).
- Una settimana di collaudo prima di ogni rilascio che tocca la Casa.
