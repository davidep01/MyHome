# Changelog

## 1.0.2-2 — 2026-12-07

- Corretta l'installazione: il Supervisor costruisce l'add-on senza BuildKit
  e l'opzione `COPY --chmod` faceva fallire la build («An unknown error
  occurred with app …»). I permessi ora si impostano con `RUN chmod`.

## 1.0.2-1 — 2026-12-05

- Prima versione: immagine ufficiale tvsign 1.0.2 fissata per digest
  (`linux/arm64` e `linux/amd64`), rete dell'host per mDNS e abbinamento,
  dati in `/data/tvsign`, watchdog su `/api/livez`, backup a freddo.
- Opzioni `admin_password`, `renew_before_hours`, `anisette_url`, `ntfy_url`,
  `log_level` tradotte nelle variabili documentate di tvsign.
