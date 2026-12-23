// How much the notch Broto moves (ADR 0039, step 5). Pure rule, no AppKit: the panel and the
// WKWebView only read the result. Whoever measures battery and reduced motion is `Sistema`, in the
// executable; here it is only decided.
//
// - Low power mode on, or low battery (on battery and at 20% or less): nothing moves.
// - Reduced motion in the Mac's accessibility settings: nothing moves.
// - Collapsed: few frames per second.
// - Notice or open: full animation.

import Foundation

/// What the notch shows now.
public enum Vista: String, Equatable {
  case recolhido
  case aviso
  case aberto
}

/// The Mac's power, as the helper sees it.
public struct Energia: Equatable {
  /// drawing power from the battery (unplugged)
  public var naBateria: Bool
  /// battery charge, 0 to 100; nil without a battery (desktop Mac) or without a reading
  public var nivel: Int?
  /// low power mode (Low Power) on
  public var economia: Bool

  public init(naBateria: Bool = false, nivel: Int? = nil, economia: Bool = false) {
    self.naBateria = naBateria
    self.nivel = nivel
    self.economia = economia
  }

  /// Plugged in, without saving: the normal.
  public static let tomada = Energia()
}

/// How much the Broto moves.
public enum Movimento: Equatable {
  /// frozen on a single frame
  case parado
  /// a few frames per second
  case poucosQuadros(Int)
  /// full animation
  case cheio
}

/// On battery with this charge or less, the battery is low.
public let bateriaBaixa = 20
/// Frames per second of the collapsed Broto.
public let quadrosRecolhido = 4

/// Saving or low battery: the animation stops entirely.
public func poupaEnergia(_ e: Energia) -> Bool {
  if e.economia { return true }
  guard e.naBateria, let nivel = e.nivel else { return false }
  return nivel <= bateriaBaixa
}

/// The rule: how much the Broto moves in this view, with this power and this motion setting.
public func movimento(vista: Vista, energia: Energia, reduzMovimento: Bool) -> Movimento {
  if poupaEnergia(energia) || reduzMovimento { return .parado }
  switch vista {
  case .recolhido: return .poucosQuadros(quadrosRecolhido)
  case .aviso, .aberto: return .cheio
  }
}
