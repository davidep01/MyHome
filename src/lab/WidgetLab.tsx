import { useEffect, useState, type CSSProperties } from 'react'
import '../styles/hv-home.css'
import '../styles/lab.css'
import { setServiceSandbox } from '../api/ha-websocket'
import { EntityCard } from '../components/widgets/WidgetGrid'
import { makeRoomEntity } from '../components/home/layers/makeRoomEntity'
import { GlassSheet } from '../components/glass/GlassSheet'
import { ContextualPanel } from '../components/contextual/ContextualPanel'
import { FAVORITE_SPAN } from '../lib/homeView/favorites'
import { applyDarkAppearance, bootstrapAppearance } from '../lib/themeAppearance'
import { useEntityStore } from '../store/entities'
import { useUIStore } from '../store/ui'
import { LAB_FIXTURES, LAB_SECTORS, labEntities, type LabSector } from './labFixtures'
import { labFailNextCommand, labResetSandbox, labServiceSandbox } from './labSandbox'

/**
 * Laboratorio widget (`/lab`). Le tessere sono quelle VERE del kiosk
 * (`EntityCard` → `WidgetCardFactory`) nella stessa bento dei preferiti, ma
 * alimentate da entità simulate: nessuno stream HA, comandi risolti in locale.
 * Parametri URL per screenshot ripetibili: `appearance=dark|light`,
 * `sector=<settore>`, `only=<chiave,chiave>`, `context=kiosk|regia`.
 */

type Appearance = 'light' | 'dark'
type LabContext = 'kiosk' | 'regia'

function readParams() {
  const params = new URLSearchParams(window.location.search)
  const appearance: Appearance = params.get('appearance') === 'dark' ? 'dark' : 'light'
  const context: LabContext = params.get('context') === 'regia' ? 'regia' : 'kiosk'
  const sector = LAB_SECTORS.find((name) => name === params.get('sector')) ?? null
  const only = params.get('only')?.split(',').map((key) => key.trim()).filter(Boolean) ?? []
  return { appearance, context, sector, only }
}

function writeParam(name: string, value: string | null) {
  const url = new URL(window.location.href)
  if (value === null) url.searchParams.delete(name)
  else url.searchParams.set(name, value)
  window.history.replaceState(null, '', url)
}

export function WidgetLab() {
  const [initial] = useState(readParams)
  const [appearance, setAppearance] = useState<Appearance>(initial.appearance)
  const [context, setContext] = useState<LabContext>(initial.context)
  const [sector, setSector] = useState<LabSector | null>(initial.sector)
  const [armedFailure, setArmedFailure] = useState(false)
  const entities = useEntityStore((s) => s.entities)
  const selectedEntityId = useUIStore((s) => s.selectedEntityId)
  const setSelectedEntity = useUIStore((s) => s.setSelectedEntity)

  // Negozio entità simulato + sandbox dei comandi, ripristinati all'uscita.
  useEffect(() => {
    document.title = 'Laboratorio widget · S.I.M.I.'
    const store = useEntityStore.getState()
    store.setEntities(labEntities())
    store.setConnectionStatus('connected')
    setServiceSandbox(labServiceSandbox)
    return () => {
      // Uscita: sandbox spento, store vuoto (lo stream reale lo ripopola) e aspetto dell'utente ripristinato.
      setServiceSandbox(null)
      labResetSandbox()
      bootstrapAppearance()
      useUIStore.getState().setSelectedEntity(null)
      useEntityStore.getState().setEntities({})
      useEntityStore.getState().setConnectionStatus('idle')
    }
  }, [])

  useEffect(() => {
    applyDarkAppearance(appearance === 'dark')
    writeParam('appearance', appearance === 'dark' ? 'dark' : null)
  }, [appearance])

  useEffect(() => {
    document.documentElement.classList.toggle('kiosk-mode', context === 'kiosk')
    writeParam('context', context === 'regia' ? 'regia' : null)
    return () => document.documentElement.classList.remove('kiosk-mode')
  }, [context])

  useEffect(() => { writeParam('sector', sector) }, [sector])

  const fixtures = LAB_FIXTURES.filter((fixture) =>
    (initial.only.length === 0 || initial.only.includes(fixture.key))
    && (sector === null || fixture.sector === sector))
  const sectors = LAB_SECTORS.filter((name) => fixtures.some((fixture) => fixture.sector === name))

  return (
    <div className={context === 'kiosk' ? 'kiosk-root kiosk-color-canvas lab-root' : 'lab-root lab-root-regia'}>
      <header className="lab-header">
        <div className="lab-title">
          <h1>Laboratorio widget</h1>
          <p><span className="lab-badge">Dati simulati</span> Tessere reali del kiosk, nessun collegamento a Home Assistant.</p>
        </div>
        <div className="lab-controls" role="group" aria-label="Opzioni del laboratorio">
          <Segmented label="Aspetto" value={appearance} onChange={setAppearance} options={[['light', 'Chiaro'], ['dark', 'Scuro']]} />
          <Segmented label="Contesto" value={context} onChange={setContext} options={[['kiosk', 'Kiosk'], ['regia', 'Regia']]} />
          <button
            type="button"
            className="lab-chip"
            aria-pressed={armedFailure}
            onClick={() => { labFailNextCommand(); setArmedFailure(true); window.setTimeout(() => setArmedFailure(false), 4000) }}
          >
            {armedFailure ? 'Il prossimo comando fallirà' : 'Simula un errore'}
          </button>
        </div>
        <nav className="lab-sectors" aria-label="Settori">
          <button type="button" className="lab-chip" aria-pressed={sector === null} onClick={() => setSector(null)}>Tutti</button>
          {LAB_SECTORS.map((name) => (
            <button key={name} type="button" className="lab-chip" aria-pressed={sector === name} onClick={() => setSector(name)}>{name}</button>
          ))}
        </nav>
      </header>

      <main className="lab-main">
        {sectors.map((name) => (
          <section key={name} className="lab-sector" aria-labelledby={`lab-${name}`}>
            <h2 id={`lab-${name}`} className="hv-home-heading">{name}</h2>
            {fixtures.filter((fixture) => fixture.sector === name).map((fixture) => {
              const roomEntity = makeRoomEntity(fixture.entity.entity_id, entities)
              return (
                <figure key={fixture.key} className="lab-fixture" data-lab-fixture={fixture.key}>
                  <div className="kiosk-bento hv-favorites-grid lab-grid" data-cols="4">
                    {fixture.sizes.map((size) => {
                      const span = FAVORITE_SPAN[size]
                      return (
                        <div
                          key={size}
                          className="hv-favorite lab-cell"
                          data-lab-size={size}
                          style={{ gridColumn: `span ${span.cols}`, gridRow: `span ${span.rows}` } as CSSProperties}
                        >
                          <EntityCard entity={roomEntity} size={size} />
                        </div>
                      )
                    })}
                  </div>
                  <figcaption className="lab-caption">
                    <span>{fixture.caption}</span>
                    <code>{fixture.key} · {fixture.sizes.join(' / ')}</code>
                  </figcaption>
                </figure>
              )
            })}
          </section>
        ))}
      </main>

      <GlassSheet open={Boolean(selectedEntityId)} onClose={() => setSelectedEntity(null)} side="center" hideHeader ariaLabel="Dettagli dispositivo">
        {selectedEntityId && <ContextualPanel entityId={selectedEntityId} />}
      </GlassSheet>
    </div>
  )
}

function Segmented<T extends string>({ label, value, onChange, options }: {
  label: string
  value: T
  onChange: (value: T) => void
  options: [T, string][]
}) {
  return (
    <div className="lab-segmented" role="radiogroup" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}>{text}</button>
      ))}
    </div>
  )
}
