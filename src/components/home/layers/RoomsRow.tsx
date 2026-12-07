import { createElement, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, House, LayoutGrid } from 'lucide-react'
import { framerSpring } from '../../../design/tokens'
import { roomGlyph } from '../../../lib/roomIcon'
import { useRoomsOverview, type RoomOverview } from '../../../hooks/useRoomsOverview'
import { ACTIVITY_META } from './roomActivity'
import { cn } from '../../../lib/utils'
import { roomSummary } from '../../../lib/roomSummary'
import type { DeviceOverride } from '../../../api/backend'

export interface RoomTarget {
  key: string
  title: string
  entityIds: string[]
}

/**
 * Strato 3 — Stanze: l'inventario completo dietro un tap. Ogni chip mostra il
 * glifo della stanza; quando la stanza "fa" qualcosa, il glifo lascia il posto
 * all'icona animata dell'attività dominante (musica, calore, luci…) con un
 * piccolo pop. Il pulsante griglia apre il catalogo zoom-out.
 */
export function RoomsRow({
  hiddenEntities,
  overrides,
  onOpen,
  onZoomOut,
  activeRoomKey,
  onHome,
}: {
  hiddenEntities?: string[]
  overrides?: Record<string, DeviceOverride>
  onOpen: (room: RoomTarget) => void
  onZoomOut?: () => void
  activeRoomKey?: string | null
  onHome?: () => void
}) {
  const { rooms } = useRoomsOverview({ hiddenEntities, overrides })
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  const updateEdges = useCallback(() => {
    const node = scrollerRef.current
    if (!node) return
    const next = {
      left: node.scrollLeft > 2,
      right: node.scrollLeft + node.clientWidth < node.scrollWidth - 2,
    }
    setEdges((current) => current.left === next.left && current.right === next.right ? current : next)
  }, [])

  useEffect(() => {
    const node = scrollerRef.current
    if (!node) return
    const frame = requestAnimationFrame(updateEdges)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateEdges)
    observer?.observe(node)
    window.addEventListener('resize', updateEdges)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', updateEdges)
    }
  }, [rooms, updateEdges])

  if (rooms.length === 0) return null

  return (
    <section className="shrink-0">
      <div className="relative -mx-1">
        <div
          ref={scrollerRef}
          onScroll={updateEdges}
          className="flex snap-x snap-proximity scroll-px-1 gap-2 overflow-x-auto overscroll-x-contain px-1 pb-1 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Stanze della casa, scorri orizzontalmente per visualizzarle tutte"
        >
          {onZoomOut && (
            <button
              type="button"
              onClick={onZoomOut}
              className="tap-target flex min-h-[48px] min-w-[48px] shrink-0 snap-start items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--fill-subtle)] text-[var(--action-blue)] transition active:scale-95"
              aria-label="Apri la panoramica delle stanze"
              title="Panoramica stanze"
            >
              <LayoutGrid size={18} aria-hidden="true" />
            </button>
          )}
          {activeRoomKey && onHome && (
            <button
              type="button"
              onClick={onHome}
              className="flex min-h-[48px] shrink-0 snap-start items-center gap-2 rounded-full border border-[var(--hairline)] bg-[var(--fill-subtle)] px-4 text-[15px] font-semibold text-[var(--action-blue)] transition active:scale-95"
              aria-label="Torna alla Casa"
            >
              <House size={17} aria-hidden="true" />
              Casa
            </button>
          )}
          {rooms.map((room) => (
            <RoomChip key={room.key} room={room} active={activeRoomKey === room.key} onOpen={onOpen} />
          ))}
        </div>
        {edges.left && (
          <div className="pointer-events-none absolute inset-y-0 left-0 flex w-8 items-center justify-start bg-gradient-to-r from-[#f5f5f7] via-[#f5f5f7]/80 to-transparent dark:from-black dark:via-black/80" aria-hidden="true">
            <ChevronLeft size={15} className="text-black/25 dark:text-white/28" />
          </div>
        )}
        {edges.right && (
          <div className="pointer-events-none absolute inset-y-0 right-0 flex w-9 items-center justify-end bg-gradient-to-l from-[#f5f5f7] via-[#f5f5f7]/80 to-transparent dark:from-black dark:via-black/80" aria-hidden="true">
            <ChevronRight size={15} className="text-black/25 dark:text-white/28" />
          </div>
        )}
      </div>
    </section>
  )
}

function RoomChip({ room, active, onOpen }: { room: RoomOverview; active: boolean; onOpen: (room: RoomTarget) => void }) {
  const meta = room.activity ? ACTIVITY_META[room.activity] : null
  // Icona risolta a runtime → createElement (stesso idioma di DynamicIcon).
  const icon = createElement(meta?.Icon ?? roomGlyph(room.title), { size: 18 })

  return (
    <button
      type="button"
      onClick={() => onOpen({ key: room.key, title: room.title, entityIds: room.entityIds })}
      className={cn(
        'flex min-h-[48px] max-w-[calc(100vw-48px)] shrink-0 snap-start items-center gap-2.5 rounded-full border py-1.5 pl-2 pr-4 text-[15px] font-semibold backdrop-blur-xl transition active:scale-95',
        active
          ? 'border-[var(--action-blue)] bg-[var(--fill-muted)] text-[var(--action-blue)]'
          : 'border-[var(--hairline)] bg-[var(--fill-subtle)] text-[var(--ink)]',
      )}
      aria-label={`${room.title}, ${roomSummary(room)}`}
    >
      <span
        className={cn('flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-300', meta && 'ai-active')}
        style={{
          background: meta ? meta.tone.bg : 'var(--fill-subtle)',
          color: meta ? meta.tone.color : 'var(--ink-tertiary)',
        }}
        title={meta?.label}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={room.activity ?? 'glyph'}
            className="flex"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={framerSpring}
          >
            {icon}
          </motion.span>
        </AnimatePresence>
      </span>
      <span className="flex min-w-0 max-w-[min(44vw,220px)] flex-col items-start text-left">
        <span className="max-w-full truncate leading-tight">{room.title}</span>
        <span className={cn('max-w-full truncate text-[12px] font-normal leading-tight', active ? 'text-current' : 'text-[var(--ink-secondary)]')}>{roomSummary(room)}</span>
      </span>
    </button>
  )
}
