import Foundation
import XCTest

@testable import NotchPonte

private struct Sorteio: RandomNumberGenerator {
  var s: UInt64
  mutating func next() -> UInt64 {
    s &+= 0x9E37_79B9_7F4A_7C15
    var z = s
    z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
    z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
    return z ^ (z >> 31)
  }
}

private let reacao = "{\"v\":1,\"tipo\":\"reacao\",\"agente\":\"Lia\",\"reacao\":\"entrega\",\"texto\":\"Pronto\"}"
private let braco = "{\"v\":1,\"tipo\":\"braco\",\"nome\":\"Seiva\",\"cor\":\"ouro\",\"trabalhando\":0}"
private let gravando =
  "{\"v\":1,\"tipo\":\"reuniao\",\"reuniao\":{\"estado\":\"gravando\",\"titulo\":\"Daily\",\"decorrido\":1,\"nivel\":0,\"chamada\":false,\"falas\":[]}}"
private let semReuniao = "{\"v\":1,\"tipo\":\"reuniao\",\"reuniao\":null}"
private let convite =
  "{\"v\":1,\"tipo\":\"convite\",\"convite\":{\"id\":\"evt_1\",\"motivo\":\"agenda\",\"titulo\":\"Daily\",\"link\":true}}"
private let semConvite = "{\"v\":1,\"tipo\":\"convite\",\"convite\":null}"

private func alcancaveis() -> Set<EstadoNotch> {
  var vistos: Set<EstadoNotch> = [EstadoNotch()]
  var fila = [EstadoNotch()]
  while let e = fila.popLast() {
    for ev in EventoNotch.todos {
      let novo = transicao(e, ev)
      if vistos.insert(novo).inserted { fila.append(novo) }
    }
  }
  return vistos
}

private func arestas(_ projecao: (EstadoNotch) -> String) -> Set<String> {
  var r: Set<String> = []
  for e in alcancaveis() {
    for ev in EventoNotch.todos {
      let de = projecao(e)
      let para = projecao(transicao(e, ev))
      if de != para { r.insert("\(de) --> \(para): \(ev.nome)") }
    }
  }
  return r
}

private func arestasDoADR() throws -> Set<String> {
  let raiz = URL(fileURLWithPath: #filePath)
  let adr = raiz.deletingLastPathComponent().appendingPathComponent("../../../../../docs/adr/0201-notch-state-machine.md")
  let texto = try String(contentsOf: adr, encoding: .utf8)
  var dentro = false
  var r: Set<String> = []
  for linha in texto.split(separator: "\n", omittingEmptySubsequences: false) {
    let l = linha.trimmingCharacters(in: .whitespaces)
    if l == "```mermaid" {
      dentro = true
    } else if l == "```" {
      dentro = false
    } else if dentro, l.contains(" --> "), !l.hasPrefix("[*]") {
      r.insert(l)
    }
  }
  return r
}

final class EstadosTests: XCTestCase {
  func testTodoEstadoValidoEAlcancavelESoEle() {
    let validos = Set(EstadoNotch.todos.filter(\.valido))
    XCTAssertEqual(alcancaveis(), validos)
    XCTAssertEqual(validos.count, 90)
  }

  func testNenhumEventoSaiDeUmEstadoValido() {
    for e in EstadoNotch.todos where e.valido {
      for ev in EventoNotch.todos {
        XCTAssertTrue(transicao(e, ev).valido, "\(e) + \(ev.nome)")
      }
    }
  }

  func testTodoEventoMudaAlgumEstado() {
    let estados = alcancaveis()
    for ev in EventoNotch.todos {
      XCTAssertTrue(estados.contains { transicao($0, ev) != $0 }, ev.nome)
    }
  }

  func testEventosRepetidosNaoMudamDeNovo() {
    for e in alcancaveis() {
      for ev in EventoNotch.todos {
        let uma = transicao(e, ev)
        XCTAssertEqual(transicao(uma, ev), uma, "\(e) + \(ev.nome)")
      }
    }
  }

  func testTodaFonteTemEvento() {
    XCTAssertEqual(Set(EventoNotch.todos.map(\.fonte)), Set(FonteDoEvento.allCases))
  }

  func testODiagramaDoADRBateComATabela() throws {
    let tabela = arestas { $0.vista.rawValue }.union(arestas { $0.aba.rawValue })
    XCTAssertEqual(try arestasDoADR(), tabela)
  }

  func testSequenciasAoAcasoNoAjudanteSeguemATransicao() {
    var g = Sorteio(s: 750)
    for _ in 0..<400 {
      let a = Ajudante()
      _ = a.recebe(braco)
      var modelo = EstadoNotch()
      for _ in 0..<Int.random(in: 0...60, using: &g) {
        let ev = EventoNotch.todos.randomElement(using: &g)!
        let fimAtrasado = ev == .fimDoAviso && Bool.random(using: &g)
        switch ev {
        case .mouse(let x): a.mudaAberto(x)
        case .reacao: _ = a.recebe(reacao)
        case .fimDoAviso: a.fimDoAviso(seq: fimAtrasado ? a.avisoSeq + 1 : a.avisoSeq)
        case .escolheAba(let x): a.mudaAba(x)
        case .digita(let x): a.mudaDigitando(x)
        case .escreve(let x): a.mudaTemTexto(x)
        case .falou:
          XCTAssertNotNil(a.falar("oi"))
          _ = a.recebe("{\"v\":1,\"tipo\":\"fala\",\"n\":\(a.falando!),\"estado\":\"respondeu\",\"texto\":\"ok\"}")
        case .reuniao(let x): _ = a.recebe(x ? gravando : semReuniao)
        case .convite(let x): _ = a.recebe(x ? convite : semConvite)
        case .conviteAtendido:
          if Bool.random(using: &g) {
            _ = a.acao(.dispensar("evt_1"))
          } else {
            _ = a.acao(.gravar("evt_1", entrar: false))
          }
        }
        if !fimAtrasado { modelo = transicao(modelo, ev) }
        XCTAssertEqual(a.estado, modelo)
        XCTAssertTrue(a.estado.valido)
        XCTAssertEqual(a.estado.gravando, a.reuniao != nil)
        XCTAssertEqual(a.estado.convidando, a.convite != nil)
        XCTAssertEqual(a.vista, a.vistaAtual)
      }
    }
  }
}
