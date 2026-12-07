import SwiftUI
import UIKit

/// Le chiavi d'icona condivise col kiosk (`CARD_ICON_KEYS` in `src/lib/entityCard.ts`)
/// diventano SF Symbols. Stessa regola delle icone animate del kiosk: si
/// muovono SOLO quando il dispositivo fa qualcosa, mai sui sensori passivi, e
/// mai con "Riduci movimento".
enum CardSymbol {
    static func name(for key: String, active: Bool) -> String {
        let candidate: String
        switch key {
        case "Battery": candidate = "battery.75percent"
        case "CircleArrowUp": candidate = "arrow.up.circle"
        case "Gauge": candidate = "gauge.with.dots.needle.50percent"
        case "Home": candidate = "house"
        case "DoorOpen": candidate = "door.left.hand.open"
        case "DoorClosed": candidate = "door.left.hand.closed"
        case "Columns2": candidate = "window.casement"
        case "Warehouse": candidate = "door.garage.closed"
        case "Fence": candidate = "door.sliding.left.hand.closed"
        case "Sun": candidate = "sun.max"
        case "BatteryFull": candidate = "battery.100percent"
        case "BatteryMedium": candidate = "battery.50percent"
        case "BatteryLow": candidate = "battery.25percent"
        case "ScrollText": candidate = "scroll"
        case "Activity": candidate = "waveform.path.ecg"
        case "ListChecks": candidate = "checklist"
        case "Siren": candidate = "light.beacon.max"
        case "Timer": candidate = "timer"
        case "ToggleRight": candidate = "switch.2"
        case "UserRound": candidate = "person.crop.circle"
        case "Wifi": candidate = "wifi"
        case "AnimBell": candidate = "bell"
        case "AnimBlinds": candidate = "blinds.horizontal.closed"
        case "AnimBlindsMoving": candidate = "blinds.horizontal.open"
        case "AnimBot": candidate = "robotic.vacuum"
        case "AnimCamera": candidate = "video"
        case "AnimCloudSun": candidate = "cloud.sun"
        case "AnimDroplet": candidate = "drop"
        case "AnimEqualizer": candidate = "waveform"
        case "AnimFan": candidate = "fan"
        case "AnimFlame": candidate = "flame"
        case "AnimLightbulb": candidate = active ? "lightbulb.fill" : "lightbulb"
        case "AnimLock": candidate = active ? "lock.open" : "lock"
        case "AnimMist": candidate = "humidifier"
        case "AnimPower": candidate = "poweroutlet.type.f"
        case "AnimRadar": candidate = "sensor"
        case "AnimShield": candidate = "shield"
        case "AnimSnowflake": candidate = "snowflake"
        case "AnimSparkles": candidate = "sparkles"
        case "AnimSpeaker": candidate = "hifispeaker"
        case "AnimThermometer": candidate = "thermometer.medium"
        case "AnimTv": candidate = "tv"
        case "AnimWind": candidate = "wind"
        case "AnimZap": candidate = "bolt"
        default: candidate = "square.grid.2x2"
        }
        // Un simbolo assente in questa versione di tvOS non deve lasciare un buco.
        return UIImage(systemName: candidate) == nil ? "square.grid.2x2" : candidate
    }
}

struct CardIcon: View {
    let key: String
    let active: Bool
    let color: Color
    var size: CGFloat = 44

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let animate = active && !reduceMotion
        Image(systemName: CardSymbol.name(for: key, active: active))
            .font(.system(size: size, weight: .regular))
            .foregroundStyle(color)
            .modifier(Motion(key: key, animate: animate))
            .accessibilityHidden(true)
    }

    /// Effetti di sistema dei simboli (solo transform/opacity, gestiti da tvOS).
    private struct Motion: ViewModifier {
        let key: String
        let animate: Bool

        func body(content: Content) -> some View {
            switch key {
            case "AnimFan":
                content.symbolEffect(.rotate, options: .repeat(.continuous), isActive: animate)
            // .variableColor spegne a turno gli strati: sul televisore, da lontano, un
            // equalizzatore in riproduzione sembrava spento. .breathe pulsa restando leggibile.
            case "AnimEqualizer", "AnimSpeaker", "AnimWind", "AnimFlame", "AnimMist", "AnimSparkles":
                content.symbolEffect(.breathe, options: .repeat(.continuous), isActive: animate)
            case "AnimBot", "AnimBlindsMoving", "Siren", "AnimShield":
                content.symbolEffect(.pulse, options: .repeat(.continuous), isActive: animate)
            default:
                content
            }
        }
    }
}
