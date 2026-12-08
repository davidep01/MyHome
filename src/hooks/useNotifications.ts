import { withRetainedCriticalEntities } from '../lib/criticalEpisodes'
import { useMemo } from 'react'
import type { HassEntities } from 'home-assistant-js-websocket'
import { useEntityStore } from '../store/entities'
import { entityName } from '../components/widgets/utils/mapEntityToWidgetCard'
import { isRelevantUnavailableEntity } from '../lib/entityCuration'
import { isNight } from '../lib/composer'
import { useDashboardEntityCuration } from './useDashboardEntityCuration'
import { useTabletLayout } from './useTabletLayout'
import { isConfiguredEntity } from '../lib/entityVisibility'
import { useGuestMode } from './useGuestMode'
import { isPersonalEntity } from '../lib/guestMode'

export interface HANotification {
  id: string
  type: 'system' | 'offline' | 'battery' | 'safety'
  title: string
  message?: string
  entityId: string
  severity: 'critical' | 'warning' | 'info'
}

const OPENING_CLASSES = new Set(['door', 'window', 'garage_door', 'opening'])

export function notificationsFromEntities(
  entities: HassEntities,
  options: {
    excludedEntityIds?: ReadonlySet<string>
    /**
     * Opt-in: "offline" è una notifica solo per un dispositivo scelto nel
     * wizard. Un'entità nascosta non deve nemmeno farsi sentire quando cade.
     * Assente = nessun filtro (compatibilità per i chiamanti puri).
     */
    isConfigured?: (entityId: string) => boolean
    guestMode?: boolean
    /** Ora di riferimento per le regole notturne (default: adesso). */
    now?: Date
  } = {},
): HANotification[] {
  const notifications: HANotification[] = []

  for (const [entityId, entity] of Object.entries(entities)) {
      if (options.guestMode && isPersonalEntity(entity)) continue
      // ── HA persistent notifications ──────────────────────────────
      if (entityId.startsWith('persistent_notification.') && entity.state !== 'dismissed') {
        notifications.push({
          id: entityId,
          type: 'system',
          title: (entity.attributes?.title as string | undefined) ?? 'Notifica',
          message: (entity.attributes?.message as string | undefined),
          entityId,
          severity: 'info',
        })
        continue
      }

      // Stesse P0 del composer: ciò che «Adesso» riassume in «Altri N avvisi» si ritrova qui.
      if (entityId.startsWith('alarm_control_panel.') && entity.state === 'triggered') {
        notifications.push({ id: `safety-${entityId}`, type: 'safety', title: entityName(entity), message: 'Allarme in corso', entityId, severity: 'critical' })
      }
      if (entityId.startsWith('siren.') && entity.state === 'on') {
        notifications.push({ id: `safety-${entityId}`, type: 'safety', title: entityName(entity), message: 'Sirena attiva', entityId, severity: 'critical' })
      }
      // Come nel composer: di giorno una serratura aperta è normale, di notte è un avviso.
      if (entityId.startsWith('lock.') && entity.state === 'unlocked' && isNight(options.now ?? new Date())) {
        notifications.push({ id: `lock-${entityId}`, type: 'safety', title: entityName(entity), message: 'Serratura aperta di notte', entityId, severity: 'warning' })
      }

      const deviceClass = String(entity.attributes?.device_class ?? '')
      if (
        entityId.startsWith('binary_sensor.')
        && entity.state === 'on'
        && ['smoke', 'gas', 'carbon_monoxide', 'moisture', 'heat', 'safety', 'problem'].includes(deviceClass)
      ) {
        const friendlyName = entityName(entity)
        notifications.push({
          id: `safety-${entityId}`,
          type: 'safety',
          title: friendlyName,
          message: deviceClass === 'problem' ? 'Il dispositivo segnala un problema' : deviceClass === 'moisture' ? 'Possibile perdita d’acqua' : 'Sensore di sicurezza attivo',
          entityId,
          severity: deviceClass === 'problem' ? 'warning' : 'critical',
        })
      }

      if (
        entityId.startsWith('binary_sensor.')
        && entity.state === 'on'
        && OPENING_CLASSES.has(deviceClass)
      ) {
        notifications.push({
          id: `opening-${entityId}`,
          type: 'safety',
          title: entityName(entity),
          message: 'Porta o finestra aperta',
          entityId,
          severity: 'warning',
        })
      }

      // ── Unavailable entities (skip helpers and hidden) ───────────
      if (
        !options.excludedEntityIds?.has(entityId) &&
        (options.isConfigured?.(entityId) ?? true) &&
        isRelevantUnavailableEntity(entity) &&
        !entityId.startsWith('persistent_notification.') &&
        !entityId.startsWith('input_') &&
        !entityId.startsWith('group.') &&
        !entityId.startsWith('zone.')
      ) {
        const friendlyName = entityName(entity)
        notifications.push({
          id: `offline-${entityId}`,
          type: 'offline',
          title: `${friendlyName} offline`,
          message: 'Dispositivo non raggiungibile',
          entityId,
          severity: 'warning',
        })
        continue
      }

      // ── Low battery ───────────────────────────────────────────────
      const batteryRaw = entity.attributes?.battery_level
        ?? entity.attributes?.battery
        ?? (deviceClass === 'battery' ? entity.state : undefined)
      const parsedBattery = batteryRaw === undefined ? NaN : Number(batteryRaw)
      const batteryLevel = Number.isFinite(parsedBattery) ? parsedBattery : undefined
      // Battery sensors are commonly registry diagnostics. Their standalone
      // card stays hidden, while a genuinely low value remains proactive.
      if (batteryLevel !== undefined && batteryLevel < 20) {
        const friendlyName = entityName(entity)
        notifications.push({
          id: `battery-${entityId}`,
          type: 'battery',
          title: `${friendlyName} — batteria bassa`,
          message: `${batteryLevel}% rimanente`,
          entityId,
          severity: batteryLevel < 10 ? 'critical' : 'warning',
        })
      }
  }

  // Sort: critical first, then warnings, then info
  const order: Record<string, number> = { critical: 0, warning: 1, info: 2 }
  return notifications.sort((a, b) => order[a.severity] - order[b.severity])
}

export function useNotifications(): HANotification[] {
  const guestMode = useGuestMode()
  const entities = useEntityStore((s) => s.entities)
  const episodes = useEntityStore((state) => state.criticalEpisodes)
  const excludedEntityIds = useDashboardEntityCuration()
  const overrides = useTabletLayout('home').data?.deviceOverrides
  return useMemo(
    () => notificationsFromEntities(withRetainedCriticalEntities(entities, episodes), {
      excludedEntityIds,
      isConfigured: (entityId) => isConfiguredEntity(entityId, overrides),
      guestMode,
    }),
    [entities, episodes, excludedEntityIds, overrides, guestMode],
  )
}
