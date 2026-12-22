// Where the notch sits on the screen (ADR 0039, step 2). Just math, no AppKit: the panel reads the screens from
// NSScreen, passes them here and only applies the result. That way each case (with notch, without notch, external
// monitor, full screen) has a test without needing a screen.
//
// Coordinates: AppKit's (origin at the bottom corner of the main screen, y up), except where
// the name says CG (origin at the top corner, y down, as CGWindowList returns).

import CoreGraphics

/// What the panel needs to know about a screen, read from NSScreen.
public struct DadosTela: Equatable {
  /// the monitor's UUID (stable across reconnects, unlike the screen number)
  public let id: String?
  /// `frame`
  public let quadro: CGRect
  /// `visibleFrame`: without the menu bar and the Dock
  public let visivel: CGRect
  /// `safeAreaInsets.top`: greater than zero only on a screen with a notch
  public let topoSeguro: CGFloat
  /// `auxiliaryTopLeftArea` and `auxiliaryTopRightArea`: the menu bar on each side of the notch
  public let auxEsquerda: CGRect?
  public let auxDireita: CGRect?

  public init(
    id: String?, quadro: CGRect, visivel: CGRect, topoSeguro: CGFloat, auxEsquerda: CGRect?,
    auxDireita: CGRect?
  ) {
    self.id = id
    self.quadro = quadro
    self.visivel = visivel
    self.topoSeguro = topoSeguro
    self.auxEsquerda = auxEsquerda
    self.auxDireita = auxDireita
  }

  /// Has a notch: safe area at the top. Only a screen with a notch has `safeAreaInsets.top` greater than zero.
  public var temNotch: Bool { topoSeguro > 0 }

  /// The gap between the two auxiliary areas, when it can be measured: greater than zero and smaller than the
  /// screen. Without it, the notch gets the default width, centered.
  public var vaoMedido: (x: CGFloat, largura: CGFloat)? {
    guard let e = auxEsquerda, let d = auxDireita else { return nil }
    let l = quadro.width - e.width - d.width
    guard l > 0, l < quadro.width else { return nil }
    return (quadro.minX + e.width, l)
  }
}

/// Panel measurements. The panel is born the size of the open notch (step 3); outside the island the
/// click passes through.
public enum Medidas {
  /// The panel is born with slack over the open one: 660 wide and the height of the open one in the
  /// tallest band, plus an ear on each side. Outside the open one the click passes through.
  public static let larguraAberta: CGFloat = 660
  /// the ear: the curve the island flows into the screen edge with, outside the island, on each
  /// side. The panel keeps this space so it is not cut off in the open view (the ears in notch.css).
  public static let orelha: CGFloat = 14
  public static let alturaAberta: CGFloat = 340
  /// collapsed: an ear on each side of the notch, for the right arm and the "asks you"
  public static let abaRecolhida: CGFloat = 44
  /// notch without the auxiliary areas measured, or drawn on a screen without a notch: the width of the MacBooks
  /// with a notch
  public static let larguraNotchPadrao: CGFloat = 184
  /// menu bar when it is hidden (hides itself or full screen)
  public static let alturaBarraPadrao: CGFloat = 24
}

/// Where to put the panel on a screen.
public struct Posicao: Equatable {
  /// the panel's frame (NSPanel.setFrame)
  public let painel: CGRect
  /// the collapsed island, what shows: the notch with a tab on each side for the team's broto. It is
  /// also the mouse area: inside it the panel receives the click; outside, the click passes through to the
  /// window below.
  public let ilha: CGRect
  /// the notch: the real one, measured, or, on a screen without a notch, a drawn one the height of the menu bar
  public let notch: CGRect
}

/// Computes where the notch sits on the screen.
/// - With a notch: the notch is the gap between the two auxiliary areas, the height of the top safe area.
///   Without the areas measured, the default width, centered.
/// - Without a notch (Mac without a notch or external monitor): a drawn notch, the default width and the
///   height of the menu bar, centered. The island looks the same in both cases.
/// The island is the notch with a tab on each side, for the team's broto (step 3).
public func posicao(
  em tela: DadosTela, alturaBarra: CGFloat = Medidas.alturaBarraPadrao, escala: CGFloat = 1
) -> Posicao {
  let q = tela.quadro
  let altura = tela.temNotch ? tela.topoSeguro : alturaDaBarra(tela, padrao: alturaBarra)
  let padrao = min(Medidas.larguraNotchPadrao, q.width)
  let vao = (tela.temNotch ? tela.vaoMedido : nil) ?? (q.midX - padrao / 2, padrao)
  let notch = CGRect(x: vao.x, y: q.maxY - altura, width: vao.largura, height: altura)
  let ilha = notch.insetBy(dx: -Medidas.abaRecolhida, dy: 0).intersection(q)
  let largura = max(Medidas.larguraAberta * escala, ilha.width) + 2 * Medidas.orelha
  let painel = painelCentrado(em: notch.midX, quadro: q, largura: largura)
  return Posicao(painel: painel, ilha: ilha, notch: notch)
}

/// The menu bar height on this screen. Hidden (hides itself or full screen), the default.
public func alturaDaBarra(_ tela: DadosTela, padrao: CGFloat = Medidas.alturaBarraPadrao) -> CGFloat {
  let medida = tela.quadro.maxY - tela.visivel.maxY
  return medida > 0 ? medida : padrao
}

private func painelCentrado(em meio: CGFloat, quadro q: CGRect, largura: CGFloat) -> CGRect {
  let l = min(largura, q.width)
  let x = min(max(meio - l / 2, q.minX), q.maxX - l)
  let h = min(Medidas.alturaAberta, q.height)
  return CGRect(x: x, y: q.maxY - h, width: l, height: h)
}

/// Which screen gets the notch: the one the person chose (by UUID, if still connected), otherwise
/// the one with a notch, otherwise the menu bar one (the first). With the Mac closed, the built-in screen disappears
/// from the list and the notch goes to the menu bar one.
public func indiceDaTela(_ telas: [DadosTela], escolhida: String? = nil) -> Int? {
  guard !telas.isEmpty else { return nil }
  if let escolhida, let i = telas.firstIndex(where: { $0.id == escolhida }) { return i }
  return telas.firstIndex(where: { $0.temNotch }) ?? 0
}

/// A window from the system list (CGWindowListCopyWindowInfo, only the visible ones). Layer, owner and
/// frame do not ask for the screen recording permission.
public struct JanelaVisivel: Equatable {
  public let camada: Int
  public let pid: Int32
  public let quadroCG: CGRect

  public init(camada: Int, pid: Int32, quadroCG: CGRect) {
    self.camada = camada
    self.pid = pid
    self.quadroCG = quadroCG
  }
}

/// A screen's frame in CG coordinates. `alturaPrincipal`: the height of the menu bar screen,
/// which is the origin of both.
public func quadroCG(_ quadro: CGRect, alturaPrincipal: CGFloat) -> CGRect {
  CGRect(x: quadro.minX, y: alturaPrincipal - quadro.maxY, width: quadro.width, height: quadro.height)
}

/// Some app is in full screen on this screen: an ordinary window (layer 0), of another process, that
/// covers the whole screen, menu bar included. A window only maximized does not cover the bar and does not
/// count. The panel no longer enters the full screen space (no `fullScreenAuxiliary`); this also covers
/// presentations and games that take the screen without creating their own space.
public func emTelaCheia(_ janelas: [JanelaVisivel], telaCG: CGRect, meuPid: Int32) -> Bool {
  janelas.contains { j in
    j.camada == 0 && j.pid != meuPid && quaseIgual(j.quadroCG, telaCG)
  }
}

private func quaseIgual(_ a: CGRect, _ b: CGRect) -> Bool {
  abs(a.minX - b.minX) <= 1 && abs(a.minY - b.minY) <= 1 && abs(a.width - b.width) <= 1
    && abs(a.height - b.height) <= 1
}

/// What the notch shows, from the area's point of view: collapsed, notice or open.
public enum AreaVista: Equatable {
  case recolhido
  case aviso
  case aberto
}

extension Medidas {
  /// the notice grows to this width and gets this height below the island: the whole phrase stays below
  /// the notch, never behind it
  public static let larguraAviso: CGFloat = 440
  public static let alturaAvisoExtra: CGFloat = 52
}

extension Medidas {
  /// the open one: the notch band holds the tabs and the "working"; below it, 4 pt and the
  /// tab's card; below the card, the field to ask Seiva, the same in both tabs (8 pt,
  /// the 44 field, 4 pt and the vault notice); 10 pt of edge at the bottom
  public static let folgaTopo: CGFloat = 4
  public static let cartao: CGFloat = 200
  public static let campo: CGFloat = 70
  public static let respiroBaixo: CGFloat = 10
}

/// Open height, the same in both tabs: the island band, the slack, the card, the field and the breathing room.
public func alturaDoAberto(faixa: CGFloat) -> CGFloat {
  faixa + Medidas.folgaTopo + Medidas.cartao + Medidas.campo + Medidas.respiroBaixo
}

/// The area the view takes on the screen, in the screen's coordinates: what is drawn and where the panel
/// receives the mouse. Always inside the panel, with room for an ear on each side. Collapsed is
/// the island; notice is the island wider and taller; open is 660 wide, centered on the notch.
public func areaDaVista(_ p: Posicao, _ v: AreaVista, escala: CGFloat = 1) -> CGRect {
  // where the view can go without cutting the ears (on a screen too narrow, the whole panel)
  let livre = p.painel.width > 2 * Medidas.orelha ? p.painel.insetBy(dx: Medidas.orelha, dy: 0) : p.painel
  switch v {
  case .recolhido:
    return p.ilha
  case .aberto:
    let largura = min(max(Medidas.larguraAberta * escala, p.ilha.width), livre.width)
    let altura = min(alturaDoAberto(faixa: p.ilha.height), p.painel.height)
    let meio = p.notch.midX
    let x = min(max(meio - largura / 2, livre.minX), livre.maxX - largura)
    return CGRect(x: x, y: p.painel.maxY - altura, width: largura, height: altura)
  case .aviso:
    let largura = min(max(p.ilha.width, Medidas.larguraAviso), livre.width)
    let altura = min(p.ilha.height + Medidas.alturaAvisoExtra, p.painel.height)
    let meio = p.notch.midX
    let x = min(max(meio - largura / 2, livre.minX), livre.maxX - largura)
    return CGRect(x: x, y: p.painel.maxY - altura, width: largura, height: altura)
  }
}
