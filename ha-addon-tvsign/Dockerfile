# Add-on Home Assistant di tvsign per S.I.M.I.: l'immagine ufficiale, senza
# modifiche, più un avvio che legge le opzioni del Supervisor.
#
# Base fissata qui, per digest (MIT, github.com/esalwey/tvsign): niente
# build.yaml né ARG BUILD_FROM. Il Supervisor rifiuta `tag@sha256:` in build.yaml,
# lo scarta e passa la propria base (ghcr.io/home-assistant/base), producendo
# un'immagine senza tvsign. Aggiornare tvsign = nuovo digest + nuova versione.
FROM ghcr.io/esalwey/tvsign:1.0.2@sha256:dbdd65f0bba41ffcb30333deffae3295d0cf16b6bf2ff53a4f2aec1c95502e5b

ARG BUILD_VERSION=1.0.2-3
LABEL io.hass.type="app" \
      io.hass.version="${BUILD_VERSION}" \
      io.hass.name="tvsign per S.I.M.I." \
      io.hass.description="Firma e rinnova l'app S.I.M.I. per Apple TV con un Apple Account gratuito" \
      io.hass.url="https://github.com/davidep01/MyHome/tree/main/ha-addon-tvsign"

# Permessi impostati con RUN: funziona con qualunque builder Docker.
COPY rootfs/usr/local/bin/simi-tvsign-run /usr/local/bin/simi-tvsign-run
COPY rootfs/usr/local/lib/simi/options.py /usr/local/lib/simi/options.py
RUN chmod 755 /usr/local/bin/simi-tvsign-run && chmod 644 /usr/local/lib/simi/options.py

# Tutto lo stato di tvsign in /data/tvsign: /data/options.json resta del Supervisor.
ENV TVSIGN_DATA=/data/tvsign HOME=/data/tvsign/home

# tini come nell'immagine originale; poi l'entrypoint di tvsign scende all'utente 1000.
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/simi-tvsign-run"]
CMD ["python", "-m", "app"]
