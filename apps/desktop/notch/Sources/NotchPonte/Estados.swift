import Foundation

public enum FonteDoEvento: String, CaseIterable {
  case pessoa, app, reuniao, relogio
}

public enum EventoNotch: Hashable {
  case mouse(aberto: Bool)
  case reacao
  case fimDoAviso
  case escolheAba(Aba)
  case digita(Bool)
  case escreve(Bool)
  case falou
  case reuniao(Bool)
  case convite(Bool)
  case conviteAtendido

  public static let todos: [EventoNotch] =
    [.mouse(aberto: true), .mouse(aberto: false), .reacao, .fimDoAviso]
    + [Aba.pede, .conversa, .reuniao].map { .escolheAba($0) }
    + [.digita(true), .digita(false), .escreve(true), .escreve(false), .falou]
    + [.reuniao(true), .reuniao(false), .convite(true), .convite(false), .conviteAtendido]

  public var nome: String {
    switch self {
    case .mouse(let a): return a ? "mouseEntra" : "mouseSai"
    case .reacao: return "reacao"
    case .fimDoAviso: return "fimDoAviso"
    case .escolheAba(let a): return "aba_\(a.rawValue)"
    case .digita(let d): return d ? "entraNoCampo" : "saiDoCampo"
    case .escreve(let t): return t ? "campoComTexto" : "campoVazio"
    case .falou: return "falou"
    case .reuniao(let r): return r ? "reuniaoGravando" : "reuniaoAcabou"
    case .convite(let c): return c ? "conviteChega" : "conviteSai"
    case .conviteAtendido: return "conviteAtendido"
    }
  }

  public var fonte: FonteDoEvento {
    switch self {
    case .mouse, .escolheAba, .digita, .escreve, .falou, .conviteAtendido: return .pessoa
    case .reacao, .convite: return .app
    case .reuniao: return .reuniao
    case .fimDoAviso: return .relogio
    }
  }
}

public struct EstadoNotch: Hashable {
  public var aberto = false
  public var aviso = false
  public var aba: Aba = .pede
  public var digitando = false
  public var temTexto = false
  public var gravando = false
  public var convidando = false

  public init() {}

  public var vista: Vista {
    if aberto { return .aberto }
    return aviso || convidando ? .aviso : .recolhido
  }

  public var valido: Bool {
    (aberto || (!digitando && !temTexto)) && !(gravando && convidando)
  }

  public static var todos: [EstadoNotch] {
    var lista: [EstadoNotch] = []
    for aberto in [false, true] {
      for aviso in [false, true] {
        for aba in [Aba.pede, .conversa, .reuniao] {
          for digitando in [false, true] {
            for temTexto in [false, true] {
              for gravando in [false, true] {
                for convidando in [false, true] {
                  var e = EstadoNotch()
                  e.aberto = aberto
                  e.aviso = aviso
                  e.aba = aba
                  e.digitando = digitando
                  e.temTexto = temTexto
                  e.gravando = gravando
                  e.convidando = convidando
                  lista.append(e)
                }
              }
            }
          }
        }
      }
    }
    return lista
  }
}

public func transicao(_ estado: EstadoNotch, _ evento: EventoNotch) -> EstadoNotch {
  var e = estado
  switch evento {
  case .mouse(let aberto):
    e.aberto = aberto
  case .reacao:
    e.aviso = true
  case .fimDoAviso:
    e.aviso = false
  case .escolheAba(let a):
    e.aba = a
  case .digita(let d):
    if !d || e.aberto { e.digitando = d }
  case .escreve(let t):
    if !t || e.aberto { e.temTexto = t }
  case .falou:
    e.temTexto = false
    e.aba = .conversa
  case .reuniao(let presente):
    if presente, !e.gravando {
      e.convidando = false
      e.aba = .reuniao
    } else if !presente, e.aba == .reuniao, !e.convidando {
      e.aba = .pede
    }
    e.gravando = presente
  case .convite(let presente):
    e.convidando = presente && !e.gravando
    if e.convidando { e.aba = .reuniao }
  case .conviteAtendido:
    e.convidando = false
  }
  if !e.aberto {
    e.digitando = false
    e.temTexto = false
  }
  return e
}
