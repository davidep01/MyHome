import { useCallback, useRef, useState } from 'react'
import '../../styles/hv-control.css'
import { Lightbulb, MonitorOff, Sparkles, SunMedium } from 'lucide-react'
import { useNotifications } from '../../hooks/useNotifications'
import { useAllLightsOff } from '../../hooks/useAllLightsOff'
import { useAreaIndex } from '../../hooks/useAreaIndex'
import { useScenes } from '../../hooks/useScenes'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { useActionFeedback } from '../../hooks/useActionFeedback'
import { useHaptic } from '../../hooks/useHaptic'
import { callService } from '../../api/ha-websocket'
import { computeInsights, type Insight } from '../../lib/insights'
import { performEntityAction } from '../../lib/entityActions'
import { executeKioskCommand } from '../../lib/kioskDevice'
import { useEntityStore } from '../../store/entities'
import { useFullyKioskStore } from '../../store/fullyKiosk'
import { useThemeStore, type ThemeMode } from '../../store/theme'
import { useUIStore } from '../../store/ui'
import { cn } from '../../lib/utils'
import { GuestModeButton } from './GuestModeButton'
import { SceneRow } from '../layout/SceneRow'
import { BRIGHTNESS_MAX, BRIGHTNESS_MIN, GROUP_PREVIEW, groupNotifications, visibleNotifications } from './controlCenterModel'

const nowMs = () => Date.now()

const THEME_CHOICES: { mode: ThemeMode; label: string }[] = [
  { mode: 'light', label: 'Chiaro' },
  { mode: 'dark', label: 'Scuro' },
  { mode: 'auto', label: 'Automatico' },
]

/**
 * Contenuto del Centro di controllo (ADR HomeView §1.4): Notifiche · Casa
 * (Spegni tutte le luci, scene, suggerimenti) · Schermo. Un blocco senza
 * contenuto non si monta. Ogni azione è raggiungibile in un tocco dal pulsante «Controlli».
 */
export function ControlCenter({ onClose, onCleanScreen, onCustomize }: { onClose: () => void; onCleanScreen: () => void; onCustomize?: () => void }) {
  const notifications = useNotifications()
  const groups = groupNotifications(notifications)
  // Nessun avviso resta irraggiungibile: ogni gruppo si apre per intero con un tocco.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const { lightsOn, run: allLightsOff, pending, error } = useAllLightsOff()
  const scenes = useScenes()
  const insights = useInsights()
  const setSelectedEntity = useUIStore((s) => s.setSelectedEntity)

  const openEntity = (entityId: string) => {
    onClose()
    setSelectedEntity(entityId)
  }
  const hasCasa = lightsOn > 0 || scenes.length > 0 || insights.items.length > 0 || pending || error

  return (
    <div className="hv-cc">
      {groups.length > 0 && (
        <section className="hv-cc-section" aria-labelledby="hv-cc-notifiche">
          <h3 id="hv-cc-notifiche" className="hv-cc-title">Notifiche</h3>
          {groups.map((group) => (
            <div key={group.type} className="hv-cc-group">
              <p className="hv-cc-group-title">{group.label} · {group.items.length}</p>
              <ul className="hv-cc-list">
                {visibleNotifications(group, expanded).map((n) => (
                  <li key={n.id}>
                    <button type="button" className="hv-cc-row" data-severity={n.severity} onClick={() => openEntity(n.entityId)}>
                      <span className="hv-cc-row-title">{n.title}</span>
                      {n.message && <span className="hv-cc-row-sub">{n.message}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {group.items.length > GROUP_PREVIEW && !expanded.has(group.type) && (
                <button type="button" className="hv-cc-more" onClick={() => setExpanded((prev) => new Set(prev).add(group.type))}>
                  Mostra tutte ({group.items.length - GROUP_PREVIEW} in più)
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {hasCasa && (
        <section className="hv-cc-section" aria-labelledby="hv-cc-casa">
          <h3 id="hv-cc-casa" className="hv-cc-title">Casa</h3>
          {(lightsOn > 0 || pending || error) && (
            <button type="button" className="hv-cc-action" disabled={pending} onClick={allLightsOff}>
              <Lightbulb size={22} aria-hidden="true" />
              <span>{pending ? 'Spegnimento luci…' : 'Spegni tutte le luci'}</span>
              {lightsOn > 0 && <span className="hv-cc-count">{lightsOn}</span>}
            </button>
          )}
          {error && <p role="alert" className="hv-cc-error">Comando non eseguito · riprova</p>}
          {insights.items.map((insight) => (
            <button key={insight.id} type="button" className="hv-cc-action" data-tone="warn" onClick={() => void insights.run(insight)} disabled={!insight.action}>
              <Sparkles size={22} aria-hidden="true" />
              <span>{insight.label}</span>
              {insight.action && <span className="hv-cc-pill">{insight.action.label}</span>}
            </button>
          ))}
          {scenes.length > 0 && <div className="hv-cc-scenes"><SceneRow variant="rows" /></div>}
        </section>
      )}

      <section className="hv-cc-section" aria-label="Preferenze">
        <GuestModeButton />
        {onCustomize && <button className="hv-cc-action" onClick={onCustomize}>Aspetto della casa</button>}
      </section>
      <ScreenSection onCleanScreen={() => { onClose(); onCleanScreen() }} />
    </div>
  )
}

/** Suggerimenti azionabili: il tocco sul bottone È la conferma (come in LayeredHome); ricalcolati al momento dell'azione. */
function useInsights() {
  const { data: layout } = useTabletLayout('home')
  const { areaIdOf } = useAreaIndex(layout?.deviceOverrides)
  const entities = useEntityStore((s) => s.entities)
  const { medium } = useHaptic()
  const { actionFailed } = useActionFeedback()
  const items = computeInsights(Object.values(entities), { areaIdOf, nowMs: nowMs() })

  const run = useCallback(async (insight: Insight) => {
    if (!insight.action) return
    const state = useEntityStore.getState()
    if (!state.connected || !state.hydrated) return
    const current = computeInsights(Object.values(state.entities), { areaIdOf, nowMs: nowMs() }).find((i) => i.id === insight.id)
    if (!current?.action || JSON.stringify(current.action) !== JSON.stringify(insight.action)) return
    medium()
    const action = current.action
    try {
      await Promise.all(action.entityIds.map((id) => {
        const previous = useEntityStore.getState().entities[id]
        return performEntityAction(id, () => useEntityStore.getState().setOptimisticState(id, 'off', { hvac_action: 'off' }),
          () => callService(action.domain, action.service, { entity_id: id }),
          () => { if (previous) useEntityStore.getState().patchEntity(id, previous) })
      }))
    } catch { actionFailed() }
  }, [areaIdOf, medium, actionFailed])

  return { items, run }
}

function ScreenSection({ onCleanScreen }: { onCleanScreen: () => void }) {
  const capabilities = useFullyKioskStore((s) => s.capabilities)
  const brightness = useFullyKioskStore((s) => s.screenBrightness)
  const themeMode = useThemeStore((s) => s.themeMode)
  const setThemeMode = useThemeStore((s) => s.setThemeMode)
  const [level, setLevel] = useState<number | null>(null)
  const lastSent = useRef(0)
  const shown = level ?? brightness ?? BRIGHTNESS_MAX / 2

  const send = (value: number, force = false) => {
    const now = nowMs()
    if (!force && now - lastSent.current < 150) return
    lastSent.current = now
    void executeKioskCommand('brightness', value)
  }

  return (
    <section className="hv-cc-section" aria-labelledby="hv-cc-schermo">
      <h3 id="hv-cc-schermo" className="hv-cc-title">Schermo</h3>
      {capabilities.brightnessWrite && (
        <label className="hv-cc-slider">
          <SunMedium size={22} aria-hidden="true" />
          <span className="hv-cc-slider-label">Luminosità</span>
          <input
            type="range"
            min={BRIGHTNESS_MIN}
            max={BRIGHTNESS_MAX}
            value={shown}
            onChange={(e) => { const v = Number(e.target.value); setLevel(v); send(v) }}
            onPointerUp={() => { if (level !== null) send(level, true) }}
            aria-valuetext={`${Math.round((shown / BRIGHTNESS_MAX) * 100)}%`}
          />
        </label>
      )}
      <div className="hv-cc-buttons">
        {capabilities.screenOff && (
          <button type="button" className="hv-cc-action" onClick={() => void executeKioskCommand('screenOff')}>
            <MonitorOff size={22} aria-hidden="true" />
            <span>Spegni lo schermo</span>
          </button>
        )}
        <button type="button" className="hv-cc-action" onClick={onCleanScreen}>
          <Sparkles size={22} aria-hidden="true" />
          <span>Pulisci schermo</span>
        </button>
      </div>
      <div role="group" aria-label="Aspetto" className="hv-cc-seg">
        {THEME_CHOICES.map(({ mode, label }) => (
          <button key={mode} type="button" aria-pressed={themeMode === mode} className={cn('hv-cc-seg-item')} onClick={() => setThemeMode(mode)}>
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}
