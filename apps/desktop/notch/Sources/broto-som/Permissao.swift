// The "System audio recording" permission without opening anything: the Mac has no public question for
// it, so this reads what TCC already decided. "permitido", "negado", "nao-perguntado" or "desconhecido".

import Foundation

enum Permissao {
  static func audioDoSistema() -> String {
    typealias Preflight = @convention(c) (CFString, CFDictionary?) -> Int32
    guard let tcc = dlopen("/System/Library/PrivateFrameworks/TCC.framework/Versions/A/TCC", RTLD_NOW) else {
      return "desconhecido"
    }
    defer { dlclose(tcc) }
    guard let simbolo = dlsym(tcc, "TCCAccessPreflight") else { return "desconhecido" }
    let preflight = unsafeBitCast(simbolo, to: Preflight.self)
    switch preflight("kTCCServiceAudioCapture" as CFString, nil) {
    case 0: return "permitido"
    case 1: return "negado"
    case 2: return "nao-perguntado"
    default: return "desconhecido"
    }
  }
}
