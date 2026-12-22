// The system sound for the Mac app's meetings. A small program the app starts when a
// meeting begins and stops when it ends. Reads one JSON per line from stdin ("comeca", "para",
// "encerra") and writes to stdout the capture state and the audio, 16-bit PCM at 16 kHz, mono.
// Opens no network, writes no file, keeps nothing.
//
// `broto-som --permissao` answers the "System audio recording" permission and exits.
// `broto-som --suporta` answers 1 (macOS 14.2 or newer) or 0 and exits.

import Foundation
import SomPonte

let argumento = CommandLine.arguments.dropFirst().first
if argumento == "--permissao" {
  print(Permissao.audioDoSistema())
  exit(0)
}
if argumento == "--suporta" {
  if #available(macOS 14.2, *) { print("1") } else { print("0") }
  exit(0)
}

signal(SIGPIPE, SIG_IGN)
let saida = FileHandle.standardOutput
let escreve = DispatchQueue(label: "broto-som.saida")
func manda(_ linha: String) {
  escreve.async {
    do { try saida.write(contentsOf: Data(linha.utf8)) } catch { exit(0) }
  }
}

@available(macOS 14.2, *)
func roda() -> Never {
  let som = SomDoSistema(manda: manda)
  while let linha = readLine() {
    switch MensagemSom.pedido(linha) {
    case "comeca": som.comeca(idioma: MensagemSom.idioma(linha))
    case "para": som.para()
    case "encerra":
      som.para()
      escreve.sync {}
      exit(0)
    default: continue
    }
  }
  // the app closed stdin: it is over
  som.para()
  escreve.sync {}
  exit(0)
}

if #available(macOS 14.2, *) {
  roda()
}
let idiomaDoApp = readLine().map(MensagemSom.idioma) ?? "en"
manda(MensagemSom.estado("indisponivel", fone: false, motivo: MotivoSom.needsNewerMacOS.texto(idiomaDoApp)))
escreve.sync {}
exit(0)
