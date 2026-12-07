import { useCurrentWeather } from '../../../hooks/useWeather'
import { WeatherIcon } from '../../weather/WeatherIcon'
import type { FaceRenderProps } from './types'

/** Quadrante Meteo: temperatura grande, descrizione, città. Montato solo se il dato esiste (vedi useFaceAvailability). */
export function WeatherFace({ density }: FaceRenderProps) {
  const { data } = useCurrentWeather()
  if (!data) return null
  return (
    <div className="hv-face hv-face-weather" data-density={density} role="img" aria-label={`${data.city ? `${data.city}: ` : ''}${Math.round(data.temp)}°, ${data.description}`}>
      <WeatherIcon code={data.icon} size={96} className="hv-weather-icon" />
      <span className="hv-weather-temp">{Math.round(data.temp)}°</span>
      <span className="hv-weather-desc">{data.description}</span>
      <span className="hv-clock-date">{[data.city, `Percepita ${Math.round(data.feels_like)}°`, `Umidità ${Math.round(data.humidity)}%`].filter(Boolean).join(' · ')}</span>
    </div>
  )
}
