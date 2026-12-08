# Rapporto di qualità — ciclo 1 («la verità»)

> 2026-12-08. Riporta solo controlli eseguiti davvero, con il loro esito. Ciò che non è stato verificato è detto esplicitamente. Le prove (screenshot, log, rapporti Codex) stanno in `output/board-2026-12-08/`, fuori dal repository pubblico.

## Cosa è stato implementato

Le P0 del consiglio, su branch `feat/board-p0`:

| ID | Intervento | Dove |
|---|---|---|
| C-P1 | Id dello stream con epoca di avvio (`<bootId>:<seq>`); un id di un'altra epoca o malformato riceve uno snapshot completo | `backend/src/lib/ha-stream.ts`, `routes/ha.ts` |
| C-P3 | Ping `config` nello stream HA (senza id, fuori dal ring); la TV ricarica il layout subito, con i ricarichi in fila; al ritorno in primo piano si riallinea sempre | `ha-stream.ts`, `AppModel.swift`, `MyHomeTVApp.swift` |
| RT-1 | La TV mostra «Home Assistant non raggiungibile» dopo 2 s di evento `error` e lo toglie con snapshot, delta o ripiego REST | `AppModel.swift`, `OverlayViews.swift` |
| RT-2 | Copertine TV: richiesta immutabile (URL finale con revisione), revisione nuova = contenuto nuovo, decodifica ImageIO ≤ 1200 px, cache di 3 | `NowPlayingViews.swift`, `ImageDecoding.swift` |
| RT-3 | Un preferito la cui entità manca resta al suo posto e nella sua stanza, «non disponibile», su kiosk e TV | `kernel.ts`, `favorites.ts`, `useFavoriteAreaMemory.ts`, `home-view.ts` |
| RT-4 | «Adesso» non perde avvisi. Kiosk: oltre il tetto, «Altri N avvisi» conta tutti gli eccedenti e apre il Centro di controllo, dove ogni gruppo si apre per intero. TV: ogni avviso è una voce a fuoco, senza tetto | `adesso.ts`, `composer.ts`, `AdessoChips.tsx`, `ControlCenter.tsx`, `useNotifications.ts`, `kernel.ts` |
| B-P2 | TV: orologio e valori in Regular; con Riduci movimento la tessera a fuoco non cambia scala; 24 pt tra titolo di sezione e card | `Theme.swift`, `CardView.swift`, `HomeView.swift` |
| F-P5 | Matrice servizi HA × ruolo (incluso `homeassistant.update_entity` solo admin), casi ospiti nel kernel TV | `ha-services-matrix.test.ts`, `kernel.test.ts` |

## Gate automatici (ultima esecuzione, 2026-12-08)

| Controllo | Esito |
|---|---|
| `npm run lint` | ✅ nessun errore |
| `npm test` (frontend e backend) | ✅ 188 file, 1164 test |
| `npm run build:all` | ✅ |
| `npm run --prefix backend typecheck` | ✅ |
| `xcodebuild build-for-testing` (tvOS Simulator) | ✅ |
| Test unitari tvOS (`MyHomeTVTests`) | ✅ 22 test in 7 suite |
| Test UI tvOS `HomeViewNavigationUITests` contro il backend locale | ✅ (solo navigazione: nessuna tessera toccata, nessun comando inviato) |

### Prove di mutazione

Per i difetti trovati dal Red Team è stato reintrodotto il vecchio codice e controllato che i test nuovi falliscano:

- composer che taglia di nuovo a 6: fallisce «otto sensori di fumo → Altri 5 avvisi» (oggi provato sul percorso del kiosk, composer → Adesso);
- raggruppamento che ignora la stanza ricordata: falliscono i due test sulle sezioni (libreria e kernel TV);
- Swift, ricarichi in parallelo: fallisce `configReloadsAreQueuedAndNeverGoBackwards`;
- Swift, chiave di cache letta a fine richiesta e revisione ignorata: falliscono entrambi i test A→B sulle copertine.

Le prove di mutazione sono state fatte prima delle ultime due correzioni (TV senza tetto per gli avvisi, stanza annotata una sola volta). Per queste i test sono costruiti sul caso che falliva, ma non sono stati rieseguiti contro il codice vecchio.

## Revisioni

| Passata | Chi | Esito |
|---|---|---|
| 1 — proposte | Red Team Codex, sola lettura | 4 difetti nel codice esistente (RT-1…RT-4), 6 affermazioni dei membri corrette, 4 rischi nuovi. [Rapporto](RED_TEAM_REPORT.md) |
| 2 — diff dei P0 | Red Team Codex, sola lettura | **Respinto.** Cinque correzioni obbligatorie: copertine tardive salvate sotto la revisione corrente, salute di HA non ripristinata dal ripiego REST, segnaposto che cambiava stanza, conteggio avvisi troncato a 6 e Centro senza espansione, ricarichi della configurazione che potevano tornare indietro. Più un test dell'epoca intermittente e un confine admin mancante nella matrice |
| 3 — correzioni | Red Team Codex, sola lettura | **Interrotta**: la quota di Codex si è esaurita prima del verdetto. Dal log, tre rilievi verificati in memoria: due tablet con registry diversi si alternavano a riscrivere la stanza; preferiti salvati prima di questa versione ancora mobili; sulla TV «Altri N avvisi» senza modo di consultarli. I primi e il terzo sono corretti (stanza annotata una volta sola; TV senza tetto per gli avvisi), il secondo è un residuo accettato |
| 3b — correzioni | Revisore indipendente Claude (`code-reviewer`, Sonnet, sola lettura), al posto di Codex | **Approvato con riserve**, nessun bloccante. Corretti: cancello aperto di notte assente dal Centro, scrittura di fondo che con un 403 svuotava la cache offline, nessun nuovo tentativo dopo un errore, copertina tardiva che poteva espellere quella corrente dalla cache, test Swift che non aspettavano la risposta tardiva, logica dell'hook senza test. Accettati come residui: vedi sotto |
| 4 — verdetto finale Codex | Red Team Codex | **Da eseguire** quando la quota torna disponibile |

## Screenshot

- Laboratorio `/lab`, sei settori in chiaro e scuro (12 immagini): base del [catalogo delle tessere](WIDGET_CATALOG.md).
- Casa sulla TV (simulatore, contro il backend locale) prima e dopo la correzione dello spazio sopra le card a fuoco. Lo screenshot ha mostrato un difetto che i test non vedevano: il titolo «In casa» coperto dalla card sollevata. Corretto (24 pt).

## Osservazioni aperte (P1, non bloccanti)

- **TV, «In riproduzione»:** un video di YouTube viene classificato «Musica», con l'icona della nota.
- **TV, «In riproduzione»:** la tessera ha molto spazio vuoto a destra della copertina.
- **Kiosk:** la stanza ricordata viene annotata solo da un kiosk acceso, alla prima occasione dopo l'aggiornamento; una casa con la sola TV non la annota. Un preferito salvato prima di questa versione, la cui entità sparisce prima dell'annotazione, può ancora cambiare sezione (rilievo del Red Team, accettato come residuo). La stanza ricordata non si aggiorna da sola se il dispositivo cambia stanza in HA: conta solo quando l'entità manca.
- **Notifiche:** la serratura aperta di notte è valutata quando arriva un aggiornamento di stato, non allo scoccare delle 22.
- **Stanza ricordata:** vale anche per un'entità presente che in HA non ha più un'area (resta nella stanza di prima). Ogni annotazione automatica è una scrittura del tablet: crea una revisione, una voce di audit e un `layoutVersion` nuovo; un salvataggio della regia in contemporanea riceve 409 e va ripetuto.
- **TV:** se il task che ricarica il layout viene annullato durante la richiesta, un ricarico in coda si perde fino al poll dei 60 s.

## Non verificato

- Nulla è stato provato su Fully Kiosk né su una Apple TV reale.
- Non misurati: costo di `compose()` in JavaScriptCore, memoria con copertine grandi, leggibilità a tre metri, sovrapposizione del focus nella griglia.
- Il collaudo di una settimana sul tablet prima del rilascio resta da fare.
- La nuova app TV richiede una nuova release `tvos-v*` firmata con tvsign.
