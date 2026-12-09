# L'esperienza sulla Apple TV

> 2026-12-08. Integra [docs/tvos/README.md](../tvos/README.md), che resta il riferimento tecnico e la matrice di compatibilità con il kiosk. Qui ci sono le decisioni di esperienza prese dal consiglio.

## Il ruolo della TV

La TV è la casa vista dal divano. Si apre quando serve, mostra lo stato, il multimedia e le camere, e comanda con il telecomando. Non sostituisce il tablet e non vive in sottofondo.

**Limiti di tvOS che il prodotto rispetta e dichiara** (API pubbliche, firma con Apple Account gratuito):
- nessuna esecuzione in background;
- nessun overlay sopra altre app;
- nessun risveglio automatico;
- nessuna notifica push;
- nessun salvaschermo di terze parti;
- nessuna Top Shelf dinamica;
- nessun sensore di luce o presenza.

Avvisi, campanello e allarmi compaiono **solo con S.I.M.I. aperta**. Per essere avvisati con la TV spenta serve un canale di Home Assistant (notifica sul telefono, annuncio sugli altoparlanti).

## Le «modalità» del brief

| Modalità chiesta | Decisione | Dove vive |
|---|---|---|
| Home Overview | Esiste | Scheda **Casa** |
| Camera Wall | Esiste | Scheda **Videocamere** (griglia, budget di tre flussi live più uno a schermo intero). Ordine stabile in P2 |
| Focus su un singolo widget | Esiste | Dettaglio a schermo intero di ogni tessera |
| Guest Mode | Esiste | Modalità ospiti condivisa con il tablet tramite HA |
| Now Playing | Esiste | Sezione della Casa più schermo intero su richiesta. Nessuna scheda dedicata: la tab bar non si nasconde quando non suona nulla |
| Energy, Security | Pagine di categoria | Dalla striscia della Casa, a richiesta |
| Cinema | Una scena dell'utente | Una tessera; nessuno stato «in corso» senza un'entità che lo dica |
| Ambient | **Respinta** | Il salvaschermo è di tvOS, e un'app accesa solo per fare ambiente occupa il televisore. L'ambiente lo fa il tablet |
| Night | **Respinta** | Nessun sensore di luce; vale l'aspetto chiaro o scuro di sistema |
| Security Mode automatica | **Respinta** come modalità | Al suo posto, l'avviso critico a schermo intero (P1, F-P4) per fumo e intrusione, con l'app aperta. Un solo pulsante «Chiudi» a fuoco, nessun suono |

Le schede restano tre (Casa, Videocamere, Controlli), al massimo quattro. La HIG (Tab bars) chiede il minimo indispensabile e niente azioni nella tab bar.

## Navigazione e focus

- La tab bar è nativa e prende il Liquid Glass dal sistema. Niente `glassEffect` sulle tessere: la HIG (Materials) riserva il vetro alla navigazione.
- Ogni riga è una `focusSection`. La striscia di stato ha altezza fissa (120 pt) anche quando è vuota, così le tessere sotto non salgono.
- Il fuoco non si sposta mai senza un'azione dell'utente (HIG Focus and selection). L'unica eccezione deliberata è un avviso di pericolo reale.
- Riduci movimento: la tessera a fuoco non cambia scala, resta l'anello (P0).

## Leggibilità a distanza

- Orologio e valori grandi passano da Light a **Regular** (P0). Il peso 500 resta vietato.
- Nessun testo sotto i 23 pt (HIG Typography, tvOS).
- Margini sicuri 60/80 pt.

## Affidabilità

Interventi P0:
- la perdita di HA si vede, e il ritorno si vede (RT-1);
- la configurazione arriva subito tramite l'evento `config` (C-P3);
- al ritorno in primo piano i dati vengono sempre riallineati;
- le copertine sono legate al contenuto e decodificate a circa 1200 px (RT-2);
- un preferito sparito resta al suo posto e nella sua stanza come «non disponibile» (RT-3);
- ogni avviso di sicurezza è una voce a fuoco nella striscia, senza tetto: sulla TV non c'è un Centro di controllo dove consultare un riepilogo (RT-4);
- i ricarichi della configurazione sono in fila e il ripiego REST ripristina la salute di HA.

## Da misurare su hardware reale

- Costo di `compose()` in JavaScriptCore: decide se riscrivere il kernel con stato (C-P2).
- Memoria con copertine grandi.
- Leggibilità a tre metri.
- Sovrapposizione del focus nella griglia.
