import Foundation
import UIKit

/// Ciò che l'Apple TV racconta di sé alla regia (heartbeat della flotta kiosk).
enum DeviceInfo {
    static var appVersion: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
    }

    static var appBuild: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0"
    }

    @MainActor static var osVersion: String { UIDevice.current.systemVersion }

    /// Identificatore hardware ("AppleTV14,1"): sul simulatore quello simulato.
    static var model: String {
        if let simulated = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] { return simulated }
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: &info.machine) { raw in
            String(decoding: raw.prefix { $0 != 0 }, as: UTF8.self)
        }
    }

    /// Scadenza della firma: la legge dal profilo di provisioning incluso
    /// dall'installazione (tvsign / Xcode). Assente sul simulatore.
    static var signatureExpiresAt: Date? { profile?.expiresAt }

    /// Quando è stata firmata questa installazione (CreationDate del profilo):
    /// l'ultimo rinnovo o deploy di tvsign andato a buon fine.
    static var signedAt: Date? { profile?.createdAt }

    private static var profile: ProvisioningProfile.Dates? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url) else { return nil }
        return ProvisioningProfile.dates(from: data)
    }
}

/// Lettura minima di un `.mobileprovision`: è un plist XML dentro una busta CMS
/// firmata. Non verifica la firma (lo fa tvOS all'avvio): serve solo la data.
enum ProvisioningProfile {
    struct Dates: Equatable {
        let createdAt: Date?
        let expiresAt: Date
    }

    static func dates(from data: Data) -> Dates? {
        guard let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex) else { return nil }
        let plistData = data.subdata(in: start.lowerBound..<end.upperBound)
        guard let plist = try? PropertyListSerialization.propertyList(from: plistData, format: nil) as? [String: Any],
              let expiry = plist["ExpirationDate"] as? Date else { return nil }
        return Dates(createdAt: plist["CreationDate"] as? Date, expiresAt: expiry)
    }

    static func expirationDate(from data: Data) -> Date? { dates(from: data)?.expiresAt }
}

/// Preferenze locali. `UserDefaults` sopravvive agli aggiornamenti perché
/// l'identità dell'app (bundle id) resta la stessa a ogni firma di tvsign.
@MainActor
final class LocalSettings {
    private let defaults: UserDefaults
    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    var serverURL: URL? {
        get { defaults.string(forKey: "serverURL").flatMap(URL.init(string:)) }
        set { defaults.set(newValue?.absoluteString, forKey: "serverURL") }
    }

    /// Nome mostrato in Sistema → Tablet a muro.
    var deviceName: String {
        get { defaults.string(forKey: "deviceName") ?? "Apple TV" }
        set { defaults.set(newValue, forKey: "deviceName") }
    }

    /// Identificatore stabile per la flotta (compatibile con `DEVICE_ID_PATTERN`).
    var deviceId: String {
        if let id = defaults.string(forKey: "deviceId") { return id }
        let id = "appletv-" + UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "").prefix(12)
        defaults.set(id, forKey: "deviceId")
        return id
    }

    /// Uso appreso delle card (`cardUsage` del kiosk), per QUESTO schermo.
    var usageJSON: String {
        get { defaults.string(forKey: "cardUsage") ?? "{}" }
        set { defaults.set(newValue, forKey: "cardUsage") }
    }
}
