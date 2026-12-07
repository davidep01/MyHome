import { useDashboardConfig, useUpdateConfig } from '../../hooks/useDashboardConfig'
import { GuestModeButton } from '../homeview/GuestModeButton'
import { useEntityStore } from '../../store/entities'
import { entityName } from '../widgets/utils/mapEntityToWidgetCard'

/** Configurazione della regia; lo stato rimane nell'helper HA, mai nel browser. */
export function GuestModeSettings() {
  const { data: config } = useDashboardConfig()
  const update = useUpdateConfig()
  const entities = useEntityStore(state => state.entities)
  const chosen = config?.kiosk?.guestModeEntityId ?? ''
  const choices = Object.values(entities).filter(entity => entity.entity_id.startsWith('input_boolean.'))
    .sort((a, b) => entityName(a).localeCompare(entityName(b), 'it'))
  return <section className="space-y-3" aria-label="Modalità ospiti">
    <h3 className="text-[17px] font-semibold text-[var(--ink)]">Modalità ospiti</h3>
    <p className="text-sm text-[var(--ink-secondary)]">Nasconde dati personali su tablet e Apple TV. Usa un interruttore helper di Home Assistant, anche nelle automazioni.</p>
    <label className="block text-sm text-[var(--ink-secondary)]">Interruttore ospiti
      <select value={chosen} disabled={!config || config.storage?.writable === false || update.isPending}
        className="mt-1 min-h-11 w-full rounded-xl bg-[var(--fill-subtle)] px-3 text-[var(--ink)]"
        onChange={event => {
          const kiosk = { ...config?.kiosk }
          if (event.target.value) kiosk.guestModeEntityId = event.target.value
          else delete kiosk.guestModeEntityId
          update.mutate({ kiosk })
        }}>
        <option value="">Non configurato</option>
        {chosen && !choices.some(entity => entity.entity_id === chosen) && <option value={chosen}>{chosen} · non disponibile</option>}
        {choices.map(entity => <option key={entity.entity_id} value={entity.entity_id}>{entityName(entity)}</option>)}
      </select>
    </label>
    <GuestModeButton />
    {update.isError && <p role="alert" className="text-sm text-[var(--danger-red)]">Impostazione non salvata. Riprova.</p>}
  </section>
}
