// Bridge protocol with the app (ADR 0039): one JSON per line, with the version first,
// `{"v":1,"tipo":...}`. The same protocol exists in TypeScript (packages/tipos/src/notch.ts); both
// sides read the protocol examples from protocolo/v1.json in the tests.

import Foundation

public let versaoNotch = 1

/// A line longer than this is refused without reading (in UTF-16 units, as in the app).
public let linhaMaxNotch = 64 * 1024

public enum LimitesNotch {
  public static let versao = 64
  public static let nome = 80
  public static let texto = 280
  public static let passo = 140
  public static let time = 32
  public static let pedidos = 50
  public static let execucoes = 20
  /// question in the notch: up to 6 options, each in a pill
  public static let opcoes = 6
  public static let opcao = 80
  /// what the person writes to the right arm and its short answer
  public static let falar = 1000
  public static let fala = 600
  public static let n = 1_000_000
  /// the latest lines of the meeting the notch shows
  public static let falasReuniao = 3
  /// the longest meeting the notch counts, in seconds (one day)
  public static let decorrido = 86_400
  /// the recording volume, from 0 to 10
  public static let nivel = 10
}

/// The meeting the app is recording. The audio and the full text stay in the app.
public enum EstadoReuniao: String, Equatable { case gravando, terminando, escrevendo }

public struct FalaReuniao: Equatable {
  public let eu: Bool
  public let texto: String
  public init(eu: Bool, texto: String) {
    self.eu = eu
    self.texto = texto
  }
}

public struct Reuniao: Equatable {
  public let estado: EstadoReuniao
  public let titulo: String
  public let decorrido: Int
  public let nivel: Int
  /// whether the call sound is arriving
  public let chamada: Bool
  public let falas: [FalaReuniao]
  public init(estado: EstadoReuniao, titulo: String, decorrido: Int, nivel: Int, chamada: Bool, falas: [FalaReuniao]) {
    self.estado = estado
    self.titulo = titulo
    self.decorrido = decorrido
    self.nivel = nivel
    self.chamada = chamada
    self.falas = falas
  }
}

/// An invite to record: a meeting from the calendar about to start, or a call the Mac noticed.
/// `fim`: recording, the call seems to have ended; the notch asks whether to stop.
public enum MotivoConvite: String, Equatable { case agenda, chamada, fim }

/// An app using the microphone now (not counting broto itself).
public struct AppMicrofone: Equatable {
  public let id: String
  public let nome: String
  public init(id: String, nome: String) {
    self.id = id
    self.nome = nome
  }
}

public struct Convite: Equatable {
  public let id: String
  public let motivo: MotivoConvite
  public let titulo: String
  public let detalhe: String?
  public let link: Bool
  /// the app of the noticed call: it is possible to stop asking about it
  public let app: String?
  public init(id: String, motivo: MotivoConvite, titulo: String, detalhe: String?, link: Bool, app: String? = nil) {
    self.id = id
    self.motivo = motivo
    self.titulo = titulo
    self.detalhe = detalhe
    self.link = link
    self.app = app
  }
}

public enum EstadoBroto: String, Equatable { case trabalhando, esperando, dormindo }
public enum Risco: String, Equatable { case baixo, medio, alto }
public enum TipoReacao: String, Equatable { case pedido, entrega, falha }
public enum NivelReacoes: String, Equatable { case todas, poucas, nenhuma }
/// What the request asks for. Without the field, approval.
public enum TipoPedido: String, Equatable { case aprovacao, pergunta, abrir }
/// Where what the person wrote to the right arm goes.
public enum EstadoFala: String, Equatable { case enviando, respondeu, recusada, erro }
public enum MotivoErro: String, Equatable { case versaoDesconhecida = "versao_desconhecida", invalida, longa }

/// The mascot hats (`CHAPEUS_BROTO`, in packages/tipos).
public let chapeusDoAgente: Set<String> = ["nenhum", "natal", "bruxa"]

/// The Broto colors the notch knows (the ones in `CORES_BROTO`, in packages/tipos).
public let coresDoAgente: Set<String> = ["ouro", "orange", "rose", "violet", "bleu", "turquoise", "vert", "ambre", "rouge", "brun", "gris", "creme", "encre"]

public struct Agente: Equatable {
  public let id: String
  public let nome: String
  public let estado: EstadoBroto
  /// the agent's Broto color, when it comes
  public var cor: String? = nil
  public var chapeu: String? = nil
}

public struct Pedido: Equatable {
  public let id: String
  /// the version of the request the notch shows: comes back in allow and refuse (#557)
  public let versao: String
  public let agente: String
  /// the same text as the card in the app
  public let texto: String
  /// high risk is not approved in the notch: it only opens the app
  public let risco: Risco
  public var tipo: TipoPedido = .aprovacao
  /// only on the question: the options, in the card's order
  public var opcoes: [String] = []
  /// the Broto color of whoever asks
  public var cor: String? = nil
  public var chapeu: String? = nil
}

/// The right arm: the only Broto in the notch.
public struct Braco: Equatable {
  public let nome: String
  public var cor: String? = nil
  public var chapeu: String? = nil
  /// how many of the team are working now
  public let trabalhando: Int
}

/// What the server did with the decision that left the notch (#504).
public enum ResultadoDecisao: String, Equatable {
  /// decided: the request leaves the list in the next `pedidos`
  case feita
  /// 409: the request changed or was already decided elsewhere; the new list follows
  case mudou
  /// the server refused (session, permission) or did not answer; the app opens on the request
  case erro
}

public struct Execucao: Equatable {
  public let id: String
  public let agente: String
  public let passo: String
}

/// App → helper.
public enum Entrada: Equatable {
  case estado(time: [Agente], pedeVoce: Int)
  case pedidos([Pedido])
  case execucoes([Execucao])
  case reacao(agente: String, reacao: TipoReacao, texto: String)
  /// the server's answer to an allow or refuse: frees the request's button
  case decisao(id: String, resultado: ResultadoDecisao)
  /// the person's Broto (#788): do the eyes follow the mouse? how much does it react?
  case prefs(olhosSeguem: Bool, reacoes: NivelReacoes, escala: Double, idioma: String)
  /// who the right arm is and how many are working
  case braco(Braco)
  /// what happened to what the person wrote; the text only comes with the answer
  case fala(n: Int, estado: EstadoFala, texto: String?)
  /// which screens the notch shows on (each screen's number in the system); nil: all of them
  case telas([Int]?)
  /// the right arm changed (another workspace or another agent): the chat was with the previous one
  case esquecer
  /// the meeting recording now; nil, none
  case reuniao(Reuniao?)
  /// the invite to record; nil, none
  case convite(Convite?)
  case encerrar
}

/// Helper → app.
public enum Saida: Equatable {
  case pronto(versoes: [Int])
  case permitir(id: String, versao: String)
  case recusar(id: String, versao: String)
  case abrir(id: String?)
  /// the option chosen in a question
  case responder(id: String, opcao: Int)
  /// what the person wrote to the right arm, with no destination: the app decides where it goes
  case falar(n: Int, texto: String)
  /// record the invite's meeting (id) or a new one (nil); `entrar` opens the call too
  case gravar(id: String?, entrar: Bool)
  case terminar
  case abrirReuniao
  /// the person asked to remove the notch (right button on the island)
  case esconder
  case dispensar(id: String)
  /// this Mac's microphone is in use, and by which apps (not counting broto)
  case microfone(emUso: Bool, apps: [AppMicrofone])
  /// stop asking about the call app of this invite
  case ignorar(id: String)
  case erro(motivo: MotivoErro, recebida: Int?)
}

public enum Leitura<T: Equatable>: Equatable {
  case ok(T)
  case recusada(MotivoErro, recebida: Int?)
}

// MARK: - reading

private typealias Obj = [String: Any]

private func ehBooleano(_ n: NSNumber) -> Bool { CFGetTypeID(n) == CFBooleanGetTypeID() }

/// A real integer (not a boolean, no fractional part).
private func inteiro(_ x: Any?) -> Int? {
  guard let n = x as? NSNumber, !ehBooleano(n) else { return nil }
  let d = n.doubleValue
  guard d.isFinite, d == d.rounded(), abs(d) < 1e15 else { return nil }
  return Int(d)
}

private func inteiro(_ x: Any?, max: Int) -> Int? {
  guard let i = inteiro(x), i >= 0, i <= max else { return nil }
  return i
}

private func ehId(_ x: Any?) -> String? {
  guard let s = x as? String else { return nil }
  let u = Array(s.utf8)
  guard !u.isEmpty, u.count <= 128 else { return nil }
  let ok = u.allSatisfy { c in
    (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || c == 0x5F || c == 0x2E
      || c == 0x3A || c == 0x2D
  }
  return ok ? s : nil
}

/// The request version: letters, numbers, _ and -, up to 64.
private func ehVersao(_ x: Any?) -> String? {
  guard let s = x as? String else { return nil }
  let u = Array(s.utf8)
  guard !u.isEmpty, u.count <= LimitesNotch.versao else { return nil }
  let ok = u.allSatisfy { c in
    (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || c == 0x5F || c == 0x2D
  }
  return ok ? s : nil
}

/// Short one-line text, with no control character.
private func texto(_ x: Any?, max: Int) -> String? {
  guard let s = x as? String else { return nil }
  let n = s.utf16.count
  guard n > 0, n <= max else { return nil }
  guard s.utf16.allSatisfy({ $0 >= 0x20 && $0 != 0x7F }) else { return nil }
  return s
}

/// Only the expected fields: an extra field drops the message.
private func soCampos(_ o: Obj, _ campos: Set<String>) -> Bool { Set(o.keys).isSubset(of: campos) }

private func lista<T>(_ x: Any?, max: Int, _ item: (Any) -> T?) -> [T]? {
  guard let a = x as? [Any], a.count <= max else { return nil }
  var saida: [T] = []
  for y in a {
    guard let v = item(y) else { return nil }
    saida.append(v)
  }
  return saida
}

private func falaReuniao(_ x: Any) -> FalaReuniao? {
  guard let o = x as? Obj, soCampos(o, ["eu", "texto"]), let n = o["eu"] as? NSNumber, ehBooleano(n),
    let t = texto(o["texto"], max: LimitesNotch.texto)
  else { return nil }
  return FalaReuniao(eu: n.boolValue, texto: t)
}

/// The scale of the open notch width: a number between 0.8 and 1.3 (not a boolean).
private func escala(_ x: Any?) -> Double? {
  guard let n = x as? NSNumber, !ehBooleano(n) else { return nil }
  let d = n.doubleValue
  return d.isFinite && d >= 0.8 && d <= 1.3 ? d : nil
}

/// The screen language: absent means English; a value that is not known text invalidates the message.
private func idioma(_ x: Any?) -> String? {
  guard let x else { return "en" }
  guard let s = x as? String, ["en", "pt-BR", "es"].contains(s) else { return nil }
  return s
}

private func booleano(_ x: Any?) -> Bool? {
  guard let n = x as? NSNumber, ehBooleano(n) else { return nil }
  return n.boolValue
}

private func reuniao(_ x: Any?) -> Reuniao? {
  guard let o = x as? Obj, soCampos(o, ["estado", "titulo", "decorrido", "nivel", "chamada", "falas"]),
    let e = o["estado"] as? String, let estado = EstadoReuniao(rawValue: e),
    let titulo = texto(o["titulo"], max: LimitesNotch.nome),
    let decorrido = inteiro(o["decorrido"], max: LimitesNotch.decorrido),
    let nivel = inteiro(o["nivel"], max: LimitesNotch.nivel), let chamada = booleano(o["chamada"]),
    let falas = lista(o["falas"], max: LimitesNotch.falasReuniao, falaReuniao)
  else { return nil }
  return Reuniao(estado: estado, titulo: titulo, decorrido: decorrido, nivel: nivel, chamada: chamada, falas: falas)
}

private func convite(_ x: Any?) -> Convite? {
  guard let o = x as? Obj, soCampos(o, ["id", "motivo", "titulo", "detalhe", "link", "app"]), let id = ehId(o["id"]),
    let m = o["motivo"] as? String, let motivo = MotivoConvite(rawValue: m),
    let titulo = texto(o["titulo"], max: LimitesNotch.nome), let link = booleano(o["link"])
  else { return nil }
  var detalhe: String? = nil
  if let d = o["detalhe"] {
    guard let t = texto(d, max: LimitesNotch.nome) else { return nil }
    detalhe = t
  }
  var app: String? = nil
  if let a = o["app"] {
    guard let t = texto(a, max: LimitesNotch.nome) else { return nil }
    app = t
  }
  return Convite(id: id, motivo: motivo, titulo: titulo, detalhe: detalhe, link: link, app: app)
}

private func agente(_ x: Any) -> Agente? {
  guard let o = x as? Obj, soCampos(o, ["id", "nome", "estado", "cor", "chapeu"]),
    let id = ehId(o["id"]), let nome = texto(o["nome"], max: LimitesNotch.nome),
    let e = o["estado"] as? String, let estado = EstadoBroto(rawValue: e)
  else { return nil }
  let c = cor(o)
  let h = chapeu(o)
  guard c.ok, h.ok else { return nil }
  return Agente(id: id, nome: nome, estado: estado, cor: c.cor, chapeu: h.chapeu)
}

/// The color, when it comes: only one of the Broto ones.
private func cor(_ o: Obj) -> (ok: Bool, cor: String?) {
  guard let c = o["cor"] else { return (true, nil) }
  guard let s = c as? String, coresDoAgente.contains(s) else { return (false, nil) }
  return (true, s)
}

private func chapeu(_ o: Obj) -> (ok: Bool, chapeu: String?) {
  guard let h = o["chapeu"] else { return (true, nil) }
  guard let s = h as? String, chapeusDoAgente.contains(s) else { return (false, nil) }
  return (true, s)
}

private func pedido(_ x: Any) -> Pedido? {
  guard let o = x as? Obj,
    soCampos(o, ["id", "versao", "agente", "texto", "risco", "tipo", "opcoes", "cor", "chapeu"]),
    let id = ehId(o["id"]), let versao = ehVersao(o["versao"]), let ag = texto(o["agente"], max: LimitesNotch.nome),
    let t = texto(o["texto"], max: LimitesNotch.texto),
    let r = o["risco"] as? String, let risco = Risco(rawValue: r)
  else { return nil }
  let c = cor(o)
  let h = chapeu(o)
  guard c.ok, h.ok else { return nil }
  var tipo = TipoPedido.aprovacao
  if let tt = o["tipo"] {
    guard let s = tt as? String, let v = TipoPedido(rawValue: s) else { return nil }
    tipo = v
  }
  var opcoes: [String] = []
  if tipo == .pergunta {
    // the question always has options
    guard let l = lista(o["opcoes"], max: LimitesNotch.opcoes, { texto($0, max: LimitesNotch.opcao) }), !l.isEmpty
    else { return nil }
    opcoes = l
  } else if o["opcoes"] != nil {
    return nil
  }
  return Pedido(id: id, versao: versao, agente: ag, texto: t, risco: risco, tipo: tipo, opcoes: opcoes, cor: c.cor, chapeu: h.chapeu)
}

private func execucao(_ x: Any) -> Execucao? {
  guard let o = x as? Obj, soCampos(o, ["id", "agente", "passo"]),
    let id = ehId(o["id"]), let ag = texto(o["agente"], max: LimitesNotch.nome),
    let passo = texto(o["passo"], max: LimitesNotch.passo)
  else { return nil }
  return Execucao(id: id, agente: ag, passo: passo)
}

/// Reads the envelope: size, JSON, object and version. The version is checked before any field.
private func envelope(_ linha: String) -> Result<(Obj, String), Recusa> {
  if linha.utf16.count > linhaMaxNotch { return .failure(Recusa(.longa, nil)) }
  guard let dados = linha.data(using: .utf8),
    let o = (try? JSONSerialization.jsonObject(with: dados)) as? Obj
  else { return .failure(Recusa(.invalida, nil)) }
  guard let v = inteiro(o["v"]) else { return .failure(Recusa(.invalida, nil)) }
  if v != versaoNotch { return .failure(Recusa(.versaoDesconhecida, v)) }
  guard let tipo = o["tipo"] as? String else { return .failure(Recusa(.invalida, nil)) }
  return .success((o, tipo))
}

private struct Recusa: Error {
  let motivo: MotivoErro
  let recebida: Int?
  init(_ motivo: MotivoErro, _ recebida: Int?) {
    self.motivo = motivo
    self.recebida = recebida
  }
}

/// Reads a line the app sends to the helper.
public func leEntrada(_ linha: String) -> Leitura<Entrada> {
  let o: Obj
  let tipo: String
  switch envelope(linha) {
  case .failure(let r): return .recusada(r.motivo, recebida: r.recebida)
  case .success(let e): (o, tipo) = e
  }
  let m: Entrada?
  switch tipo {
  case "estado":
    if soCampos(o, ["v", "tipo", "time", "pedeVoce"]), let time = lista(o["time"], max: LimitesNotch.time, agente),
      let n = inteiro(o["pedeVoce"], max: 9999)
    {
      m = .estado(time: time, pedeVoce: n)
    } else { m = nil }
  case "pedidos":
    if soCampos(o, ["v", "tipo", "lista"]), let l = lista(o["lista"], max: LimitesNotch.pedidos, pedido) {
      m = .pedidos(l)
    } else { m = nil }
  case "execucoes":
    if soCampos(o, ["v", "tipo", "lista"]), let l = lista(o["lista"], max: LimitesNotch.execucoes, execucao) {
      m = .execucoes(l)
    } else { m = nil }
  case "reacao":
    if soCampos(o, ["v", "tipo", "agente", "reacao", "texto"]), let ag = texto(o["agente"], max: LimitesNotch.nome),
      let r = o["reacao"] as? String, let reacao = TipoReacao(rawValue: r),
      let t = texto(o["texto"], max: LimitesNotch.texto)
    {
      m = .reacao(agente: ag, reacao: reacao, texto: t)
    } else { m = nil }
  case "decisao":
    if soCampos(o, ["v", "tipo", "id", "resultado"]), let id = ehId(o["id"]), let r = o["resultado"] as? String,
      let resultado = ResultadoDecisao(rawValue: r)
    {
      m = .decisao(id: id, resultado: resultado)
    } else { m = nil }
  case "prefs":
    if soCampos(o, ["v", "tipo", "olhosSeguem", "reacoes", "escala", "idioma"]), let b = o["olhosSeguem"] as? Bool,
      let r = o["reacoes"] as? String, let nivel = NivelReacoes(rawValue: r), let lingua = idioma(o["idioma"])
    {
      if o["escala"] == nil {
        m = .prefs(olhosSeguem: b, reacoes: nivel, escala: 1, idioma: lingua)
      } else if let e = escala(o["escala"]) {
        m = .prefs(olhosSeguem: b, reacoes: nivel, escala: e, idioma: lingua)
      } else { m = nil }
    } else { m = nil }
  case "braco":
    let c = cor(o)
    let h = chapeu(o)
    if soCampos(o, ["v", "tipo", "nome", "cor", "chapeu", "trabalhando"]), h.ok, let nome = texto(o["nome"], max: LimitesNotch.nome),
      c.ok, let n = inteiro(o["trabalhando"], max: 9999)
    {
      m = .braco(Braco(nome: nome, cor: c.cor, chapeu: h.chapeu, trabalhando: n))
    } else { m = nil }
  case "fala":
    if soCampos(o, ["v", "tipo", "n", "estado", "texto"]), let n = inteiro(o["n"], max: LimitesNotch.n), n > 0,
      let e = o["estado"] as? String, let estado = EstadoFala(rawValue: e)
    {
      // the text only comes with the answer; in the other states, not even the server's message
      if estado == .respondeu {
        if let t = texto(o["texto"], max: LimitesNotch.fala) {
          m = .fala(n: n, estado: estado, texto: t)
        } else { m = nil }
      } else {
        m = o["texto"] == nil ? .fala(n: n, estado: estado, texto: nil) : nil
      }
    } else { m = nil }
  case "telas":
    if soCampos(o, ["v", "tipo", "ids"]), o.keys.contains("ids") {
      if o["ids"] is NSNull {
        m = .telas(nil)
      } else if let l = lista(o["ids"], max: 16, { inteiro($0, max: 4_294_967_295) }) {
        m = .telas(l)
      } else { m = nil }
    } else { m = nil }
  case "esquecer":
    m = soCampos(o, ["v", "tipo"]) ? .esquecer : nil
  case "reuniao":
    if soCampos(o, ["v", "tipo", "reuniao"]), o.keys.contains("reuniao") {
      if o["reuniao"] is NSNull {
        m = .reuniao(nil)
      } else if let r = reuniao(o["reuniao"]) {
        m = .reuniao(r)
      } else { m = nil }
    } else { m = nil }
  case "convite":
    if soCampos(o, ["v", "tipo", "convite"]), o.keys.contains("convite") {
      if o["convite"] is NSNull {
        m = .convite(nil)
      } else if let c = convite(o["convite"]) {
        m = .convite(c)
      } else { m = nil }
    } else { m = nil }
  case "encerrar":
    m = soCampos(o, ["v", "tipo"]) ? .encerrar : nil
  default:
    m = nil
  }
  guard let m else { return .recusada(.invalida, recebida: nil) }
  return .ok(m)
}

/// Reads a line the helper sends to the app (used in the tests, so both sides agree).
public func leSaida(_ linha: String) -> Leitura<Saida> {
  let o: Obj
  let tipo: String
  switch envelope(linha) {
  case .failure(let r): return .recusada(r.motivo, recebida: r.recebida)
  case .success(let e): (o, tipo) = e
  }
  let m: Saida?
  switch tipo {
  case "pronto":
    if soCampos(o, ["v", "tipo", "versoes"]), let a = o["versoes"] as? [Any], !a.isEmpty, a.count <= 8 {
      let vs = a.compactMap { inteiro($0, max: 1000) }
      m = vs.count == a.count ? .pronto(versoes: vs) : nil
    } else { m = nil }
  case "permitir", "recusar":
    if soCampos(o, ["v", "tipo", "id", "versao"]), let id = ehId(o["id"]), let versao = ehVersao(o["versao"]) {
      m = tipo == "permitir" ? .permitir(id: id, versao: versao) : .recusar(id: id, versao: versao)
    } else { m = nil }
  case "abrir":
    if soCampos(o, ["v", "tipo", "id"]), o.keys.contains("id") {
      if o["id"] is NSNull {
        m = .abrir(id: nil)
      } else if let id = ehId(o["id"]) {
        m = .abrir(id: id)
      } else { m = nil }
    } else { m = nil }
  case "responder":
    if soCampos(o, ["v", "tipo", "id", "opcao"]), let id = ehId(o["id"]),
      let opcao = inteiro(o["opcao"], max: LimitesNotch.opcoes - 1)
    {
      m = .responder(id: id, opcao: opcao)
    } else { m = nil }
  case "falar":
    if soCampos(o, ["v", "tipo", "n", "texto"]), let n = inteiro(o["n"], max: LimitesNotch.n), n > 0,
      let t = texto(o["texto"], max: LimitesNotch.falar)
    {
      m = .falar(n: n, texto: t)
    } else { m = nil }
  case "gravar":
    if soCampos(o, ["v", "tipo", "id", "entrar"]), o.keys.contains("id"), let entrar = booleano(o["entrar"]) {
      if o["id"] is NSNull {
        m = .gravar(id: nil, entrar: entrar)
      } else if let id = ehId(o["id"]) {
        m = .gravar(id: id, entrar: entrar)
      } else { m = nil }
    } else { m = nil }
  case "terminar":
    m = soCampos(o, ["v", "tipo"]) ? .terminar : nil
  case "abrirReuniao":
    m = soCampos(o, ["v", "tipo"]) ? .abrirReuniao : nil
  case "esconder":
    m = soCampos(o, ["v", "tipo"]) ? .esconder : nil
  case "dispensar":
    if soCampos(o, ["v", "tipo", "id"]), let id = ehId(o["id"]) { m = .dispensar(id: id) } else { m = nil }
  case "microfone":
    if soCampos(o, ["v", "tipo", "emUso", "apps"]), let b = booleano(o["emUso"]) {
      if let lista = o["apps"] {
        if let arr = lista as? [Any], arr.count <= 8 {
          let apps = arr.compactMap { item -> AppMicrofone? in
            guard let a = item as? Obj, soCampos(a, ["id", "nome"]), let id = ehId(a["id"]),
              let nome = texto(a["nome"], max: LimitesNotch.nome)
            else { return nil }
            return AppMicrofone(id: id, nome: nome)
          }
          m = apps.count == arr.count ? .microfone(emUso: b, apps: apps) : nil
        } else { m = nil }
      } else { m = .microfone(emUso: b, apps: []) }
    } else { m = nil }
  case "ignorar":
    if soCampos(o, ["v", "tipo", "id"]), let id = ehId(o["id"]) { m = .ignorar(id: id) } else { m = nil }
  case "erro":
    let recebida = o["recebida"]
    if soCampos(o, ["v", "tipo", "motivo", "recebida"]), let s = o["motivo"] as? String,
      let motivo = MotivoErro(rawValue: s), recebida == nil || inteiro(recebida) != nil
    {
      m = .erro(motivo: motivo, recebida: inteiro(recebida))
    } else { m = nil }
  default:
    m = nil
  }
  guard let m else { return .recusada(.invalida, recebida: nil) }
  return .ok(m)
}

// MARK: - writing

private func json(_ s: String) -> String {
  let e = JSONEncoder()
  e.outputFormatting = [.withoutEscapingSlashes]
  guard let d = try? e.encode(s), let t = String(data: d, encoding: .utf8) else { return "\"\"" }
  return t
}

/// Writes a helper message as a line, with `v` always first.
public func escreve(_ s: Saida) -> String {
  let corpo: String
  switch s {
  case .pronto(let versoes):
    corpo = "\"tipo\":\"pronto\",\"versoes\":[\(versoes.map(String.init).joined(separator: ","))]"
  case .permitir(let id, let versao):
    corpo = "\"tipo\":\"permitir\",\"id\":\(json(id)),\"versao\":\(json(versao))"
  case .recusar(let id, let versao):
    corpo = "\"tipo\":\"recusar\",\"id\":\(json(id)),\"versao\":\(json(versao))"
  case .abrir(let id):
    corpo = "\"tipo\":\"abrir\",\"id\":\(id.map(json) ?? "null")"
  case .responder(let id, let opcao):
    corpo = "\"tipo\":\"responder\",\"id\":\(json(id)),\"opcao\":\(opcao)"
  case .falar(let n, let texto):
    corpo = "\"tipo\":\"falar\",\"n\":\(n),\"texto\":\(json(texto))"
  case .gravar(let id, let entrar):
    corpo = "\"tipo\":\"gravar\",\"id\":\(id.map(json) ?? "null"),\"entrar\":\(entrar)"
  case .terminar:
    corpo = "\"tipo\":\"terminar\""
  case .abrirReuniao:
    corpo = "\"tipo\":\"abrirReuniao\""
  case .esconder:
    corpo = "\"tipo\":\"esconder\""
  case .dispensar(let id):
    corpo = "\"tipo\":\"dispensar\",\"id\":\(json(id))"
  case .microfone(let emUso, let apps):
    let lista = apps.map { "{\"id\":\(json($0.id)),\"nome\":\(json($0.nome))}" }.joined(separator: ",")
    corpo = "\"tipo\":\"microfone\",\"emUso\":\(emUso)" + (apps.isEmpty ? "" : ",\"apps\":[\(lista)]")
  case .ignorar(let id):
    corpo = "\"tipo\":\"ignorar\",\"id\":\(json(id))"
  case .erro(let motivo, let recebida):
    corpo = "\"tipo\":\"erro\",\"motivo\":\"\(motivo.rawValue)\"" + (recebida.map { ",\"recebida\":\($0)" } ?? "")
  }
  return "{\"v\":\(versaoNotch),\(corpo)}\n"
}
