#!/usr/bin/env bash
# Costruisce l'IPA dell'app S.I.M.I. per Apple TV, pronta per tvsign.
#
#   apps/tvos/scripts/build-ipa.sh [--version 2.2.130] [--build 20261205.1830]
#
# L'IPA esce NON firmata: la firma (Apple Account gratuito, 7 giorni) la fa
# tvsign sul Raspberry, a ogni rinnovo. Qui si controlla che sia accettabile:
# arm64, bundle id stabile, tvOS minimo, nessuna estensione né entitlement
# riservato agli account a pagamento.
#
# Uscita: apps/tvos/build/ipa/SIMI-tvOS-<versione>-<build>.ipa + build-info.json
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
TV="$ROOT/apps/tvos"
OUT="$TV/build/ipa"
BUNDLE_ID="io.github.davidep01.simi.tv"
MIN_TVOS="26.0"

die() { printf '✗ %s\n' "$*" >&2; exit 1; }
ok() { printf '✓ %s\n' "$*"; }

VERSION=""
BUILD=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --version) VERSION="${2:?}"; shift 2 ;;
    --build) BUILD="${2:?}"; shift 2 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) die "opzione sconosciuta: $1" ;;
  esac
done

for tool in xcodebuild xcodegen node plutil lipo zip shasum; do
  command -v "$tool" >/dev/null || die "manca $tool"
done

# Versione = quella della dashboard (add-on), così regia e TV parlano della stessa release.
if [[ -z "$VERSION" ]]; then
  VERSION="$(sed -n 's/^version: *"\{0,1\}\([0-9.]*\)"\{0,1\}.*/\1/p' "$ROOT/ha-addon/config.yaml" | head -1)"
fi
[[ "$VERSION" =~ ^[0-9]+(\.[0-9]+){0,2}$ ]] || die "versione non valida: '$VERSION' (attesi fino a tre numeri)"
# Build = data e ora UTC: sempre crescente, due numeri separati da un punto (CFBundleVersion).
BUILD="${BUILD:-$(date -u +%Y%m%d.%H%M)}"
[[ "$BUILD" =~ ^[0-9]+(\.[0-9]+){0,2}$ ]] || die "build non valida: '$BUILD'"

echo "S.I.M.I. per Apple TV $VERSION ($BUILD)"

# 1. Fonti generate allineate al kiosk: token dal CSS (il kernel JS lo ricostruisce Xcode).
node "$ROOT/scripts/gen-tvos-tokens.mjs" --check \
  || die "token tvOS disallineati da src/index.css: esegui 'node scripts/gen-tvos-tokens.mjs'"
ok "token di design allineati a src/index.css"

# 2. Progetto Xcode dal manifesto (project.yml è la fonte, il .xcodeproj si rigenera).
(cd "$TV" && xcodegen generate --quiet)
ok "progetto Xcode rigenerato"

# 3. Archivio Release per dispositivo, senza firma (la fa tvsign).
ARCHIVE="$TV/build/SIMI.xcarchive"
LOG="$TV/build/build-ipa.log"
rm -rf "$ARCHIVE"
mkdir -p "$TV/build"
if ! xcodebuild archive \
    -project "$TV/MyHomeTV.xcodeproj" -scheme MyHomeTV -configuration Release \
    -destination 'generic/platform=tvOS' -archivePath "$ARCHIVE" \
    -derivedDataPath "$TV/build/DerivedData" \
    MARKETING_VERSION="$VERSION" CURRENT_PROJECT_VERSION="$BUILD" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
    >"$LOG" 2>&1; then
  grep -E "error:" "$LOG" | head -20 >&2 || true
  die "xcodebuild archive fallito (log completo: $LOG)"
fi
APP="$ARCHIVE/Products/Applications/SIMI.app"
[[ -d "$APP" ]] || die "app non trovata nell'archivio: $APP"
ok "archivio Release creato"

# 4. Controlli su ciò che tvsign e tvOS accetteranno.
PLIST="$APP/Info.plist"
read_key() { plutil -extract "$1" raw -o - "$PLIST" 2>/dev/null || true; }

[[ "$(read_key CFBundleIdentifier)" == "$BUNDLE_ID" ]] \
  || die "bundle id '$(read_key CFBundleIdentifier)' ≠ $BUNDLE_ID: cambiarlo creerebbe un'app nuova e perderebbe le preferenze"
ok "bundle id $BUNDLE_ID"

[[ "$(read_key CFBundleShortVersionString)" == "$VERSION" ]] || die "CFBundleShortVersionString non è $VERSION"
[[ "$(read_key CFBundleVersion)" == "$BUILD" ]] || die "CFBundleVersion non è $BUILD"
ok "versione $VERSION, build $BUILD"

[[ "$(read_key MinimumOSVersion)" == "$MIN_TVOS" ]] || die "MinimumOSVersion '$(read_key MinimumOSVersion)' ≠ $MIN_TVOS"
[[ "$(read_key DTPlatformName)" == "appletvos" ]] || die "piattaforma '$(read_key DTPlatformName)': serve appletvos"
[[ "$(read_key UIDeviceFamily.0)" == "3" ]] || die "UIDeviceFamily non è Apple TV (3)"
ok "tvOS $MIN_TVOS o successivo, solo Apple TV"

ARCHS="$(lipo -archs "$APP/SIMI")"
[[ "$ARCHS" == "arm64" ]] || die "architetture '$ARCHS': l'Apple TV vuole solo arm64"
ok "eseguibile arm64"

[[ -f "$APP/myhome-kernel.js" ]] || die "kernel condiviso assente dal pacchetto (myhome-kernel.js)"
grep -q "MyHomeKernel" "$APP/myhome-kernel.js" || die "myhome-kernel.js non espone MyHomeKernel"
ok "kernel del kiosk incluso"

# Account gratuito: niente estensioni (ognuna chiederebbe un altro App ID), niente
# capability a pagamento. tvsign aggiunge da sé application-identifier e team.
[[ ! -d "$APP/PlugIns" && ! -d "$APP/Extensions" ]] || die "il pacchetto contiene estensioni: con un account gratuito non si firmano"
[[ ! -f "$APP/embedded.mobileprovision" ]] || die "profilo di provisioning già incluso: l'IPA deve uscire senza firma"
ALLOWED='^(application-identifier|com\.apple\.developer\.team-identifier|get-task-allow|keychain-access-groups)$'
ENTITLEMENTS="$(find "$TV/build/DerivedData" -path '*Release-appletvos*' -name '*.xcent' -newer "$LOG" 2>/dev/null | head -1 || true)"
if [[ -n "$ENTITLEMENTS" ]]; then
  while IFS= read -r key; do
    [[ -z "$key" || "$key" =~ $ALLOWED ]] || die "entitlement non disponibile con un account gratuito: $key"
  done < <(plutil -convert json -o - "$ENTITLEMENTS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(Object.keys(JSON.parse(s)).join("\n")))')
fi
grep -rqs "CODE_SIGN_ENTITLEMENTS" "$TV/project.yml" && die "project.yml dichiara entitlements: controlla che siano disponibili con un account gratuito"
ok "nessuna estensione né entitlement a pagamento"

# 5. Impacchettamento: un'IPA è uno zip con Payload/<app>.app.
mkdir -p "$OUT"
NAME="SIMI-tvOS-$VERSION-$BUILD.ipa"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir "$STAGE/Payload"
ditto "$APP" "$STAGE/Payload/SIMI.app"
(cd "$STAGE" && zip -qry "$OUT/$NAME" Payload)
SHA="$(shasum -a 256 "$OUT/$NAME" | cut -d' ' -f1)"
SIZE="$(stat -f %z "$OUT/$NAME")"

node -e '
const [file, version, build, bundleId, sha256, size] = process.argv.slice(1)
require("fs").writeFileSync(process.argv[7], JSON.stringify({ file, version, build, bundleId, sha256, size: Number(size), builtAt: new Date().toISOString() }, null, 2) + "\n")
' "$NAME" "$VERSION" "$BUILD" "$BUNDLE_ID" "$SHA" "$SIZE" "$OUT/build-info.json"

ok "IPA pronta: $OUT/$NAME ($((SIZE / 1024)) KB, sha256 ${SHA:0:12}…)"
