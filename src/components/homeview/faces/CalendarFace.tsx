import { useQuery } from '@tanstack/react-query'
import { calendarApi } from '../../../api/backend'
import type { FaceRenderProps } from './types'

const MAX_EVENTS = 6

function when(start: string, allDay: boolean): string {
  const d = new Date(start)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })
  return allDay ? day : `${day} · ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`
}

/** Quadrante Agenda: i prossimi appuntamenti del calendario collegato. Montato solo se il calendario è configurato e ha eventi. */
export function CalendarFace({ density }: FaceRenderProps) {
  const { data } = useQuery({ queryKey: ['calendar-events'], queryFn: calendarApi.events, staleTime: 5 * 60_000, retry: 1 })
  const events = (data?.events ?? []).slice(0, MAX_EVENTS)
  if (events.length === 0) return null
  return (
    <div className="hv-face hv-face-calendar" data-density={density}>
      <ul className="hv-agenda" aria-label="Prossimi appuntamenti">
        {events.map((event) => (
          <li key={event.id} className="hv-agenda-row">
            <span className="hv-agenda-when">{when(event.start, event.allDay)}</span>
            <span className="hv-agenda-title">{event.title}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
