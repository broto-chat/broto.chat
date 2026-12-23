// Is this Mac's microphone in use, and by which apps? Listens to the "running somewhere" property
// of the default input device: any app that records (Zoom, Meet in the browser, Teams) turns it on.
// On macOS 14 or newer, it also says which apps have the input on: each process becomes the
// outermost .app that contains it (Chrome's helper counts as Chrome), and broto itself does not
// count. While the microphone is on, it rechecks the list every 2 s (another app may join).
// It does not open the microphone and does not ask for permission: it only reads. Whether it is a call is up to the app.

import AppKit
import CoreAudio
import Foundation
import NotchPonte

final class Microfone {
  private let fila: DispatchQueue
  private let aoMudar: (Bool, [AppMicrofone]) -> Void
  private var dispositivo = AudioObjectID(kAudioObjectUnknown)
  private var emUso: Bool?
  private var apps: [AppMicrofone] = []
  private var ouvinteDoDispositivo: AudioObjectPropertyListenerBlock?
  private var relogio: DispatchSourceTimer?

  private var padrao = AudioObjectPropertyAddress(
    mSelector: kAudioHardwarePropertyDefaultInputDevice,
    mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)
  private var rodando = AudioObjectPropertyAddress(
    mSelector: kAudioDevicePropertyDeviceIsRunningSomewhere,
    mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)

  init(fila: DispatchQueue, aoMudar: @escaping (Bool, [AppMicrofone]) -> Void) {
    self.fila = fila
    self.aoMudar = aoMudar
  }

  func comeca() {
    // the default microphone changed (headphones plugged in): start listening to the new one
    AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &padrao, fila) { [weak self] _, _ in
      self?.trocaDispositivo()
    }
    fila.async { self.trocaDispositivo() }
  }

  private func trocaDispositivo() {
    if dispositivo != kAudioObjectUnknown, let o = ouvinteDoDispositivo {
      AudioObjectRemovePropertyListenerBlock(dispositivo, &rodando, fila, o)
    }
    var id = AudioObjectID(kAudioObjectUnknown)
    var tamanho = UInt32(MemoryLayout<AudioObjectID>.size)
    let st = AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &padrao, 0, nil, &tamanho, &id)
    dispositivo = st == noErr ? id : AudioObjectID(kAudioObjectUnknown)
    guard dispositivo != kAudioObjectUnknown else { return confere() }
    let o: AudioObjectPropertyListenerBlock = { [weak self] _, _ in self?.confere() }
    ouvinteDoDispositivo = o
    AudioObjectAddPropertyListenerBlock(dispositivo, &rodando, fila, o)
    confere()
  }

  private func confere() {
    var valor: UInt32 = 0
    var tamanho = UInt32(MemoryLayout<UInt32>.size)
    let ligado =
      dispositivo != kAudioObjectUnknown
      && AudioObjectGetPropertyData(dispositivo, &rodando, 0, nil, &tamanho, &valor) == noErr && valor != 0
    let agora = ligado ? appsNoMicrofone() : []
    // on, recheck every 2 s; off, stop rechecking
    if ligado && relogio == nil {
      let t = DispatchSource.makeTimerSource(queue: fila)
      t.schedule(deadline: .now() + 2, repeating: 2)
      t.setEventHandler { [weak self] in self?.confere() }
      t.resume()
      relogio = t
    } else if !ligado {
      relogio?.cancel()
      relogio = nil
    }
    guard ligado != emUso || agora != apps else { return }
    emUso = ligado
    apps = agora
    aoMudar(ligado, agora)
  }
}

/// The apps with audio input on now, without broto; empty before macOS 14.
func appsNoMicrofone() -> [AppMicrofone] {
  guard #available(macOS 14.0, *) else { return [] }
  var endereco = AudioObjectPropertyAddress(
    mSelector: kAudioHardwarePropertyProcessObjectList, mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)
  var tamanho: UInt32 = 0
  let sistema = AudioObjectID(kAudioObjectSystemObject)
  guard AudioObjectGetPropertyDataSize(sistema, &endereco, 0, nil, &tamanho) == noErr, tamanho > 0 else { return [] }
  var processos = [AudioObjectID](repeating: 0, count: Int(tamanho) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(sistema, &endereco, 0, nil, &tamanho, &processos) == noErr else { return [] }
  var vistos = Set<String>()
  var lista: [AppMicrofone] = []
  for p in processos {
    var entrada: UInt32 = 0
    var t = UInt32(MemoryLayout<UInt32>.size)
    var e = AudioObjectPropertyAddress(
      mSelector: kAudioProcessPropertyIsRunningInput, mScope: kAudioObjectPropertyScopeGlobal,
      mElement: kAudioObjectPropertyElementMain)
    guard AudioObjectGetPropertyData(p, &e, 0, nil, &t, &entrada) == noErr, entrada != 0 else { continue }
    var pid: pid_t = 0
    t = UInt32(MemoryLayout<pid_t>.size)
    e.mSelector = kAudioProcessPropertyPID
    guard AudioObjectGetPropertyData(p, &e, 0, nil, &t, &pid) == noErr, pid > 0 else { continue }
    guard let app = appDoProcesso(pid), !app.id.hasPrefix("chat.broto"), vistos.insert(app.id).inserted else { continue }
    lista.append(app)
    if lista.count == 8 { break }
  }
  return lista
}

/// The outermost .app that contains the process: Chrome's helper becomes Chrome.
private func appDoProcesso(_ pid: pid_t) -> AppMicrofone? {
  var caminho = [CChar](repeating: 0, count: 4096)
  guard proc_pidpath(pid, &caminho, UInt32(caminho.count)) > 0 else { return nil }
  let partes = String(cString: caminho).split(separator: "/", omittingEmptySubsequences: false)
  guard let i = partes.firstIndex(where: { $0.hasSuffix(".app") }) else {
    // a system service (FaceTime and calls go through avconferenced): keeps its own name
    let nome = String(partes.last ?? "")
    guard !nome.isEmpty else { return nil }
    return AppMicrofone(id: nome.replacingOccurrences(of: " ", with: "-"), nome: nome)
  }
  let url = URL(fileURLWithPath: partes[...i].joined(separator: "/"))
  let pacote = Bundle(url: url)
  let id = pacote?.bundleIdentifier ?? url.deletingPathExtension().lastPathComponent.replacingOccurrences(of: " ", with: "-")
  let nome =
    (pacote?.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String)
    ?? (pacote?.object(forInfoDictionaryKey: "CFBundleName") as? String)
    ?? url.deletingPathExtension().lastPathComponent
  return AppMicrofone(id: String(id.prefix(128)), nome: String(nome.prefix(80)))
}
