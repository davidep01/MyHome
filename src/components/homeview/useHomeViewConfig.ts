import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, request, screensaverApi, type HomeViewConfig, type TabletDashboardLayout } from '../../api/backend'
import { isEntityActive, rankBentoEntities } from '../../lib/bentoHome'
import { readUsage, usageScore } from '../../lib/cardUsage'
import { selectDashboardCameraIds } from '../../lib/dashboardSelection'
import { entityName } from '../../lib/entityCard'
import { isDashboardCardEntity } from '../../lib/entityVisibility'
import { seedHomeView } from '../../lib/homeView/seed'
import { useEntityStore } from '../../store/entities'
import { getKioskDeviceId } from '../../lib/kioskDevice'
import { writeCachedLayout } from '../../lib/tabletLayoutCache'
import { bentoLayout } from '../../lib/bentoHome'
import { isRenderableDomain } from '../home/layers/makeRoomEntity'

function computeSeed(layout: TabletDashboardLayout, hasPhotos: boolean): HomeViewConfig {
  const { entities } = useEntityStore.getState()
  const overrides = layout.deviceOverrides
  const nowMs = Date.now()
  const usage = readUsage()
  const ids = Object.keys(entities).filter((id) => isDashboardCardEntity(id, overrides) && isRenderableDomain(id) && !layout.hiddenEntities?.includes(id) && overrides?.[id]?.hero !== 'never')
  const learnedOrder = rankBentoEntities(ids, {
    nameOf: (id) => entityName(entities[id] as Parameters<typeof entityName>[0], overrides?.[id]?.label),
    usageOf: (id) => usageScore(usage[id], nowMs),
    activeOf: (id) => isEntityActive(entities[id]),
  })
  const preferredCameraIds = (layout.doorbells ?? [])
    .filter((doorbell) => doorbell.active !== false && doorbell.cameraEntityId)
    .map((doorbell) => doorbell.cameraEntityId!)
  const spans = bentoLayout(learnedOrder.length).spans
  return seedHomeView({
    groupIds: layout.groups.map((g) => g.id),
    currentSpanOf: (id) => spans[learnedOrder.indexOf(id)],
    entityIds: ids,
    deviceOverrides: overrides,
    learnedOrder,
    hasPhotos,
    cameraIds: selectDashboardCameraIds(entities, {
      hiddenEntities: layout.hiddenEntities,
      overrides,
      preferredEntityIds: preferredCameraIds,
      limit: 4,
    }),
  })
}

/**
 * Configurazione Home View del kiosk. Se il backend non l'ha ancora (`homeView`
 * assente = non migrata) calcola il seme IN MEMORIA con `seedHomeView` partendo
 * dall'ordine appreso (lo stesso rank di `useComposedHome`) e lo persiste: la
 * scrittura usa il CAS del backend; un conflitto rilegge il seme vincente. Il seme si calcola una volta sola, a
 * entità idratate, così non cambia a ogni delta.
 */
const migrationAttempts = new Map<number, number>()

export function useHomeViewConfig(layout: TabletDashboardLayout | undefined, persist = false): HomeViewConfig | undefined {
  const qc = useQueryClient()
  const stored = layout?.homeView
  const needsSeed = Boolean(layout) && !stored
  const hydrated = useEntityStore((state) => state.hydrated)
  const photos = useQuery({
    queryKey: ['screensaver-photos'],
    queryFn: screensaverApi.list,
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: needsSeed,
  })
  const ready = needsSeed && hydrated && !photos.isPending

  // Calcolato una volta sola, quando tutto è pronto: nessuna dipendenza dai delta delle entità né dai refetch del layout.
  const hasPhotos = (photos.data?.photos?.length ?? 0) > 0
  const seed = useMemo<HomeViewConfig | undefined>(
    () => (ready && layout ? computeSeed(layout, hasPhotos) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- il seme si fissa quando `ready` scatta
    [ready],
  )

  useEffect(() => {
    if (!persist || !seed || stored || !layout || layout.source === 'cache') return
    const guestId = layout.kiosk?.guestModeEntityId
    if (guestId && useEntityStore.getState().entities[guestId]?.state === 'on') return
    const version = layout.layoutVersion
    const now = Date.now()
    if (now - (migrationAttempts.get(version) ?? 0) < 60_000) return
    migrationAttempts.set(version, now)
    void request<TabletDashboardLayout>('/layout/home', {
      method: 'PUT', headers: { 'X-MyHome-Device': getKioskDeviceId() },
      body: JSON.stringify({ homeView: seed, layoutVersion: version }),
    }).then((updated) => {
      qc.setQueryData(['tablet-layout', 'home'], updated)
      writeCachedLayout('home', updated)
    }).catch((failure) => {
      // Un altro schermo ha vinto il CAS: si usa il suo seme, mai un retry cieco.
      if (failure instanceof ApiError && failure.status === 409) void qc.invalidateQueries({ queryKey: ['tablet-layout', 'home'] })
      // Sola lettura/offline: il seme resta utilizzabile in memoria.
    })
  }, [seed, stored, layout, qc, persist])

  return stored ?? seed
}
