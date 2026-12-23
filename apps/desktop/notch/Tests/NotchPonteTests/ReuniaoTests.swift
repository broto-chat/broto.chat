import XCTest

@testable import NotchPonte

private let gravando =
  "{\"v\":1,\"tipo\":\"reuniao\",\"reuniao\":{\"estado\":\"gravando\",\"titulo\":\"Daily\",\"decorrido\":75,\"nivel\":6,\"chamada\":true,\"falas\":[{\"eu\":false,\"texto\":\"Thursday at ten.\"}]}}"
private let convite =
  "{\"v\":1,\"tipo\":\"convite\",\"convite\":{\"id\":\"evt_1\",\"motivo\":\"agenda\",\"titulo\":\"Daily\",\"detalhe\":\"starts at 10:00\",\"link\":true}}"

final class ReuniaoTests: XCTestCase {
  func testConviteFicaNoAvisoAteAPessoaDecidir() {
    let a = Ajudante()
    XCTAssertEqual(a.recebe(convite), [])
    XCTAssertEqual(a.vistaAtual, .aviso)
    XCTAssertEqual(a.aba, .reuniao)
    // the 3 s notice ends, the invite does not
    a.fimDoAviso(seq: a.avisoSeq)
    XCTAssertEqual(a.vistaAtual, .aviso)
    // dismissing another invite does not count; this one's does
    XCTAssertNil(a.acao(.dispensar("outro")))
    XCTAssertEqual(a.acao(.dispensar("evt_1")), "{\"v\":1,\"tipo\":\"dispensar\",\"id\":\"evt_1\"}\n")
    XCTAssertNil(a.convite)
    XCTAssertEqual(a.vistaAtual, .recolhido)
  }

  func testGravarOConviteEntraNaChamadaSoComLink() {
    let a = Ajudante()
    _ = a.recebe(convite)
    // key with the notch out of focus records nothing
    XCTAssertNil(a.acao(.gravar("evt_1", entrar: true), origem: .teclado(painelEmFoco: false)))
    XCTAssertNil(a.acao(.gravar("outro", entrar: true)))
    XCTAssertEqual(a.acao(.gravar("evt_1", entrar: true)), "{\"v\":1,\"tipo\":\"gravar\",\"id\":\"evt_1\",\"entrar\":true}\n")
    XCTAssertNil(a.convite)
    // without an invite, recording is a new meeting, without joining any call
    XCTAssertEqual(a.acao(.gravar(nil, entrar: true)), "{\"v\":1,\"tipo\":\"gravar\",\"id\":null,\"entrar\":false}\n")
  }

  func testGravandoAReuniaoVaiParaACenaEOConviteSai() throws {
    let a = Ajudante()
    _ = a.recebe(convite)
    XCTAssertEqual(a.recebe(gravando), [])
    XCTAssertNil(a.convite)
    XCTAssertEqual(a.aba, .reuniao)
    XCTAssertEqual(a.vistaAtual, .recolhido)
    // recording, it is not possible to start another; it is possible to finish and open
    XCTAssertNil(a.acao(.gravar(nil, entrar: false)))
    XCTAssertEqual(a.acao(.terminar), "{\"v\":1,\"tipo\":\"terminar\"}\n")
    XCTAssertEqual(a.acao(.abrirReuniao), "{\"v\":1,\"tipo\":\"abrirReuniao\"}\n")
    // an invite that arrives while recording is ignored
    _ = a.recebe(convite)
    XCTAssertNil(a.convite)
    let cena = try XCTUnwrap(
      JSONSerialization.jsonObject(with: Data(cenaJSON(a).utf8)) as? [String: Any])
    let r = try XCTUnwrap(cena["reuniao"] as? [String: Any])
    XCTAssertEqual(r["titulo"] as? String, "Daily")
    XCTAssertEqual(r["decorrido"] as? Int, 75)
    XCTAssertEqual((r["falas"] as? [[String: Any]])?.first?["texto"] as? String, "Thursday at ten.")
    XCTAssertEqual(cena["aba"] as? String, "reuniao")
  }

  func testTerminarSoGravandoEAAbaVoltaQuandoAcaba() {
    let a = Ajudante()
    XCTAssertNil(a.acao(.terminar))
    XCTAssertNil(a.acao(.abrirReuniao))
    _ = a.recebe(gravando)
    _ = a.recebe(
      "{\"v\":1,\"tipo\":\"reuniao\",\"reuniao\":{\"estado\":\"escrevendo\",\"titulo\":\"Daily\",\"decorrido\":90,\"nivel\":0,\"chamada\":false,\"falas\":[]}}"
    )
    // writing the notes, finishing again does not count
    XCTAssertNil(a.acao(.terminar))
    _ = a.recebe("{\"v\":1,\"tipo\":\"reuniao\",\"reuniao\":null}")
    XCTAssertNil(a.reuniao)
    XCTAssertEqual(a.aba, .pede)
  }
}
