// O estado do ajudante: o que o app mandou mostrar e o que a pessoa pode fazer com isso.
// Sem AppKit e sem rede: o painel (passo 2) só lê este estado e chama `acao`.
// O ajudante não fala com o servidor e não guarda sessão nem segredo.

import Foundation

/// O que a pessoa fez no notch.
public enum AcaoPessoa: Equatable {
  case permitir(String)
  case recusar(String)
  case abrir(String?)
  /// a opção escolhida numa pergunta
  case responder(String, opcao: Int)
  /// gravar a reunião do convite (id) ou uma nova (nil); `entrar` abre a chamada junto
  case gravar(String?, entrar: Bool)
  case terminar
  case abrirReuniao
  /// tirar o notch: só por clique (botão direito na ilha)
  case esconder
  case dispensar(String)
  /// não perguntar mais pelo app da chamada deste convite
  case ignorar(String)
}

/// A aba do notch aberto: o que pede a pessoa, a conversa com o braço direito ou a reunião.
public enum Aba: String, Equatable { case pede, conversa, reuniao }

/// Uma fala da conversa com o braço direito. Só em memória: some quando o ajudante encerra.
public struct Fala: Equatable {
  public let daPessoa: Bool
  public let texto: String
}

/// De onde veio a ação (#504). Decidir só por clique no notch, ou por tecla com o painel em foco:
/// uma tecla digitada em outro app (atalho global, Esc) nunca permite nem recusa um pedido.
public enum Origem: Equatable {
  case clique
  case teclado(painelEmFoco: Bool)
}

public final class Ajudante {
  public private(set) var time: [Agente] = []
  public private(set) var pedeVoce = 0
  public private(set) var pedidos: [Pedido] = []
  public private(set) var execucoes: [Execucao] = []
  /// preferências do Broto vindas do servidor (#788)
  public private(set) var olhosSeguem = true
  public private(set) var nivelReacoes: NivelReacoes = .todas
  /// a largura do notch aberto, em relação à padrão (o tamanho que a pessoa escolheu no app)
  public private(set) var escalaAberta: Double = 1
  public private(set) var ultimaReacao: (agente: String, reacao: TipoReacao, texto: String)?
  public private(set) var encerrado = false
  /// o braço direito: o único Broto do notch
  public private(set) var braco: Braco?
  public private(set) var estado = EstadoNotch()
  public var aba: Aba { estado.aba }
  /// a conversa desta sessão, só em memória e só as últimas
  public private(set) var conversa: [Fala] = []
  public static let falasNaTela = 6
  /// o `n` do que a pessoa escreveu e ainda espera resposta: um por vez
  public private(set) var falando: Int?
  private var ultimoN = 0
  /// o que houve com a última fala que não teve resposta (recusada ou erro), para a página dizer
  public private(set) var ultimaFalha: EstadoFala?
  /// a pessoa está no campo de texto (o painel recebe o teclado)
  public var digitando: Bool { estado.digitando }
  /// e já escreveu algo nele: só aí o notch não recolhe sozinho
  public var temTexto: Bool { estado.temTexto }
  /// em quais telas o notch aparece (o número de cada tela no sistema); nil: em todas
  public private(set) var telas: [Int]?
  /// a reunião que o app está gravando; nil, nenhuma
  public private(set) var reuniao: Reuniao?
  /// o convite para gravar: segura o aviso na tela até a pessoa gravar ou dispensar
  public private(set) var convite: Convite?
  /// O mouse precisa ficar este tempo sobre o notch para ele abrir: passar por cima não abre.
  public static let esperaDaEntrada: Double = 0.3
  /// pedidos com uma decisão a caminho do servidor: o botão fica desligado até a resposta (#504)
  public private(set) var decidindo: Set<String> = []
  /// a última resposta do servidor, para o cartão dizer o que houve
  public private(set) var ultimoResultado: (id: String, resultado: ResultadoDecisao)?

  /// Pedido pendente segura o notch aberto: ele só recolhe quando não há nada esperando a pessoa.
  public var seguraAberto: Bool { !pedidos.isEmpty }

  /// Com texto escrito no campo, o mouse que sai não recolhe o notch (o texto se perderia).
  /// Campo vazio, ou esperando a resposta do braço direito, recolhe normalmente.
  public var prendeAberto: Bool { abertoPelaPessoa && digitando && temTexto }

  // Movimento (passo 5): a vista vem do painel; energia e movimento reduzido, do sistema.
  public private(set) var vista: Vista = .recolhido
  public private(set) var energia: Energia = .tomada
  public private(set) var reduzMovimento = false
  /// Chamado quando o movimento muda; o painel e o WKWebView aplicam o novo valor.
  public var aoMudarMovimento: ((Movimento) -> Void)?
  /// Chamado quando qualquer coisa que a tela mostra mudou (estado, pedidos, vista, movimento).
  /// O painel refaz a cena. Roda na fila do ajudante.
  public var aoMudar: (() -> Void)?

  /// O aviso (3 s) está na tela: veio uma reação e o tempo ainda não acabou.
  public var avisoAtivo: Bool { estado.aviso }
  /// Conta cada reação nova: o painel agenda o fim do aviso e só vale se a conta não mudou.
  public private(set) var avisoSeq = 0
  /// O mouse está sobre o notch aberto (ou a pessoa o abriu por atalho).
  public var abertoPelaPessoa: Bool { estado.aberto }
  /// Quanto dura o aviso, em segundos.
  public static let duracaoAviso: Double = 3
  /// Aberto, recolhe sozinho depois de tanto tempo sem a pessoa voltar (15 s).
  public static let fechaSozinhoApos: Double = 15
  /// O mouse saiu do aberto: recolhe só depois deste tempo, para um deslize para fora não fechar (0,6 s).
  public static let esperaDaSaida: Double = 0.6

  /// Quanto o Broto se mexe agora.
  public var movimentoAtual: Movimento {
    NotchPonte.movimento(vista: vista, energia: energia, reduzMovimento: reduzMovimento)
  }

  public init() {}

  /// A vista que vale agora: aberto vence aviso, aviso vence recolhido. Um convite para gravar
  /// é um aviso que fica até a pessoa decidir.
  public var vistaAtual: Vista { estado.vista }

  private func vive(_ evento: EventoNotch) -> Bool {
    let novo = transicao(estado, evento)
    guard novo != estado else { return false }
    estado = novo
    return true
  }

  /// Mouse entrou ou saiu da área do notch aberto. Saindo com pedido pendente, recolhe igual:
  /// o pedido segue na lista e o "pede você" continua no notch recolhido.
  public func mudaAberto(_ aberto: Bool) {
    guard vive(.mouse(aberto: aberto)) else { return }
    atualizaVista()
  }

  /// O tempo do aviso acabou. `seq` é o que o painel agendou: reação mais nova segura o aviso.
  public func fimDoAviso(seq: Int) {
    guard seq == avisoSeq, vive(.fimDoAviso) else { return }
    atualizaVista()
  }

  private func atualizaVista() {
    mudaVista(vistaAtual)
    aoMudar?()
  }

  /// A página trocou de aba: muda o tamanho do aberto.
  public func mudaAba(_ a: Aba) {
    guard vive(.escolheAba(a)) else { return }
    aoMudar?()
  }

  /// A pessoa entrou ou saiu do campo de texto.
  public func mudaDigitando(_ d: Bool) {
    guard vive(.digita(d)) else { return }
    aoMudar?()
  }

  /// O campo ficou com texto ou vazio.
  public func mudaTemTexto(_ t: Bool) {
    _ = vive(.escreve(t))
  }

  /// O que a pessoa escreveu para o braço direito. Uma fala por vez; sem braço direito, nada.
  /// A regra de segredo é do app, que confere antes de enviar; a página só avisa antes.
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

  /// A primeira linha: as versões que o ajudante fala.
  public func inicio() -> String { escreve(.pronto(versoes: [versaoNotch])) }

  /// Lê uma linha do app e devolve as linhas de resposta (só erros: o resto não tem resposta).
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
      // pedido que saiu da lista não espera mais resposta; o que ficou segue travado até ela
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
    case .prefs(let olhos, let nivel, let escala):
      olhosSeguem = olhos
      nivelReacoes = nivel
      escalaAberta = escala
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
        // o texto recusado não fica na tela nem na memória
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

  /// A linha para o app quando a pessoa age. Pedido que o app não mandou: nada.
  /// Risco alto não se aprova no notch: permitir vira abrir o app.
  /// Permitir e recusar levam a versão do pedido que está na tela (#557), valem uma vez só até
  /// o app responder (`decisao`) e só por clique ou por tecla com o painel em foco (#504).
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
      // pergunta se responde; o resto que não é aprovação só abre o app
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
      // gravar abre o microfone: só por clique ou tecla com o notch em foco, e uma reunião por vez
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

  /// Permitir e recusar ficam desligados enquanto a decisão deste pedido não volta.
  public func podeDecidir(_ id: String) -> Bool {
    pedidos.contains(where: { $0.id == id }) && !decidindo.contains(id)
  }

  /// O botão que o cartão mostra no lugar de Permitir.
  public func podePermitirNoNotch(_ id: String) -> Bool {
    pedidos.first(where: { $0.id == id }).map { $0.risco != .alto && $0.tipo == .aprovacao } ?? false
  }
}
