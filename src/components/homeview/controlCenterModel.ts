import type { HANotification } from '../../hooks/useNotifications'

/** Notifiche raggruppate per sorgente (ADR §1.4), nell'ordine di importanza. */
export const NOTIFICATION_GROUPS: { type: HANotification['type']; label: string }[] = [
  { type: 'safety', label: 'Sicurezza' },
  { type: 'offline', label: 'Non raggiungibili' },
  { type: 'battery', label: 'Batterie' },
  { type: 'system', label: 'Sistema' },
]

export interface NotificationGroup {
  type: HANotification['type']
  label: string
  items: HANotification[]
}

export function groupNotifications(notifications: readonly HANotification[]): NotificationGroup[] {
  return NOTIFICATION_GROUPS
    .map(({ type, label }) => ({ type, label, items: notifications.filter((n) => n.type === type) }))
    .filter((group) => group.items.length > 0)
}

/** Quante notifiche per gruppo prima di «Mostra tutte». */
export const GROUP_PREVIEW = 4

/** Righe visibili di un gruppo: le prime {@link GROUP_PREVIEW}, oppure tutte se il gruppo è aperto. */
export function visibleNotifications(group: NotificationGroup, expanded: ReadonlySet<string>): HANotification[] {
  return expanded.has(group.type) ? group.items : group.items.slice(0, GROUP_PREVIEW)
}

/** Etichetta del pulsante Controlli quando ci sono notifiche. */
export function controlsLabel(count: number): string {
  return count > 0 ? `Apri i Controlli, ${count} ${count === 1 ? 'notifica' : 'notifiche'}` : 'Apri i Controlli'
}

export const BRIGHTNESS_MIN = 10
export const BRIGHTNESS_MAX = 255
export const CLEAN_SCREEN_MS = 30_000
