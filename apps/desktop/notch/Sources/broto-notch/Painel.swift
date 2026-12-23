// The notch panel (ADR 0039, step 2): a borderless NSPanel that does not steal focus, above the
// menu bar. The position math lives in NotchTela; here the NSScreen is only read and applied.
// The content (the broto in a WKWebView and the states) comes in step 3.

import AppKit
import NotchTela

/// The panel does not become the main window. It only becomes key when the person enters the text field of the
/// right arm: the panel does not activate the app, so focus goes back to where it was as soon
/// as the person leaves the field or the notch collapses.
final class PainelNotch: NSPanel {
  var aceitaTeclado = false
  override var canBecomeKey: Bool { aceitaTeclado }
  override var canBecomeMain: Bool { false }

  /// Without this AppKit pushes the panel below the menu bar.
  override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

/// Hardware black: the island has to vanish into the notch, it is not a brand color. It will point to the token
/// `notch` (#000) when it exists in packages/tokens.
let corDoNotch = NSColor.black

/// Draws the collapsed island: black, like the notch. The top corners are square (it comes out of the screen
/// edge) and the bottom ones round, with or without a real notch.
final class VistaIlha: NSView {
  var ilha: CGRect = .zero {
    didSet { if ilha != oldValue { needsDisplay = true } }
  }

  override var isOpaque: Bool { false }

  override func draw(_ dirtyRect: NSRect) {
    guard !ilha.isEmpty else { return }
    corDoNotch.setFill()
    caminhoComCantosDeBaixo(ilha, raio: min(ilha.height / 3, 12)).fill()
  }

  private func caminhoComCantosDeBaixo(_ r: CGRect, raio: CGFloat) -> NSBezierPath {
    let p = NSBezierPath()
    p.move(to: CGPoint(x: r.minX, y: r.maxY))
    p.line(to: CGPoint(x: r.maxX, y: r.maxY))
    p.line(to: CGPoint(x: r.maxX, y: r.minY + raio))
    p.appendArc(
      withCenter: CGPoint(x: r.maxX - raio, y: r.minY + raio), radius: raio, startAngle: 0, endAngle: 270,
      clockwise: true)
    p.line(to: CGPoint(x: r.minX + raio, y: r.minY))
    p.appendArc(
      withCenter: CGPoint(x: r.minX + raio, y: r.minY + raio), radius: raio, startAngle: 270, endAngle: 180,
      clockwise: true)
    p.close()
    return p
  }
}

/// Above the menu bar (and its menus), like the notch.
let nivelDoNotch = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 3)

/// Links the panel to the screens: picks the screen, positions, hides in full screen and lets the click
/// pass through outside the island. All by system notice, no fixed clock: idle, it spends nothing.
final class Notch {
  /// the open width, relative to the default (comes from the app)
  var escala: CGFloat = 1
  let painel: PainelNotch
  private let vista = VistaIlha()
  /// The broto page (WKWebView). Without its files, the panel falls back to the old black island.
  private var pagina: PaginaDoNotch?
  private(set) var posicaoAtual: Posicao?
  private var areaVista: AreaVista = .recolhido
  private var ultimaCena: String?
  /// the mouse entered the notch area (opens) or left it (closes); runs on the main thread
  var aoMouse: ((Bool) -> Void)?
  /// the person clicked something on the page
  var aoAgir: ((PedidoDaPagina) -> Void)?
  private var mouseDentro = false
  /// UUID of the screen the person chose (the setting comes in step 5); nil: the notch one or the menu bar one
  var telaEscolhida: String? {
    didSet { if telaEscolhida != oldValue { atualiza() } }
  }
  private var observadores: [(NotificationCenter, NSObjectProtocol)] = []
  private var monitores: [Any] = []
  private var conferencia: DispatchWorkItem?
  /// The system notice arrives before the window list changes (an app leaving full screen or
  /// closing still shows up in it for a moment). That is why each notice rechecks after that.
  static let esperaDaLista: TimeInterval = 0.6

  /// the screen number in the system where this panel sits; nil: the notch one or the menu bar one
  let numeroDaTela: Int?

  init(numero: Int? = nil) {
    numeroDaTela = numero
    painel = PainelNotch(
      contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    // isFloatingPanel resets the level to .floating: it has to come before the level
    painel.isFloatingPanel = true
    // above the menu bar, in all spaces, out of Exposé and ⌘Tab. Without
    // fullScreenAuxiliary: the panel does not enter the space of a full screen app (ADR 0039).
    painel.level = nivelDoNotch
    painel.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
    painel.hidesOnDeactivate = false
    painel.becomesKeyOnlyIfNeeded = true
    painel.isOpaque = false
    painel.backgroundColor = .clear
    painel.hasShadow = false
    painel.isMovable = false
    painel.isReleasedWhenClosed = false
    painel.animationBehavior = .none
    painel.acceptsMouseMovedEvents = true
    // by default the click passes through; only inside the island does the panel receive it
    painel.ignoresMouseEvents = true
    vista.autoresizingMask = [.width, .height]
    painel.contentView = vista
    if let pasta = pastaDaPagina() {
      let p = PaginaDoNotch(pasta: pasta)
      p.vista.frame = vista.bounds
      p.vista.autoresizingMask = [.width, .height]
      p.aoAgir = { [weak self] a in self?.aoAgir?(a) }
      vista.addSubview(p.vista)
      pagina = p
    } else {
      FileHandle.standardError.write(Data("broto-notch: notch-web folder missing; only the black island\n".utf8))
    }

    observa(NotificationCenter.default, NSApplication.didChangeScreenParametersNotification)
    let ws = NSWorkspace.shared.notificationCenter
    observa(ws, NSWorkspace.activeSpaceDidChangeNotification)
    observa(ws, NSWorkspace.didActivateApplicationNotification)
    observa(ws, NSWorkspace.didDeactivateApplicationNotification)
    observa(ws, NSWorkspace.didHideApplicationNotification)
    observa(ws, NSWorkspace.didUnhideApplicationNotification)
    observa(ws, NSWorkspace.didTerminateApplicationNotification)
    observa(ws, NSWorkspace.didWakeNotification)
    observa(ws, NSWorkspace.screensDidWakeNotification)
    // screen asleep or locked: the Broto stops looking and blinking
    for (nome, repouso) in [
      (NSWorkspace.screensDidSleepNotification, true), (NSWorkspace.screensDidWakeNotification, false),
    ] {
      let o = ws.addObserver(forName: nome, object: nil, queue: .main) { [weak self] _ in
        self?.pagina?.repouso(repouso)
      }
      observadores.append((ws, o))
    }
    let dist = DistributedNotificationCenter.default()
    for (nome, repouso) in [("com.apple.screenIsLocked", true), ("com.apple.screenIsUnlocked", false)] {
      let o = dist.addObserver(forName: Notification.Name(nome), object: nil, queue: .main) { [weak self] _ in
        self?.pagina?.repouso(repouso)
      }
      observadores.append((dist, o))
    }

    if let m = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved], handler: { [weak self] _ in
      self?.acompanhaMouse()
    }) {
      monitores.append(m)
    }
    if let m = NSEvent.addLocalMonitorForEvents(
      matching: [.mouseMoved, .mouseExited],
      handler: { [weak self] e in
        self?.acompanhaMouse()
        return e
      })
    {
      monitores.append(m)
    }
    atualiza()
  }

  deinit {
    for (centro, o) in observadores { centro.removeObserver(o) }
    for m in monitores { NSEvent.removeMonitor(m) }
    conferencia?.cancel()
  }

  private func observa(_ centro: NotificationCenter, _ nome: Notification.Name) {
    let o = centro.addObserver(forName: nome, object: nil, queue: .main) { [weak self] _ in
      self?.atualiza()
      self?.confereDepois()
    }
    observadores.append((centro, o))
  }

  /// A single pending check: bursts of notices (space switch) become one read.
  private func confereDepois() {
    conferencia?.cancel()
    let c = DispatchWorkItem { [weak self] in self?.atualiza() }
    conferencia = c
    DispatchQueue.main.asyncAfter(deadline: .now() + Notch.esperaDaLista, execute: c)
  }

  /// Redoes everything: screen, position and whether it shows. Called on open and on each screen or space change.
  func atualiza() {
    let telas = NSScreen.screens
    let dados = telas.map(Notch.dados)
    let achada: Int?
    if let n = numeroDaTela {
      achada = telas.firstIndex(where: { Notch.numero($0) == n })
    } else {
      achada = indiceDaTela(dados, escolhida: telaEscolhida)
    }
    guard let i = achada else {
      posicaoAtual = nil
      painel.orderOut(nil)
      return
    }
    let p = posicao(em: dados[i], alturaBarra: NSStatusBar.system.thickness, escala: escala)
    if p != posicaoAtual {
      posicaoAtual = p
      painel.setFrame(p.painel, display: false)
      // with the page, it draws; without it, the black island
      vista.ilha = pagina == nil ? p.ilha.offsetBy(dx: -p.painel.minX, dy: -p.painel.minY) : .zero
      empurra()
    }
    // the menu bar screen is the origin of the CG coordinates
    let alturaPrincipal = telas.first?.frame.height ?? 0
    let cheia = emTelaCheia(
      Notch.janelasVisiveis(), telaCG: quadroCG(dados[i].quadro, alturaPrincipal: alturaPrincipal),
      meuPid: getpid())
    if cheia {
      painel.orderOut(nil)
    } else {
      painel.orderFrontRegardless()
    }
    acompanhaMouse()
  }

  /// The text field asks for the keyboard: the panel becomes key only while the person writes.
  func aceitaTeclado(_ sim: Bool) {
    guard sim != painel.aceitaTeclado else { return }
    painel.aceitaTeclado = sim
    if sim {
      painel.makeKey()
    } else if painel.isKeyWindow {
      // leaving and coming back to the front hands the keyboard back to the previous app; without key, it does not take it again
      _ = painel.makeFirstResponder(nil)
      painel.orderOut(nil)
      painel.orderFrontRegardless()
    }
  }

  /// The helper's new scene and its view. On the main thread.
  func aplica(cena: String, vista nova: AreaVista) {
    ultimaCena = cena
    areaVista = nova
    empurra()
    acompanhaMouse()
  }

  /// Sends the scene and the geometry of the current view to the page.
  private func empurra() {
    guard let p = posicaoAtual, let cena = ultimaCena else { return }
    pagina?.envia(cena: cena, geo: geoJSON(p, area: areaDaVista(p, areaVista, escala: escala)))
  }

  /// at most 30 mouse moves per second go to the page (the Broto's eyes, #788)
  private var mouseMandadoEm: TimeInterval = 0
  private func mandaMouse() {
    let t = ProcessInfo.processInfo.systemUptime
    guard t - mouseMandadoEm >= 1.0 / 30.0 else { return }
    mouseMandadoEm = t
    let m = NSEvent.mouseLocation
    let q = painel.frame
    pagina?.mouse(x: Int((m.x - q.minX).rounded()), y: Int((q.maxY - m.y).rounded()))
  }

  private func acompanhaMouse() {
    mandaMouse()
    guard let p = posicaoAtual, painel.isVisible else { return }
    let dentro = areaDaVista(p, areaVista, escala: escala).contains(NSEvent.mouseLocation)
    if painel.ignoresMouseEvents == dentro { painel.ignoresMouseEvents = !dentro }
    // open, the open area counts; collapsed or notice, entering the area opens
    if dentro != mouseDentro {
      mouseDentro = dentro
      aoMouse?(dentro)
    }
  }

  static func dados(_ s: NSScreen) -> DadosTela {
    DadosTela(
      id: uuid(s), quadro: s.frame, visivel: s.visibleFrame, topoSeguro: s.safeAreaInsets.top,
      auxEsquerda: s.auxiliaryTopLeftArea, auxDireita: s.auxiliaryTopRightArea)
  }

  /// monitor UUID: the screen number changes when the cable is replugged or on restart; the UUID does not.
  /// The screen number in the system (the same the desktop app uses for each screen).
  static func numero(_ s: NSScreen) -> Int? {
    (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber).map { $0.intValue }
  }

  /// Turns the panel off for good: it disappears from the screen and stops listening to the system.
  func encerra() {
    painel.orderOut(nil)
    painel.close()
  }

  static func uuid(_ s: NSScreen) -> String? {
    guard let n = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
      let u = CGDisplayCreateUUIDFromDisplayID(n.uint32Value)?.takeRetainedValue()
    else { return nil }
    return CFUUIDCreateString(nil, u) as String
  }

  /// The windows visible now. Only layer, owner and frame: nothing that asks for screen recording permission.
  static func janelasVisiveis() -> [JanelaVisivel] {
    guard
      let lista = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
        as? [[String: Any]]
    else { return [] }
    return lista.compactMap { d in
      guard let camada = (d[kCGWindowLayer as String] as? NSNumber)?.intValue,
        let pid = (d[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value,
        let b = d[kCGWindowBounds as String] as? NSDictionary,
        let r = CGRect(dictionaryRepresentation: b as CFDictionary)
      else { return nil }
      return JanelaVisivel(camada: camada, pid: pid, quadroCG: r)
    }
  }
}
