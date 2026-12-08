import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, request, type TabletDashboardLayout } from '../../api/backend'
import { useAreaIndex } from '../../hooks/useAreaIndex'
import { getKioskDeviceId } from '../../lib/kioskDevice'
import { rememberFavoriteAreas } from '../../lib/homeView/favorites'
import { writeCachedLayout } from '../../lib/tabletLayoutCache'
import { useEntityStore } from '../../store/entities'

const attempts = new Map<number, number>()

/**
 * Ricorda su ogni preferito la stanza in cui si trova adesso (`areaId`), così un'entità
 * che sparisce da HA resta nella sua sezione e non fa scorrere le vicine (kiosk e TV).
 * Scrive solo quando qualcosa cambia, con il CAS del backend: tutti i tablet calcolano
 * lo stesso risultato, quindi un conflitto si risolve rileggendo, mai riscrivendo.
 */
export function useFavoriteAreaMemory(layout: TabletDashboardLayout | undefined, guest: boolean): void {
  const qc = useQueryClient()
  const index = useAreaIndex(layout?.deviceOverrides)
  const hydrated = useEntityStore((state) => state.hydrated)

  useEffect(() => {
    const stored = layout?.homeView
    if (!stored || !index.ready || !hydrated || guest || layout.source === 'cache') return
    const { entities } = useEntityStore.getState()
    const groups = new Map(layout.groups.map((group) => [`group:${group.id}`, group.entityIds]))
    // Solo preferiti presenti: per un'entità sparita la stanza ricordata è l'unica verità.
    const areaOf = (id: string) => {
      const member = groups.has(id) ? groups.get(id)?.find((m) => entities[m]) : id
      return member && entities[member] ? index.areaIdOf(member) : undefined
    }
    const favorites = rememberFavoriteAreas(stored.favorites, areaOf)
    if (!favorites) return
    const version = layout.layoutVersion
    const now = Date.now()
    if (now - (attempts.get(version) ?? 0) < 60_000) return
    attempts.set(version, now)
    void request<TabletDashboardLayout>('/layout/home', {
      method: 'PUT', headers: { 'X-MyHome-Device': getKioskDeviceId() },
      body: JSON.stringify({ homeView: { ...stored, favorites }, layoutVersion: version }),
    }).then((updated) => {
      qc.setQueryData(['tablet-layout', 'home'], updated)
      writeCachedLayout('home', updated)
    }).catch((failure) => {
      if (failure instanceof ApiError && failure.status === 409) void qc.invalidateQueries({ queryKey: ['tablet-layout', 'home'] })
      // Sola lettura/offline: la stanza si ricorderà al prossimo layout.
    })
  }, [layout, index, hydrated, guest, qc])
}
