// What the helper reads from the Mac (ADR 0039, step 5): whether the screen has a notch, the battery, the
// low power mode and reduced motion. Local read only: no network, no file.

import AppKit
import Foundation
import IOKit.ps
import NotchPonte

/// Some screen of this Mac has a notch (the top safe area is greater than zero).
func temNotch() -> Bool {
  NSScreen.screens.contains { $0.safeAreaInsets.top > 0 }
}

/// Battery and low power mode now.
func energiaAgora() -> Energia {
  var e = Energia(economia: ProcessInfo.processInfo.isLowPowerModeEnabled)
  guard let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
    let fontes = IOPSCopyPowerSourcesList(info)?.takeRetainedValue() as? [CFTypeRef]
  else { return e }
  for fonte in fontes {
    guard let d = IOPSGetPowerSourceDescription(info, fonte)?.takeUnretainedValue() as? [String: Any],
      d[kIOPSTypeKey] as? String == kIOPSInternalBatteryType
    else { continue }
    e.naBateria = d[kIOPSPowerSourceStateKey] as? String == kIOPSBatteryPowerValue
    if let atual = d[kIOPSCurrentCapacityKey] as? Int, let max = d[kIOPSMaxCapacityKey] as? Int, max > 0 {
      e.nivel = atual * 100 / max
    }
  }
  return e
}

/// Reduced motion in the accessibility settings.
func reduzMovimentoAgora() -> Bool {
  NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
}

/// Follows power and reduced motion and notifies when they change. The system notifications
/// arrive at once; checking from time to time covers the battery charge falling bit by bit.
final class Sistema {
  private let fila: DispatchQueue
  private let aoMudar: (Energia, Bool) -> Void
  private var relogio: DispatchSourceTimer?
  private var observadores: [NSObjectProtocol] = []

  init(fila: DispatchQueue, aoMudar: @escaping (Energia, Bool) -> Void) {
    self.fila = fila
    self.aoMudar = aoMudar
  }

  func comeca(intervalo: TimeInterval = 30) {
    let confere: (Notification) -> Void = { [weak self] _ in self?.confere() }
    observadores.append(
      NotificationCenter.default.addObserver(
        forName: Notification.Name.NSProcessInfoPowerStateDidChange, object: nil, queue: nil, using: confere))
    observadores.append(
      NSWorkspace.shared.notificationCenter.addObserver(
        forName: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil, queue: nil,
        using: confere))
    let t = DispatchSource.makeTimerSource(queue: fila)
    t.schedule(deadline: .now(), repeating: intervalo)
    t.setEventHandler { [weak self] in self?.confere() }
    t.resume()
    relogio = t
  }

  private func confere() {
    let e = energiaAgora()
    let r = reduzMovimentoAgora()
    fila.async { self.aoMudar(e, r) }
  }
}
