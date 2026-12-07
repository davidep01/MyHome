import type { HassEntity } from 'home-assistant-js-websocket'
import {
  Activity, Battery, BatteryFull, BatteryLow, BatteryMedium, CircleArrowUp, Columns2, DoorClosed, DoorOpen,
  Fence, Gauge, Home, ListChecks, ScrollText, Siren, Sun, Timer, ToggleRight, UserRound, Warehouse, Wifi,
} from 'lucide-react'
import {
  AnimBell, AnimBlinds, AnimBlindsMoving, AnimBot, AnimCamera, AnimCloudSun,
  AnimDroplet, AnimEqualizer, AnimFan, AnimFlame, AnimLightbulb, AnimLock,
  AnimMist, AnimPower, AnimRadar, AnimShield, AnimSnowflake, AnimSparkles,
  AnimSpeaker, AnimThermometer, AnimTv, AnimWind, AnimZap,
} from '../../icons/animated'
import type { ElementType } from 'react'
import type { RoomEntity } from '../../../api/backend'
import { describeEntityCard, type CardIconKey, type EntityCardModel } from '../../../lib/entityCard'

export { entityName, type WidgetFamily } from '../../../lib/entityCard'

/**
 * La descrizione della card (testi, stati, colori) vive in `lib/entityCard`,
 * pura e condivisa con l'app Apple TV. Qui resta solo ciò che è del kiosk:
 * la chiave d'icona diventa il componente animato.
 */
const ICONS: Record<CardIconKey, ElementType> = {
  Activity, Battery, BatteryFull, BatteryLow, BatteryMedium, CircleArrowUp, Columns2, DoorClosed, DoorOpen,
  Fence, Gauge, Home, ListChecks, ScrollText, Siren, Sun, Timer, ToggleRight, UserRound, Warehouse, Wifi,
  AnimBell, AnimBlinds, AnimBlindsMoving, AnimBot, AnimCamera, AnimCloudSun, AnimDroplet,
  AnimEqualizer, AnimFan, AnimFlame, AnimLightbulb, AnimLock, AnimMist, AnimPower, AnimRadar,
  AnimShield, AnimSnowflake, AnimSparkles, AnimSpeaker, AnimThermometer, AnimTv, AnimWind, AnimZap,
}

export type WidgetEntityMapping = Omit<EntityCardModel, 'icon'> & { Icon: ElementType }

export function mapEntityToWidgetCard(entity: HassEntity | null | undefined, roomEntity: RoomEntity): WidgetEntityMapping {
  const { icon, ...card } = describeEntityCard(entity, roomEntity)
  return { ...card, Icon: ICONS[icon] }
}
