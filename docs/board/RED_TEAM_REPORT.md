# Rapporto del Red Team

> 2026-12-08. Il Red Team è Codex CLI (modello OpenAI), eseguito in sandbox di sola lettura, senza rete e senza scritture. Il suo compito era trovare problemi, non difendere decisioni.
>
> Ha letto `CLAUDE.md`, il brief, le 34 proposte e i report dei membri, poi ha verificato le affermazioni sul codice. «Verificato» significa riscontrato nel sorgente: non riprodotto su un dispositivo.

## Difetti trovati nel codice esistente

| ID | Gravità | Difetto | Dove | Stato |
|---|---|---|---|---|
| RT-1 | alta | La TV ignora l'evento `error` dello stream. Dopo uno stato «HA non connesso», snapshot e delta non ripristinano `haConnected`: la TV può dire che HA è giù mentre riceve dati, o non dirlo quando lo è | `AppModel.swift` (gestione eventi), `ha-stream.ts:286` | P0, corretto |
| RT-2 | media | La cache delle copertine TV usa solo l'URL. Se lo stesso URL serve un brano nuovo, si vede la copertina del precedente | `NowPlayingViews.swift:60-92` | P0, corretto |
| RT-3 | media | Il kernel TV elimina i preferiti senza entità e ricalcola la griglia: le tessere vicine si spostano | `kernel.ts:595` | P0, corretto |
| RT-4 | media | «Adesso» taglia a quattro voci anche gli avvisi di sicurezza | `adesso.ts:81` | P0, corretto |
| — | media | Gli id dello stream ripartono da zero a ogni riavvio. Il danno è mitigato da riallineamenti esistenti, non escluso per contratto | `ha-stream.ts:93,411` | P0 (C-P1), corretto |
| — | media | Al ritorno in primo piano la TV si riallinea solo se il trasporto non è già lo stream. Una connessione sospesa può mostrare dati vecchi | `MyHomeTVApp.swift:58` | P0 (C-P3), corretto |
| — | bassa | La scala del focus delle tessere TV ignora Riduci movimento | `CardView.swift:136` | P0 (B-P2), corretto |

## Affermazioni dei membri corrette

| Membro | Affermazione | Esito |
|---|---|---|
| A | Il meteo non è visibile sulla Casa | Falsa: temperatura esterna e icona sono nell'intestazione |
| A | Le scene non si raggiungono dalla Casa | Falsa: l'editor dei preferiti le ammette e la tessera le esegue |
| D | Nessuna correlazione finestra/clima | Falsa: esiste in `insights.ts` (stessa area, riscaldamento o raffrescamento attivo) |
| E | Il riepilogo AI è attivo | Falsa: non è montato |
| F | Fumo e intrusione non compaiono sulla TV | Falsa: compaiono in «In casa»; manca l'avviso a schermo intero |
| F | Sono inviate 120 entità a Gemini | Capacità presente ma non in uso: il componente non è montato. Le rotte di chat restano raggiungibili dalla regia |
| F | Il ruolo kiosk può aprire e disinserire | Confermata, anche con il login attivo |
| C | La TV serializza tutto ogni 2 s | Confermata nel codice; il costo su Apple TV non è misurato |
| B | Le tessere a fuoco si sovrappongono | Non dimostrata dal calcolo; da verificare a schermo |

## Rischi che il consiglio non aveva visto

- **Il campanello in modalità ospiti mostra il video**, su kiosk e TV; cambia solo il testo. Le promesse «ospiti = nessuna camera» vanno corrette. L'eccezione è sensata, ma va decisa e documentata (verbale, §4).
- **Scorciatoie verso comandi critici.** Una deny-list sull'assistente non basta se scene, pulsanti o script possono avviare automazioni che aprono. In questa casa oggi ce ne sono zero, ma la regola vale per il prodotto.
- **Energia senza topologia.** Otto sensori di potenza non sono otto carichi indipendenti: sommare totale e sottocircuiti conta due volte. Prima di classifiche o somme servono ruoli espliciti dei misuratori.
- **«Fallo» non è sola lettura.** Una proposta del core che diventa un comando fisico passa da un percorso nuovo che i contratti di HOME AI CORE non prevedono.

## Classifica del Red Team

**Da approvare per prime:**
1. F-P5, test mirati ai difetti trovati;
2. C-P1;
3. E-P4, correzione della cache delle copertine;
4. C-P3;
5. F-P4.

**Da respingere nella forma proposta:**
1. A-P2, sostituzione automatica della Casa;
2. A-P3, supporto alle scene già presente;
3. A-P5, manutenzione in «Adesso»;
4. D-P4, baseline incompatibile con lo storico disponibile;
5. E-P1, collegamento tra proposta del core e comando.

Il consiglio ha accolto tutte le richieste di approvazione tranne F-P4, che è P1. Ha accolto tutti i respingimenti, ma E-P1 non è respinta: è declassata a P2, nella sola forma di visualizzazione.

## Passate successive sul codice

1. **Seconda passata, diff dei P0: respinto.** Le correzioni a RT-1…RT-4 e C-P3 erano incomplete. Le copertine tardive venivano salvate sotto la revisione corrente. Il ripiego REST non ripristinava la salute di HA. Il segnaposto di un preferito cambiava stanza. Il conteggio degli avvisi era troncato a 6 e il Centro non si espandeva. Due ricarichi della configurazione potevano invertirsi. Tutto corretto e provato con test che falliscono sul codice vecchio.
2. **Terza passata, interrotta per quota.** Tre rilievi intermedi, due corretti e uno accettato come residuo.
3. **Revisione sostitutiva (Claude `code-reviewer`): approvato con riserve.** Le riserve rilevanti sono corrette.

Il verdetto finale di Codex sul diff completo resta da eseguire. Dettagli ed esiti dei gate nel [rapporto di qualità](QUALITY_REPORT.md).
