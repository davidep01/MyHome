import { useQuery } from '@tanstack/react-query'
import { calendarApi } from '../../../api/backend'
import { useClock } from '../../../hooks/useClock'
import { useCurrentWeather } from '../../../hooks/useWeather'
import { useGuestMode } from '../../../hooks/useGuestMode'
import { isPersonalEntity } from '../../../lib/guestMode'
import { buildModularWidgets } from '../../../lib/homeView/modularWidgets'
import { useEntityStore } from '../../../store/entities'
import { useUIStore } from '../../../store/ui'
import { useHomeViewStore } from '../../../store/homeView'
import { useDimThrottle } from '../useDimThrottle'
import type { FaceRenderProps } from './types'

export function ModularFace({ face, density, dim }: FaceRenderProps) {
  const entities = useEntityStore((s) => s.entities)
  const weather = useCurrentWeather()
  const guest = useGuestMode()
  const { now } = useClock()
  const calendar = useQuery({ queryKey: ['calendar-events'], queryFn: calendarApi.events, staleTime: 300_000, enabled: !guest && Boolean(face.widgets?.includes('calendar')) })
  const live = buildModularWidgets({ widgets: face.widgets, entities, now: now.getTime(), guest, weather: weather.data, events: calendar.data?.events })
  const widgets = useDimThrottle(live, dim).filter((widget) => !guest || (widget.id !== 'calendar' && (!widget.entityId || !isPersonalEntity(entities[widget.entityId] ?? widget.entityId))))
  const open = (id?: string) => {
    useHomeViewStore.getState().navigate('home')
    if (id) useUIStore.getState().setSelectedEntity(id)
  }
  return <div className="hv-face hv-face--modular" data-density={density}>
    <div className="hv-info-grid">
      {widgets.map((widget, index) => <button key={`${widget.id}-${index}`} type="button" className="hv-info-widget" onClick={() => open(widget.entityId)} aria-label={`${widget.label}: ${widget.value}. Apri nella Casa`}>
        <span className="hv-info-label">{widget.label}</span>
        <strong className="hv-info-value">{widget.value}</strong>
        {widget.detail && <span className="hv-info-detail">{widget.detail}</span>}
      </button>)}
    </div>
  </div>
}
