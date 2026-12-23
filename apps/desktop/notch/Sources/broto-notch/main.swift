// The Mac notch helper (ADR 0039). Step 3: the panel with the broto (WKWebView, no network).
// Reads one JSON per line from stdin, replies on stdout. Exits when the app says to quit or closes
// stdin. Opens no network, reads no file, keeps nothing.
//
// `broto-notch --tem-notch` only answers 1 (some screen has a notch) or 0 and exits: the app uses it
// to decide whether the "Broto in the notch" setting comes on (step 5).
//
// The main thread belongs to AppKit (panel, screen notices, reduced motion, low
// power); stdin is read on a separate thread.

import AppKit
import Foundation
import NotchPonte
import NotchTela

if CommandLine.arguments.dropFirst().first == "--tem-notch" {
  print(temNotch() ? "1" : "0")
  exit(0)
}

let ajudante = Ajudante()
let saida = FileHandle.standardOutput
// everything that touches the helper goes through this queue: the app's lines and the system reads
let fila = DispatchQueue(label: "broto-notch")

// without the app on the other end of the pipe, the helper has nobody to talk to: it quits silently
signal(SIGPIPE, SIG_IGN)

func manda(_ linha: String) {
  do {
    try saida.write(contentsOf: Data(linha.utf8))
  } catch {
    exit(0)
  }
}

let app = NSApplication.shared
// no Dock icon and no menu: the helper is not an app the person opens
app.setActivationPolicy(.accessory)
// One panel per screen: by default on all; the app may choose only some. The scene is the same, but only
// the screen where the mouse stopped shows the open notch; the others stay closed (or with the notice).
var notches: [Int: Notch] = [:]
/// the screen of the open notch (touched only on the helper's queue)
var dono: Int?
var telasEscolhidas: [Int]?
var avisoAgendado = 0
var fichaAberto = 0

// low power, low battery and reduced motion stop the animation (step 5)
let sistema = Sistema(fila: fila) { energia, reduz in
  ajudante.mudaEnergia(energia)
  ajudante.mudaReduzMovimento(reduz)
}
// the scene the page draws: redone on each helper change (runs on its queue)
func areaDe(_ v: Vista) -> AreaVista {
  switch v {
  case .recolhido: return .recolhido
  case .aviso: return .aviso
  case .aberto: return .aberto
  }
}
// Opening needs the mouse still over the notch for 0.3 s: passing over does not open it. A click opens
// at once. Leaving collapses 0.6 s later (coming back in that time cancels), and the open one collapses by itself in 15 s.
// Each entry or exit counts as a token: the old timer does not close the new open one. With text written in the
// field, none of this collapses it: only the × or Esc.
func recolheSeLivre(_ ficha: Int, depois: Double) {
  fila.asyncAfter(deadline: .now() + depois) {
    guard ficha == fichaAberto else { return }
    if ajudante.prendeAberto {
      recolheSeLivre(ficha, depois: depois)
    } else {
      ajudante.mudaAberto(false)
    }
  }
}
func abre(_ tela: Int, ficha: Int) {
  let mudouDeTela = dono != tela
  dono = tela
  if ajudante.abertoPelaPessoa, mudouDeTela { ajudante.aoMudar?() }
  ajudante.mudaAberto(true)
  recolheSeLivre(ficha, depois: Ajudante.fechaSozinhoApos)
}
func mouse(_ tela: Int, _ dentro: Bool) {
  fichaAberto += 1
  let ficha = fichaAberto
  if dentro {
    fila.asyncAfter(deadline: .now() + Ajudante.esperaDaEntrada) {
      if ficha == fichaAberto { abre(tela, ficha: ficha) }
    }
  } else {
    recolheSeLivre(ficha, depois: Ajudante.esperaDaSaida)
  }
}
// what the person did on the page: allow, refuse or open; the helper decides and sends it to the app
func age(_ tela: Int, _ pedido: PedidoDaPagina) {
  let a: AcaoPessoa
  switch pedido {
  case .permitir(let id): a = .permitir(id)
  case .recusar(let id): a = .recusar(id)
  case .abrir(let id): a = .abrir(id)
  case .responder(let id, let opcao): a = .responder(id, opcao: opcao)
  case .gravar(let id, let entrar): a = .gravar(id, entrar: entrar)
  case .terminar: a = .terminar
  case .abrirReuniao: a = .abrirReuniao
  case .esconder: a = .esconder
  case .dispensar(let id): a = .dispensar(id)
  case .ignorar(let id): a = .ignorar(id)
  case .fechar:
    // the × in the header: collapses; the mouse only reopens on leaving the island and coming back
    fichaAberto += 1
    ajudante.mudaDigitando(false)
    ajudante.mudaAberto(false)
    return
  case .abreNotch:
    fichaAberto += 1
    abre(tela, ficha: fichaAberto)
    return
  case .aba(let aba):
    ajudante.mudaAba(aba)
    return
  case .foco(let sim):
    ajudante.mudaDigitando(sim)
    return
  case .texto(let tem):
    ajudante.mudaTemTexto(tem)
    return
  case .falar(let texto):
    if let linha = ajudante.falar(texto) { manda(linha) }
    return
  }
  if let linha = ajudante.acao(a, origem: .clique) { manda(linha) }
}

/// Turns the panels on and off according to the connected screens and the app's choice. On the main thread.
func refazTelas(_ escolhidas: [Int]?) {
  let ligadas = NSScreen.screens.compactMap { Notch.numero($0) }
  let querem = Set(ligadas.filter { escolhidas == nil || escolhidas!.contains($0) })
  for (n, notch) in notches where !querem.contains(n) {
    notch.encerra()
    notches[n] = nil
  }
  for n in querem where notches[n] == nil {
    let notch = Notch(numero: n)
    notch.aoMouse = { dentro in fila.async { mouse(n, dentro) } }
    notch.aoAgir = { pedido in fila.async { age(n, pedido) } }
    notches[n] = notch
  }
  fila.async { ajudante.aoMudar?() }
}
// screens that connect or disconnect: redo the panels
_ = NotificationCenter.default.addObserver(
  forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main
) { _ in refazTelas(telasEscolhidas) }


ajudante.aoMudar = {
  let escolhidas = ajudante.telas
  let teclado = ajudante.digitando
  let donoAgora = dono
  // only two scenes: the mouse screen's and the others' (built here, on the helper's queue)
  let vDono = ajudante.vistaAtual
  let vOutras: Vista =
    vDono == .aberto ? (ajudante.avisoAtivo || ajudante.convite != nil ? .aviso : .recolhido) : vDono
  let doDono = (cenaJSON(ajudante, vista: vDono), areaDe(vDono))
  let dasOutras = (cenaJSON(ajudante, vista: vOutras), areaDe(vOutras))
  let escala = CGFloat(ajudante.escalaAberta)
  DispatchQueue.main.async {
    for (_, notch) in notches where notch.escala != escala {
      notch.escala = escala
      notch.atualiza()
    }
    if escolhidas != telasEscolhidas {
      telasEscolhidas = escolhidas
      refazTelas(escolhidas)
      return
    }
    for (n, notch) in notches {
      let (cena, area) = n == donoAgora ? doDono : dasOutras
      notch.aplica(cena: cena, vista: area)
      notch.aceitaTeclado(teclado && n == donoAgora)
    }
  }
  // the notice lasts 3 s; a newer reaction postpones, and the old timer does not remove it
  if ajudante.avisoAtivo, ajudante.avisoSeq != avisoAgendado {
    avisoAgendado = ajudante.avisoSeq
    let seq = avisoAgendado
    fila.asyncAfter(deadline: .now() + Ajudante.duracaoAviso) { ajudante.fimDoAviso(seq: seq) }
  }
}
refazTelas(nil)
fila.sync {
  ajudante.aoMudar?()
  ajudante.mudaEnergia(energiaAgora())
  ajudante.mudaReduzMovimento(reduzMovimentoAgora())
  manda(ajudante.inicio())
}
sistema.comeca()
// the microphone in use by another app may be a call: the app decides whether to invite to record
let microfone = Microfone(fila: fila) { emUso, apps in manda(escreve(.microfone(emUso: emUso, apps: apps))) }
microfone.comeca()

// stdin is read on its own thread: the main one stays with the AppKit event loop
let leitor = Thread {
  while let linha = readLine(strippingNewline: true) {
    let encerrado: Bool = fila.sync {
      let antes = Set(ajudante.pedidos.map(\.id))
      for resposta in ajudante.recebe(linha) { manda(resposta) }
      // a light tap on the trackpad when a new request arrives (only felt by whoever has a finger on it)
      if ajudante.pedidos.contains(where: { !antes.contains($0.id) }) {
        DispatchQueue.main.async {
          NSHapticFeedbackManager.defaultPerformer.perform(.generic, performanceTime: .now)
        }
      }
      return ajudante.encerrado
    }
    if encerrado { break }
  }
  exit(0)
}
leitor.start()
app.run()
