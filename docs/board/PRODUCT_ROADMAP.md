# Roadmap

> Approvata dal consiglio il 2026-12-08. Ogni ciclo si chiude con i quality gate, la revisione del Red Team sul diff e la riconvocazione del consiglio (domande del comitato permanente, nello [statuto](BOARD_CHARTER.md)). Le date dipendono dal collaudo sui dispositivi reali, non da una pianificazione a calendario.

## Ciclo 1 — La verità (P0, in corso)

Obiettivo: ciò che S.I.M.I. mostra è vero e sta fermo.

- **TV:**
  - salute di HA corretta (RT-1);
  - copertine legate al contenuto e decodifica ridimensionata (RT-2, C-P4);
  - preferiti stabili quando un'entità sparisce (RT-3);
  - configurazione subito e riallineamento al ritorno in primo piano (C-P3);
  - pesi Regular e focus con Riduci movimento (B-P2).
- **Backend:** epoca negli id dello stream (C-P1).
- **Kernel e kiosk:** «Adesso» non nasconde avvisi di sicurezza (RT-4).
- **Test:** ruoli × servizi, contratto ospiti, difetti corretti (F-P5).

**Uscita dal ciclo:** gate verdi, Red Team sul diff, nuova release `tvos-v*`, una settimana sul tablet e sulla TV.

## Ciclo 2 — L'attenzione (P1)

Obiettivo: la casa dice cosa richiede attenzione, nel posto giusto.

1. **Modulo di contesto unico (CTX)** per «Adesso». Al massimo cinque regole:
   - aperture verificate e aperte da troppo;
   - finestra aperta con clima acceso;
   - prossimo evento entro due ore, senza titolo in ospiti e in `dim`.

   Prerequisiti: conferma dell'ordine da parte dell'utente e test del contratto ospiti.
2. **Manutenzione nel Centro di controllo:** raggruppata per dispositivo, senza localizzatori, con archiviazione esplicita (D-P2).
3. **Avviso critico a schermo intero sulla TV:** fumo e intrusione, solo con l'app aperta, limite dichiarato nelle impostazioni (F-P4).
4. **Cronologia della sicurezza** dal logbook di HA (F-P1).
5. **Pulsante Ospiti** nell'intestazione (A-P4) e **calendario «Oggi»** nel Centro (A-P6).
6. **Tessera Protezione** (B-P1a) e **schermo attenuato leggibile** (A-P2).
7. **Gate visivo del laboratorio** (B-P4) e **telemetria di budget** (C-P6). La telemetria precede ogni decisione su camere e blur.

## Ciclo 3 — La misura (P2)

Obiettivo: decisioni prese su numeri reali.

- Energia minima con ruoli dei misuratori (D-P3).
- Kernel TV con stato, solo se Instruments mostra un costo reale (C-P2).
- Ordine stabile delle camere sulla TV (B-P5).
- Proposte di HOME AI CORE in «Adesso», solo vista e con il core su dati reali (E-P1).
- Tessera Misura con micro-storico (B-P1b).

## Condizionali (P3)

Si costruiscono quando la casa ha i dati:
- multiroom (E-P3);
- scene e cinema (A-P3, E-P5);
- cicli degli elettrodomestici (D-P5);
- domande sul Manuale della casa (E-P6).

## Decisioni attese dall'utente

Vedi il [verbale, §4](BOARD_MEETING_MINUTES.md):
- codice Gemini non montato;
- ruolo kiosk sulle aperture;
- campanello in modalità ospiti;
- ordine di «Adesso».
