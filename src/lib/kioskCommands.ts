import type { KioskDeviceStatus } from '../api/backend'

/**
 * Quali comandi remoti può davvero eseguire un tablet.
 *
 * `reload` e `audioTest` vivono nel browser; tutto il resto passa dall'interfaccia
 * JavaScript di Fully Kiosk. Quando quella manca, la regia mostrava comunque i
 * pulsanti e dichiarava "Comando inviato": il comando *era* stato trasmesso, ma
 * sul tablet non poteva succedere nulla. Meglio dirlo prima di premere.
 */

const BROWSER_COMMANDS = new Set(['reload', 'audioTest'])

/**
 * L'app Apple TV non ha Fully: esegue da sé `reload` (riconnessione e
 * configurazione fresca), `say` (sintesi vocale di sistema) e `audioTest`.
 * Schermo, screensaver e riavvio li governa tvOS, non un'app.
 */
export const TVOS_COMMANDS = new Set(['reload', 'say', 'audioTest'])

export function commandNeedsFully(command: string): boolean {
  return !BROWSER_COMMANDS.has(command)
}

/** Il dispositivo può eseguire questo comando? (tvOS: solo {@link TVOS_COMMANDS}). */
export function commandAvailable(device: Pick<KioskDeviceStatus, 'fully' | 'platform'>, command: string): boolean {
  if (device.platform === 'tvos') return TVOS_COMMANDS.has(command)
  return !commandNeedsFully(command) || device.fully === 'available'
}

/** Riga di stato dell'app Apple TV: sistema, build e scadenza della firma. */
export function tvosDeviceSummary(
  device: Pick<KioskDeviceStatus, 'osVersion' | 'appVersion' | 'appBuild' | 'signatureExpiresAt' | 'signedAt' | 'connection'>,
  nowMs = Date.now(),
): string {
  const format = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const expiry = device.signatureExpiresAt ? Date.parse(device.signatureExpiresAt) : NaN
  const signed = device.signedAt ? Date.parse(device.signedAt) : NaN
  const hours = Number.isFinite(expiry) ? (expiry - nowMs) / 3_600_000 : null
  const when = Number.isFinite(expiry) ? format.format(expiry) : null
  const signature = hours === null ? 'scadenza firma sconosciuta'
    : hours <= 0 ? `firma scaduta il ${when}`
      : `firma valida fino al ${when} (tra ${hours < 48 ? `${Math.floor(hours)} h` : `${Math.floor(hours / 24)} g`})`
  return [
    'Apple TV',
    device.osVersion,
    device.appVersion && `app ${device.appVersion}${device.appBuild ? ` (${device.appBuild})` : ''}`,
    signature,
    Number.isFinite(signed) && `firmata il ${format.format(signed)}`,
    device.connection === 'poll' && 'dati in polling',
  ].filter(Boolean).join(' · ')
}

export type FleetReadiness =
  | { canRunAll: true }
  | { canRunAll: false; reason: string }

/** Perché i comandi Fully non sono disponibili su questo tablet, in italiano. */
export function fleetReadiness(device: Pick<KioskDeviceStatus, 'fully'>): FleetReadiness {
  if (device.fully === 'available') return { canRunAll: true }
  if (device.fully === 'blocked') {
    return {
      canRunAll: false,
      reason: 'Fully Kiosk è raggiungibile ma l’indirizzo aperto sul tablet non è considerato locale: apri la dashboard con l’IP della LAN.',
    }
  }
  if (device.fully === 'unavailable') {
    return {
      canRunAll: false,
      reason: 'Interfaccia JavaScript di Fully Kiosk non attiva: in Fully → Settings → Advanced Web Settings attiva “Enable JavaScript Interface”.',
    }
  }
  return {
    canRunAll: false,
    reason: 'Il tablet non ha ancora riportato lo stato di Fully Kiosk.',
  }
}

/** Etichetta leggibile dell'esito riferito dal tablet. */
export function commandResultLabel(result: { ok: boolean; reason?: string; command: string; status?: string }): string {
  if (result.status === 'accepted') return `“${result.command}” ricevuto; attendo il nuovo avvio del tablet`
  if (result.ok) return `“${result.command}” eseguito sul tablet`
  if (result.reason === 'no-bridge') return `“${result.command}” non eseguito: Fully Kiosk non raggiungibile dalla pagina`
  if (result.reason === 'unsupported') return `“${result.command}” non eseguito: questa versione di Fully non lo supporta`
  return `“${result.command}” non eseguito`
}
