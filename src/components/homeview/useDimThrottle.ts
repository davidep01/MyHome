import { useEffect, useRef, useState } from 'react'
import { startMinuteRefresh } from './minuteRefresh'

/** Con `dim` il valore cambia al massimo una volta al minuto; altrimenti è sempre quello vivo. */
export function useDimThrottle<T>(value: T, dim: boolean): T {
  const latest = useRef(value)
  useEffect(() => { latest.current = value })
  const [held, setHeld] = useState(value)
  useEffect(() => (dim ? startMinuteRefresh(() => latest.current, setHeld) : undefined), [dim])
  return dim ? held : value
}
