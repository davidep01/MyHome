# Visione di prodotto

> Approvata dal consiglio il 2026-12-08. Sintesi del brief del committente, riletta alla luce dei dati della casa reale.

## In una frase

S.I.M.I. è la casa che si spiega da sola: dice la verità su com'è adesso, mette sotto la mano ciò che serve e tace quando non c'è niente da dire.

*One Home. One Intelligence. Every Screen.*

## Tre schermi, tre ruoli

| Schermo | Ruolo | Come si usa |
|---|---|---|
| **Kiosk** (tablet a muro) | Il centro operativo quotidiano | Si tocca. Comandi immediati, a geometria fissa, sempre acceso |
| **Apple TV** | La casa vista dal divano | Si guarda e si naviga con il telecomando. Stato, multimedia e camere quando l'app è aperta. Non sostituisce il tablet e non si accende da sola |
| **Regia** (desktop) | Configurazione, memoria, sistema | Si usa raramente: chi amministra la casa sceglie, rivede, ripara |

## Principi

1. **Verità prima dell'intelligenza.** Uno stato mai «ok» da un dispositivo irraggiungibile, una copertina mai sbagliata, una connessione mai data per buona se non lo è. Una funzione intelligente che mente su una base falsa è respinta.
2. **Stabilità sotto il dito.** Un tocco cambia il contenuto di una tessera, mai le posizioni. La proattività vive in una sola striscia a dimensione fissa, «Adesso», in coda alle categorie.
3. **Proattività deterministica.** Regole leggibili, testabili e locali. HOME AI CORE osserva e propone; nessun comando parte senza un tocco.
4. **Nessuna schermata per dati che la casa non ha.** Fotovoltaico, auto elettrica, qualità dell'aria, cicli degli elettrodomestici e multiroom compaiono solo se esistono le entità che li alimentano e se rispondono.
5. **Gli ospiti sono un freno, non un confine.** La modalità ospiti nasconde i dati personali dall'interfaccia, ma non è un controllo d'accesso. Il confine vero è il login, attivabile dall'utente.
6. **Un solo kernel, due interfacce native.** La logica è scritta una volta, in TypeScript puro. Il kiosk è web, la TV è SwiftUI: ognuno segue le convenzioni della propria piattaforma.

## Cosa non è S.I.M.I.

- Non è un pannello tecnico: la salute del sistema vive nel Centro di controllo e nella regia, non sulla Casa.
- Non è un assistente che agisce da solo.
- Non è una galleria di immagini: niente sfondi o visual decorativi. Copertine e camere sono contenuto.
- Non è un'app TV che vive in sottofondo: tvOS non lo permette, e S.I.M.I. non lo promette.

## Misure di successo

- **Zero bugie visibili:** nessuna tessera «ok» da un dispositivo non disponibile, nessuna copertina sbagliata, nessuna perdita di HA taciuta. Verificate da test.
- **Zero spostamenti involontari:** nessuna tessera si sposta per un cambio di stato. Verificato da test sul kiosk e sul kernel TV.
- **Al massimo un tocco** per le azioni quotidiane: preferiti, ospiti, uscita.
- **Una settimana di collaudo sul tablet e sulla TV reali** prima di ogni rilascio che tocca la Casa.
