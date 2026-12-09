import type { CategorySummary } from '../../../lib/homeView/categories'
import type { DeviceOverride } from '../../../api/backend'
import { FavoritesSections } from '../FavoritesSections'
import { useAllLightsOff } from '../../../hooks/useAllLightsOff'
import { CameraMonitoringRow } from '../layers/CameraMonitoringRow'
import { EnergyCard } from '../layers/EnergyCard'

export function CategoryView({ category, overrides, onClose, camerasSuspended = false }: { category: CategorySummary; overrides?: Record<string, DeviceOverride>; onClose: () => void; camerasSuspended?: boolean }) {
  const lights = useAllLightsOff()
  return <div className="hv-home-content">
    <header className="hv-home-toolbar"><button className="hv-home-button" onClick={onClose}>Torna alla Casa</button><h2 className="hv-home-heading">{category.label} · {category.summary}</h2>
      {category.id === 'lights' && <button className="hv-home-button" disabled={lights.pending || !lights.lightsOn} onClick={lights.run}>Spegni tutte le luci ({lights.lightsOn})</button>}
    </header>
    {lights.error && <p role="alert">Alcune luci non hanno risposto. Riprova.</p>}
    {category.id === 'energy' && <EnergyCard />}
    {category.id === 'cameras' ? <CameraMonitoringRow entityIds={category.entityIds} overrides={overrides} suspended={camerasSuspended} />
      : <FavoritesSections favorites={category.entityIds.map((id) => ({ id, size: 'M' }))} overrides={overrides} />}
  </div>
}
