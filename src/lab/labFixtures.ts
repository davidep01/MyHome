import type { HassEntity } from 'home-assistant-js-websocket'
import type { FavoriteSize } from '../api/backend'

/**
 * Entità SIMULATE del laboratorio widget. Ogni id contiene `simi_lab_`: il
 * sandbox di `callService` le riconosce e non le inoltra mai a Home Assistant.
 * Le copertine sono SVG generati qui, dichiarati come simulati nell'UI.
 */

export interface LabFixture {
  /** Chiave stabile per URL e screenshot (`?only=`). */
  key: string
  /** Settore del catalogo. */
  sector: LabSector
  /** Che cosa mette alla prova la variante. */
  caption: string
  entity: HassEntity
  sizes: FavoriteSize[]
}

export type LabSector =
  | 'Illuminazione' | 'Clima' | 'Multimedia' | 'Videocamere' | 'Sicurezza'
  | 'Energia' | 'Elettrodomestici' | 'Sensori' | 'Scene e automazioni' | 'Presenza e meteo'

export const LAB_SECTORS: LabSector[] = [
  'Multimedia', 'Clima', 'Illuminazione', 'Videocamere', 'Sicurezza',
  'Energia', 'Elettrodomestici', 'Sensori', 'Scene e automazioni', 'Presenza e meteo',
]

const NOW = new Date().toISOString()
const MINUTES_AGO = (minutes: number) => new Date(Date.parse(NOW) - minutes * 60_000).toISOString()

function entity(entity_id: string, state: string, attributes: Record<string, unknown>, changedMinutesAgo = 4): HassEntity {
  const at = MINUTES_AGO(changedMinutesAgo)
  return {
    entity_id,
    state,
    attributes,
    last_changed: at,
    last_updated: at,
    context: { id: `lab-${entity_id}`, parent_id: null, user_id: null },
  }
}

// ── Copertine simulate ──────────────────────────────────────────────────────
// Forme astratte, mai copie di copertine reali: servono a verificare formato,
// ritaglio e colore dominante, non a imitare un contenuto.
function svgArt(width: number, height: number, from: string, to: string, shape: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`
    + `<rect width="100%" height="100%" fill="url(#g)"/>${shape}`
    + `<text x="${width - 14}" y="${height - 14}" text-anchor="end" font-family="-apple-system,Inter,sans-serif" font-size="${Math.round(width / 26)}" fill="rgba(255,255,255,.55)">SIMULATO</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export const LAB_ART = {
  albumNight: svgArt(600, 600, '#0b1f3a', '#5a0f1e', '<circle cx="300" cy="250" r="120" fill="rgba(255,90,70,.85)"/><rect x="0" y="420" width="600" height="180" fill="rgba(160,20,30,.7)"/>'),
  albumSun: svgArt(600, 600, '#f6d365', '#fda085', '<circle cx="300" cy="300" r="170" fill="rgba(255,255,255,.35)"/><circle cx="300" cy="300" r="90" fill="rgba(255,255,255,.5)"/>'),
  podcast: svgArt(600, 600, '#1d2b64', '#6a3093', '<rect x="210" y="150" width="180" height="260" rx="90" fill="rgba(255,255,255,.8)"/><rect x="285" y="410" width="30" height="70" fill="rgba(255,255,255,.8)"/>'),
  moviePoster: svgArt(600, 900, '#0f2027', '#2c5364', '<polygon points="300,180 520,760 80,760" fill="rgba(255,200,120,.75)"/><circle cx="300" cy="300" r="60" fill="rgba(255,255,255,.7)"/>'),
  episodeStill: svgArt(1280, 720, '#134e5e', '#71b280', '<rect x="0" y="460" width="1280" height="260" fill="rgba(0,0,0,.35)"/><circle cx="960" cy="240" r="120" fill="rgba(255,255,255,.55)"/>'),
  videoThumb: svgArt(1280, 720, '#232526', '#b31217', '<polygon points="560,250 560,470 760,360" fill="rgba(255,255,255,.9)"/>'),
  radio: svgArt(600, 600, '#00467f', '#a5cc82', '<path d="M150 360 Q300 160 450 360" stroke="rgba(255,255,255,.8)" stroke-width="26" fill="none"/><circle cx="300" cy="380" r="30" fill="#fff"/>'),
  cameraGarden: svgArt(1280, 720, '#5b7a3a', '#a7c48a', '<rect x="0" y="430" width="1280" height="290" fill="rgba(110,90,60,.65)"/><rect x="120" y="200" width="260" height="230" fill="rgba(240,240,230,.75)"/>'),
  cameraDoor: svgArt(720, 960, '#3a3f47', '#8d939b', '<rect x="210" y="180" width="300" height="600" rx="10" fill="rgba(120,80,50,.85)"/><circle cx="470" cy="490" r="14" fill="#e8c26a"/>'),
} as const

// ── Catalogo ────────────────────────────────────────────────────────────────

const MEDIA_FULL = 1 | 2 | 4 | 8 | 16 | 32 | 4096 | 16384

export const LAB_FIXTURES: LabFixture[] = [
  // Multimedia
  { key: 'media-music', sector: 'Multimedia', caption: 'Musica in riproduzione, copertina quadrata', sizes: ['S', 'M', 'L'],
    entity: entity('media_player.simi_lab_soggiorno', 'playing', {
      friendly_name: 'HomePod Soggiorno', media_content_type: 'music', media_title: 'Notturno sul mare',
      media_artist: 'Orchestra Simulata', media_album_name: 'Studi di luce', entity_picture: LAB_ART.albumNight,
      media_duration: 252, media_position: 171, media_position_updated_at: NOW, volume_level: 0.42, supported_features: MEDIA_FULL,
    }) },
  { key: 'media-music-long', sector: 'Multimedia', caption: 'Titolo e artista molto lunghi, in pausa', sizes: ['S', 'M', 'L'],
    entity: entity('media_player.simi_lab_cucina', 'paused', {
      friendly_name: 'Altoparlante Cucina', media_content_type: 'music',
      media_title: 'Una canzone dal titolo particolarmente lungo che deve troncarsi con eleganza',
      media_artist: 'Ensemble con un nome altrettanto lungo e articolato', media_album_name: 'Raccolta',
      entity_picture: LAB_ART.albumSun, media_duration: 301, media_position: 40, media_position_updated_at: NOW, supported_features: MEDIA_FULL,
    }) },
  { key: 'media-movie', sector: 'Multimedia', caption: 'Film: locandina verticale', sizes: ['M', 'L'],
    entity: entity('media_player.simi_lab_apple_tv', 'playing', {
      friendly_name: 'Apple TV Soggiorno', media_content_type: 'movie', media_title: 'Il faro sulla scogliera',
      app_name: 'TV', entity_picture: LAB_ART.moviePoster, media_duration: 7140, media_position: 2580,
      media_position_updated_at: NOW, supported_features: MEDIA_FULL,
    }) },
  { key: 'media-episode', sector: 'Multimedia', caption: 'Serie: stagione ed episodio, still orizzontale', sizes: ['M', 'L'],
    entity: entity('media_player.simi_lab_tv_camera', 'playing', {
      friendly_name: 'TV Camera', media_content_type: 'tvshow', media_title: 'La stazione nel bosco',
      media_series_title: 'Racconti del nord', media_season: 2, media_episode: 5, app_name: 'Streaming',
      entity_picture: LAB_ART.episodeStill, media_duration: 2700, media_position: 610, media_position_updated_at: NOW, supported_features: MEDIA_FULL,
    }) },
  { key: 'media-podcast', sector: 'Multimedia', caption: 'Podcast', sizes: ['S', 'M'],
    entity: entity('media_player.simi_lab_studio', 'playing', {
      friendly_name: 'Altoparlante Studio', media_content_type: 'podcast', media_title: 'Episodio 42 · Case che ascoltano',
      media_artist: 'Voci di casa', entity_picture: LAB_ART.podcast, media_duration: 3400, media_position: 900,
      media_position_updated_at: NOW, supported_features: 1 | 2 | 4 | 16384,
    }) },
  { key: 'media-radio', sector: 'Multimedia', caption: 'Radio: niente durata, controlli ridotti', sizes: ['S', 'M'],
    entity: entity('media_player.simi_lab_radio', 'playing', {
      friendly_name: 'Radio Bagno', media_content_type: 'music', media_title: 'Onda Simulata FM',
      media_artist: 'In diretta', app_name: 'Radio', entity_picture: LAB_ART.radio, supported_features: 1 | 4 | 4096 | 16384,
    }) },
  { key: 'media-noart', sector: 'Multimedia', caption: 'Nessuna copertina disponibile: ripiego progettato', sizes: ['S', 'M'],
    entity: entity('media_player.simi_lab_camera', 'playing', {
      friendly_name: 'Altoparlante Camera', media_content_type: 'music', media_title: 'Brano senza copertina',
      media_artist: 'Sorgente locale', media_duration: 200, media_position: 30, media_position_updated_at: NOW, supported_features: MEDIA_FULL,
    }) },
  { key: 'media-idle', sector: 'Multimedia', caption: 'Fermo: la tessera si fa discreta', sizes: ['S', 'M'],
    entity: entity('media_player.simi_lab_sala', 'idle', { friendly_name: 'TV Sala', supported_features: MEDIA_FULL }, 90) },

  // Clima
  { key: 'climate-heat', sector: 'Clima', caption: 'Riscaldamento attivo', sizes: ['S', 'M', 'L'],
    entity: entity('climate.simi_lab_soggiorno', 'heat', {
      friendly_name: 'Termostato Soggiorno', hvac_modes: ['off', 'heat', 'cool', 'auto'], hvac_action: 'heating',
      current_temperature: 19.5, temperature: 21, current_humidity: 48, min_temp: 7, max_temp: 30, target_temp_step: 0.5, supported_features: 1 | 128 | 256,
    }) },
  { key: 'climate-cool', sector: 'Clima', caption: 'Raffrescamento in pausa (obiettivo raggiunto)', sizes: ['S', 'M'],
    entity: entity('climate.simi_lab_camera', 'cool', {
      friendly_name: 'Climatizzatore Camera', hvac_modes: ['off', 'cool', 'dry', 'fan_only'], hvac_action: 'idle',
      current_temperature: 24, temperature: 24, min_temp: 16, max_temp: 30, target_temp_step: 1, supported_features: 1 | 128 | 256,
    }) },
  { key: 'climate-off', sector: 'Clima', caption: 'Spento', sizes: ['S', 'M'],
    entity: entity('climate.simi_lab_studio', 'off', {
      friendly_name: 'Termostato Studio', hvac_modes: ['off', 'heat'], current_temperature: 14.5, temperature: 19,
      min_temp: 7, max_temp: 30, target_temp_step: 0.5, supported_features: 1 | 128 | 256,
    }, 300) },
  { key: 'climate-longname', sector: 'Clima', caption: 'Nome molto lungo: lo stato resta leggibile', sizes: ['S', 'M'],
    entity: entity('climate.simi_lab_mansarda', 'heat', {
      friendly_name: 'Termostato della mansarda sopra la camera degli ospiti', hvac_modes: ['off', 'heat'], hvac_action: 'heating',
      current_temperature: 17, temperature: 20.5, min_temp: 7, max_temp: 30, target_temp_step: 0.5, supported_features: 1 | 128 | 256,
    }) },
  { key: 'climate-unavailable', sector: 'Clima', caption: 'Non raggiungibile', sizes: ['S'],
    entity: entity('climate.simi_lab_bagno', 'unavailable', { friendly_name: 'Termostato Bagno' }, 190) },

  // Illuminazione
  { key: 'light-color', sector: 'Illuminazione', caption: 'Accesa a colori, 72%', sizes: ['S', 'M'],
    entity: entity('light.simi_lab_lampada', 'on', {
      friendly_name: 'Lampada Divano', brightness: 184, color_mode: 'hs', hs_color: [262, 70], rgb_color: [136, 77, 255],
      supported_color_modes: ['hs', 'color_temp'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500, supported_features: 32,
    }) },
  { key: 'light-white', sector: 'Illuminazione', caption: 'Accesa bianco caldo, 30%', sizes: ['S', 'M'],
    entity: entity('light.simi_lab_cucina', 'on', {
      friendly_name: 'Luci Cucina', brightness: 77, color_mode: 'color_temp', color_temp_kelvin: 2700,
      supported_color_modes: ['color_temp'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500,
    }) },
  { key: 'light-off', sector: 'Illuminazione', caption: 'Spenta', sizes: ['S', 'M'],
    entity: entity('light.simi_lab_ingresso', 'off', { friendly_name: 'Luce Ingresso', supported_color_modes: ['brightness'] }, 60) },
  { key: 'light-onoff', sector: 'Illuminazione', caption: 'Solo accensione (non dimmerabile)', sizes: ['S'],
    entity: entity('switch.simi_lab_faretti', 'on', { friendly_name: 'Faretti Giardino' }) },
  { key: 'light-unavailable', sector: 'Illuminazione', caption: 'Non raggiungibile', sizes: ['S'],
    entity: entity('light.simi_lab_bagno', 'unavailable', { friendly_name: 'Specchio Bagno' }, 240) },

  // Videocamere (nel laboratorio non c'è flusso reale: verificano il ripiego)
  { key: 'camera-garden', sector: 'Videocamere', caption: 'Videocamera: senza flusso nel laboratorio', sizes: ['M', 'L'],
    entity: entity('camera.simi_lab_giardino', 'idle', { friendly_name: 'Giardino', entity_picture: LAB_ART.cameraGarden, supported_features: 2 }) },
  { key: 'camera-offline', sector: 'Videocamere', caption: 'Videocamera non raggiungibile', sizes: ['M'],
    entity: entity('camera.simi_lab_garage', 'unavailable', { friendly_name: 'Garage' }, 75) },

  // Sicurezza
  { key: 'lock-locked', sector: 'Sicurezza', caption: 'Serratura chiusa', sizes: ['S', 'M'],
    entity: entity('lock.simi_lab_porta', 'locked', { friendly_name: 'Porta d’ingresso' }) },
  { key: 'lock-unlocked', sector: 'Sicurezza', caption: 'Serratura aperta', sizes: ['S'],
    entity: entity('lock.simi_lab_cantina', 'unlocked', { friendly_name: 'Cantina' }) },
  { key: 'alarm-armed', sector: 'Sicurezza', caption: 'Allarme inserito, fuori casa', sizes: ['S', 'M'],
    entity: entity('alarm_control_panel.simi_lab_casa', 'armed_away', { friendly_name: 'Allarme', code_arm_required: false, supported_features: 2 | 4 }) },
  { key: 'alarm-triggered', sector: 'Sicurezza', caption: 'Allarme scattato', sizes: ['M'],
    entity: entity('alarm_control_panel.simi_lab_box', 'triggered', { friendly_name: 'Allarme Box', supported_features: 2 }) },
  { key: 'door-open', sector: 'Sicurezza', caption: 'Finestra aperta', sizes: ['S'],
    entity: entity('binary_sensor.simi_lab_finestra', 'on', { friendly_name: 'Finestra Camera', device_class: 'window' }, 12) },
  { key: 'gate', sector: 'Sicurezza', caption: 'Cancello a impulso', sizes: ['S'],
    entity: entity('cover.simi_lab_cancello', 'closed', { friendly_name: 'Cancello', device_class: 'gate', supported_features: 3 }) },
  { key: 'cover-half', sector: 'Sicurezza', caption: 'Tapparella al 60%', sizes: ['S', 'M'],
    entity: entity('cover.simi_lab_tapparella', 'open', { friendly_name: 'Tapparella Soggiorno', device_class: 'shutter', current_position: 60, supported_features: 15 }) },

  // Energia
  { key: 'energy-power', sector: 'Energia', caption: 'Consumo istantaneo', sizes: ['S', 'M'],
    entity: entity('sensor.simi_lab_consumo', '1840', { friendly_name: 'Consumo casa', device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' }) },
  { key: 'energy-solar', sector: 'Energia', caption: 'Produzione fotovoltaico', sizes: ['S', 'M'],
    entity: entity('sensor.simi_lab_fotovoltaico', '3.2', { friendly_name: 'Fotovoltaico', device_class: 'power', unit_of_measurement: 'kW', state_class: 'measurement' }) },
  { key: 'energy-plug', sector: 'Energia', caption: 'Presa smart accesa', sizes: ['S'],
    entity: entity('switch.simi_lab_presa_tv', 'on', { friendly_name: 'Presa TV', device_class: 'outlet' }) },
  { key: 'ev-battery', sector: 'Energia', caption: 'Auto elettrica: batteria', sizes: ['S'],
    entity: entity('sensor.simi_lab_auto_batteria', '64', { friendly_name: 'Auto batteria', device_class: 'battery', unit_of_measurement: '%' }) },

  // Elettrodomestici
  { key: 'vacuum-cleaning', sector: 'Elettrodomestici', caption: 'Robot in pulizia', sizes: ['S', 'M'],
    entity: entity('vacuum.simi_lab_robot', 'cleaning', { friendly_name: 'Robot', battery_level: 71, fan_speed: 'Standard', supported_features: 1 | 4 | 8 | 16 | 8192 }) },
  { key: 'vacuum-docked', sector: 'Elettrodomestici', caption: 'Robot alla base', sizes: ['S'],
    entity: entity('vacuum.simi_lab_robot2', 'docked', { friendly_name: 'Robot piano su', battery_level: 100, supported_features: 1 | 8192 }, 400) },
  { key: 'washer-timer', sector: 'Elettrodomestici', caption: 'Lavatrice: timer del ciclo', sizes: ['S', 'M'],
    entity: entity('timer.simi_lab_lavatrice', 'active', { friendly_name: 'Lavatrice', duration: '1:30:00', remaining: '0:42:00', finishes_at: new Date(Date.parse(NOW) + 42 * 60_000).toISOString() }) },
  { key: 'fan-on', sector: 'Elettrodomestici', caption: 'Ventilatore al 40%', sizes: ['S'],
    entity: entity('fan.simi_lab_ventilatore', 'on', { friendly_name: 'Ventilatore Studio', percentage: 40, percentage_step: 20, supported_features: 1 }) },

  // Sensori
  { key: 'sensor-temp', sector: 'Sensori', caption: 'Temperatura', sizes: ['S'],
    entity: entity('sensor.simi_lab_temp', '21.4', { friendly_name: 'Temperatura Camera', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }) },
  { key: 'sensor-hum', sector: 'Sensori', caption: 'Umidità', sizes: ['S'],
    entity: entity('sensor.simi_lab_umidita', '63', { friendly_name: 'Umidità Bagno', device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement' }) },
  { key: 'sensor-motion', sector: 'Sensori', caption: 'Movimento rilevato', sizes: ['S'],
    entity: entity('binary_sensor.simi_lab_movimento', 'on', { friendly_name: 'Movimento Corridoio', device_class: 'motion' }, 1) },
  { key: 'sensor-leak', sector: 'Sensori', caption: 'Perdita d’acqua', sizes: ['S'],
    entity: entity('binary_sensor.simi_lab_perdita', 'on', { friendly_name: 'Perdita Lavanderia', device_class: 'moisture' }, 2) },
  { key: 'sensor-smoke-ok', sector: 'Sensori', caption: 'Fumo: tutto a posto', sizes: ['S'],
    entity: entity('binary_sensor.simi_lab_fumo', 'off', { friendly_name: 'Fumo Cucina', device_class: 'smoke' }, 900) },

  // Scene e automazioni
  { key: 'scene', sector: 'Scene e automazioni', caption: 'Scena', sizes: ['S', 'M'],
    entity: entity('scene.simi_lab_cinema', 'scening', { friendly_name: 'Serata cinema' }) },
  { key: 'automation', sector: 'Scene e automazioni', caption: 'Automazione attiva', sizes: ['S'],
    entity: entity('automation.simi_lab_tramonto', 'on', { friendly_name: 'Luci al tramonto', last_triggered: MINUTES_AGO(80) }) },
  { key: 'script', sector: 'Scene e automazioni', caption: 'Script', sizes: ['S'],
    entity: entity('script.simi_lab_buonanotte', 'off', { friendly_name: 'Buonanotte' }) },

  // Presenza e meteo
  { key: 'person-home', sector: 'Presenza e meteo', caption: 'Persona in casa', sizes: ['S'],
    entity: entity('person.simi_lab_anna', 'home', { friendly_name: 'Anna' }, 120) },
  { key: 'person-away', sector: 'Presenza e meteo', caption: 'Persona fuori', sizes: ['S'],
    entity: entity('person.simi_lab_marco', 'not_home', { friendly_name: 'Marco' }, 45) },
  { key: 'weather', sector: 'Presenza e meteo', caption: 'Meteo', sizes: ['S', 'M', 'L'],
    entity: entity('weather.simi_lab_casa', 'partlycloudy', {
      friendly_name: 'Casa', temperature: 12, apparent_temperature: 10, humidity: 71, wind_speed: 14, temperature_unit: '°C', wind_speed_unit: 'km/h',
    }) },
]

/** Stato iniziale del negozio entità del laboratorio. */
export function labEntities(): Record<string, HassEntity> {
  return Object.fromEntries(LAB_FIXTURES.map((fixture) => [fixture.entity.entity_id, fixture.entity]))
}
