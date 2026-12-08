import { clearTabletLayoutCache } from '../lib/tabletLayoutCache'
const BASE = '/api'

export class ApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function clientContext(): 'desktop' | 'tablet' {
  if (typeof window === 'undefined') return 'desktop'
  const firstSegment = window.location.pathname.split('/').filter(Boolean)[0]
  if (firstSegment && ['kiosk', 'tablet', 'dashboard'].includes(firstSegment)) return 'tablet'
  if (firstSegment && ['entities', 'functions', 'system', 'backend', 'admin', 'settings'].includes(firstSegment)) return 'desktop'
  return window.matchMedia('(pointer: fine)').matches ? 'desktop' : 'tablet'
}

export async function request<T>(
  path: string,
  options?: RequestInit & {
    /** Scrittura di fondo: un 401/403 non svuota la cache offline del layout. */
    background?: boolean
  },
): Promise<T> {
  const { headers: optionHeaders, background, ...requestOptions } = options ?? {}
  const controller = new AbortController()
  const parent = requestOptions.signal
  const abort = () => controller.abort(parent?.reason)
  if (parent?.aborted) abort()
  else parent?.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('La richiesta non ha risposto in tempo')), (path.startsWith('/ai/') || path.startsWith('/ha/camera-webrtc-offer/')) ? 30_000 : 15_000)
  try {
  const res = await fetch(`${BASE}${path}`, {
    ...requestOptions,
    signal: controller.signal,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-MyHome-Client': clientContext(),
      ...(optionHeaders ?? {}),
    },
  })
  if (!res.ok) {
    if (!background && (res.status === 401 || res.status === 403)) clearTabletLayoutCache()
    if (res.status === 401 && !path.startsWith('/auth/') && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('myhome:auth-required'))
    }
    const payload = await res.json().catch(() => null) as { error?: unknown; action?: unknown } | null
    const detail = typeof payload?.error === 'string' ? payload.error : res.status >= 500 ? 'Il server non risponde · riprova' : 'Richiesta non riuscita · riprova'
    const action = typeof payload?.action === 'string' ? ` ${payload.action}` : ''
    throw new ApiError(`${detail}${action}`, res.status)
  }
  return await res.json() as T
  } finally {
    clearTimeout(timeout)
    parent?.removeEventListener('abort', abort)
  }
}

export interface AuthStatus {
  mode: 'disabled' | 'required' | 'misconfigured'
  authenticated: boolean
  role: 'admin' | 'kiosk' | null
  kioskEnabled: boolean
  message?: string
}

export const authApi = {
  status: () => request<AuthStatus>('/auth/status'),
  login: (token: string) => request<{ ok: true; role: 'admin' | 'kiosk' }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ token }),
  }),
  logout: async () => {
    const result = await request<{ ok: true }>('/auth/logout', { method: 'POST', body: '{}' })
    clearTabletLayoutCache()
    return result
  },
}

export interface ScreensaverPhoto {
  name: string
  url: string
  updatedAt: string
}

export interface ScreensaverList {
  photos: ScreensaverPhoto[]
  source: 'local-folder' | 'google-photos'
  /** Presente quando la sorgente remota non è raggiungibile (fallback a locale). */
  error?: string
}

export const screensaverApi = {
  list: () => request<ScreensaverList>('/screensaver'),
}

export interface LinkedCalendarEvent {
  id: string
  title: string
  start: string
  end: string
  allDay: boolean
  calendar: string
  location?: string
}

export const calendarApi = {
  events: () => request<{ configured: boolean; events: LinkedCalendarEvent[] }>('/calendar'),
}

// ── Config ─────────────────────────────────────────────────────────────────

export interface AppConfig {
  haGeneration?: string
  /** Compare-and-swap revision for all configuration writes. */
  configVersion?: number
  haUrl: string
  haToken: string
  haConfigSource?: {
    url: 'env' | 'db' | 'default' | 'invalid'
    token: 'env' | 'db' | 'missing'
  }
  haConfigLocked?: {
    haUrl: boolean
    haToken: boolean
  }
  storage?: {
    writable: boolean
    mode: 'file' | 'read-only'
  }
  weatherCity: string
  newsCategory: string
  newsFeedUrl: string
  /** Link pubblico iCalendar/ICS mostrato nel widget Calendario. */
  calendarFeedUrl?: string
  userName: string
  dashboardName: string
  hiddenEntities?: string[]
  deviceOverrides?: Record<string, DeviceOverride>
  /** @deprecated Backup compatibility only; HA units are preserved. */
  forceCelsius?: boolean
  /** Explicit HA production sensor; unset disables the solar comparison. */
  solarProductionEntityId?: string
  /** @deprecated Use kiosk.homeMode. */
  advancedMode?: boolean
  doorbell?: DoorbellSettings
  doorbells?: DoorbellDevice[]
  groups?: EntityGroup[]
  home?: HomeConfig
  dashboardLayout?: DashboardLayout
  /** Kiosk behaviour: presence wake, adaptive home and local photo screensaver. */
  kiosk?: KioskSettings
  /** Modalità allarme: foto dal tablet e pulsanti di emergenza (§11). */
  alarm?: AlarmSettings
  /** AI features: doorbell Gemini Vision on/off + massimo 8 volti di riferimento. */
  ai?: { doorbellVision?: boolean; faces?: KnownFace[] }
}

/** Volto di riferimento per Gemini Vision (Funzioni → Campanelli → Volti conosciuti). */
export interface KnownFace {
  id: string
  name: string
  /** 1–3 foto frontali come data URL JPEG, ridotte lato client (~512px). */
  images: string[]
}

export interface KioskSettings {
  wakeEntityId?: string
  /** input_boolean che attiva la modalità ospiti (ADR §5.2). */
  guestModeEntityId?: string
  homeMode?: 'composer' | 'grid'
  /** Profilo prestazioni del tablet: qualità piena, bilanciato (auto) o risparmio. */
  perfProfile?: 'quality' | 'balanced' | 'saver'
  screensaver?: {
    enabled?: boolean
    idleSeconds?: number
    slideSeconds?: number
    brightness?: number
    /** Sorgente foto: cartella locale (default) o album pubblico Google Foto. */
    source?: 'local' | 'google'
    sourceUrl?: string
    /** Entità incluse nel recap AI; undefined = selezione automatica. */
    recapEntityIds?: string[]
  }
}

/**
 * Azione rapida configurabile (campanello / emergenza): un bottone con nome
 * pubblico che chiama un servizio HA allowlisted su una entità.
 */
export interface ActionShortcut {
  id: string
  label: string
  /** lucide icon name */
  icon?: string
  entityId: string
  /** servizio esplicito (es. 'turn_on'); se assente lo decide il dominio */
  service?: string
  /** true = pressione prolungata 900ms prima di eseguire (azioni critiche) */
  confirm?: boolean
}

export interface AlarmSettings {
  /** Foto singola dalla fotocamera del tablet quando scatta un'emergenza (opt-in). */
  photo?: boolean
  /** Pulsanti di emergenza nell'overlay critico (sempre a pressione prolungata). */
  shortcuts?: ActionShortcut[]
}

export type WidgetType =
  | 'clock' | 'weather' | 'quickStats' | 'scenes' | 'status'
  | 'entity' | 'group' | 'sensor' | 'camera' | 'people'
  | 'security' | 'system' | 'insight' | 'news' | 'calendar' | 'stack'

export type WidgetSize = 'xs' | 'sm' | 'md' | 'lg' | 'wide'

export interface HomeWidget {
  id: string
  type: WidgetType
  size: WidgetSize
  entityId?: string
  groupId?: string
  label?: string
  entityIds?: string[]
}

/**
 * Configurazione «Home View» (ADR docs/HOMEVIEW_ADR_2026-12-07.md §2): quadranti,
 * preferiti stabili per stanza, aspetto dei widget. Vive in `HomeConfig.homeView`,
 * scritta solo da `PUT /api/layout/home` con `layoutVersion` (CAS).
 */
/** Span bento della tessera preferita: S 1×1, M 2×1, L 2×2. */
export type FavoriteSize = 'S' | 'M' | 'L'
export interface HomeFavorite {
  /** entityId oppure `group:<id>` */
  id: string
  size: FavoriteSize
  /** Stanza ricordata: tiene il preferito nella sua sezione anche se l'entità sparisce da HA. */
  areaId?: string
}
export type FaceKind = 'homeModular' | 'modular' | 'clock' | 'photos' | 'weather' | 'calendar' | 'homeCamera'
export type ModularWidget = 'clock' | 'weather' | 'calendar' | 'waste' | 'energy' | 'timer' | 'media' | `sensor:${string}`
export interface FaceConfig {
  id: string
  kind: FaceKind
  /** Solo `clock`. */
  style?: 'analog' | 'digital'
  /** Solo `homeModular`: id dei preferiti mostrati, max 6. */
  slots?: string[]
  /** Solo `modular`: max 4 widget, un solo quadrante Modular per casa. */
  widgets?: ModularWidget[]
  /** Solo `homeCamera`: max 9 videocamere. */
  cameraIds?: string[]
}
/** Aspetto dei widget (HIG Widgets › Rendering modes): auto = chiaro/scuro full-color. */
export type TileAppearance = 'auto' | 'clear' | 'tinted'
/** Tinte ammesse per l'aspetto «Tinta» (D3): mai rosso/arancio/verde, riservati agli stati. */
export type TileTint = 'blue' | 'graphite' | 'sage' | 'sand' | 'lavender'
export interface HomeViewDevicePrefs {
  faceIds?: string[]
  startFaceId?: string
  appearance?: TileAppearance
  tint?: TileTint
}
export interface HomeViewConfig {
  /** Ordine = ordine dentro la sezione della stanza. Non cambia mai da solo. */
  favorites: HomeFavorite[]
  /** areaId | '_other' */
  sectionOrder?: string[]
  /** Max 8 (indicatore di pagina). */
  faces: FaceConfig[]
  appearance?: TileAppearance
  tint?: TileTint
  night?: 'auto' | 'off'
  nearSeconds?: number
  returnToFaceSeconds?: number
  /** Preferenze per schermo, chiave = deviceId della flotta; max 12. */
  devices?: Record<string, HomeViewDevicePrefs>
}

export interface HomeConfig {
  widgets: HomeWidget[]
  order?: string[]
  positions?: Record<string, { x: number; y: number; w: number; h: number }>
  layoutVersion?: number
  updatedAt?: string
  updatedBy?: 'desktop' | 'tablet' | 'migration' | 'system'
  lastValidPositions?: Record<string, { x: number; y: number; w: number; h: number }>
  /** Home View (schema 4). Assente = non ancora migrata: il primo kiosk scrive il seme. */
  homeView?: HomeViewConfig
}

export interface DoorbellSettings {
  entityId?: string
  cameraEntityId?: string
}

export type DoorbellPriority = 'low' | 'medium' | 'high' | 'critical'

export interface DoorbellDevice {
  id: string
  name: string
  location?: string
  entityId: string
  cameraEntityId?: string
  sound?: string
  volume?: number
  priority?: DoorbellPriority
  active?: boolean
  /** Serrature apribili dal modale del campanello (hold 900ms ciascuna). */
  lockEntityIds?: string[]
  /** Azioni rapide del modale (max 4): luce ingresso, cancello, scena… */
  shortcuts?: ActionShortcut[]
}

export interface EntityGroup {
  id: string
  label: string
  icon?: string
  type?: EntityType
  entityIds: string[]
}

export interface DashboardLayout {
  cols: number
  items: Record<string, { x: number; y: number; w: number; h: number }>
}

export interface DeviceOverride {
  /** Strato "Adesso": 'always' = sempre in evidenza, 'never' = mai. Vuoto = decide il composer. */
  hero?: 'always' | 'never'
  label?: string
  icon?: string
  type?: EntityType
  /** Stanza scelta manualmente nel wizard; precede registry HA e fallback automatico. */
  areaId?: string
  /** Dimensione preferita della card nelle dashboard automatiche. */
  cardSize?: 'XS' | 'S' | 'M' | 'L' | 'XL'
  /** Dimensioni consentite: il composer sceglie la più adatta fra queste. */
  cardSizes?: ('XS' | 'S' | 'M' | 'L' | 'XL')[]
  /** Per i climate: mantiene la card nella Home automatica finché il termostato non è su off. */
  showWhenActive?: boolean
  enabled?: boolean
}

export const configApi = {
  get: () => request<AppConfig>('/config'),
  update: (data: Partial<AppConfig>) =>
    request<{ ok: boolean }>('/config', { method: 'PUT', body: JSON.stringify(data) }),
  exportBackup: () => request<{ version: number; exportedAt: string; store: unknown }>('/config/export'),
  importBackup: (backup: unknown) =>
    request<{ ok: boolean }>('/config/import', { method: 'POST', body: JSON.stringify(backup) }),
}

// ── Tablet layout (kiosk-safe, no admin writes) ─────────────────────────────

export interface DashboardPosition {
  x: number
  y: number
  w: number
  h: number
}

export interface TabletDashboardLayout {
  solarProductionEntityId?: string
  haGeneration?: string
  schemaVersion: 3 | 4
  /** Home View (schema 4); assente = non ancora migrata. */
  homeView?: HomeViewConfig
  dashboardId: string
  widgets: HomeWidget[]
  layout: {
    cols: number
    rowHeight: number
    items: Record<string, DashboardPosition>
    order: string[]
  }
  layoutVersion: number
  updatedAt: string
  updatedBy: 'desktop' | 'tablet' | 'migration' | 'system'
  userName: string
  dashboardName: string
  groups: EntityGroup[]
  doorbells: DoorbellDevice[]
  deviceOverrides: Record<string, DeviceOverride>
  /** Curation data the kiosk needs to filter discovery (not secret). */
  hiddenEntities?: string[]
  kiosk?: KioskSettings
  alarm?: AlarmSettings
  ai?: { doorbellVision?: boolean }
  source?: 'backend' | 'cache'
}

export const layoutApi = {
  get: (dashboardId = 'home') =>
    request<TabletDashboardLayout>(`/layout/${encodeURIComponent(dashboardId)}`, {
      headers: { 'X-MyHome-Client': 'tablet' },
    }),

}

// ── Rooms ───────────────────────────────────────────────────────────────────

export type EntityType =
  | 'light' | 'climate' | 'cover' | 'scene' | 'security' | 'media'
  | 'sensor' | 'switch' | 'camera' | 'vacuum' | 'lock' | 'alarm'
  | 'number' | 'select' | 'button' | 'binary_sensor' | 'siren' | 'fan'
  | 'automation' | 'script' | 'person' | 'device_tracker' | 'weather' | 'water_heater' | 'valve'

export interface RoomEntity {
  id: string
  roomId: string
  entityId: string
  label: string
  type: EntityType
  sortOrder: number
  /** Surfaced in the home "Preferiti" section when true. */
  favorite?: boolean
  /** Optional admin-override lucide icon name. */
  icon?: string
}

export interface Room {
  id: string
  label: string
  icon: string
  sortOrder: number
  entities: RoomEntity[]
}

export const roomsApi = {
  getAll: () => request<Room[]>('/rooms'),
  create: (data: { label: string; icon?: string }) =>
    request<Room>('/rooms', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: { label?: string; icon?: string; sortOrder?: number }) =>
    request<Room>(`/rooms/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request<{ ok: boolean }>(`/rooms/${id}`, { method: 'DELETE' }),
  reorder: (items: { id: string; sortOrder: number }[]) =>
    request<{ ok: boolean }>('/rooms/reorder', { method: 'PUT', body: JSON.stringify(items) }),
}

export const entitiesApi = {
  getAll: (roomId: string) => request<RoomEntity[]>(`/rooms/${roomId}/entities`),
  add: (roomId: string, data: { entityId: string; label: string; type: RoomEntity['type'] }) =>
    request<RoomEntity>(`/rooms/${roomId}/entities`, { method: 'POST', body: JSON.stringify(data) }),
  update: (roomId: string, entityId: string, data: { label?: string; type?: RoomEntity['type'] }) =>
    request<{ ok: boolean }>(`/rooms/${roomId}/entities/${entityId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  remove: (roomId: string, entityId: string) =>
    request<{ ok: boolean }>(`/rooms/${roomId}/entities/${entityId}`, { method: 'DELETE' }),
}

// ── Home Assistant proxy ───────────────────────────────────────────────────

export interface HAHistoryPoint {
  state: string
  last_changed: string
  last_updated: string
  attributes?: Record<string, unknown>
}

export type CameraStreamType = 'web_rtc' | 'hls'

export interface CameraWebRtcConfig {
  configuration: RTCConfiguration
  dataChannel?: string
}

export const haApi = {
  history: (entityId: string, hours = 1) =>
    request<HAHistoryPoint[]>(`/ha/history/${encodeURIComponent(entityId)}?hours=${hours}`),
  states: (signal?: AbortSignal) => request<unknown[]>('/ha/states', { signal }),
  state: (entityId: string) => request<unknown>(`/ha/states/${encodeURIComponent(entityId)}`),
  /** HA registries (areas/devices/entities), proxied over the backend WS. */
  registry: () => request<{ areas: unknown[]; devices: unknown[]; entities: unknown[] }>('/ha/registry'),
  /** Logbook filtrato alle classi significative (timeline di casa). */
  logbook: (hours = 24) =>
    request<{ entity_id: string; name?: string; state?: string; when?: string; message?: string }[]>(`/ha/logbook?hours=${hours}`),
  /** Backend-signed HLS playlist URL for a camera (token stays server-side). */
  cameraHlsUrl: (entityId: string) =>
    request<{ url: string }>(`/ha/camera-hls-url/${encodeURIComponent(entityId)}`),
  cameraCapabilities: (entityId: string) =>
    request<{ frontend_stream_types: CameraStreamType[] }>(`/ha/camera-capabilities/${encodeURIComponent(entityId)}`),
  cameraWebRtcConfig: (entityId: string) =>
    request<CameraWebRtcConfig>(`/ha/camera-webrtc-config/${encodeURIComponent(entityId)}`),
  cameraWebRtcOffer: (entityId: string, offer: string) =>
    request<{ sessionId: string }>(`/ha/camera-webrtc-offer/${encodeURIComponent(entityId)}`, {
      method: 'POST',
      body: JSON.stringify({ offer }),
    }),
  cameraWebRtcCandidate: (sessionId: string, candidate: RTCIceCandidateInit) =>
    request<{ ok: true }>(`/ha/camera-webrtc-candidate/${encodeURIComponent(sessionId)}`, {
      method: 'POST',
      body: JSON.stringify({ candidate }),
    }),
  cameraWebRtcClose: (sessionId: string) =>
    request<{ ok: true }>(`/ha/camera-webrtc-session/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  cameraWebRtcEventsUrl: (sessionId: string) => `/api/ha/camera-webrtc-events/${encodeURIComponent(sessionId)}`,
  service: (domain: string, service: string, data?: Record<string, unknown>, operationId?: string | null) =>
    request<unknown[]>(`/ha/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}`, {
      method: 'POST',
      body: JSON.stringify(data ?? {}),
      ...(operationId ? { headers: { 'X-MyHome-Operation': operationId } } : {}),
    }),
  cameraProxyUrl: (entityId: string) => `/api/ha/camera-proxy/${encodeURIComponent(entityId)}`,
  cameraStreamUrl: (entityId: string) => `/api/ha/camera-stream/${encodeURIComponent(entityId)}`,
  mediaUrl: (path: string) => `/api/ha/media?path=${encodeURIComponent(path)}`,
  /** CSP-safe image URL; revision invalidates artwork reused by media players. */
  imageUrl: (source: string, entityId?: string, revision?: string) => source.startsWith('data:') || source.startsWith('blob:')
    ? source
    : `/api/ha/image?url=${encodeURIComponent(source)}${entityId ? `&entity=${encodeURIComponent(entityId)}` : ''}${revision ? `&revision=${encodeURIComponent(revision)}` : ''}`,
  /** Suonata di prova: rimbalza via SSE su tutti i client (tablet incluso). */
  doorbellTest: (doorbellId: string) =>
    request<{ ok: boolean }>('/ha/doorbell-test', { method: 'POST', body: JSON.stringify({ doorbellId }) }),
}

// ── Allarme (§11): foto singola dal tablet ──────────────────────────────────

export interface AlarmPhotoUpload {
  /** data URL JPEG dalla fotocamera del tablet */
  image: string
  alertId: string
  takenAt: string
  deviceId?: string
}

export interface AlarmPhotoInfo {
  name: string
  url: string
  takenAt: string
}

export type AlarmTestScenario = 'intrusion' | 'siren' | 'smoke'

export type AlarmTestRemoteState =
  | {
      active: true
      id: string
      scenario: AlarmTestScenario
      startedAt: string
      expiresAt: string
      serverNow: string
    }
  | { active: false; serverNow: string }

export const alarmApi = {
  uploadPhoto: (photo: AlarmPhotoUpload) =>
    request<{ ok: true }>('/alarm/photo', { method: 'POST', body: JSON.stringify(photo) }),
  listPhotos: () => request<{ photos: AlarmPhotoInfo[] }>('/alarm/photos'),
  testStatus: () => request<AlarmTestRemoteState>('/alarm/test'),
  startTest: (scenario: AlarmTestScenario) => request<AlarmTestRemoteState>('/alarm/test', {
    method: 'POST',
    body: JSON.stringify({ scenario }),
  }),
  stopTest: () => request<{ ok: true }>('/alarm/test', { method: 'DELETE' }),
}

// ── Flotta kiosk (§4.5/§12) ─────────────────────────────────────────────────

export interface KioskHeartbeatPayload {
  deviceId: string
  name?: string
  battery?: number
  charging?: boolean
  screenOn?: boolean
  brightness?: number
  screensaver?: boolean
  page?: string
  memoryMb?: number
  fully?: 'available' | 'unavailable' | 'blocked'
  nativeAudio?: boolean
  audioChannel?: 'initializing' | 'ready' | 'needs-interaction' | 'error'
  audioPlaying?: boolean
  /** 'tvos' = app nativa Apple TV (vedi docs/tvos/README.md). */
  platform?: 'web' | 'tvos'
  appVersion?: string
  appBuild?: string
  osVersion?: string
  model?: string
  /** Scadenza della firma dell'app Apple TV (profilo di un Apple ID gratuito), ISO. */
  signatureExpiresAt?: string
  /** Emissione di quel profilo: l'ultimo rinnovo o deploy riuscito, ISO. */
  signedAt?: string
  connection?: 'stream' | 'poll'
}

/** Esito dell'ultimo comando remoto, riferito dal tablet stesso. */
export interface KioskCommandResult {
  commandId: string
  status: 'pending' | 'accepted' | 'completed' | 'failed'
  command: string
  ok: boolean
  reason?: string
  at: string
}

export interface KioskDeviceStatus extends KioskHeartbeatPayload {
  lastSeenAt: string
  online: boolean
  lastCommand?: KioskCommandResult
}

export interface KioskCommandAck {
  commandId: string
  status?: 'accepted' | 'completed'
  deviceId: string
  command: string
  ok: boolean
  reason?: string
}

export const kioskApi = {
  heartbeat: (payload: KioskHeartbeatPayload) =>
    request<{ ok: true }>('/kiosk/heartbeat', { method: 'POST', body: JSON.stringify(payload) }),
  devices: () => request<{ devices: KioskDeviceStatus[] }>('/kiosk/devices'),
  command: (target: string, command: string, value?: number | string) =>
    request<{ ok: true; commandId: string }>('/kiosk/command', { method: 'POST', body: JSON.stringify({ target, command, ...(value !== undefined ? { value } : {}) }) }),
  ack: (payload: KioskCommandAck) =>
    request<{ ok: true }>('/kiosk/command-ack', { method: 'POST', body: JSON.stringify(payload) }),
}

export interface AuditEntry {
  at: string
  role: 'admin' | 'kiosk'
  domain: string
  service: string
  entityIds: string[]
}

// ── System status (regia) ───────────────────────────────────────────────────

export interface SystemStatus {
  ha: {
    reachable: boolean
    latencyMs: number | null
    message?: string
    url: string
    source: { url: 'env' | 'db' | 'default' | 'invalid'; token: 'env' | 'db' | 'missing' }
    locked: { haUrl: boolean; haToken: boolean }
  }
  stream: {
    mode: 'idle' | 'ws' | 'poll'
    wsState: 'idle' | 'connecting' | 'connected'
    subscribers: number
    entities: number
    pollMs: number
    lastEventId: number
    lastEventAt: string | null
  }
  storage: { mode: 'file' | 'read-only'; writable: boolean }
  /**
   * Stabilità del ponte dati. Opzionale di proposito: durante un aggiornamento
   * dell'add-on il bundle può essere più nuovo del servizio che lo serve, e la
   * regia deve degradare a "—", non cadere.
   */
  health?: {
    startedAt: string
    connectedSince: string | null
    disconnections: number
    lastDisconnectAt: string | null
    lastDisconnectReason: string | null
  }
  integrations: { gemini: boolean; openweather: boolean }
  now: string
}

export interface ServiceError {
  at: string
  scope: 'ha' | 'stream' | 'storage' | 'ai' | 'weather'
  message: string
  count: number
}

export interface UpdateInfo {
  latest: string | null
  checkedAt: string
  error?: string
}

export interface HomeRevisionSummary {
  /** Semantic widget changes, optional for older saved revisions. */
  widgetsUpdated?: number
  widgetsAdded: number
  widgetsRemoved: number
  widgetsMoved: number
  widgetsResized: number
  reordered: boolean
  /** Home View (schema 4) modificata in questa revisione. */
  homeViewChanged?: boolean
}

export interface HomeRevisionMeta {
  version: number
  createdAt: string
  createdBy: 'desktop' | 'tablet' | 'migration' | 'system'
  source: 'edit' | 'rollback'
  restoredFromVersion?: number
  summary: HomeRevisionSummary
}

export const systemApi = {
  status: () => request<SystemStatus>('/system/status'),
  audit: () => request<{ entries: AuditEntry[] }>('/system/audit'),
  errors: () => request<{ entries: ServiceError[] }>('/system/errors'),
  update: (force = false) => request<UpdateInfo>(`/system/update${force ? '?force=1' : ''}`),
  homeRevisions: () => request<{ entries: HomeRevisionMeta[] }>('/system/home-revisions'),
  restoreHomeRevision: (version: number) => request<unknown>(`/system/home-revisions/${version}/restore`, { method: 'POST' }),
  /** Fa rileggere al Supervisor il repository dell'add-on (solo add-on HA). */
  reloadAddonStore: () => request<{ ok: boolean; reason?: 'no-supervisor' | 'forbidden' | 'failed' }>('/system/addon/reload-store', { method: 'POST' }),
}
