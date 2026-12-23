import XCTest

@testable import SomPonte

final class VigiaTests: XCTestCase {
  func testCapturaQueParouComAppTocandoERefeita() {
    XCTAssertTrue(Vigia.parou(entregou: true, ultimoMs: 0, agoraMs: 3500, algoTocando: true))
  }

  func testSilencioDeVerdadeNaoEQueda() {
    // nothing playing: the capture delivers nothing, and that is right
    XCTAssertFalse(Vigia.parou(entregou: true, ultimoMs: 0, agoraMs: 60_000, algoTocando: false))
  }

  func testAntesDaPrimeiraEntregaAindaEstaComecando() {
    XCTAssertFalse(Vigia.parou(entregou: false, ultimoMs: 0, agoraMs: 10_000, algoTocando: true))
  }

  func testPausaCurtaNaoEQueda() {
    XCTAssertFalse(Vigia.parou(entregou: true, ultimoMs: 1000, agoraMs: 3000, algoTocando: true))
  }

  func testFone() {
    XCTAssertTrue(Saida.ehFone(nome: "Ana AirPods Pro", bluetooth: true, usb: false, embutidaComFone: false))
    XCTAssertTrue(Saida.ehFone(nome: "MacBook Pro Speakers", bluetooth: false, usb: false, embutidaComFone: true))
    XCTAssertFalse(Saida.ehFone(nome: "MacBook Pro Speakers", bluetooth: false, usb: false, embutidaComFone: false))
    XCTAssertFalse(Saida.ehFone(nome: "JBL Charge 5 speaker", bluetooth: true, usb: false, embutidaComFone: false))
    XCTAssertFalse(Saida.ehFone(nome: "Monitor LG", bluetooth: false, usb: true, embutidaComFone: false))
  }

  func testReasonsFollowTheLanguageTheAppAsked() {
    XCTAssertEqual(MensagemSom.idioma(#"{"tipo":"comeca","idioma":"pt-BR"}"#), "pt-BR")
    XCTAssertEqual(MensagemSom.idioma(#"{"tipo":"comeca"}"#), "en")
    XCTAssertEqual(MensagemSom.idioma(#"{"tipo":"comeca","idioma":"es"}"#), "en")
    XCTAssertEqual(MensagemSom.idioma("junk"), "en")
    XCTAssertEqual(MotivoSom.macDenied.texto("en"), "The Mac did not allow recording the system audio.")
    XCTAssertEqual(MotivoSom.macDenied.texto("pt-BR"), "O Mac não deixou gravar o áudio do sistema.")
    XCTAssertEqual(MotivoSom.needsNewerMacOS.texto("xx"), "Needs macOS 14.2 or newer.")
  }

  func testPonte() {
    XCTAssertEqual(MensagemSom.pedido(#"{"tipo":"comeca"}"#), "comeca")
    XCTAssertNil(MensagemSom.pedido(#"{"tipo":"apaga"}"#))
    XCTAssertNil(MensagemSom.pedido("lixo"))
    let a = MensagemSom.audio(ms: 120, amostras: [0, 1, -1])
    XCTAssertTrue(a.hasSuffix("\n"))
    XCTAssertTrue(a.contains(#""ms":120"#))
    XCTAssertTrue(MensagemSom.estado("ouvindo", fone: true).contains(#""fone":true"#))
    XCTAssertEqual(paraInt16([2, -2, 0]), [32767, -32767, 0])
  }
}
