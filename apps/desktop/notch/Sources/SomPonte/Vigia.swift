// The system sound rules, without CoreAudio: testable without sound or permission.
//
// Capturing the system sound (a CoreAudio "tap") delivers nothing while no app plays
// sound. So having no audio is only a drop when some app is playing: then the capture is redone.

import Foundation

/// When to redo the system sound capture.
public enum Vigia {
  /// without audio for this long, with some app playing, is a stalled capture
  public static let paradaMs: Double = 3000
  /// after an output switch, wait for the new device to settle
  public static let assentarMs: Double = 250
  /// the capture that did not open tries again at this interval, until recording stops
  public static let tentarDeNovoMs: Double = 1000

  /// The capture stopped delivering audio while some app plays: redo it.
  /// `entregou` is whether it has already delivered something since it opened (before that, it is still starting).
  public static func parou(entregou: Bool, ultimoMs: Double, agoraMs: Double, algoTocando: Bool) -> Bool {
    entregou && algoTocando && agoraMs - ultimoMs >= paradaMs
  }
}

/// Whether the sound output is headphones: with headphones, the microphone does not hear the call and needs no echo removal.
/// Conservative: when in doubt, it is not headphones (removing echo needlessly costs less than letting echo through).
public enum Saida {
  public static func ehFone(nome: String, bluetooth: Bool, usb: Bool, embutidaComFone: Bool) -> Bool {
    if embutidaComFone { return true }
    guard bluetooth || usb else { return false }
    let n = nome.lowercased()
    let alto = ["speaker", "caixa", "pill", "soundlink", "homepod", "sonos", "boombox", "jbl charge", "echo"]
    if alto.contains(where: { n.contains($0) }) { return false }
    let fone = [
      "airpods", "beats", "headphone", "headset", "fone", "earbud", "buds", "wh-", "wf-", "qc", "quietcomfort",
      "jabra", "plantronics", "poly ", "sennheiser", "bose",
    ]
    return fone.contains(where: { n.contains($0) })
  }
}

/// The bridge with the app: one JSON line per message.
public enum MensagemSom {
  public static func estado(_ estado: String, fone: Bool, motivo: String? = nil) -> String {
    var o: [String: Any] = ["tipo": "estado", "estado": estado, "fone": fone]
    if let motivo { o["motivo"] = motivo }
    return linha(o)
  }

  /// An audio block: 16-bit PCM, 16 kHz, mono, and when it starts (ms since the beginning).
  public static func audio(ms: Int, amostras: [Int16]) -> String {
    let dados = amostras.withUnsafeBufferPointer { Data(buffer: $0) }
    return linha(["tipo": "audio", "ms": ms, "pcm": dados.base64EncodedString()])
  }

  public static func linha(_ o: [String: Any]) -> String {
    guard let d = try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys]),
      let s = String(data: d, encoding: .utf8)
    else { return "{}\n" }
    return s + "\n"
  }

  /// The language the app asked for on the request line: `pt-BR` or `en` (the default).
  public static func idioma(_ linha: String) -> String {
    guard let d = linha.data(using: .utf8),
      let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
      o["idioma"] as? String == "pt-BR"
    else { return "en" }
    return "pt-BR"
  }

  /// The app's request: "comeca", "para" or "encerra". A line that is not understood becomes nil.
  public static func pedido(_ linha: String) -> String? {
    guard let d = linha.data(using: .utf8),
      let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
      let t = o["tipo"] as? String, ["comeca", "para", "encerra"].contains(t)
    else { return nil }
    return t
  }
}

/// The reasons the app may show the person, in the language the app asked for (`en` when unknown).
public enum MotivoSom {
  case macDenied, outputChanged, audioRestarted, formatChanged, soundStopped, needsNewerMacOS

  public func texto(_ idioma: String) -> String {
    let pt = idioma == "pt-BR"
    switch self {
    case .macDenied: return pt ? "O Mac não deixou gravar o áudio do sistema." : "The Mac did not allow recording the system audio."
    case .outputChanged: return pt ? "a saída de som mudou" : "the sound output changed"
    case .audioRestarted: return pt ? "o áudio do Mac reiniciou" : "the Mac audio restarted"
    case .formatChanged: return pt ? "o formato do som mudou" : "the sound format changed"
    case .soundStopped: return pt ? "o som do computador parou" : "the computer sound stopped"
    case .needsNewerMacOS: return pt ? "Precisa do macOS 14.2 ou mais novo." : "Needs macOS 14.2 or newer."
    }
  }
}

/// Float in [-1, 1] to 16-bit PCM, without clipping.
public func paraInt16(_ x: [Float]) -> [Int16] {
  x.map { Int16(max(-1, min(1, $0)) * 32767) }
}
