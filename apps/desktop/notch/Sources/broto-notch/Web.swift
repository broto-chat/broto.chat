// The panel's WKWebView (ADR 0039, step 3): loads the notch page and the broto-pet.js that come
// inside the app (notch-web folder, next to the binary), without network. Any address that is not
// a file in that folder is refused. The page only draws the scene; clicks come back through here.

import AppKit
import NotchPonte
import NotchTela
import WebKit

/// Where the page files are: `notch-web` next to the binary (in the app, Contents/Resources),
/// or the `--web <folder>` folder (development).
func pastaDaPagina() -> URL? {
  let args = CommandLine.arguments
  if let i = args.firstIndex(of: "--web"), args.indices.contains(i + 1) {
    return URL(fileURLWithPath: args[i + 1], isDirectory: true)
  }
  guard let exe = Bundle.main.executableURL else { return nil }
  let p = exe.deletingLastPathComponent().appendingPathComponent("notch-web", isDirectory: true)
  return FileManager.default.fileExists(atPath: p.appendingPathComponent("notch.html").path) ? p : nil
}

/// What the page may ask for.
enum PedidoDaPagina {
  case permitir(String)
  case recusar(String)
  case abrir(String?)
  case responder(String, opcao: Int)
  case fechar
  /// the open tab
  case aba(Aba)
  /// the person entered or left the text field
  case foco(Bool)
  /// the field got text or became empty
  case texto(Bool)
  /// a click on the closed island: opens at once, without waiting for the mouse to stop
  case abreNotch
  /// what the person wrote to the right arm; the helper checks and the app decides
  case falar(String)
  /// meeting: record (the invite's or a new one), finish, open in the app, dismiss the invite
  case gravar(String?, entrar: Bool)
  case terminar
  case abrirReuniao
  case esconder
  case dispensar(String)
  case ignorar(String)

  init?(_ corpo: Any) {
    guard let o = corpo as? [String: Any], let tipo = o["tipo"] as? String else { return nil }
    let id = o["id"] as? String
    switch (tipo, id) {
    case ("permitir", let id?): self = .permitir(id)
    case ("recusar", let id?): self = .recusar(id)
    case ("abrir", _): self = .abrir(id)
    case ("responder", let id?):
      guard let n = o["opcao"] as? NSNumber else { return nil }
      self = .responder(id, opcao: n.intValue)
    case ("fechar", _): self = .fechar
    case ("aba", _):
      guard let s = o["aba"] as? String, let a = Aba(rawValue: s) else { return nil }
      self = .aba(a)
    case ("foco", _):
      guard let b = o["sim"] as? Bool else { return nil }
      self = .foco(b)
    case ("texto", _):
      guard let b = o["tem"] as? Bool else { return nil }
      self = .texto(b)
    case ("abreNotch", _):
      self = .abreNotch
    case ("falar", _):
      guard let t = o["texto"] as? String else { return nil }
      self = .falar(t)
    case ("gravar", _):
      self = .gravar(id, entrar: (o["entrar"] as? Bool) ?? false)
    case ("terminar", _): self = .terminar
    case ("abrirReuniao", _): self = .abrirReuniao
    case ("esconder", _): self = .esconder
    case ("dispensar", let id?): self = .dispensar(id)
    case ("ignorar", let id?): self = .ignorar(id)
    default: return nil
    }
  }
}

/// Serves the page folder, and nothing outside it, on the page's own scheme.
private final class ArquivosDaPagina: NSObject, WKURLSchemeHandler {
  private let pasta: URL

  init(pasta: URL) { self.pasta = pasta }

  func webView(_ webView: WKWebView, start tarefa: any WKURLSchemeTask) {
    guard let u = tarefa.request.url, let arquivo = arquivoDaPagina(u, pasta: pasta),
      let dados = try? Data(contentsOf: arquivo),
      let resposta = HTTPURLResponse(
        url: u, statusCode: 200, httpVersion: nil,
        headerFields: ["Content-Type": tipoDoArquivo(arquivo), "Content-Length": String(dados.count)])
    else {
      tarefa.didFailWithError(URLError(.fileDoesNotExist))
      return
    }
    tarefa.didReceive(resposta)
    tarefa.didReceive(dados)
    tarefa.didFinish()
  }

  // every answer is sent at once in `start`: there is nothing to cancel
  func webView(_ webView: WKWebView, stop tarefa: any WKURLSchemeTask) {}
}

final class PaginaDoNotch: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  let vista: WKWebView
  private let pasta: URL
  private var carregada = false
  private var pendente: (cena: String, geo: String)?
  /// what the person did on the page; arrives on the main thread
  var aoAgir: ((PedidoDaPagina) -> Void)?

  init(pasta: URL) {
    self.pasta = pasta
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(ArquivosDaPagina(pasta: pasta), forURLScheme: esquemaDaPagina)
    // no storage: nothing stays on disk
    config.websiteDataStore = .nonPersistent()
    let tela = WKUserContentController()
    config.userContentController = tela
    vista = WKWebView(frame: .zero, configuration: config)
    super.init()
    tela.add(self, name: "acao")
    vista.navigationDelegate = self
    vista.setValue(false, forKey: "drawsBackground")
    vista.allowsLinkPreview = false
    if let u = URL(string: enderecoDaPagina) { vista.load(URLRequest(url: u)) }
  }

  /// Only files from its own folder: no http, no other folder.
  func webView(
    _ webView: WKWebView, decidePolicyFor acao: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    guard let u = acao.request.url, arquivoDaPagina(u, pasta: pasta) != nil else {
      decisionHandler(.cancel)
      return
    }
    decisionHandler(.allow)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    carregada = true
    if let p = pendente { envia(cena: p.cena, geo: p.geo) }
  }

  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard m.name == "acao", let p = PedidoDaPagina(m.body) else { return }
    aoAgir?(p)
  }

  /// The mouse in panel points (y down), for the Broto's eyes. The page holds the pace.
  func mouse(x: Int, y: Int) {
    guard carregada else { return }
    vista.evaluateJavaScript("window.brotoNotch && window.brotoNotch.mouse(\(x), \(y))", completionHandler: nil)
  }

  /// Screen asleep or locked: the Broto stops.
  func repouso(_ r: Bool) {
    guard carregada else { return }
    vista.evaluateJavaScript("window.brotoNotch && window.brotoNotch.repouso(\(r))", completionHandler: nil)
  }

  /// The scene and the geometry, as JSON (the scene comes from the helper; the geometry, from the panel).
  func envia(cena: String, geo: String) {
    guard carregada else {
      pendente = (cena, geo)
      return
    }
    vista.evaluateJavaScript("window.brotoNotch && window.brotoNotch.aplica(\(cena), \(geo))", completionHandler: nil)
  }
}

/// The page geometry: everything in points, from the top left corner of the panel.
func geoJSON(_ p: Posicao, area: CGRect) -> String {
  func r(_ x: CGFloat) -> Int { Int(x.rounded()) }
  let painel = p.painel
  let a = ["x": r(area.minX - painel.minX), "y": r(painel.maxY - area.maxY), "w": r(area.width), "h": r(area.height)]
  // the collapsed island: its height is the band's, the notch's
  let i = ["w": r(p.ilha.width), "h": r(p.ilha.height)]
  let n = p.notch
  let o: [String: Any] = ["area": a, "ilha": i, "temNotch": true, "notch": ["w": r(n.width), "h": r(n.height)]]
  let d = (try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys])) ?? Data("{}".utf8)
  return String(decoding: d, as: UTF8.self)
}
