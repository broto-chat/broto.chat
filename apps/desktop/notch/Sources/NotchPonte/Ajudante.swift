// The helper state: what the app asked to show and what the person can do with it.
// No AppKit and no network: the panel (step 2) only reads this state and calls `acao`.
// The helper does not talk to the server and keeps no session or secret.

import Foundation

/// What the person did in the notch.
public enum AcaoPessoa: Equatable {
  case permitir(String)
  case recusar(String)
  case abrir(String?)
  /// the option chosen in a question
  case responder(String, opcao: Int)
  /// record the invite's meeting (id) or a new one (nil); `entrar` opens the call too
  case gravar(String?, entrar: Bool)
  case terminar
  case abrirReuniao
  /// remove the notch: only by click (right button on the island)
  case esconder
  case dispensar(String)
  /// stop asking about the call app of this invite
  case ignorar(String)
}

/// The open notch tab: what asks the person, the chat with the right arm, or the meeting.
public enum Aba: String, Equatable { case pede, conversa, reuniao }

/// A line of the chat with the right arm. In memory only: gone when the helper exits.
public struct Fala: Equatable {
  public let daPessoa: Bool
  public let texto: String
}

/// Where the action came from (#504). Decide only by click on the notch, or by key with the panel in focus:
/// a key typed in another app (global shortcut, Esc) never allows or refuses a request.
public enum Origem: Equatable {
  case clique
  case teclado(painelEmFoco: Bool)
}

public final class Ajudante {
  public private(set) var time: [Agente] = []
  public private(set) var pedeVoce = 0
  public private(set) var pedidos: [Pedido] = []
  public private(set) var execucoes: [Execucao] = []
  /// Broto preferences coming from the server (#788)
  public private(set) var olhosSeguem = true
  public private(set) var nivelReacoes: NivelReacoes = .todas
  /// the width of the open notch, relative to the default (the size the person chose in the app)
  public private(set) var escalaAberta: Double = 1
  /// the language of the texts the page draws: `en` when the app did not say
  public private(set) var idioma = "en"
  public private(set) var ultimaReacao: (agente: String, reacao: TipoReacao, texto: String)?
  public private(set) var encerrado = false
  /// the right arm: the only Broto in the notch
  public private(set) var braco: Braco?
  public private(set) var estado = EstadoNotch()
  public var aba: Aba { estado.aba }
  /// this session's chat, in memory only and only the latest ones
  public private(set) var conversa: [Fala] = []
  public static let falasNaTela = 6
  /// the `n` of what the person wrote and still awaits an answer: one at a time
  public private(set) var falando: Int?
  private var ultimoN = 0
  /// what happened to the last line that got no answer (refused or error), for the page to say
  public private(set) var ultimaFalha: EstadoFala?
  /// the person is in the text field (the panel gets the keyboard)
  public var digitando: Bool { estado.digitando }
  /// and has already written something in it: only then does the notch not collapse by itself
  public var temTexto: Bool { estado.temTexto }
  /// which screens the notch shows on (each screen's number in the system); nil: all of them
  public private(set) var telas: [Int]?
  /// the meeting the app is recording; nil, none
  public private(set) var reuniao: Reuniao?
  /// the invite to record: keeps the notice on screen until the person records or dismisses
  public private(set) var convite: Convite?
  /// The mouse has to stay this long over the notch for it to open: passing over does not open it.
  public static let esperaDaEntrada: Double = 0.3
  /// requests with a decision on the way to the server: the button stays off until the answer (#504)
  public private(set) var decidindo: Set<String> = []
  /// the server's last answer, for the card to say what happened
  public private(set) var ultimoResultado: (id: String, resultado: ResultadoDecisao)?

  /// A pending request holds the notch open: it only collapses when nothing is waiting for the person.
  public var seguraAberto: Bool { !pedidos.isEmpty }

  /// With text written in the field, the mouse leaving does not collapse the notch (the text would be lost).
  /// Empty field, or waiting for the right arm's answer, collapses normally.
  public var prendeAberto: Bool { abertoPelaPessoa && digitando && temTexto }

  // Motion (step 5): the view comes from the panel; power and reduced motion, from the system.
  public private(set) var vista: Vista = .recolhido
  public private(set) var energia: Energia = .tomada
  public private(set) var reduzMovimento = false
  /// Called when the motion changes; the panel and the WKWebView apply the new value.
  public var aoMudarMovimento: ((Movimento) -> Void)?
  /// Called when anything the screen shows changed (state, requests, view, motion).
  /// The panel redraws the scene. Runs on the helper's queue.
  public var aoMudar: (() -> Void)?

  /// The notice (3 s) is on screen: a reaction came and the time has not run out.
  public var avisoAtivo: Bool { estado.aviso }
  /// Counts each new reaction: the panel schedules the end of the notice and it only counts if the count did not change.
  public private(set) var avisoSeq = 0
  /// The mouse is over the open notch (or the person opened it by shortcut).
  public var abertoPelaPessoa: Bool { estado.aberto }
  /// How long the notice lasts, in seconds.
  public static let duracaoAviso: Double = 3
  /// Open, it collapses by itself after this long without the person coming back (15 s).
  public static let fechaSozinhoApos: Double = 15
  /// The mouse left the open notch: it collapses only after this time, so a slide outward does not close it (0.6 s).
  public static let esperaDaSaida: Double = 0.6

  /// How much the Broto moves now.
  public var movimentoAtual: Movimento {
    NotchPonte.movimento(vista: vista, energia: energia, reduzMovimento: reduzMovimento)
  }

  public init() {}

  /// The view that holds now: open beats notice, notice beats collapsed. An invite to record
  /// is a notice that stays until the person decides.
  public var vistaAtual: Vista { estado.vista }

  private func vive(_ evento: EventoNotch) -> Bool {
    let novo = transicao(estado, evento)
    guard novo != estado else { return false }
    estado = novo
    return true
  }

  /// Mouse entered or left the open notch area. Leaving with a pending request collapses all the same:
  /// the request stays in the list and the "asks you" stays in the collapsed notch.
  public func mudaAberto(_ aberto: Bool) {
    guard vive(.mouse(aberto: aberto)) else { return }
    atualizaVista()
  }

  /// The notice time ran out. `seq` is what the panel scheduled: a newer reaction holds the notice.
  public func fimDoAviso(seq: Int) {
    guard seq == avisoSeq, vive(.fimDoAviso) else { return }
    atualizaVista()
  }

  private func atualizaVista() {
    mudaVista(vistaAtual)
    aoMudar?()
  }

  /// The page switched tabs: changes the size of the open notch.
  public func mudaAba(_ a: Aba) {
    guard vive(.escolheAba(a)) else { return }
    aoMudar?()
  }

  /// The person entered or left the text field.
  public func mudaDigitando(_ d: Bool) {
    guard vive(.digita(d)) else { return }
    aoMudar?()
  }

  /// The field got text or became empty.
  public func mudaTemTexto(_ t: Bool) {
    _ = vive(.escreve(t))
  }

  /// What the person wrote to the right arm. One line at a time; without a right arm, nothing.
  /// The secret rule belongs to the app, which checks before sending; the page only warns beforehand.
  public func falar(_ texto: String) -> String? {
    let t = texto.trimmingCharacters(in: .whitespaces)
    guard falando == nil, braco != nil, !t.isEmpty, t.utf16.count <= LimitesNotch.falar,
      t.utf16.allSatisfy({ $0 >= 0x20 && $0 != 0x7F })
    else { return nil }
    ultimoN = ultimoN >= LimitesNotch.n ? 1 : ultimoN + 1
    falando = ultimoN
    ultimaFalha = nil
    _ = vive(.falou)
    anota(Fala(daPessoa: true, texto: t))
    aoMudar?()
    return escreve(.falar(n: ultimoN, texto: t))
  }

  private func anota(_ f: Fala) {
    conversa.append(f)
    if conversa.count > Ajudante.falasNaTela { conversa.removeFirst(conversa.count - Ajudante.falasNaTela) }
  }

  public func mudaVista(_ v: Vista) { mudaMovimento { vista = v } }
  public func mudaEnergia(_ e: Energia) { mudaMovimento { energia = e } }
  public func mudaReduzMovimento(_ r: Bool) { mudaMovimento { reduzMovimento = r } }

  private func mudaMovimento(_ muda: () -> Void) {
    let antes = movimentoAtual
    muda()
    let depois = movimentoAtual
    if depois != antes {
      aoMudarMovimento?(depois)
      aoMudar?()
    }
  }

  /// The first line: the versions the helper speaks.
  public func inicio() -> String { escreve(.pronto(versoes: [versaoNotch])) }

  /// Reads a line from the app and returns the reply lines (errors only: the rest has no reply).
  public func recebe(_ linha: String) -> [String] {
    if linha.isEmpty { return [] }
    switch leEntrada(linha) {
    case .recusada(let motivo, let recebida):
      return [escreve(.erro(motivo: motivo, recebida: recebida))]
    case .ok(let m):
      aplica(m)
      aoMudar?()
      return []
    }
  }

  private func aplica(_ m: Entrada) {
    switch m {
    case .estado(let t, let n):
      time = t
      pedeVoce = n
    case .pedidos(let l):
      pedidos = l
      // a request that left the list no longer awaits an answer; the one that stayed is locked until it arrives
      decidindo = decidindo.filter { id in l.contains(where: { $0.id == id }) }
    case .decisao(let id, let resultado):
      guard decidindo.contains(id) else { return }
      decidindo.remove(id)
      ultimoResultado = (id, resultado)
    case .execucoes(let l):
      execucoes = l
    case .reacao(let agente, let reacao, let texto):
      ultimaReacao = (agente, reacao, texto)
      avisoSeq += 1
      _ = vive(.reacao)
      mudaVista(vistaAtual)
    case .prefs(let olhos, let nivel, let escala, let lingua):
      olhosSeguem = olhos
      nivelReacoes = nivel
      escalaAberta = escala
      idioma = lingua
    case .braco(let b):
      braco = b
    case .esquecer:
      conversa = []
      falando = nil
      ultimaFalha = nil
    case .fala(let n, let estado, let texto):
      guard n == falando else { return }
      switch estado {
      case .enviando:
        return
      case .respondeu:
        if let texto { anota(Fala(daPessoa: false, texto: texto)) }
      case .recusada, .erro:
        // the refused text stays neither on screen nor in memory
        if let u = conversa.last, u.daPessoa { conversa.removeLast() }
        ultimaFalha = estado
      }
      falando = nil
    case .telas(let l):
      telas = l
    case .reuniao(let r):
      _ = vive(.reuniao(r != nil))
      reuniao = r
      if !estado.convidando { convite = nil }
      mudaVista(vistaAtual)
    case .convite(let c):
      _ = vive(.convite(c != nil))
      convite = estado.convidando ? c : nil
      mudaVista(vistaAtual)
    case .encerrar:
      encerrado = true
      conversa = []
    }
  }

  /// The line to the app when the person acts. A request the app did not send: nothing.
  /// High risk is not approved in the notch: allowing becomes opening the app.
  /// Allow and refuse carry the version of the request on screen (#557), count only once until
  /// the app answers (`decisao`) and only by click or by key with the panel in focus (#504).
  public func acao(_ a: AcaoPessoa, origem: Origem = .clique) -> String? {
    switch a {
    case .responder(let id, let opcao):
      guard let p = pedidos.first(where: { $0.id == id }), p.tipo == .pergunta, opcao >= 0, opcao < p.opcoes.count
      else { return nil }
      if case .teclado(painelEmFoco: false) = origem { return nil }
      if decidindo.contains(id) { return nil }
      decidindo.insert(id)
      aoMudar?()
      return escreve(.responder(id: id, opcao: opcao))
    case .permitir(let id), .recusar(let id):
      guard let p = pedidos.first(where: { $0.id == id }) else { return nil }
      // a question is answered; the rest that is not an approval only opens the app
      if p.tipo == .pergunta { return nil }
      if p.tipo == .abrir { return escreve(.abrir(id: id)) }
      if case .teclado(painelEmFoco: false) = origem { return nil }
      if decidindo.contains(id) { return nil }
      if case .permitir = a, p.risco == .alto { return escreve(.abrir(id: id)) }
      decidindo.insert(id)
      aoMudar?()
      if case .permitir = a { return escreve(.permitir(id: id, versao: p.versao)) }
      return escreve(.recusar(id: id, versao: p.versao))
    case .abrir(let id):
      if let id, !pedidos.contains(where: { $0.id == id }) { return nil }
      return escreve(.abrir(id: id))
    case .gravar(let id, let entrar):
      // recording opens the microphone: only by click or key with the notch in focus, and one meeting at a time
      if case .teclado(painelEmFoco: false) = origem { return nil }
      guard reuniao == nil else { return nil }
      if let id {
        guard let c = convite, c.id == id else { return nil }
        convite = nil
        _ = vive(.conviteAtendido)
        atualizaVista()
        return escreve(.gravar(id: id, entrar: entrar && c.link))
      }
      return escreve(.gravar(id: nil, entrar: false))
    case .terminar:
      if case .teclado(painelEmFoco: false) = origem { return nil }
      guard reuniao?.estado == .gravando else { return nil }
      return escreve(.terminar)
    case .esconder:
      if case .teclado = origem { return nil }
      return escreve(.esconder)
    case .abrirReuniao:
      guard reuniao != nil else { return nil }
      return escreve(.abrirReuniao)
    case .dispensar(let id):
      guard convite?.id == id else { return nil }
      convite = nil
      _ = vive(.conviteAtendido)
      atualizaVista()
      return escreve(.dispensar(id: id))
    case .ignorar(let id):
      guard convite?.id == id, convite?.app != nil else { return nil }
      convite = nil
      _ = vive(.conviteAtendido)
      atualizaVista()
      return escreve(.ignorar(id: id))
    }
  }

  /// Allow and refuse stay off while this request's decision has not come back.
  public func podeDecidir(_ id: String) -> Bool {
    pedidos.contains(where: { $0.id == id }) && !decidindo.contains(id)
  }

  /// The button the card shows in place of Allow.
  public func podePermitirNoNotch(_ id: String) -> Bool {
    pedidos.first(where: { $0.id == id }).map { $0.risco != .alto && $0.tipo == .aprovacao } ?? false
  }
}
