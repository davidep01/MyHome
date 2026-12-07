#!/usr/bin/env bash
# Pubblica l'IPA costruita da build-ipa.sh e la fa installare da tvsign
# sull'Apple TV, poi verifica il risultato. Il Mac serve solo qui: i rinnovi
# successivi li fa tvsign da solo, a Mac spento.
#
#   apps/tvos/scripts/deploy.sh                 # via GitHub release (consigliato)
#   apps/tvos/scripts/deploy.sh --via upload    # carica l'IPA direttamente in tvsign
#
# Opzioni:
#   --ipa FILE        IPA da distribuire (predefinita: l'ultima di build-ipa.sh)
#   --yes             non chiedere conferma prima di pubblicare la release GitHub
#   --device ID       (upload, primo invio) id dell'Apple TV in tvsign se ce n'è più d'una
#   --wait MINUTI     attesa massima dell'installazione (predefinito 20)
#   --no-tvsign       (github) solo pubblicazione: tvsign la installerà entro 30 minuti
#
# Ambiente:
#   TVSIGN_URL  indirizzo di tvsign      (predefinito http://homeassistant.local:8765)
#   MYHOME_URL  indirizzo della dashboard (predefinito http://homeassistant.local:3001)
#
# Credenziali: mai sulla riga di comando né nei file del repository.
#   tvsign:  Portachiavi macOS, servizio "simi-tvsign" (password dell'interfaccia)
#            security add-generic-password -U -s simi-tvsign -a admin -w
#   S.I.M.I. (solo se il login è attivo): servizio "simi-myhome", codice kiosk
#            security add-generic-password -U -s simi-myhome -a kiosk -w
# Se una voce manca, lo script la chiede (senza eco) e non la salva.
# In automazione: TVSIGN_PASSWORD_FILE=<file con la password> (come tvsign stesso).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="$ROOT/apps/tvos/build/ipa"
TVSIGN_URL="${TVSIGN_URL:-http://homeassistant.local:8765}"
MYHOME_URL="${MYHOME_URL:-http://homeassistant.local:3001}"
TAG_PREFIX="tvos-v"

VIA="github"
IPA=""
YES=0
DEVICE=""
WAIT_MIN=20
USE_TVSIGN=1
while [[ $# -gt 0 ]]; do
  case "$1" in
    --via) VIA="${2:?}"; shift 2 ;;
    --ipa) IPA="${2:?}"; shift 2 ;;
    --yes) YES=1; shift ;;
    --device) DEVICE="${2:?}"; shift 2 ;;
    --wait) WAIT_MIN="${2:?}"; shift 2 ;;
    --no-tvsign) USE_TVSIGN=0; shift ;;
    -h|--help) sed -n '2,27p' "$0"; exit 0 ;;
    *) printf 'opzione sconosciuta: %s\n' "$1" >&2; exit 2 ;;
  esac
done

die() { printf '✗ %s\n' "$*" >&2; exit 1; }
ok() { printf '✓ %s\n' "$*"; }
info() { printf '· %s\n' "$*"; }

[[ "$VIA" == "github" || "$VIA" == "upload" ]] || die "--via accetta github o upload"
[[ "$VIA" == "upload" && $USE_TVSIGN -eq 0 ]] && die "--no-tvsign vale solo con --via github"
[[ "$WAIT_MIN" =~ ^[0-9]+$ ]] || die "--wait vuole un numero di minuti"
for tool in curl node shasum security; do command -v "$tool" >/dev/null || die "manca $tool"; done

WORK="$(mktemp -d)"
chmod 700 "$WORK"
JAR="$WORK/tvsign.cookies"
cleanup() {
  if [[ -s "$JAR" ]]; then
    curl -fsS -o /dev/null -b "$JAR" -X POST -H 'x-tvsign: 1' "$TVSIGN_URL/api/auth/logout" 2>/dev/null || true
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

# Estrae un valore da JSON (stdin) con un'espressione JS su `d`; vuoto se assente.
jget() { node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{const d=JSON.parse(s||"null");const v=(new Function("d","return ("+process.argv[1]+")"))(d);if(v!==undefined&&v!==null)console.log(typeof v==="object"?JSON.stringify(v):String(v))})' "$1"; }

secret() { # servizio, domanda
  security find-generic-password -s "$1" -w 2>/dev/null && return 0
  [[ -t 0 ]] || return 1
  local value
  read -rsp "$2: " value </dev/tty; echo >&2
  printf '%s' "$value"
}

# ── IPA e metadati ────────────────────────────────────────────────────────────
INFO="$OUT/build-info.json"
[[ -f "$INFO" ]] || die "nessuna build: esegui prima apps/tvos/scripts/build-ipa.sh"
[[ -n "$IPA" ]] || IPA="$OUT/$(jget d.file <"$INFO")"
[[ -f "$IPA" ]] || die "IPA non trovata: $IPA"
[[ "$(basename "$IPA")" == "$(jget d.file <"$INFO")" ]] || die "$IPA non è l'ultima build descritta da build-info.json: ricostruiscila con build-ipa.sh"
VERSION="$(jget d.version <"$INFO")"
BUILD="$(jget d.build <"$INFO")"
BUNDLE_ID="$(jget d.bundleId <"$INFO")"
SHA="$(shasum -a 256 "$IPA" | cut -d' ' -f1)"
[[ "$SHA" == "$(jget d.sha256 <"$INFO")" ]] || die "l'IPA è cambiata dopo la build (sha256 diverso)"
TAG="$TAG_PREFIX$VERSION-$BUILD"
ok "IPA $(basename "$IPA") · $BUNDLE_ID $VERSION ($BUILD)"

# ── tvsign: sessione e stato ──────────────────────────────────────────────────
tvsign_login() {
  curl -fsS -m 5 "$TVSIGN_URL/api/livez" >/dev/null 2>&1 || die "tvsign non risponde su $TVSIGN_URL (imposta TVSIGN_URL)"
  local password status
  if [[ -n "${TVSIGN_PASSWORD_FILE:-}" ]]; then
    [[ -r "$TVSIGN_PASSWORD_FILE" ]] || die "TVSIGN_PASSWORD_FILE non leggibile"
    password="$(head -n1 "$TVSIGN_PASSWORD_FILE")"
  else
    password="$(secret simi-tvsign "Password di tvsign")" || die "password di tvsign assente (Portachiavi: servizio simi-tvsign)"
  fi
  status="$(PW="$password" node -e 'process.stdout.write(JSON.stringify({password:process.env.PW}))' \
    | curl -sS -m 15 -o "$WORK/login.json" -w '%{http_code}' -c "$JAR" -X POST \
        -H 'x-tvsign: 1' -H 'Content-Type: application/json' --data-binary @- "$TVSIGN_URL/api/auth/login")"
  unset password
  case "$status" in
    200) ok "accesso a tvsign" ;;
    401) die "tvsign: password non corretta" ;;
    429) die "tvsign: troppi tentativi, riprova più tardi" ;;
    *) die "tvsign: accesso non riuscito (HTTP $status)" ;;
  esac
}

tvsign_state() { curl -fsS -m 15 -b "$JAR" "$TVSIGN_URL/api/state" >"$WORK/state.json" || die "tvsign: stato non leggibile"; }

app_field() { jget "(d.apps||[]).find(a=>a.bundle_id===\"$BUNDLE_ID\")?.$1" <"$WORK/state.json"; }

# Attende la fine dell'installazione dell'app con quell'id; verifica versione (ed eventualmente tag).
wait_install() { # id, inizio (epoch), tag atteso o ""
  local id="$1" since="$2" tag="$3" deadline=$(( $(date +%s) + WAIT_MIN * 60 )) last="" phase status
  while (( $(date +%s) < deadline )); do
    tvsign_state
    local sel="(d.apps||[]).find(a=>a.id===$id)"
    [[ -n "$(jget "$sel?.id" <"$WORK/state.json")" ]] || die "l'app è sparita da tvsign durante l'installazione"
    phase="$(jget "$sel.running ? ($sel.phase||'in corso') : ''" <"$WORK/state.json")"
    status="$(jget "$sel.status" <"$WORK/state.json")"
    if [[ -n "$phase" && "$phase" != "$last" ]]; then
      case "$phase" in
        checking) info "tvsign: controllo dell'Apple TV" ;;
        signing) info "tvsign: firma con l'Apple Account" ;;
        uploading) info "tvsign: invio all'Apple TV" ;;
        installing) info "tvsign: installazione" ;;
        waiting_app) info "tvsign: l'app S.I.M.I. è aperta sulla TV — chiudila (tasto TV) per completare l'installazione" ;;
        *) info "tvsign: $phase" ;;
      esac
      last="$phase"
    fi
    if [[ -z "$phase" ]]; then
      if [[ "$status" == "error" ]]; then
        die "tvsign: installazione fallita — $(jget "$sel.last_error" <"$WORK/state.json")"
      fi
      local signed version source_tag
      signed="$(jget "Math.floor($sel.signed_at||0)" <"$WORK/state.json")"
      version="$(jget "$sel.version" <"$WORK/state.json")"
      source_tag="$(jget "$sel.source_tag" <"$WORK/state.json")"
      if [[ "$status" == "ok" ]] && (( signed >= since )) && [[ "$version" == "$VERSION" ]] \
          && [[ -z "$tag" || "$source_tag" == "$tag" ]]; then
        ok "tvsign ha firmato e installato $VERSION ($BUILD) — scadenza $(jget "new Date($sel.expires_at*1000).toLocaleString('it-IT')" <"$WORK/state.json")"
        return 0
      fi
    fi
    sleep 10
  done
  die "dopo $WAIT_MIN minuti tvsign non ha ancora completato (stato: ${status:-sconosciuto}); controlla l'interfaccia di tvsign"
}

# ── Via GitHub: release pubblica che tvsign segue ─────────────────────────────
publish_release() {
  command -v gh >/dev/null || die "manca gh (GitHub CLI)"
  gh auth status >/dev/null 2>&1 || die "gh non autenticato: gh auth login"
  local remote repo sha
  remote="$(git -C "$ROOT" remote get-url origin)"
  repo="$(sed -E 's#(git@github.com:|https://github.com/)##; s#\.git$##' <<<"$remote")"
  [[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "origin non è un repository GitHub: $remote"
  REPO="$repo"
  [[ -z "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ]] \
    || die "ci sono modifiche non committate: la release deve corrispondere a un commit pubblicato"
  sha="$(git -C "$ROOT" rev-parse HEAD)"
  gh api "repos/$REPO/commits/$sha" --silent 2>/dev/null || die "il commit ${sha:0:7} non è su GitHub: fai prima il push"
  if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
    die "la release $TAG esiste già: ricostruisci l'IPA (nuovo numero di build)"
  fi
  if (( ! YES )); then
    printf 'Pubblico la release PUBBLICA %s su github.com/%s (commit %s, IPA %s KB)? [s/N] ' \
      "$TAG" "$REPO" "${sha:0:7}" "$(( $(stat -f %z "$IPA") / 1024 ))"
    local answer; read -r answer </dev/tty
    [[ "$answer" =~ ^[sSyY]$ ]] || die "annullato"
  fi
  gh release create "$TAG" "$IPA" --repo "$REPO" --target "$sha" \
    --title "S.I.M.I. per Apple TV $VERSION ($BUILD)" \
    --notes "IPA non firmata per tvsign (Apple Account gratuito). Bundle $BUNDLE_ID · sha256 \`$SHA\`. Generata da apps/tvos/scripts/build-ipa.sh." \
    >/dev/null
  ok "release $TAG pubblicata"
}

STARTED="$(date +%s)"
APP_ID=""

if [[ "$VIA" == "github" ]]; then
  publish_release
  if (( USE_TVSIGN )); then
    tvsign_login
    tvsign_state
    APP_ID="$(app_field id)"
    if [[ -z "$APP_ID" ]]; then
      info "tvsign non segue ancora l'app. Una volta sola, nell'interfaccia di tvsign: Apps → Add → GitHub,"
      info "repository $REPO, filtro tag $TAG_PREFIX, canale stable, la tua Apple TV."
      exit 0
    fi
    [[ "$(app_field source_type)" == "github" && "$(app_field source)" == "$REPO" ]] \
      || die "in tvsign l'app usa la sorgente '$(app_field source_type)': per le release GitHub cambiala in Apps → Edit, oppure usa --via upload"
    [[ "$(app_field running)" == "true" ]] && info "tvsign sta già lavorando sull'app: attendo"
    # Il rinnovo manuale rilegge la release più recente prima di firmare.
    curl -fsS -m 15 -o /dev/null -b "$JAR" -X POST -H 'x-tvsign: 1' "$TVSIGN_URL/api/apps/$APP_ID/renew" \
      || die "tvsign: impossibile avviare l'aggiornamento"
    info "aggiornamento avviato in tvsign (l'Apple TV deve essere accesa)"
    wait_install "$APP_ID" "$STARTED" "$TAG"
  else
    info "tvsign controlla le release ogni 30 minuti e la installerà da solo."
    exit 0
  fi
else
  tvsign_login
  tvsign_state
  APP_ID="$(app_field id)"
  DEVICE_ID="$DEVICE"
  ACCOUNT=""
  if [[ -n "$APP_ID" ]]; then
    [[ "$(app_field source_type)" == "upload" ]] \
      || die "in tvsign l'app segue la sorgente '$(app_field source_type)': usa --via github"
    while [[ "$(app_field running)" == "true" ]]; do info "tvsign sta rinnovando l'app: attendo"; sleep 10; tvsign_state; done
    DEVICE_ID="$(app_field device_id)"
    ACCOUNT="$(app_field account_email)"
    EXPIRES="$(jget "(d.apps||[]).find(a=>a.bundle_id===\"$BUNDLE_ID\")?.expires_at" <"$WORK/state.json")"
    EXPIRES="$([[ -n "$EXPIRES" ]] && node -e 'console.log("fino al "+new Date(process.argv[1]*1000).toLocaleString("it-IT"))' "$EXPIRES" || echo "fino alla scadenza attuale")"
    # tvsign 1.0.2 non sostituisce l'IPA di un'app caricata: si toglie la voce e si
    # aggiunge di nuovo con lo stesso dispositivo e lo stesso account. L'app resta
    # installata sulla TV; stesso bundle e stessa squadra = dati e preferenze conservati.
    curl -fsS -m 15 -o /dev/null -b "$JAR" -X DELETE -H 'x-tvsign: 1' "$TVSIGN_URL/api/apps/$APP_ID" \
      || die "tvsign: impossibile sostituire la voce dell'app"
    info "voce precedente rimossa da tvsign (l'app installata resta valida $EXPIRES)"
  elif [[ -z "$DEVICE_ID" ]]; then
    DEVICE_ID="$(jget '(d.devices||[]).length===1 ? d.devices[0].id : ""' <"$WORK/state.json")"
    [[ -n "$DEVICE_ID" ]] || die "più Apple TV (o nessuna) in tvsign: indica quale con --device ID ($(jget '(d.devices||[]).map(x=>x.id+"="+x.name).join(", ")' <"$WORK/state.json"))"
  fi
  args=(-F "file=@$IPA;type=application/octet-stream" --form-string "source_type=upload")
  [[ -n "$DEVICE_ID" ]] && args+=(--form-string "device_id=$DEVICE_ID")
  [[ -n "$ACCOUNT" ]] && args+=(--form-string "account_email=$ACCOUNT")
  status="$(curl -sS -m 300 -o "$WORK/add.json" -w '%{http_code}' -b "$JAR" -X POST -H 'x-tvsign: 1' \
    "${args[@]}" "$TVSIGN_URL/api/apps")"
  if [[ "$status" != "200" ]]; then
    printf '✗ tvsign ha rifiutato l'"'"'IPA (HTTP %s): %s\n' "$status" "$(cat "$WORK/add.json")" >&2
    printf '  Rilancia lo stesso comando con --device %s per riaggiungerla.\n' "${DEVICE_ID:-ID}" >&2
    exit 1
  fi
  APP_ID="$(jget d.id <"$WORK/add.json")"
  ok "IPA caricata in tvsign"
  wait_install "$APP_ID" "$STARTED" ""
fi

# ── Conferma dall'Apple TV: l'heartbeat dell'app riporta la build installata ──
headers=()
if code="$(security find-generic-password -s simi-myhome -w 2>/dev/null)"; then
  headers=(-H "Authorization: Bearer $code")
fi
unset code
info "attendo che l'app S.I.M.I. sull'Apple TV confermi la build (aprila se non è già aperta)…"
deadline=$(( $(date +%s) + 300 ))
while (( $(date +%s) < deadline )); do
  if curl -fsS -m 10 ${headers[@]+"${headers[@]}"} "$MYHOME_URL/api/tvos/status" >"$WORK/tvos.json" 2>/dev/null; then
    seen="$(jget "(d.devices||[]).find(x=>x.appBuild===\"$BUILD\" && x.online)?.name || ''" <"$WORK/tvos.json")"
    if [[ -n "$seen" ]]; then
      ok "$seen esegue $VERSION ($BUILD); firma valida per $(jget "(d.devices||[]).find(x=>x.appBuild===\"$BUILD\").hoursToExpiry" <"$WORK/tvos.json") h"
      exit 0
    fi
  fi
  sleep 15
done
info "installazione completata in tvsign, ma l'Apple TV non ha ancora riportato la build $BUILD:"
info "aprila sulla TV; la regia (Sistema → Tablet a muro) la mostrerà al primo heartbeat."
