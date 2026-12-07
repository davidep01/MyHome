import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { FaceConfig, FaceKind, HomeViewConfig, ModularWidget, TileAppearance, TileTint } from '../../../api/backend'
import { useHomeViewEditor } from '../../../hooks/useHomeViewEditor'
import { useGuestMode } from '../../../hooks/useGuestMode'
import { getKioskDeviceId } from '../../../lib/kioskDevice'
import { uid } from '../../../lib/uid'
import { MAX_FACES } from '../../../lib/homeView/faces'
import { useEntityStore } from '../../../store/entities'
import { GlassSheet } from '../../glass/GlassSheet'
import { FACE_LABELS } from '../faceLabels'
import '../../../styles/hv-customize.css'

const TINT_LABELS: Record<TileTint, string> = { blue: 'Blu', graphite: 'Grafite', sage: 'Salvia', sand: 'Sabbia', lavender: 'Lavanda' }
const KINDS: FaceKind[] = ['homeModular', 'modular', 'clock', 'weather', 'calendar', 'photos', 'homeCamera']
const WIDGETS: { id: ModularWidget; name: string }[] = [
  { id: 'clock', name: 'Orologio' }, { id: 'weather', name: 'Meteo' }, { id: 'calendar', name: 'Agenda' },
  { id: 'waste', name: 'Rifiuti' }, { id: 'energy', name: 'Energia' }, { id: 'timer', name: 'Timer' }, { id: 'media', name: 'Media' },
]

/** Un'unica sessione di modifica: salvataggio CAS esplicito, errore visibile, nessuna perdita silenziosa. */
export function CustomizeSheet({ open, onClose, admin = false }: { open: boolean; onClose: () => void; admin?: boolean }) {
  const editor = useHomeViewEditor()
  const guest = useGuestMode()
  return (
    <GlassSheet open={open && (admin || !guest)} onClose={onClose} title="Personalizza Home View" side="center" wide className="hv-customizer">
      {open && (admin || !guest) && editor.config && <CustomizeContent initial={editor.config} admin={admin} save={editor.save} layoutVersion={editor.layoutVersion} saving={editor.saving} error={editor.error} onClose={onClose} />}
    </GlassSheet>
  )
}

function CustomizeContent({ initial, admin, save, saving, error, onClose, layoutVersion }: {
  initial: HomeViewConfig; admin: boolean; save: (patch: Partial<HomeViewConfig>, version?: number) => Promise<boolean>; layoutVersion?: number; saving: boolean; error: string | null; onClose: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [baseVersion] = useState(layoutVersion)
  const [newKind, setNewKind] = useState<FaceKind>('clock')
  const [selectedId, setSelectedId] = useState(initial.faces[0]?.id ?? '')
  const deviceId = useMemo(() => getKioskDeviceId(), [])
  const entities = useEntityStore((s) => s.entities)
  const device = draft.devices?.[deviceId] ?? {}
  const face = draft.faces.find((f) => f.id === selectedId)
  const appearance = (admin ? draft.appearance : device.appearance) ?? draft.appearance ?? 'auto'
  const tint = (admin ? draft.tint : device.tint) ?? draft.tint ?? 'blue'
  const updateDevice = (patch: NonNullable<HomeViewConfig['devices']>[string]) => setDraft((s) => ({ ...s, devices: { ...s.devices, [deviceId]: { ...s.devices?.[deviceId], ...patch } } }))
  const updateFace = (patch: Partial<FaceConfig>) => setDraft((s) => ({ ...s, faces: s.faces.map((f) => f.id === selectedId ? { ...f, ...patch } : f) }))
  const reorder = (index: number, direction: -1 | 1) => {
    const next = [...draft.faces]
    const target = index + direction
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setDraft({ ...draft, faces: next })
  }
  const add = () => {
    if (draft.faces.length >= MAX_FACES || (newKind === 'modular' && draft.faces.some((f) => f.kind === 'modular'))) return
    const next: FaceConfig = { id: uid('face'), kind: newKind,
      ...(newKind === 'clock' ? { style: 'digital' as const } : {}),
      ...(newKind === 'modular' ? { widgets: ['clock', 'weather'] as ModularWidget[] } : {}),
    }
    setDraft({ ...draft, faces: [...draft.faces, next] }); setSelectedId(next.id)
  }
  const remove = (id: string) => {
    if (draft.faces.length < 2) return
    const faces = draft.faces.filter((f) => f.id !== id)
    // Rimuove anche i riferimenti locali: gli altri schermi usano il fallback del kernel.
    const nextDevice = { ...device, faceIds: device.faceIds?.filter((value) => value !== id), startFaceId: device.startFaceId === id ? undefined : device.startFaceId }
    setDraft({ ...draft, faces, devices: { ...draft.devices, [deviceId]: nextDevice } })
    if (selectedId === id) setSelectedId(faces[0].id)
  }
  const options = Object.values(entities).filter((e) => face?.kind === 'homeCamera' ? e.entity_id.startsWith('camera.') : draft.favorites.some((f) => f.id === e.entity_id))
  const commit = async () => {
    const patch: Partial<HomeViewConfig> = { faces: draft.faces, devices: draft.devices }
    if (admin) Object.assign(patch, { appearance: draft.appearance ?? 'auto', tint: draft.tint ?? 'blue', night: draft.night ?? 'auto', nearSeconds: draft.nearSeconds ?? 45, returnToFaceSeconds: draft.returnToFaceSeconds ?? 120 })
    if (await save(patch, baseVersion)) onClose()
  }

  return (
    <div className="hv-customize">
      <p className="hv-customize-note">I quadranti sono condivisi. Aspetto e quadrante iniziale valgono {admin ? 'per la casa, salvo le preferenze dei singoli schermi' : 'per questo schermo'}.</p>
      <div className="hv-customize-columns">
        <section aria-label="Ordine dei quadranti">
          <h3>Quadranti</h3>
          <ul className="hv-customize-list">
            {draft.faces.map((f, index) => <li key={f.id}>
              <button type="button" className="hv-customize-select" aria-pressed={selectedId === f.id} onClick={() => setSelectedId(f.id)}>{FACE_LABELS[f.kind]}</button>
              <button type="button" aria-label={`Sposta prima ${FACE_LABELS[f.kind]}`} disabled={index === 0} onClick={() => reorder(index, -1)}><ArrowUp size={18} /></button>
              <button type="button" aria-label={`Sposta dopo ${FACE_LABELS[f.kind]}`} disabled={index === draft.faces.length - 1} onClick={() => reorder(index, 1)}><ArrowDown size={18} /></button>
              <button type="button" aria-label={`Rimuovi ${FACE_LABELS[f.kind]}`} disabled={draft.faces.length < 2} onClick={() => remove(f.id)}><Trash2 size={18} /></button>
            </li>)}
          </ul>
          <div className="hv-customize-add">
            <select aria-label="Tipo di nuovo quadrante" value={newKind} onChange={(e) => setNewKind(e.target.value as FaceKind)}>{KINDS.map((kind) => <option key={kind} value={kind} disabled={kind === 'modular' && draft.faces.some((f) => f.kind === 'modular')}>{FACE_LABELS[kind]}</option>)}</select>
            <button type="button" onClick={add} disabled={draft.faces.length >= MAX_FACES || (newKind === 'modular' && draft.faces.some((f) => f.kind === 'modular'))}><Plus size={18} /> Aggiungi</button>
          </div>
          <label>Quadrante iniziale su questo schermo<select value={device.startFaceId ?? draft.faces[0]?.id} onChange={(e) => updateDevice({ startFaceId: e.target.value })}>{draft.faces.filter((f) => !device.faceIds || device.faceIds.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{FACE_LABELS[f.kind]}</option>)}</select></label>
          <fieldset><legend>Visibili su questo schermo</legend>{draft.faces.map((f) => {
            const checked = !device.faceIds || device.faceIds.includes(f.id)
            return <label className="hv-customize-check" key={f.id}><input type="checkbox" checked={checked} onChange={() => {
              const ids = device.faceIds ?? draft.faces.map((item) => item.id)
              const next = checked ? ids.filter((id) => id !== f.id) : [...ids, f.id]
              if (next.length) updateDevice({ faceIds: next, startFaceId: device.startFaceId && next.includes(device.startFaceId) ? device.startFaceId : undefined })
            }} />{FACE_LABELS[f.kind]}</label>
          })}</fieldset>
        </section>
        <section aria-label="Contenuto del quadrante">
          <h3>{face ? FACE_LABELS[face.kind] : 'Contenuto'}</h3>
          {face?.kind === 'clock' && <label>Stile<select value={face.style ?? 'digital'} onChange={(e) => updateFace({ style: e.target.value as 'analog' | 'digital' })}><option value="digital">Digitale</option><option value="analog">Analogico</option></select></label>}
          {(face?.kind === 'homeModular' || face?.kind === 'homeCamera') && <fieldset><legend>{face.kind === 'homeCamera' ? 'Videocamere (massimo 9)' : 'Preferiti nel quadrante (massimo 6)'}</legend>
            {options.length === 0 && <p className="hv-customize-note">Aggiungi prima i dispositivi ai preferiti nella Casa.</p>}
            {options.map((entity) => {
              const ids = face.kind === 'homeCamera' ? face.cameraIds ?? [] : face.slots ?? []
              const checked = ids.includes(entity.entity_id)
              return <label className="hv-customize-check" key={entity.entity_id}><input type="checkbox" checked={checked} disabled={!checked && ids.length >= (face.kind === 'homeCamera' ? 9 : 6)} onChange={() => {
                const next = checked ? ids.filter((id) => id !== entity.entity_id) : [...ids, entity.entity_id]
                updateFace(face.kind === 'homeCamera' ? { cameraIds: next } : { slots: next })
              }} />{String(entity.attributes.friendly_name ?? entity.entity_id)}</label>
            })}</fieldset>}
          {face?.kind === 'modular' && <fieldset><legend>Quattro informazioni</legend>{Array.from({ length: 4 }, (_, index) => <label key={index}>Informazione {index + 1}<select value={face.widgets?.[index] ?? ''} onChange={(e) => {
            const widgets = [...(face.widgets ?? [])]
            if (e.target.value) widgets[index] = e.target.value as ModularWidget
            else widgets.splice(index, 1)
            updateFace({ widgets: widgets.filter(Boolean).slice(0, 4) })
          }}><option value="">Nessuna</option>{WIDGETS.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}{Object.values(entities).filter((e) => e.entity_id.startsWith('sensor.')).map((e) => <option key={e.entity_id} value={`sensor:${e.entity_id}`}>{String(e.attributes.friendly_name ?? e.entity_id)}</option>)}</select></label>)}</fieldset>}
          {face && ['weather', 'calendar', 'photos'].includes(face.kind) && <p className="hv-customize-note">Mostrato quando {face.kind === 'weather' ? 'il meteo è disponibile' : face.kind === 'calendar' ? 'il calendario collegato contiene appuntamenti' : 'l’album contiene fotografie'}.</p>}
          <div className="hv-customize-preview" data-tile-appearance={appearance} data-tint={tint} aria-label="Anteprima aspetto">
            <div className="widget-card-shell"><strong>{face ? FACE_LABELS[face.kind] : 'Quadrante'}</strong><span>Accesa · 21°</span><span>{face?.kind === 'clock' ? (face.style === 'analog' ? '◷' : '10:09') : face?.kind === 'modular' ? (face.widgets ?? []).map((w) => WIDGETS.find((item) => item.id === w)?.name ?? w.replace('sensor:', '')).join(' · ') : `${(face?.slots ?? face?.cameraIds ?? []).length} elementi scelti`}</span></div>
          </div>
        </section>
      </div>
      <section aria-label="Aspetto widget"><h3>Aspetto widget</h3><div className="hv-customize-columns">
        <label>Aspetto<select value={appearance} onChange={(e) => {
          const value = e.target.value as TileAppearance
          if (admin) setDraft({ ...draft, appearance: value }); else updateDevice({ appearance: value })
        }}><option value="auto">Automatico</option><option value="clear">Trasparente</option><option value="tinted">Tinta</option></select></label>
        {appearance === 'tinted' && <label>Tinta<select value={tint} onChange={(e) => {
          const value = e.target.value as TileTint
          if (admin) setDraft({ ...draft, tint: value }); else updateDevice({ tint: value })
        }}>{Object.entries(TINT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
      </div></section>
      {admin && <section><h3>Presenza e notte</h3><div className="hv-customize-columns">
        <label>Notte dai sensori di luce<select value={draft.night ?? 'auto'} onChange={(e) => setDraft({ ...draft, night: e.target.value as 'auto' | 'off' })}><option value="auto">Automatica</option><option value="off">Disattivata</option></select></label>
        <label>Vicino per (secondi)<input type="number" min={15} max={300} value={draft.nearSeconds ?? 45} onChange={(e) => setDraft({ ...draft, nearSeconds: Number(e.target.value) })} /></label>
        <label>Ritorna al quadrante dopo (secondi)<input type="number" min={30} max={600} value={draft.returnToFaceSeconds ?? 120} onChange={(e) => setDraft({ ...draft, returnToFaceSeconds: Number(e.target.value) })} /></label>
      </div></section>}
      {error && <p role="alert" className="hv-customize-error">{error}</p>}
      <div className="hv-customize-footer"><button type="button" onClick={onClose} disabled={saving}>Annulla</button><button type="button" className="hv-customize-save" onClick={() => void commit()} disabled={saving}>{saving ? 'Salvataggio…' : 'Salva'}</button></div>
    </div>
  )
}
