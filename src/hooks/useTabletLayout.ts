import { useQuery } from '@tanstack/react-query'
import { layoutApi, type TabletDashboardLayout } from '../api/backend'

import { clearTabletLayoutCache, layoutCacheEpoch, readCachedLayout, temporaryLayoutFailure, writeCachedLayout } from '../lib/tabletLayoutCache'
import { ApiError } from '../api/backend'

async function fetchLayoutWithFallback(dashboardId: string): Promise<TabletDashboardLayout> {
  const epoch = layoutCacheEpoch()
  try {
    const layout = await layoutApi.get(dashboardId)
    writeCachedLayout(dashboardId, layout, epoch)
    return layout
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) {
      if (error.status === 401 || error.status === 403) clearTabletLayoutCache()
      throw error
    }
    if (epoch !== layoutCacheEpoch() || !temporaryLayoutFailure(error)) throw error
    const cached = readCachedLayout(dashboardId)
    if (cached) return cached
    throw error
  }
}

export function useTabletLayout(dashboardId = 'home') {
  return useQuery({
    queryKey: ['tablet-layout', dashboardId],
    queryFn: () => fetchLayoutWithFallback(dashboardId),
    staleTime: 2000,
    // Rete di sicurezza: la config arriva via SSE (useConfigSync invalida
    // 'tablet-layout' su 'config' e su 'ready', quindi anche a ogni riconnessione
    // di EventSource, che si riconnette da solo). Il poll copre solo SSE bloccato
    // in silenzio; in background (documento nascosto) non serve: al ritorno
    // refetchOnWindowFocus riallinea.
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })
}
