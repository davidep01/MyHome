import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { HassEntity } from 'home-assistant-js-websocket'
import { ApiError, request, type HomeViewConfig, type TabletDashboardLayout } from '../../api/backend'
import { useAreaIndex } from '../../hooks/useAreaIndex'
import { getKioskDeviceId } from '../../lib/kioskDevice'
import { rememberFavoriteAreas } from '../../lib/homeView/favorites'
import { writeCachedLayout } from '../../lib/tabletLayoutCache'
import { useEntityStore } from '../../store/entities'

const RETRY_MS = 60_000
const attempts = new Map<number, number>()

/**
 * Decide se e cosa scrivere, PURA: `null` = niente da fare. Mai in modalità ospiti,
 * mai da un layout di cache, mai prima che registry ed entità siano pronti; solo i
 * preferiti presenti e ancora senza stanza (vedi `rememberFavoriteAreas`).
 */
export function planFavoriteAreaWrite({ layout, ready, hydrated, guest, entities, areaIdOf }: {
  layout: TabletDashboardLayout | undefined
  ready: boolean
  hydrated: boolean
  guest: boolean
  entities: Record<string, HassEntity | undefined>
  areaIdOf: (entityId: string) => string | undefined
}): HomeViewConfig | null {
  const stored = layout?.homeView
  if (!stored || !ready || !hydrated || guest || layout.source === 'cache') return null
  const groups = new Map(layout.groups.map((group) => [`group:${group.id}`, group.entityIds]))
  // Solo preferiti presenti: per un'entità sparita la stanza ricordata è l'unica verità.
  const areaOf = (id: string) => {
    const member = groups.has(id) ? groups.get(id)?.find((m) => entities[m]) : id
    return member && entities[member] ? areaIdOf(member) : undefined
  }
  const favorites = rememberFavoriteAreas(stored.favorites, areaOf)
  return favorites ? { ...stored, favorites } : null
}

/**
 * Ricorda su ogni preferito la stanza in cui si trova (`areaId`), così un'entità che
 * sparisce da HA resta nella sua sezione e non fa scorrere le vicine (kiosk e TV).
 * Scrive una volta per preferito, con il CAS del backend: un 409 si risolve rileggendo.
 * È una scrittura di fondo: un rifiuto non svuota la cache offline e si riprova dopo 60 s.
 */
export function useFavoriteAreaMemory(layout: TabletDashboardLayout | undefined, guest: boolean): void {
  const qc = useQueryClient()
  const index = useAreaIndex(layout?.deviceOverrides)
  const hydrated = useEntityStore((state) => state.hydrated)
  const [retryTick, setRetryTick] = useState(0)

  useEffect(() => {
    const homeView = planFavoriteAreaWrite({ layout, ready: index.ready, hydrated, guest,
      entities: useEntityStore.getState().entities, areaIdOf: index.areaIdOf })
    if (!homeView || !layout) return
    const version = layout.layoutVersion
    const now = Date.now()
    if (now - (attempts.get(version) ?? 0) < RETRY_MS) return
    attempts.set(version, now)
    let retry: ReturnType<typeof setTimeout> | undefined
    void request<TabletDashboardLayout>('/layout/home', {
      method: 'PUT', background: true, headers: { 'X-MyHome-Device': getKioskDeviceId() },
      body: JSON.stringify({ homeView, layoutVersion: version }),
    }).then((updated) => {
      qc.setQueryData(['tablet-layout', 'home'], updated)
      writeCachedLayout('home', updated)
    }).catch((failure) => {
      if (failure instanceof ApiError && failure.status === 409) { void qc.invalidateQueries({ queryKey: ['tablet-layout', 'home'] }); return }
      // Rete, sola lettura, tablet non ancora registrato: si riprova più tardi.
      attempts.delete(version)
      retry = setTimeout(() => setRetryTick((tick) => tick + 1), RETRY_MS)
    })
    return () => { if (retry) clearTimeout(retry) }
  }, [layout, index, hydrated, guest, qc, retryTick])
}
