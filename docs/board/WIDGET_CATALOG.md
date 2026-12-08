# Catalogo delle tessere

> 2026-12-08. Il brief chiedeva un progettista e un revisore indipendente per ogni tipo di tessera. Per costo, l'utente ha scelto un consiglio snello. Questo catalogo nasce quindi dalla revisione del membro B (design e Apple) sulle tessere reali del laboratorio `/lab`: 12 screenshot, sei settori, chiaro e scuro. Le verifiche sul codice sono del Red Team. Ogni famiglia ha un responsabile di progetto (B) e un revisore (Red Team, più F per le tessere di sicurezza). Gli screenshot stanno in `output/`, mai nel repository pubblico.
>
> Regole comuni (da [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md)):
> - la zona icona è il comando (≥ 44 px, `aria-pressed`), la zona testo apre il dettaglio;
> - taglie S 1×1, M 2×1, L 2×2;
> - stati `idle/sent/confirmed/failed`;
> - disponibilità onesta;
> - solo token `--tile-*`, nessuna ombra;
> - sulla TV, focus con sollevamento.

## Valutazione per famiglia

| Famiglia | Funzione | Rappresentazione oggi | Giudizio | Prossimo passo |
|---|---|---|---|---|
| **Luci, interruttori, ventole** | Accendere e regolare | Icona-comando, stato e livello | Buona | — |
| **Clima** | Temperatura e modalità | Temperatura protagonista nel colore funzionale caldo/freddo, stepper | Eccellente, a livello di prodotto | — |
| **In riproduzione** | Cosa suona e dove | Copertina non deformata, colore dominante come fondo, tre taglie davvero diverse | Eccellente | TV: copertina legata al contenuto e ridimensionata (P0, RT-2) |
| **Videocamere** | Vedere | Istantanea o flusso, badge onesto «In diretta» / «Istantanea hh:mm» | Buona | Notte: al loro posto ma sospese (fatto); TV: ordine stabile (P2) |
| **Serrature, cancelli** | Aprire con intenzione | Pressione prolungata, mai interruttore | Buona nel comando | Lo stato «chiusa» deve leggersi come protezione (P1) |
| **Allarme** | Protezione della casa | Icona e testo, come una luce spenta quando è inserito | **Debole:** «protetto» non si distingue da «spento» | Tessera **Protezione** (P1, B-P1a): scudo pieno contro scudo a contorno, più testo («Casa protetta · inserito»). Mai solo colore |
| **Sensori** (temperatura, movimento, contatti) | Leggere un valore | Icona e numero, senza contesto | **Debole:** «1840 W» non dice se è tanto; la M è una S allargata | Tessera **Misura** (P2, B-P1b): la M aggiunge un micro-storico e la posizione rispetto al normale, non spazio vuoto |
| **Energia** | Consumo | Come i sensori | Debole | Misura, più ruoli dei misuratori (P2, D-P3) |
| **Elettrodomestici, robot** | Cicli e attività | Icona e testo; il robot mostra la batteria | Sufficiente | Tessera **Ciclo** (P3, condizionale): in questa casa non ci sono elettrodomestici con ciclo |
| **Scene** | Un'azione, non uno stato | Tessera azione | Buona | Mai mostrare «in corso» senza un'entità di stato (B). Hold per le scene che aprono (F) |
| **Gruppi** | Più dispositivi in una tessera | Conteggio degli accesi | Buona | — |
| **Raccolta rifiuti** | Promemoria | Tessera dedicata | Buona | — |
| **Preferito non disponibile** | Mantenere la posizione | Kiosk: tessera «non disponibile». TV: la tessera spariva e le vicine si spostavano | **Difetto sulla TV** | Corretto in P0 (RT-3) |

## Chip di «Adesso»

| Voce | Forma |
|---|---|
| Sicurezza, palesate, attività, abitudini | Chip a larghezza fissa nella striscia da 56 px; un tocco apre il dettaglio, non comanda |
| Avvisi oltre il quarto | Kiosk: ultima chip «Altri N avvisi», che apre il Centro di controllo con il gruppo «Sicurezza» espandibile (P0, RT-4). TV: nessun tetto per gli avvisi, ognuno è una voce a fuoco |
| «Tutto chiuso» | **Non esiste.** Un'affermazione rassicurante su sensori offline mentirebbe (verbale, §2) |

## Revisioni che restano da fare

- Le stesse tessere sulla TV in simulatore, in chiaro e scuro, dopo il ciclo 1.
- Prova di leggibilità a tre metri su un televisore reale.
- Prova di sovrapposizione del focus nella griglia TV (32 pt di spazio, sollevamento 1,06), non dimostrata dal calcolo.
- Matrice completa stati × taglie × aspetto nel laboratorio (P1, B-P4).
