import { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, request, type HomeViewConfig, type TabletDashboardLayout } from '../api/backend'
import { getKioskDeviceId } from '../lib/kioskDevice'
import { writeCachedLayout } from '../lib/tabletLayoutCache'
import { useTabletLayout } from './useTabletLayout'
import { useHomeViewConfig } from '../components/homeview/useHomeViewConfig'

/** Un solo canale CAS per tutti gli editor: un conflitto ricarica, mai riscrive in automatico. */
export function useHomeViewEditor() {
  const { data: layout } = useTabletLayout()
  const config = useHomeViewConfig(layout)
  const qc = useQueryClient()
  const busy = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = useCallback(async (patch: Partial<HomeViewConfig>, expectedVersion = layout?.layoutVersion): Promise<boolean> => {
    if (!config || expectedVersion === undefined || busy.current) return false
    busy.current = true
    setSaving(true)
    setError(null)
    try {
      const updated = await request<TabletDashboardLayout>('/layout/home', {
        method: 'PUT',
        headers: { 'X-MyHome-Device': getKioskDeviceId() },
        body: JSON.stringify({ layoutVersion: expectedVersion, homeView: { ...config, ...patch } }),
      })
      qc.setQueryData(['tablet-layout', 'home'], updated)
      writeCachedLayout('home', updated)
      void qc.invalidateQueries({ queryKey: ['config'] })
      return true
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409) {
        await qc.invalidateQueries({ queryKey: ['tablet-layout', 'home'] })
        setError('La configurazione è cambiata su un altro schermo. Riapri l’editor e riprova sulle scelte aggiornate.')
      } else setError(failure instanceof Error ? failure.message : 'Modifica non salvata. Riprova.')
      return false
    } finally {
      busy.current = false
      setSaving(false)
    }
  }, [config, layout?.layoutVersion, qc])
  return { config, saving, error, save, layoutVersion: layout?.layoutVersion }
}
