# Statuto del consiglio di prodotto S.I.M.I.

> Istituito il 2026-12-08. Il consiglio decide cosa entra nel prodotto e con quale priorità; non sostituisce `CLAUDE.md`, che resta la fonte delle regole tecniche e di design. Se una delibera cambia una regola, si aggiorna prima `CLAUDE.md`.

## Composizione

Il committente ha chiesto quindici ruoli. Per non pagare quindici volte la stessa lettura del repository, i ruoli sono raggruppati per affinità in sei membri operativi. Ogni membro è un subagente reale con un proprio report firmato. A loro si aggiungono il Chairman e un Red Team esterno.

| Membro | Ruoli | Agente | Modello |
|---|---|---|---|
| Chairman | CEO & Chairman | sessione principale | Claude Opus |
| A | Chief Product Officer · Chief Experience Officer · Chief Innovation Officer | `ui-ux-designer` | Claude Sonnet |
| B | Chief Design Officer · Chief Apple Experience Officer | `ui-ux-designer` | Claude Sonnet |
| C | Chief Technology Officer · Chief Performance Officer · Chief Financial & Efficiency Officer | `architect` | Claude Sonnet |
| D | Chief Smart Home Officer · Chief Energy Officer · Comfort e gestione domestica | `backend-developer` | Claude Sonnet |
| E | Chief Intelligence Officer · Chief Entertainment Officer | `frontend-developer` | Claude Sonnet |
| F | Chief Security Officer · Chief Quality Officer | `security-auditor` | Claude Sonnet |
| Red Team | verifica indipendente, nessuna difesa delle scelte | Codex CLI, sandbox in sola lettura | modello OpenAI |

Il Red Team gira su un modello di un'altra famiglia, così non condivide i punti ciechi dei membri Claude.

## Sessioni

1. **Analisi dello stato attuale.** Ogni membro, in sola lettura, esamina il repository e i dati reali della casa (solo richieste GET al backend di sviluppo, solo conteggi aggregati nei documenti).
2. **Proposte individuali.** Da tre a sei per membro, con problema, beneficio, esperienza visiva, applicabilità su kiosk e tvOS, complessità, rischi, alternative e risultato verificabile.
3. **Cross-examination.** Ogni membro riceve le proposte degli altri e le critica dal proprio punto di vista: fattibilità (C), qualità visiva e HIG (B), complessità inutile (A), sicurezza e privacy (F), prestazioni (C), innovazione (A).
4. **Red Team.** Codex esamina le proposte consolidate e il codice, e cerca ciò che è sbagliato, ridondante, irrealizzabile su tvOS o pericoloso.
5. **Delibera.** Il Chairman assegna i punteggi, classifica, risolve i conflitti e motiva ogni decisione. I dissensi restano a verbale.
6. **Esecuzione e revisione.** Le proposte P0 vengono implementate, verificate con i quality gate e riesaminate dal Red Team sul diff. Il consiglio può respingere un'implementazione già completata.

## Criteri di delibera

| Criterio | Peso |
|---|---|
| Utilità quotidiana | 25% |
| Qualità dell'esperienza | 20% |
| Qualità grafica | 15% |
| Intelligenza contestuale | 15% |
| Fattibilità tecnica | 10% |
| Affidabilità | 10% |
| Efficienza implementativa | 5% |

Sicurezza, privacy e assenza di regressioni non hanno un peso: sono requisiti. Una proposta che li viola è respinta qualunque sia il punteggio.

**Classi:** P0 essenziale · P1 alto valore · P2 evoluzione avanzata · P3 sperimentale · Respinta.

## Vincoli che il consiglio non può superare da solo

- **Una sola Casa a geometria fissa.** Decisione dell'utente del 2026-12-08: niente quadranti, caroselli o cambi di schermata automatici mentre qualcuno usa lo schermo.
- **Niente immagini decorative.** Copertine dei contenuti e fotogrammi delle camere sono contenuto, non decorazione.
- **HOME AI CORE osserva, impara e propone, ma non esegue e non usa LLM.** Allentarlo richiede una richiesta esplicita dell'utente e una nuova ADR.
- **Privacy del repository pubblico.** Nei documenti non compaiono nomi di entità, stanze, persone o identificativi della casa reale.

## Domande del comitato permanente

Dopo ogni ciclo, ogni membro risponde: risolve un'esigenza reale? Esiste una soluzione più semplice? È graficamente eccellente? È coerente con gli standard Apple? È davvero proattiva? È affidabile? È integrata bene? Si può migliorare? Introduce complessità non necessaria? Merita spazio nella dashboard?

## Documenti

Tutti in `docs/board/`, tranne il design system, che resta in [docs/DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md). I report grezzi dei membri restano fuori dal repository, in `output/board-*`, perché contengono dettagli di lavoro non destinati al pubblico.
