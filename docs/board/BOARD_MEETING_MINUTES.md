# Verbale del consiglio — 2026-12-08

> Prima riunione. Sessioni realmente eseguite: sei report individuali (sessioni 1 e 2), sei cross-examination (sessione 3), un Red Team su Codex (sessione 4) e la delibera del Chairman (sessione 5). Composizione e regole sono nello [statuto](BOARD_CHARTER.md). I report grezzi restano fuori dal repository.

## 1. Cosa è emerso dall'analisi

**Il prodotto è più completo di quanto il brief presupponga.** Undici dei dodici «motori condivisi» richiesti esistono già come moduli TypeScript puri, eseguiti anche dalla TV dentro il kernel. Costruirli come sottosistemi separati (registry a plugin, event bus generico, scene manager, permission manager) costerebbe due o tre settimane senza aggiungere una funzione (membro C).

**La casa reale è più povera di quanto il brief presupponga.**
- Circa 130 entità su 308 sono non disponibili, compresi tutti i 25 localizzatori.
- Non ci sono fotovoltaico, ricarica auto, sensori d'aria, serrature, tapparelle, scene, script, automazioni né elettrodomestici con ciclo.
- Solo 2 contatori di energia su 13 hanno una serie storica utile, e lo storico si legge al massimo per 168 ore (membro D).

Metà degli «hub» del brief sarebbero schermate vuote.

**Ciò che manca davvero è la verità, prima delle funzioni.** Il Red Team ha trovato quattro difetti, tutti verificati nel codice:
- la TV ignora gli errori di HA, e una volta segnalata la perdita non ripristina più lo stato connesso;
- la TV può mostrare la copertina del brano precedente se l'URL resta uguale;
- la TV sposta le tessere quando un preferito sparisce, violando la regola appena introdotta con la PR #11;
- «Adesso» può tagliare avvisi di sicurezza oltre il quarto.

A questi si aggiunge il difetto segnalato da C: gli id dello stream non distinguono un riavvio del backend.

**Affermazioni dei membri smentite e corrette a verbale:**
- A: il meteo «non c'è» → è già nell'intestazione.
- A: le scene «non si raggiungono» → sono già ammesse tra i preferiti.
- D: la correlazione finestra/clima «manca» → esiste in `src/lib/insights.ts`.
- E: il riepilogo AI è «attivo» → non è montato da nessuna parte.
- F: fumo e intrusione «non compaiono» sulla TV → compaiono in «In casa»; manca solo l'avviso a schermo intero.
- B: la sovrapposizione delle tessere a fuoco «è dimostrata» → il calcolo non la prova; resta da verificare a schermo.

## 2. Il dibattito

### Chi scrive in «Adesso»
Sei proposte volevano spazio nella striscia, che ha al massimo quattro voci (A-P1, A-P5, D-P1, E-P1, E-P2, F-P2).
- **C, E e A** chiedono un solo modulo, un solo ordine e un solo tetto.
- **A** contesta il «contesto globale» mattina/sera/fuori di E: lo considera una macchina a stati nascosta.
- **D** ha dimostrato che «fuori» non è ricavabile in questa casa (localizzatori offline, una sola persona in stato sconosciuto, un solo sensore di movimento valido).
- **Decisione:** un solo modulo di contesto (CTX), deterministico e senza LLM, che produce voci per «Adesso» e mai posizioni. Il contesto «fuori» resta escluso finché non esiste una fonte valida.
- **Ordine provvisorio:** sicurezza → card che si palesano → correlazioni → attività → abitudini.
- **La manutenzione non entra in «Adesso»** (A, B, C, D concordi): nove aggiornamenti sempre disponibili la terrebbero lì per sempre.

### Il «Tutto chiuso» che mente
- **D:** tre aperture su quattro sono offline, quindi una frase «tutto chiuso» sarebbe falsa.
- **B:** voleva un chip neutro «Tutto chiuso».
- **Decisione:** nessuna voce che afferma «tutto a posto». Compare solo ciò che è aperto ed è verificato. Ciò che è offline va nella manutenzione, non in una rassicurazione.
- **Dissenso a verbale:** B ritiene che l'assenza di una voce non basti a rassicurare a tre metri.

### Lo schermo attenuato (`dim`)
- **A:** voleva sostituire la regione principale con ora, meteo, attenzione e calendario.
- **B e il Red Team:** quella sarebbe una schermata automatica, e lo stato `dim` nasce da un timeout, non dalla certezza che nessuno guardi.
- **F:** blocca il calendario, perché il tablet attenuato è quello più esposto ai passanti.
- **Decisione:** P1 nella forma di B. Resta la stessa Casa: ora grande nell'intestazione, «Adesso» calmo, nessun dato personale.

### Assistente e codice Gemini
- **Situazione:** `AIAssistant.tsx` e `AmbientAIRecap.tsx` non sono montati da nessun componente, ma le rotte che usano restano raggiungibili. La chat, se rimontata, invierebbe fino a 120 entità (persone e serrature comprese) a un servizio esterno, senza filtro.
- **E e C:** eliminare i due componenti e le rotte, tenendo solo il riconoscimento del campanello.
- **F:** in alternativa, rimontare solo nella regia con il contesto filtrato.
- **Decisione:** è una scelta dell'utente (vedi §4). Fino ad allora nessuna interfaccia nuova verso un LLM. F-P3 (LLM che propone azioni) è respinta senza ADR.
- **E-P1** (proposte di HOME AI CORE in «Adesso») è declassata a P2, per due motivi segnalati dal Red Team:
  - il pulsante «Fallo» trasforma una proposta del core in un comando fisico, cosa che i contratti del core non prevedono;
  - il core parte in modalità demo su dati sintetici.

### Le modalità della TV
Il brief chiedeva dieci modalità. Verdetto di B, A, C ed E:
- già coperte: Home Overview, Camera Wall, Focus su singolo widget, Ospiti;
- Cinema: diventa una scena;
- Energia e Sicurezza: diventano pagine di categoria;
- Ambient e Notte: respinte, perché tvOS ha il suo salvaschermo, nessun sensore di luce, e un'app non si risveglia da sola né si sovrappone ad altre app.

Nessuna modalità automatica.

### La tipografia della TV
- **B:** chiedeva il peso Medium (500) per seguire gli stili di tvOS.
- **F:** lo blocca, perché il design system vieta il 500.
- **Decisione:** Regular (400) al posto di Light. Risolve la leggibilità senza deroghe.

### La manutenzione silenziata
- **D:** proponeva di silenziare i guasti cronici dopo sette giorni.
- **Red Team:** il silenzio automatico nasconde un guasto vero.
- **Decisione:** archiviazione esplicita da parte dell'utente, mai automatica, mai per la sicurezza.

## 3. Delibera

Classi e punteggi completi nella [matrice](FEATURE_PRIORITY_MATRIX.md).

**P0, in esecuzione in questo ciclo:**
1. RT-1: salute di HA corretta sulla TV.
2. RT-2: copertine legate al contenuto, più decodifica ridimensionata (C-P4).
3. RT-3: preferiti TV stabili quando un'entità sparisce.
4. RT-4: «Adesso» riassume gli avvisi di sicurezza in eccesso invece di nasconderli.
5. C-P1: epoca di avvio negli id dello stream.
6. C-P3: la TV riceve subito i cambi di configurazione e si riallinea al ritorno in primo piano.
7. F-P5: test di ruoli, servizi e ospiti.
8. B-P2: pesi Regular e focus che rispetta Riduci movimento sulla TV.

**Motivazione del Chairman.** Il brief chiede un «Intelligent Home Operating System». Un sistema intelligente che mostra la copertina sbagliata, tiene le tessere instabili o tace la perdita di HA è peggio di uno semplice. Questo ciclo rende vero ciò che c'è già; il prossimo aggiunge intelligenza su basi verificate.

**P1, prossimo ciclo:**
- CTX: modulo di contesto unico.
- D-P2: manutenzione nel Centro di controllo.
- F-P4: avviso critico a schermo intero sulla TV.
- F-P1: cronologia della sicurezza.
- A-P4: pulsante Ospiti.
- A-P6: calendario nel Centro.
- B-P1a: tessera Protezione.
- A-P2: schermo attenuato leggibile.
- B-P4: gate visivo del laboratorio.
- C-P6: telemetria di budget.

**P2, P3 e respinte:** vedi la matrice. Respinte: D-P4, F-P3, A-P5, Smart Stack, modalità TV automatiche, peso 500 sulla TV, contesto «fuori» basato sui localizzatori, copertine da servizi esterni, sostituzione della Casa in `dim`, sezione «Momenti», modalità privacy separata, sottosistemi per i «motori».

## 4. Decisioni che spettano all'utente

1. **Codice Gemini orfano:** eliminare componenti e rotte (raccomandazione di E e C), oppure rimontare la chat solo nella regia con il contesto filtrato (F)?
2. **Ruolo kiosk:** oggi il tablet può aprire serrature e disinserire l'allarme, anche con il login attivo. Va bene così per una casa in LAN, o serve `MYHOME_AUTH_MODE=required` con un ruolo kiosk più stretto?
3. **Campanello in modalità ospiti:** mostra comunque il video. Il consiglio lo considera un'eccezione utile (chi suona alla porta non è un dato personale di chi abita), ma va confermata.
4. **Ordine di «Adesso»:** confermare quello provvisorio del §2.

## 5. Dissensi rimasti aperti

- **B:** l'assenza di un «tutto chiuso» toglie una rassicurazione utile.
- **F:** la modalità ospiti è un interruttore manuale, non un confine di sicurezza, e il consiglio non deve presentarla come tale.
- **A:** il contesto mattina/sera è complessità nascosta. Il Chairman lo accetta solo come input del modulo, non come stato visibile.
- **C:** la riscrittura del kernel TV (v3) resta sospesa finché qualcuno non misura i tempi su un'Apple TV vera.
