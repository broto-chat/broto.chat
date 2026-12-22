import XCTest

@testable import NotchPonte

final class MovimentoTests: XCTestCase {
  func testRecolhidoAPoucosQuadrosEAvisoEAbertoCheios() {
    XCTAssertEqual(movimento(vista: .recolhido, energia: .tomada, reduzMovimento: false), .poucosQuadros(4))
    XCTAssertEqual(movimento(vista: .aviso, energia: .tomada, reduzMovimento: false), .cheio)
    XCTAssertEqual(movimento(vista: .aberto, energia: .tomada, reduzMovimento: false), .cheio)
  }

  func testEconomiaDeEnergiaParaTudo() {
    let e = Energia(economia: true)
    for v in [Vista.recolhido, .aviso, .aberto] {
      XCTAssertEqual(movimento(vista: v, energia: e, reduzMovimento: false), .parado)
    }
  }

  func testBateriaBaixaParaTudoMasSoNaBateria() {
    for v in [Vista.recolhido, .aviso, .aberto] {
      XCTAssertEqual(movimento(vista: v, energia: Energia(naBateria: true, nivel: 20), reduzMovimento: false), .parado)
    }
    XCTAssertEqual(
      movimento(vista: .aberto, energia: Energia(naBateria: true, nivel: 21), reduzMovimento: false), .cheio)
    // charging with a low charge: plugged in, stays normal
    XCTAssertEqual(
      movimento(vista: .aberto, energia: Energia(naBateria: false, nivel: 5), reduzMovimento: false), .cheio)
    // on battery with no charge reading: does not stop needlessly
    XCTAssertEqual(movimento(vista: .aviso, energia: Energia(naBateria: true), reduzMovimento: false), .cheio)
  }

  func testMovimentoReduzidoParaTudo() {
    for v in [Vista.recolhido, .aviso, .aberto] {
      XCTAssertEqual(movimento(vista: v, energia: .tomada, reduzMovimento: true), .parado)
    }
  }

  func testAjudanteAvisaSoQuandoOMovimentoMuda() {
    let a = Ajudante()
    var vistos: [Movimento] = []
    a.aoMudarMovimento = { vistos.append($0) }
    XCTAssertEqual(a.movimentoAtual, .poucosQuadros(4))
    a.mudaVista(.aviso)
    a.mudaVista(.aberto)  // full again: no notice
    a.mudaEnergia(Energia(naBateria: true, nivel: 50))  // nothing changes
    a.mudaEnergia(Energia(naBateria: true, nivel: 10))
    a.mudaReduzMovimento(true)  // already stopped
    a.mudaEnergia(.tomada)  // still stopped by reduced motion
    a.mudaReduzMovimento(false)
    a.mudaVista(.recolhido)
    XCTAssertEqual(vistos, [.cheio, .parado, .cheio, .poucosQuadros(4)])
  }
}
