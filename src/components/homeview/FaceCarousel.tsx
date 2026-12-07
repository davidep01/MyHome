import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useMotionValue, useReducedMotion, type PanInfo } from 'framer-motion'
import type { FaceConfig } from '../../api/backend'
import { sizeClass, type SizeClass } from '../../lib/homeView/faces'
import { faceAriaLabel } from './faceLabels'
import { mountedIndices, snapIndex } from './carouselMath'

/** Molla dello snap: la stessa famiglia del resto dell'app (stiffness 400 / damping 30). */
const SNAP_SPRING = { type: 'spring', stiffness: 400, damping: 30 } as const

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)))
}

/**
 * Carosello dei quadranti (ADR HomeView §1.1): un quadrante per pagina, `drag`
 * orizzontale di Framer Motion su `translateX` con snap. Restano montati solo il
 * quadrante corrente e i due vicini. Nessun blur durante il drag; con
 * `prefers-reduced-motion` il cambio pagina è istantaneo. Frecce ←/→ da tastiera.
 */
export function FaceCarousel({
  faces,
  index,
  onIndexChange,
  renderFace,
  keyboard = true,
}: {
  faces: readonly FaceConfig[]
  index: number
  onIndexChange: (index: number) => void
  renderFace: (face: FaceConfig, ctx: { active: boolean; sizeClass: SizeClass }) => ReactNode
  /** false mentre un dettaglio o il Centro di controllo sono aperti. */
  keyboard?: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const x = useMotionValue(0)
  const reduce = useReducedMotion()
  const dragging = useRef(false)
  const placed = useRef(false)
  const count = faces.length
  const current = Math.min(Math.max(index, 0), Math.max(0, count - 1))

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const measure = () => setBox((prev) => (prev.w === el.clientWidth && prev.h === el.clientHeight ? prev : { w: el.clientWidth, h: el.clientHeight }))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Posiziona il track sulla pagina corrente: istantaneo al primo posizionamento e con reduced-motion.
  useEffect(() => {
    const target = -current * box.w
    if (reduce || !placed.current || box.w === 0) {
      x.set(target)
      placed.current = box.w > 0
      return
    }
    const controls = animate(x, target, SNAP_SPRING)
    return () => controls.stop()
  }, [current, box.w, reduce, x])

  useEffect(() => {
    if (!keyboard || count < 2) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return
      if (event.key === 'ArrowLeft' && current > 0) { event.preventDefault(); onIndexChange(current - 1) }
      else if (event.key === 'ArrowRight' && current < count - 1) { event.preventDefault(); onIndexChange(current + 1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keyboard, count, current, onIndexChange])

  const onDragEnd = (_: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) => {
    window.setTimeout(() => { dragging.current = false }, 60)
    const next = snapIndex({ index: current, offsetX: info.offset.x, velocityX: info.velocity.x, width: box.w, count })
    if (next !== current) onIndexChange(next)
    else if (reduce) x.set(-current * box.w)
    else animate(x, -current * box.w, SNAP_SPRING)
  }

  const cls = sizeClass(box.w, box.h)
  return (
    <div
      ref={rootRef}
      role="group"
      aria-roledescription="carosello"
      aria-label="Quadranti"
      className="hv-carousel"
      // Un trascinamento non deve diventare un tocco sulla tessera sotto il dito.
      onClickCapture={(event) => { if (dragging.current) { event.preventDefault(); event.stopPropagation() } }}
    >
      <motion.div
        className="hv-track"
        style={{ x }}
        drag={count > 1 ? 'x' : false}
        dragMomentum={false}
        dragElastic={0.12}
        dragConstraints={{ left: -Math.min(count - 1, current + 1) * box.w, right: -Math.max(0, current - 1) * box.w }}
        onDragStart={() => { dragging.current = true }}
        onDragEnd={onDragEnd}
      >
        {mountedIndices(current, count).map((i) => (
          <div
            key={faces[i].id}
            role="group"
            aria-roledescription="quadrante"
            aria-label={faceAriaLabel(faces[i], i, count)}
            aria-hidden={i === current ? undefined : true}
            inert={i === current ? undefined : true}
            className="hv-page"
            style={{ left: `${i * 100}%` }}
            data-active={i === current ? 'true' : 'false'}
          >
            {renderFace(faces[i], { active: i === current, sizeClass: cls })}
          </div>
        ))}
      </motion.div>
    </div>
  )
}
