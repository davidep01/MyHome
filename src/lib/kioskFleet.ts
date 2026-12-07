import type { KioskDeviceStatus } from '../api/backend'
import type { SystemProblem } from './attention'
import { durationSince } from './time'

/**
 * Un tablet conosciuto che non manda l'heartbeat è un problema di casa, non un
 * dettaglio di Sistema: il pannello a muro è il modo principale di usare
 * S.I.M.I. Il backend ricorda i tablet anche dopo un riavvio, quindi qui
 * "offline" vuol dire davvero "non risponde", non "non l'abbiamo mai visto".
 */
export function kioskOfflineProblems(devices: Pick<KioskDeviceStatus, 'deviceId' | 'name' | 'online' | 'lastSeenAt' | 'platform' | 'signatureExpiresAt'>[], nowMs = Date.now()): SystemProblem[] {
  return devices
    .filter((device) => !device.online)
    .map((device) => {
      const since = durationSince(device.lastSeenAt, nowMs)
      if (device.platform === 'tvos') {
        const expired = device.signatureExpiresAt !== undefined && Date.parse(device.signatureExpiresAt) <= nowMs
        return {
          id: `kiosk-offline:${device.deviceId}`,
          severity: 'warn' as const,
          text: `Apple TV${device.name ? ` «${device.name}»` : ''} non risponde${since ? ` da ${since}` : ''}: ${expired
            ? 'la firma dell’app è scaduta, controlla tvsign su Home Assistant.'
            : 'controlla che sia accesa e che l’app S.I.M.I. sia aperta.'}`,
          actionTarget: 'system' as const,
        }
      }
      const label = device.name ? `Tablet «${device.name}»` : 'Tablet a muro'
      return {
        id: `kiosk-offline:${device.deviceId}`,
        severity: 'warn' as const,
        text: `${label} non risponde${since ? ` da ${since}` : ''}: controlla che sia acceso e che Fully apra la pagina /kiosk.`,
        actionTarget: 'system' as const,
      }
    })
}

/**
 * tvsign rinnova la firma 60 ore prima della scadenza: sotto le 48 ore il
 * rinnovo automatico non è riuscito per almeno mezza giornata. È il momento di
 * guardare tvsign, non quando l'app ha già smesso di aprirsi.
 */
export const TVOS_SIGNATURE_WARN_HOURS = 48

export function tvosSignatureProblems(devices: Pick<KioskDeviceStatus, 'deviceId' | 'name' | 'platform' | 'online' | 'signatureExpiresAt'>[], nowMs = Date.now()): SystemProblem[] {
  return devices
    .filter((device) => device.platform === 'tvos' && device.online && device.signatureExpiresAt)
    .flatMap((device) => {
      const hours = (Date.parse(device.signatureExpiresAt!) - nowMs) / 3_600_000
      if (!Number.isFinite(hours) || hours > TVOS_SIGNATURE_WARN_HOURS) return []
      return [{
        id: `tvos-signature:${device.deviceId}`,
        severity: hours <= 12 ? 'danger' as const : 'warn' as const,
        text: `La firma dell’app Apple TV${device.name ? ` «${device.name}»` : ''} scade tra ${Math.max(0, Math.floor(hours))} h e tvsign non l’ha ancora rinnovata: apri tvsign su Home Assistant.`,
        actionTarget: 'system' as const,
      }]
    })
}
