import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { HomeFavorite, HomeViewConfig } from '../../api/backend'
import { useHomeViewEditor } from '../../hooks/useHomeViewEditor'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { useAreaIndex } from '../../hooks/useAreaIndex'
import { useEntityStore } from '../../store/entities'
import { isDashboardCardEntity } from '../../lib/entityVisibility'
import { groupFavoritesBySection, OTHER_SECTION } from '../../lib/homeView/favorites'
import { moveItem } from '../../lib/homeView/editing'
import { GlassSheet } from '../glass/GlassSheet'
import '../../styles/hv-home.css'

export function FavoritesEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const editor = useHomeViewEditor()
  return <GlassSheet open={open} onClose={onClose} title="Modifica preferiti" side="center" wide>
    {open && editor.config && <EditorForm initial={editor.config} version={editor.layoutVersion} editor={editor} onClose={onClose} />}
  </GlassSheet>
}

function EditorForm({ initial, version, editor, onClose }: { initial: HomeViewConfig; version?: number; editor: ReturnType<typeof useHomeViewEditor>; onClose: () => void }) {
  const [favorites, setFavorites] = useState(initial.favorites)
  const [sectionOrder, setSectionOrder] = useState(initial.sectionOrder ?? [])
  const [query, setQuery] = useState('')
  const [baseVersion] = useState(version)
  const { data: layout } = useTabletLayout()
  const { areas, areaIdOf } = useAreaIndex(layout?.deviceOverrides)
  const entities = useEntityStore((s) => s.entities)
  const nameOf = (id: string) => id.startsWith('group:') ? layout?.groups.find((g) => `group:${g.id}` === id)?.label ?? id
    : layout?.deviceOverrides[id]?.label ?? String(entities[id]?.attributes.friendly_name ?? id)
  const candidates = [...Object.keys(entities).filter((id) => isDashboardCardEntity(id, layout?.deviceOverrides) && layout?.deviceOverrides[id]?.hero !== 'never' && !layout?.hiddenEntities?.includes(id)), ...(layout?.groups ?? []).map((g) => `group:${g.id}`)]
    .filter((id) => !favorites.some((f) => f.id === id) && `${nameOf(id)} ${id}`.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it')))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it'))
  const areaOf = (id: string) => areaIdOf(id.startsWith('group:') ? layout?.groups.find((g) => `group:${g.id}` === id)?.entityIds[0] ?? id : id) ?? OTHER_SECTION
  const sections = groupFavoritesBySection(favorites, areaOf, 4, sectionOrder)
  const moveFavorite = (index: number, direction: -1 | 1) => {
    const area = areaOf(favorites[index].id)
    const positions = favorites.flatMap((f, i) => areaOf(f.id) === area ? [i] : [])
    const target = positions[positions.indexOf(index) + direction]
    if (target === undefined) return
    const next = [...favorites]
    next[index] = favorites[target]
    next[target] = favorites[index]
    setFavorites(next)
  }
  const save = async () => {
    const valid = new Set(favorites.map((f) => f.id))
    const faces = initial.faces.map((face) => face.kind === 'homeModular' ? { ...face, slots: face.slots?.filter((id) => valid.has(id)) } : face)
    if (await editor.save({ favorites, sectionOrder, faces }, baseVersion)) onClose()
  }
  return <div className="hv-editor-list">
    <p className="text-[17px] text-[var(--ink-secondary)]">Ordine e dimensioni restano come li scegli. S = una cella, M = due celle, L = due per due.</p>
    {favorites.map((favorite, index) => <div key={favorite.id} className="hv-editor-row">
      <span className="hv-editor-name">{nameOf(favorite.id)}</span>
      <select aria-label={`Dimensione ${nameOf(favorite.id)}`} value={favorite.size} onChange={(e) => setFavorites(favorites.map((f) => f.id === favorite.id ? { ...f, size: e.target.value as HomeFavorite['size'] } : f))}>
        <option value="S">S</option><option value="M">M</option><option value="L">L</option>
      </select>
      <div className="hv-editor-actions">
        <button className="hv-home-button" aria-label={`Sposta prima ${nameOf(favorite.id)}`} disabled={!favorites.slice(0, index).some((f) => areaOf(f.id) === areaOf(favorite.id))} onClick={() => moveFavorite(index, -1)}><ArrowUp size={20} /></button>
        <button className="hv-home-button" aria-label={`Sposta dopo ${nameOf(favorite.id)}`} disabled={!favorites.slice(index + 1).some((f) => areaOf(f.id) === areaOf(favorite.id))} onClick={() => moveFavorite(index, 1)}><ArrowDown size={20} /></button>
        <button className="hv-home-button" aria-label={`Rimuovi ${nameOf(favorite.id)} dai preferiti`} onClick={() => setFavorites(favorites.filter((f) => f.id !== favorite.id))}><Trash2 size={20} /></button>
      </div>
    </div>)}
    {!favorites.length && <p className="hv-home-empty">Nessun preferito. Aggiungi un dispositivo qui sotto.</p>}
    {sections.length > 1 && <section><h3 className="hv-home-heading">Ordine delle stanze</h3>{sections.map((section, index) => <div key={section.areaId} className="hv-editor-row">
      <span className="hv-editor-name">{areas.find((a) => a.area_id === section.areaId)?.name ?? 'Altri preferiti'}</span>
      <button className="hv-home-button" disabled={index === 0 || section.areaId === OTHER_SECTION} aria-label={`Sposta prima stanza ${index + 1}`} onClick={() => setSectionOrder(moveItem(sections.map((s) => s.areaId), index, -1))}><ArrowUp size={20} /></button>
      <button className="hv-home-button" disabled={index === sections.length - 1 || section.areaId === OTHER_SECTION || sections[index + 1]?.areaId === OTHER_SECTION} aria-label={`Sposta dopo stanza ${index + 1}`} onClick={() => setSectionOrder(moveItem(sections.map((s) => s.areaId), index, 1))}><ArrowDown size={20} /></button>
    </div>)}</section>}
    <label className="hv-editor-list"><span className="hv-home-heading">Aggiungi dispositivo o gruppo</span><input className="hv-editor-search" placeholder="Cerca fra i dispositivi configurati" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
    {candidates.slice(0, 40).map((id) => <button key={id} className="hv-home-button" disabled={favorites.length >= 200} onClick={() => setFavorites([...favorites, { id, size: 'S' }])}><Plus size={20} /> {nameOf(id)}</button>)}
    {candidates.length > 40 && <p className="text-[13px] text-[var(--ink-secondary)]">Affina la ricerca per vedere gli altri dispositivi.</p>}
    {editor.error && <p role="alert" className="text-[17px] text-[var(--ink)]">{editor.error}</p>}
    <button className="hv-home-button" disabled={editor.saving} onClick={() => void save()}>{editor.saving ? 'Salvataggio…' : 'Salva preferiti'}</button>
  </div>
}
