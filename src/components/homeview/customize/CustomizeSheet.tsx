import { useMemo, useState } from 'react'
import type { HomeViewConfig, TileAppearance, TileTint } from '../../../api/backend'
import { useHomeViewEditor } from '../../../hooks/useHomeViewEditor'
import { useGuestMode } from '../../../hooks/useGuestMode'
import { getKioskDeviceId } from '../../../lib/kioskDevice'
import { GlassSheet } from '../../glass/GlassSheet'
import '../../../styles/hv-customize.css'

const TINT_LABELS: Record<TileTint, string> = { blue: 'Blu', graphite: 'Grafite', sage: 'Salvia', sand: 'Sabbia', lavender: 'Lavanda' }

/** Foglio «Aspetto della casa»: una sola sessione di modifica, salvataggio CAS esplicito, errore visibile. */
export function CustomizeSheet({ open, onClose, admin = false }: { open: boolean; onClose: () => void; admin?: boolean }) {
  const editor = useHomeViewEditor()
  const guest = useGuestMode()
  return (
    <GlassSheet open={open && (admin || !guest)} onClose={onClose} title="Aspetto della casa" side="center" wide className="hv-customizer">
      {open && (admin || !guest) && editor.config && <CustomizeContent initial={editor.config} admin={admin} save={editor.save} layoutVersion={editor.layoutVersion} saving={editor.saving} error={editor.error} onClose={onClose} />}
    </GlassSheet>
  )
}

function CustomizeContent({ initial, admin, save, saving, error, onClose, layoutVersion }: {
  initial: HomeViewConfig; admin: boolean; save: (patch: Partial<HomeViewConfig>, version?: number) => Promise<boolean>; layoutVersion?: number; saving: boolean; error: string | null; onClose: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [baseVersion] = useState(layoutVersion)
  const deviceId = useMemo(() => getKioskDeviceId(), [])
  const device = draft.devices?.[deviceId] ?? {}
  const appearance = (admin ? draft.appearance : device.appearance) ?? draft.appearance ?? 'auto'
  const tint = (admin ? draft.tint : device.tint) ?? draft.tint ?? 'blue'
  const updateDevice = (patch: NonNullable<HomeViewConfig['devices']>[string]) => setDraft((s) => ({ ...s, devices: { ...s.devices, [deviceId]: { ...s.devices?.[deviceId], ...patch } } }))
  const commit = async () => {
    // Solo aspetto e presenza: i campi dei quadranti restano com'erano (compatibilità con i backup).
    const patch: Partial<HomeViewConfig> = { devices: draft.devices }
    if (admin) Object.assign(patch, { appearance: draft.appearance ?? 'auto', tint: draft.tint ?? 'blue', night: draft.night ?? 'auto', nearSeconds: draft.nearSeconds ?? 45 })
    if (await save(patch, baseVersion)) onClose()
  }

  return (
    <div className="hv-customize">
      <p className="hv-customize-note">L’aspetto vale {admin ? 'per la casa, salvo le preferenze dei singoli schermi' : 'per questo schermo'}.</p>
      <div className="hv-customize-preview" data-tile-appearance={appearance} data-tint={tint} aria-label="Anteprima aspetto">
        <div className="widget-card-shell"><strong>Luce soggiorno</strong><span>Accesa · 21°</span></div>
      </div>
      <section aria-label="Aspetto delle tessere"><h3>Aspetto delle tessere</h3><div className="hv-customize-columns">
        <label>Aspetto<select value={appearance} onChange={(e) => {
          const value = e.target.value as TileAppearance
          if (admin) setDraft({ ...draft, appearance: value }); else updateDevice({ appearance: value })
        }}><option value="auto">Automatico</option><option value="clear">Trasparente</option><option value="tinted">Tinta</option></select></label>
        {appearance === 'tinted' && <label>Tinta<select value={tint} onChange={(e) => {
          const value = e.target.value as TileTint
          if (admin) setDraft({ ...draft, tint: value }); else updateDevice({ tint: value })
        }}>{Object.entries(TINT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
      </div></section>
      {admin && <section><h3>Notte e presenza</h3><div className="hv-customize-columns">
        <label>Notte dai sensori di luce<select value={draft.night ?? 'auto'} onChange={(e) => setDraft({ ...draft, night: e.target.value as 'auto' | 'off' })}><option value="auto">Automatica</option><option value="off">Disattivata</option></select></label>
        <label>Secondi prima di «lontano»<input type="number" min={15} max={300} value={draft.nearSeconds ?? 45} onChange={(e) => setDraft({ ...draft, nearSeconds: Number(e.target.value) })} /></label>
      </div></section>}
      {error && <p role="alert" className="hv-customize-error">{error}</p>}
      <div className="hv-customize-footer"><button type="button" onClick={onClose} disabled={saving}>Annulla</button><button type="button" className="hv-customize-save" onClick={() => void commit()} disabled={saving}>{saving ? 'Salvataggio…' : 'Salva'}</button></div>
    </div>
  )
}
