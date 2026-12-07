# Changelog

## 1.0.2-3 — 2026-12-07

- Corretto l'avvio («An unknown error occurred with app …», nel registro del
  Supervisor `exec: "/usr/bin/tini": no such file or directory`). Il
  Supervisor rifiuta l'immagine base con digest (`tag@sha256:`) in
  `build.yaml`, scartava il file e costruiva sulla propria base, senza
  tvsign. `build.yaml` (deprecato) è rimosso: la base è fissata nel
  Dockerfile.

## 1.0.2-2 — 2026-12-07

- Permessi dei file di avvio impostati con `RUN chmod` invece di
  `COPY --chmod`.

## 1.0.2-1 — 2026-12-05

- Prima versione: immagine ufficiale tvsign 1.0.2 fissata per digest
  (`linux/arm64` e `linux/amd64`), rete dell'host per mDNS e abbinamento,
  dati in `/data/tvsign`, watchdog su `/api/livez`, backup a freddo.
- Opzioni `admin_password`, `renew_before_hours`, `anisette_url`, `ntfy_url`,
  `log_level` tradotte nelle variabili documentate di tvsign.
