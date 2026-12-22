import XCTest

@testable import NotchPonte

// The right arm's notch: questions, chat and tabs.

private let comPergunta =
  "{\"v\":1,\"tipo\":\"pedidos\",\"lista\":[{\"id\":\"ms_1\",\"versao\":\"sem-versao\",\"agente\":\"Rafael\",\"texto\":\"Which model?\",\"risco\":\"baixo\",\"tipo\":\"pergunta\",\"opcoes\":[\"A\",\"B\"]},{\"id\":\"pr_1\",\"versao\":\"sem-versao\",\"agente\":\"Duda\",\"texto\":\"New screens\",\"risco\":\"baixo\",\"tipo\":\"abrir\"}]}"
private let braco = "{\"v\":1,\"tipo\":\"braco\",\"nome\":\"Seiva\",\"cor\":\"ouro\",\"trabalhando\":12}"

private func objeto(_ a: Ajudante) -> [String: Any] {
  (try? JSONSerialization.jsonObject(with: Data(cenaJSON(a).utf8))) as? [String: Any] ?? [:]
}

final class BracoTests: XCTestCase {
  func testResponderMandaOIndiceUmaVezAteOAppResponder() {
    let a = Ajudante()
    _ = a.recebe(comPergunta)
    XCTAssertEqual(a.acao(.responder("ms_1", opcao: 1)), "{\"v\":1,\"tipo\":\"responder\",\"id\":\"ms_1\",\"opcao\":1}\n")
    // the second click waits for the app's answer
    XCTAssertNil(a.acao(.responder("ms_1", opcao: 0)))
    _ = a.recebe("{\"v\":1,\"tipo\":\"decisao\",\"id\":\"ms_1\",\"resultado\":\"mudou\"}")
    XCTAssertTrue(a.podeDecidir("ms_1"))
  }

  func testResponderForaDasOpcoesOuDeOutroTipoNaoSai() {
    let a = Ajudante()
    _ = a.recebe(comPergunta)
    XCTAssertNil(a.acao(.responder("ms_1", opcao: 2)))
    XCTAssertNil(a.acao(.responder("pr_1", opcao: 0)))
    XCTAssertNil(a.acao(.responder("ms_1", opcao: 0), origem: .teclado(painelEmFoco: false)))
  }

  func testPerguntaNaoSePermiteEORestoSoAbre() {
    let a = Ajudante()
    _ = a.recebe(comPergunta)
    XCTAssertNil(a.acao(.permitir("ms_1")))
    XCTAssertEqual(a.acao(.permitir("pr_1")), "{\"v\":1,\"tipo\":\"abrir\",\"id\":\"pr_1\"}\n")
    XCTAssertFalse(a.podePermitirNoNotch("ms_1"))
    XCTAssertFalse(a.podePermitirNoNotch("pr_1"))
  }

  func testFalarSoComBracoDireitoEUmaPorVez() {
    let a = Ajudante()
    XCTAssertNil(a.falar("oi"))
    _ = a.recebe(braco)
    XCTAssertEqual(a.falar("  Which is most urgent? "), "{\"v\":1,\"tipo\":\"falar\",\"n\":1,\"texto\":\"Which is most urgent?\"}\n")
    XCTAssertEqual(a.aba, .conversa)
    XCTAssertNil(a.falar("e agora?"))
    _ = a.recebe("{\"v\":1,\"tipo\":\"fala\",\"n\":1,\"estado\":\"enviando\"}")
    XCTAssertEqual(a.falando, 1)
    _ = a.recebe("{\"v\":1,\"tipo\":\"fala\",\"n\":1,\"estado\":\"respondeu\",\"texto\":\"The price of #422.\"}")
    XCTAssertNil(a.falando)
    XCTAssertEqual(a.conversa, [Fala(daPessoa: true, texto: "Which is most urgent?"), Fala(daPessoa: false, texto: "The price of #422.")])
    XCTAssertNotNil(a.falar("Obrigado"))
  }

  func testEsquecerTiraAConversaMesmoComBracoDeMesmoNome() {
    let a = Ajudante()
    _ = a.recebe(braco)
    _ = a.falar("oi")
    _ = a.recebe("{\"v\":1,\"tipo\":\"fala\",\"n\":1,\"estado\":\"respondeu\",\"texto\":\"Hi!\"}")
    _ = a.recebe(braco)
    XCTAssertEqual(a.conversa.count, 2)
    _ = a.recebe("{\"v\":1,\"tipo\":\"esquecer\"}")
    XCTAssertEqual(a.conversa, [])
    XCTAssertNil(a.falando)
  }

  func testFalaRecusadaTiraOTextoDaTela() {
    let a = Ajudante()
    _ = a.recebe(braco)
    _ = a.falar("algo")
    _ = a.recebe("{\"v\":1,\"tipo\":\"fala\",\"n\":1,\"estado\":\"recusada\"}")
    XCTAssertEqual(a.conversa, [])
    XCTAssertEqual(a.ultimaFalha, .recusada)
    XCTAssertEqual(objeto(a)["falha"] as? String, "recusada")
  }

  func testRespostaDeOutroNNaoEntra() {
    let a = Ajudante()
    _ = a.recebe(braco)
    _ = a.falar("algo")
    _ = a.recebe("{\"v\":1,\"tipo\":\"fala\",\"n\":9,\"estado\":\"respondeu\",\"texto\":\"intruder\"}")
    XCTAssertEqual(a.conversa.count, 1)
    XCTAssertEqual(a.falando, 1)
  }

  func testEscrevendoONotchFicaPresoAberto() {
    let a = Ajudante()
    _ = a.recebe(braco)
    a.mudaDigitando(true)
    XCTAssertFalse(a.digitando)
    a.mudaAberto(true)
    a.mudaDigitando(true)
    // field with focus but empty does not hold: the mouse leaving collapses
    XCTAssertFalse(a.prendeAberto)
    a.mudaTemTexto(true)
    XCTAssertTrue(a.prendeAberto)
    a.mudaAberto(false)
    XCTAssertFalse(a.digitando)
    XCTAssertFalse(a.temTexto)
  }

  func testEsperarARespostaNaoSeguraONotchAberto() {
    let a = Ajudante()
    _ = a.recebe(braco)
    a.mudaAberto(true)
    _ = a.falar("oi")
    XCTAssertNotNil(a.falando)
    XCTAssertFalse(a.prendeAberto)
  }

  func testTelasEscolhidasOuTodas() {
    let a = Ajudante()
    XCTAssertNil(a.telas)
    _ = a.recebe("{\"v\":1,\"tipo\":\"telas\",\"ids\":[1,69733378]}")
    XCTAssertEqual(a.telas, [1, 69733378])
    _ = a.recebe("{\"v\":1,\"tipo\":\"telas\",\"ids\":null}")
    XCTAssertNil(a.telas)
  }

  func testSoATelaDoMouseMostraOAberto() {
    let a = Ajudante()
    a.mudaAberto(true)
    let outra = (try? JSONSerialization.jsonObject(with: Data(cenaJSON(a, vista: .recolhido).utf8))) as? [String: Any]
    XCTAssertEqual(outra?["vista"] as? String, "recolhido")
    XCTAssertEqual(objeto(a)["vista"] as? String, "aberto")
  }

  func testACenaLevaBracoAbaEConversa() {
    let a = Ajudante()
    _ = a.recebe(braco)
    _ = a.recebe(comPergunta)
    a.mudaAba(.conversa)
    let c = objeto(a)
    XCTAssertEqual((c["braco"] as? [String: Any])?["nome"] as? String, "Seiva")
    XCTAssertEqual((c["braco"] as? [String: Any])?["trabalhando"] as? Int, 12)
    XCTAssertEqual(c["aba"] as? String, "conversa")
    let p = (c["pedidos"] as? [[String: Any]])?.first
    XCTAssertEqual(p?["tipo"] as? String, "pergunta")
    XCTAssertEqual(p?["opcoes"] as? [String], ["A", "B"])
  }

  func testEncerrarEsqueceAConversa() {
    let a = Ajudante()
    _ = a.recebe(braco)
    _ = a.falar("algo")
    _ = a.recebe("{\"v\":1,\"tipo\":\"encerrar\"}")
    XCTAssertEqual(a.conversa, [])
  }
}
