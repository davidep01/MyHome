import { useEffect, useState } from 'react'
import type { HomeViewConfig } from '../api/backend'
import { nightByLux, nightRendering } from '../lib/nightRender'
import { useHomeViewStore } from '../store/homeView'
import { useThemeStore } from '../store/theme'

/** Preferenze per dispositivo sopra quelle della casa; lux già raccolti da useAutoTheme. */
export function useTileAppearance(config: HomeViewConfig | undefined, deviceId: string) {
  const [darkRoom, setDarkRoom] = useState(() => nightByLux(false, useThemeStore.getState().lastLux))
  const mode = useHomeViewStore((s) => s.presence.mode)
  const surface = useHomeViewStore((s) => s.presence.surface)
  useEffect(() => useThemeStore.subscribe((s, prev) => {
    if (s.lastLux !== prev.lastLux) setDarkRoom((current) => nightByLux(current, s.lastLux))
  }), [])
  const device = config?.devices?.[deviceId]
  return {
    appearance: device?.appearance ?? config?.appearance ?? 'auto',
    tint: device?.tint ?? config?.tint ?? 'blue',
    night: nightRendering(config?.night, darkRoom, mode, surface),
  }
}
