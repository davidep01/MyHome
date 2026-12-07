import { useId, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, History, MonitorSmartphone, Save, Server, ShieldCheck } from 'lucide-react'
import { AdminSections } from '../components/layout/AdminSections'
import { useAdminSection } from '../hooks/useAdminSection'
import { CameraDiagnostics } from '../components/system/CameraDiagnostics'
import { GlassCard } from '../components/glass/GlassCard'
import { ServiceHealthCard } from '../components/system/ServiceHealthCard'
import { useDashboardConfig, useUpdateConfig } from '../hooks/useDashboardConfig'
import { alarmApi, kioskApi, systemApi, type HomeRevisionMeta, type KioskDeviceStatus } from '../api/backend'
import { commandAvailable, commandResultLabel, fleetReadiness, tvosDeviceSummary } from '../lib/kioskCommands'
import { summaryLabel } from '../lib/homeRevisions'
import { timeAgo } from '../lib/time'
import { cn } from '../lib/utils'

/**
 * Regia — Sistema: il servizio, non la casa. Connessione a HA, salute nel
 * tempo (uptime, cadute del ponte, errori, aggiornamenti), tablet a muro e
 * log delle azioni critiche. "Cosa non va in casa" vive in Stato: qui non si
 * duplica nulla di quella vista.
 */
const SYSTEM_SECTIONS = [
  { id: 'connection', label: 'Connessione', description: 'Home Assistant e salute del servizio' },
  { id: 'tablets', label: 'Tablet', description: 'Dispositivi, standby e comandi remoti' },
  { id: 'video', label: 'Video e Ring', description: 'Verifica della diretta e dei trasporti disponibili' },
  { id: 'history', label: 'Cronologia', description: 'Versioni della home e registro delle azioni' },
] as const

export function SystemPage() {
  const { section, select } = useAdminSection(SYSTEM_SECTIONS)
  const { data: status } = useQuery({ queryKey: ['system-status'], queryFn: systemApi.status, refetchInterval: 15_000 })

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto pr-1 pb-6">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--ink)] sm:text-3xl">Sistema</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">Connessione, salute del servizio e tablet dell’installazione locale</p>
      </div>

      <AdminSections sections={SYSTEM_SECTIONS} active={section} onSelect={select} />
      <p className="text-sm text-[var(--ink-secondary)]">{SYSTEM_SECTIONS.find((item) => item.id === section)?.description}</p>
      <div hidden={section !== 'connection'}>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2"><ConnectionCard /><ServiceHealthCard status={status} /></div>
      </div>
      <div hidden={section !== 'tablets'}><KioskFleetCard /></div>
      <div hidden={section !== 'video'}>{section === 'video' && <CameraDiagnostics active />}</div>
      <div hidden={section !== 'history'}><div className="grid grid-cols-1 gap-5 xl:grid-cols-2"><HomeVersionsCard /><AuditCard /></div></div>
    </div>
  )
}

/**
 * Cronologia versioni della home (§4.4): ogni salvataggio del layout (tablet o
 * regia) crea una revisione. Il ripristino non sovrascrive la cronologia — crea
 * una nuova revisione che punta a quella scelta, quindi è a sua volta annullabile.
 */
function HomeVersionsCard() {
  const queryClient = useQueryClient()
  const { data: config } = useDashboardConfig()
  const revisions = useQuery({ queryKey: ['system-home-revisions'], queryFn: systemApi.homeRevisions, refetchInterval: 30_000 })
  const [restoring, setRestoring] = useState<number | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const entries = revisions.data?.entries ?? []

  const restore = (version: number) => {
    if (!window.confirm(`Ripristinare la disposizione della home alla versione ${version}? Verrà creata una nuova versione: quella attuale resta nello storico.`)) return
    setRestoring(version)
    setMessage(null)
    systemApi.restoreHomeRevision(version)
      .then(async () => {
        setMessage('Disposizione ripristinata.')
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['system-home-revisions'] }),
          queryClient.invalidateQueries({ queryKey: ['config'] }),
          queryClient.invalidateQueries({ queryKey: ['tablet-layout'] }),
        ])
      })
      .catch(() => setMessage('Ripristino non riuscito. Riprova.'))
      .finally(() => setRestoring(null))
  }

  return (
    <GlassCard className="space-y-2">
      <div className="flex items-center gap-2">
        <History size={16} className="text-[var(--ink-secondary)]" />
        <h2 className="flex-1 text-sm font-semibold text-[var(--ink)]">Versioni della home</h2>
      </div>
      {revisions.isPending ? <p role="status" className="py-3 text-sm text-[var(--ink-secondary)]">Caricamento delle versioni…</p>
        : revisions.isError ? <p role="alert" className="py-3 text-sm text-[var(--ink-secondary)]">Cronologia non disponibile. <button type="button" className="min-h-11 font-semibold text-[var(--action-blue)]" onClick={() => { void revisions.refetch() }}>Riprova</button></p>
        : entries.length === 0
        ? <p className="py-3 text-center text-sm text-[var(--ink-tertiary)]">Nessuna modifica registrata dall’avvio del servizio.</p>
        : entries.slice(0, 10).map((entry, index) => (
          <HomeVersionRow
            key={`${entry.version}-${entry.createdAt}`}
            entry={entry}
            current={index === 0}
            restoring={restoring === entry.version}
            disabled={restoring !== null || config?.storage?.writable === false}
            onRestore={() => restore(entry.version)}
          />
        ))}
      {message && <p className="text-xs font-semibold text-[var(--ink-secondary)]" role="status" aria-live="polite">{message}</p>}
    </GlassCard>
  )
}

function HomeVersionRow({
  entry, current, restoring, disabled, onRestore,
}: {
  entry: HomeRevisionMeta
  current: boolean
  restoring: boolean
  disabled: boolean
  onRestore: () => void
}) {
  return (
    <div className="flex items-center gap-2 rounded-[10px] bg-[var(--fill-subtle)] px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-[var(--ink)]">
          v{entry.version} · {summaryLabel(entry.summary)}
          {entry.source === 'rollback' && <span className="text-[var(--ink-secondary)]"> · ripristino da v{entry.restoredFromVersion}</span>}
        </p>
        <p className="text-[11px] text-[var(--ink-tertiary)]">
          {entry.createdBy === 'tablet' ? 'Tablet' : entry.createdBy === 'desktop' ? 'Regia' : 'Sistema'} · {timeAgo(entry.createdAt)}
        </p>
      </div>
      {!current && (
        <button
          type="button"
          onClick={onRestore}
          disabled={disabled}
          className="tap-target shrink-0 rounded-full bg-[var(--surface-solid)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition active:scale-95 disabled:opacity-40"
        >
          {restoring ? 'Ripristino…' : 'Ripristina'}
        </button>
      )}
    </div>
  )
}

/**
 * Flotta kiosk (§4.5/§12): stato dei tablet (heartbeat 60s) e comandi remoti
 * via lo stream SSE. Le azioni dirompenti (spegni schermo, riavvia) chiedono
 * conferma; il TTS chiede il testo.
 */
function KioskFleetCard() {
  const queryClient = useQueryClient()
  const { data, isPending, isError } = useQuery({ queryKey: ['kiosk-devices'], queryFn: kioskApi.devices, refetchInterval: 30_000 })
  const [message, setMessage] = useState<string | null>(null)
  const devices = data?.devices ?? []

  /**
   * Inviare è un broadcast SSE: il server sa di aver trasmesso, non che il
   * tablet abbia eseguito. Si attende quindi il riscontro del tablet e si
   * mostra quello, invece di dichiarare un successo che non è stato verificato.
   */
  const send = (target: string, command: string, value?: number | string) => {
    setMessage('Invio in corso…')
    kioskApi.command(target, command, value)
      .then(async ({ commandId }) => {
        const deadline = Date.now() + 10_000
        do {
          await new Promise((resolve) => setTimeout(resolve, 500))
          const fresh = await kioskApi.devices()
          queryClient.setQueryData(['kiosk-devices'], fresh)
          const result = fresh.devices.find((item) => item.deviceId === target)?.lastCommand
          if (result?.commandId === commandId && result.status !== 'pending') {
            setMessage(commandResultLabel(result))
            return
          }
        } while (Date.now() < deadline)
        setMessage('Il tablet non ha confermato il comando entro il tempo previsto.')
      })
      .catch(() => setMessage('Comando non inviato. Riprova.'))
  }

  return (
    <GlassCard className="space-y-2">
      <div className="flex items-center gap-2">
        <MonitorSmartphone size={16} className="text-[var(--ink-secondary)]" />
        <h2 className="flex-1 text-sm font-semibold text-[var(--ink)]">Tablet a muro</h2>
        <span className="rounded-full bg-[var(--fill-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)]">{devices.filter((d) => d.online).length} online</span>
      </div>
      {isPending ? <p className="py-4 text-center text-sm text-[var(--ink-tertiary)]" role="status">Ricerca dei tablet…</p>
        : isError ? <p className="rounded-[10px] bg-red-500/10 px-3 py-2 text-sm text-red-700" role="alert">Elenco tablet non disponibile.</p>
          : devices.length === 0 ? <p className="py-4 text-center text-sm text-[var(--ink-tertiary)]">Nessun tablet ancora registrato: il kiosk si presenta da solo entro un minuto dall’apertura.</p>
            : devices.map((d) => (
              <div key={d.deviceId} className="space-y-2 rounded-[12px] bg-[var(--fill-subtle)] px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', d.online ? 'bg-green-500' : 'bg-[var(--fill-subtle)]')} aria-hidden="true" />
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--ink)]">{d.name ?? d.deviceId}</p>
                  <p className="shrink-0 text-[11px] text-[var(--ink-tertiary)]">{d.online ? 'Online' : `Visto ${timeAgo(d.lastSeenAt)}`}</p>
                </div>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  {d.platform === 'tvos' ? tvosDeviceSummary(d) : [
                    d.battery !== undefined && `Batteria ${d.battery}%${d.charging ? ' ⚡︎' : ''}`,
                    d.screenOn !== undefined && `Schermo ${d.screenOn ? 'acceso' : 'spento'}`,
                    d.brightness !== undefined && `Luminosità ${Math.round((d.brightness / 255) * 100)}%`,
                    d.screensaver && 'Screensaver attivo',
                    d.memoryMb !== undefined && `${d.memoryMb} MB usati`,
                    d.fully === 'available' ? `Fully ${d.nativeAudio ? 'audio nativo' : 'senza player audio'}` : d.fully && `Fully ${d.fully === 'blocked' ? 'bloccato' : 'non disponibile'}`,
                    d.audioChannel && `Canale allarme ${d.audioChannel === 'ready' ? 'pronto' : d.audioChannel === 'needs-interaction' ? 'da attivare sul tablet' : d.audioChannel}`,
                  ].filter(Boolean).join(' · ') || 'Nessun dato dal dispositivo'}
                </p>
                <FleetActions device={d} onSend={send} />
              </div>
            ))}
      {message && <p className="text-xs font-semibold text-[var(--ink-secondary)]" role="status" aria-live="polite">{message}</p>}
    </GlassCard>
  )
}

/**
 * Le azioni che richiedono Fully Kiosk restano disabilitate quando il tablet
 * non lo espone: prima erano premibili e la regia dichiarava "Comando inviato"
 * mentre sul tablet non poteva succedere nulla — solo Ricarica e Prova audio,
 * che vivono nel browser, funzionavano davvero.
 */
function FleetActions({
  device, onSend,
}: {
  device: KioskDeviceStatus
  onSend: (target: string, command: string, value?: number | string) => void
}) {
  const tvos = device.platform === 'tvos'
  const readiness = fleetReadiness(device)
  // L'Apple TV non usa Fully: mostra solo i comandi che l'app esegue davvero.
  const blocked = !tvos && !readiness.canRunAll
  const disabledFor = (command: string) => !commandAvailable(device, command)
  if (tvos) {
    return (
      <div className="flex flex-wrap gap-2">
        <FleetButton label="Ricarica" onClick={() => onSend(device.deviceId, 'reload')} />
        <FleetButton
          label="Annuncio"
          onClick={() => {
            const text = window.prompt('Testo da pronunciare sull’Apple TV:')
            if (text?.trim()) onSend(device.deviceId, 'say', text.trim().slice(0, 200))
          }}
        />
        <FleetButton label="Prova audio" onClick={() => onSend(device.deviceId, 'audioTest')} />
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {blocked && (
        <div className="flex items-start gap-2 rounded-[10px] bg-orange-500/10 px-3 py-2">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-orange-600" />
          <p className="text-[11px] leading-relaxed text-orange-700">
            {!readiness.canRunAll && readiness.reason}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <FleetButton label="Ricarica" onClick={() => onSend(device.deviceId, 'reload')} />
        <FleetButton
          label={device.screenOn === false ? 'Accendi schermo' : 'Spegni schermo'}
          disabled={disabledFor('screenOff')}
          onClick={() => {
            if (device.screenOn === false) onSend(device.deviceId, 'screenOn')
            else if (window.confirm('Spegnere lo schermo? Movimento e sensori saranno sospesi per 30 secondi; campanello e allarmi potranno riaccenderlo.')) onSend(device.deviceId, 'screenOff')
          }}
        />
        <FleetButton
          label="Annuncio"
          disabled={disabledFor('say')}
          onClick={() => {
            const text = window.prompt('Testo da pronunciare sul tablet:')
            if (text?.trim()) onSend(device.deviceId, 'say', text.trim().slice(0, 200))
          }}
        />
        <FleetButton
          label="Screensaver"
          disabled={disabledFor('screensaverStart')}
          onClick={() => onSend(device.deviceId, device.screensaver ? 'screensaverStop' : 'screensaverStart')}
        />
        <FleetButton label="Prova audio" onClick={() => onSend(device.deviceId, 'audioTest')} />
        <FleetButton
          label="Riavvia"
          danger
          disabled={disabledFor('restart')}
          onClick={() => {
            if (window.confirm('Riavviare l’app del tablet? Il kiosk ricomparirà da solo.')) onSend(device.deviceId, 'restart')
          }}
        />
      </div>
    </div>
  )
}

function FleetButton({ label, onClick, danger, disabled }: { label: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={disabled ? 'Richiede l’interfaccia JavaScript di Fully Kiosk' : undefined}
      className={cn(
        'min-h-[44px] rounded-full px-3.5 text-xs font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100',
        danger ? 'bg-red-500/10 text-red-600' : 'bg-[var(--surface-solid)] text-[var(--ink-secondary)]',
      )}
    >
      {label}
    </button>
  )
}

/** Log azioni critiche (§3) + foto di emergenza (§11), solo per l'admin. */
function AuditCard() {
  const audit = useQuery({ queryKey: ['system-audit'], queryFn: systemApi.audit, refetchInterval: 30_000 })
  const photos = useQuery({ queryKey: ['alarm-photos'], queryFn: alarmApi.listPhotos, staleTime: 60_000 })
  const entries = audit.data?.entries ?? []

  return (
    <GlassCard className="space-y-2">
      <div className="flex items-center gap-2">
        <ShieldCheck size={16} className="text-[var(--ink-secondary)]" />
        <h2 className="flex-1 text-sm font-semibold text-[var(--ink)]">Azioni critiche & emergenze</h2>
      </div>
      {audit.isPending ? <p role="status" className="py-3 text-sm text-[var(--ink-secondary)]">Caricamento del registro…</p>
        : audit.isError ? <p role="alert" className="py-3 text-sm text-[var(--ink-secondary)]">Registro non disponibile. <button type="button" className="min-h-11 font-semibold text-[var(--action-blue)]" onClick={() => { void audit.refetch() }}>Riprova</button></p>
        : entries.length === 0
        ? <p className="py-3 text-center text-sm text-[var(--ink-tertiary)]">Nessuna apertura o disarmo registrato dall’avvio del servizio.</p>
        : entries.slice(0, 12).map((entry, index) => (
          <div key={`${entry.at}-${index}`} className="flex items-center gap-2 rounded-[10px] bg-[var(--fill-subtle)] px-3 py-2">
            <p className="min-w-0 flex-1 truncate text-sm text-[var(--ink)]">
              {auditActionLabel(entry.domain, entry.service)} · <span className="text-[var(--ink-secondary)]">{entry.entityIds.join(', ')}</span>
            </p>
            <p className="shrink-0 text-[11px] text-[var(--ink-tertiary)]">{entry.role === 'kiosk' ? 'Tablet' : 'Regia'} · {timeAgo(entry.at)}</p>
          </div>
        ))}
      {(photos.data?.photos.length ?? 0) > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--ink-secondary)]">Foto di emergenza ({photos.data!.photos.length})</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {photos.data!.photos.slice(0, 12).map((photo) => (
              <a key={photo.name} href={photo.url} target="_blank" rel="noreferrer" className="shrink-0" aria-label={`Foto di emergenza del ${new Date(photo.takenAt).toLocaleString('it-IT')}`}>
                <img src={photo.url} alt="" className="h-20 w-28 rounded-[10px] object-cover" loading="lazy" />
              </a>
            ))}
          </div>
        </div>
      )}
    </GlassCard>
  )
}

const AUDIT_LABEL: Record<string, string> = {
  'lock.unlock': 'Serratura aperta',
  'lock.open': 'Porta aperta',
  'cover.open_cover': 'Apertura',
  'valve.open_valve': 'Valvola aperta',
  'alarm_control_panel.alarm_disarm': 'Allarme disarmato',
  'siren.turn_on': 'Sirena attivata',
  'siren.turn_off': 'Sirena spenta',
  'homeassistant.turn_off': 'Spegnimento generale',
}

function auditActionLabel(domain: string, service: string): string {
  return AUDIT_LABEL[`${domain}.${service}`] ?? `${domain} · ${service}`
}

function ConnectionCard() {
  const { data: config, isPending: configPending, isError: configError, error: configQueryError } = useDashboardConfig()
  const { mutate: update, isPending } = useUpdateConfig()
  const [haUrl, setHaUrl] = useState<string | null>(null)
  const [haToken, setHaToken] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const id = useId()

  if (configPending && !config) return <GlassCard><p className="py-6 text-center text-sm text-[var(--ink-tertiary)]" role="status">Caricamento della connessione…</p></GlassCard>
  if (configError && !config) {
    return <GlassCard><p className="rounded-[10px] bg-red-500/10 px-3 py-3 text-sm text-red-700" role="alert">{configQueryError instanceof Error ? configQueryError.message : 'Configurazione non disponibile.'}</p></GlassCard>
  }
  if (!config) return null

  const urlLocked = Boolean(config.haConfigLocked?.haUrl)
  const tokenLocked = Boolean(config.haConfigLocked?.haToken)
  const url = haUrl ?? config.haUrl
  const readOnly = config.storage?.writable === false
  const dirty = (!urlLocked && haUrl !== null && haUrl.trim() !== config.haUrl) || (!tokenLocked && Boolean(haToken))

  const save = () => {
    setMessage(null)
    let parsed: URL
    try {
      parsed = new URL(url.trim())
    } catch {
      setMessage({ ok: false, text: 'Inserisci un URL completo, per esempio http://homeassistant.local:8123.' })
      return
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      setMessage({ ok: false, text: 'L’URL deve usare http:// o https://.' })
      return
    }
    update({ haUrl: url.trim(), ...(haToken ? { haToken } : {}) }, {
      onSuccess: () => {
        setHaUrl(null)
        setHaToken('')
        setMessage({ ok: true, text: 'Connessione salvata. La verifica può richiedere qualche secondo.' })
      },
      onError: () => setMessage({ ok: false, text: 'Connessione non salvata. Verifica lo storage e riprova.' }),
    })
  }

  return (
    <GlassCard className="space-y-3">
      <div className="flex items-center gap-2">
        <Server size={16} className="text-[var(--ink-secondary)]" />
        <h2 className="text-sm font-semibold text-[var(--ink)]">Connessione Home Assistant</h2>
      </div>
      {(urlLocked || tokenLocked) && (
        <p className="rounded-[10px] bg-orange-500/10 px-3 py-2 text-xs text-orange-700">
          Credenziali impostate da variabili d'ambiente: non modificabili da qui.
        </p>
      )}
      {configError && (
        <p className="rounded-[10px] bg-orange-500/10 px-3 py-2 text-xs text-orange-700" role="alert">Sincronizzazione interrotta: sono mostrati gli ultimi dati disponibili.</p>
      )}
      {readOnly && (
        <p className="rounded-[10px] bg-orange-500/10 px-3 py-2 text-xs text-orange-700" role="status">Storage in sola lettura: la connessione non può essere modificata.</p>
      )}
      <div className="space-y-1.5">
        <label htmlFor={`${id}-ha-url`} className="text-xs font-semibold text-[var(--ink-secondary)]">URL nella rete LAN</label>
        <input
          id={`${id}-ha-url`}
          type="url"
          value={url}
          onChange={(e) => { setMessage(null); setHaUrl(e.target.value) }}
          disabled={readOnly || urlLocked}
          placeholder="http://homeassistant.local:8123"
          className="w-full rounded-[12px] bg-[var(--fill-subtle)] px-3 py-3 font-mono text-sm text-[var(--ink)] outline-none transition-colors focus:bg-[var(--fill-subtle)] disabled:opacity-45 min-h-[44px]"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-ha-token`} className="text-xs font-semibold text-[var(--ink-secondary)]">Token di lunga durata (vuoto = non modificare)</label>
        <input
          id={`${id}-ha-token`}
          type="password"
          value={haToken}
          onChange={(e) => { setMessage(null); setHaToken(e.target.value) }}
          disabled={readOnly || tokenLocked}
          autoComplete="new-password"
          spellCheck={false}
          placeholder="••••••••••••"
          className="w-full rounded-[12px] bg-[var(--fill-subtle)] px-3 py-3 font-mono text-sm text-[var(--ink)] outline-none transition-colors focus:bg-[var(--fill-subtle)] disabled:opacity-45 min-h-[44px]"
        />
      </div>
      <p className="text-[11px] leading-relaxed text-[var(--ink-tertiary)]">Il token resta nel servizio locale MyHome e non viene incluso nei backup esportati.</p>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-[10px] bg-[var(--fill-subtle)] px-2 py-2">
          <p className="text-[10px] uppercase tracking-[0.12em] text-[var(--ink-tertiary)]">Origine URL</p>
          <p className="mt-0.5 text-xs font-semibold text-[var(--ink-secondary)]">{configSourceLabel(config.haConfigSource?.url ?? 'db')}</p>
        </div>
        <div className="rounded-[10px] bg-[var(--fill-subtle)] px-2 py-2">
          <p className="text-[10px] uppercase tracking-[0.12em] text-[var(--ink-tertiary)]">Origine token</p>
          <p className="mt-0.5 text-xs font-semibold text-[var(--ink-secondary)]">{configSourceLabel(config.haConfigSource?.token ?? 'missing')}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={save}
        disabled={readOnly || isPending || (urlLocked && tokenLocked) || !dirty}
        className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-[14px] bg-[var(--action-blue)] px-4 text-sm font-semibold text-[var(--on-accent)] transition-colors hover:bg-[#0052a3] disabled:opacity-50"
      >
        <Save size={14} /> {isPending ? 'Salvataggio…' : 'Salva connessione'}
      </button>
      {message && (
        <p className={cn('text-xs font-semibold', message.ok ? 'text-green-700' : 'text-red-600')} role={message.ok ? 'status' : 'alert'} aria-live="polite">{message.text}</p>
      )}
    </GlassCard>
  )
}

function configSourceLabel(source: 'env' | 'db' | 'default' | 'missing' | 'invalid') {
  if (source === 'env') return 'Variabile d’ambiente'
  if (source === 'db') return 'Configurazione locale'
  if (source === 'default') return 'Predefinita'
  if (source === 'invalid') return 'Non valida'
  return 'Non configurato'
}

