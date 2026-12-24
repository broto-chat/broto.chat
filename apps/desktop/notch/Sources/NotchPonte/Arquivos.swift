// The page is served from a scheme of its own: `fetch` does not read `file:` in WKWebView, and the
// mascot loads its hats with it. Pure rule: which file of the page folder an address means.

import Foundation

public let esquemaDaPagina = "broto-notch"
public let enderecoDaPagina = "\(esquemaDaPagina)://pagina/notch.html"

/// The file an address of the page means, only inside `pasta`; nil for anything else.
/// The mascot's 3D hat drawer is left out: WebKit puts its canvas (inside `foreignObject`) out of
/// place, and without it the mascot draws the hat with its own flat views.
public func arquivoDaPagina(_ endereco: URL, pasta: URL) -> URL? {
  guard endereco.scheme == esquemaDaPagina, endereco.host == "pagina" else { return nil }
  let raiz = pasta.standardizedFileURL.resolvingSymlinksInPath()
  let arquivo = raiz.appendingPathComponent(endereco.path).standardizedFileURL.resolvingSymlinksInPath()
  guard arquivo.path.hasPrefix(raiz.path + "/"), arquivo.lastPathComponent != "chapeu3d.js" else { return nil }
  return arquivo
}

public func tipoDoArquivo(_ arquivo: URL) -> String {
  switch arquivo.pathExtension {
  case "html": return "text/html; charset=utf-8"
  case "js": return "text/javascript; charset=utf-8"
  case "css": return "text/css; charset=utf-8"
  case "json": return "application/json"
  default: return "application/octet-stream"
  }
}
