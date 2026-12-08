import { useState } from 'react'
import { useDashboardConfig } from '../../hooks/useDashboardConfig'
import { useTabletLayout } from '../../hooks/useTabletLayout'
import { FavoritesEditor } from '../home/FavoritesEditor'
import { CustomizeSheet } from '../homeview/customize/CustomizeSheet'
import { GlassCard } from '../glass/GlassCard'
import { GuestModeSettings } from './GuestModeSettings'

const MIGRATION_SEEN = 'myhome.homeViewMigrationSeen'

export function HomeViewSettingsCard() {
  const { data: config } = useDashboardConfig()
  const { data: layout } = useTabletLayout()
  const [dialog, setDialog] = useState<'appearance' | 'favorites' | null>(null)
  const [migrationSeen, setMigrationSeen] = useState(() => {
    try { return localStorage.getItem(MIGRATION_SEEN) === '1' } catch { return false }
  })
  const dismissMigration = () => {
    setMigrationSeen(true)
    try { localStorage.setItem(MIGRATION_SEEN, '1') } catch { /* storage non disponibile */ }
  }
  const readOnly = config?.storage?.writable === false
  return <GlassCard className="space-y-4">
    <h2 className="hv-home-heading">Casa</h2>
    {!migrationSeen && layout?.updatedBy === 'migration' && layout.homeView && <div role="status" className="space-y-2">
      <p>La prima configurazione riprende l’ordine appreso dal tablet. Puoi rivederla qui.</p>
      <button className="hv-home-button" onClick={dismissMigration}>Ho capito</button>
    </div>}
    <div className="hv-editor-actions">
      <button className="hv-home-button" disabled={readOnly} onClick={() => setDialog('appearance')}>Aspetto della casa</button>
      <button className="hv-home-button" disabled={readOnly} onClick={() => setDialog('favorites')}>Modifica preferiti</button>
    </div>
    <GuestModeSettings />
    <CustomizeSheet open={dialog === 'appearance'} onClose={() => setDialog(null)} admin />
    <FavoritesEditor open={dialog === 'favorites'} onClose={() => setDialog(null)} />
  </GlassCard>
}
