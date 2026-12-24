// The scene the panel draws (ADR 0039, step 3): everything the notch page needs to
// show the current view, in JSON. Pure rule, no AppKit: the WKWebView only receives this line and
// draws. The text comes from the app; the helper invents nothing.

import Foundation

extension Movimento {
  /// How the page receives the motion: `parado`, `quadros` (with `fps`) or `cheio`.
  var comoCena: [String: Any] {
    switch self {
    case .parado: return ["tipo": "parado"]
    case .poucosQuadros(let n): return ["tipo": "quadros", "fps": n]
    case .cheio: return ["tipo": "cheio"]
    }
  }
}

/// The scene JSON. Keys in a fixed order so the test can compare.
/// `vista` swaps the scene's view: with several screens, only the mouse's one shows the open view.
public func cenaJSON(_ a: Ajudante, vista: Vista? = nil) -> String {
  let v = vista ?? a.vistaAtual
  var o: [String: Any] = [
    "vista": v.rawValue,
    "movimento": NotchPonte.movimento(vista: v, energia: a.energia, reduzMovimento: a.reduzMovimento).comoCena,
    // the Mac's reduced motion: the Broto only changes pose and eyes, and blinks slowly (#788)
    "reduz": a.reduzMovimento,
    "idioma": a.idioma,
    "pedeVoce": a.pedeVoce,
    "prefs": ["olhosSeguem": a.olhosSeguem, "reacoes": a.nivelReacoes.rawValue],
    "time": a.time.map { x -> [String: Any] in
      var o: [String: Any] = ["id": x.id, "nome": x.nome, "estado": x.estado.rawValue]
      if let c = x.cor { o["cor"] = c }
      if let h = x.chapeu { o["chapeu"] = h }
      return o
    },
    "pedidos": a.pedidos.map { p -> [String: Any] in
      var o: [String: Any] = [
        "id": p.id, "agente": p.agente, "texto": p.texto, "risco": p.risco.rawValue, "tipo": p.tipo.rawValue,
        // high risk: no Allow, only "open in app" (ADR 0039)
        "podePermitir": a.podePermitirNoNotch(p.id), "podeDecidir": a.podeDecidir(p.id),
      ]
      if !p.opcoes.isEmpty { o["opcoes"] = p.opcoes }
      if let c = p.cor { o["cor"] = c }
      if let h = p.chapeu { o["chapeu"] = h }
      return o
    },
    "aba": a.aba.rawValue,
    "conversa": a.conversa.map { f -> [String: Any] in ["eu": f.daPessoa, "texto": f.texto] },
    "falando": a.falando != nil,
    "execucoes": a.execucoes.map { ["id": $0.id, "agente": $0.agente, "passo": $0.passo] },
  ]
  if a.avisoAtivo, v != .recolhido, let r = a.ultimaReacao {
    o["aviso"] = ["agente": r.agente, "reacao": r.reacao.rawValue, "texto": r.texto]
  }
  if let b = a.braco {
    var x: [String: Any] = ["nome": b.nome, "trabalhando": b.trabalhando]
    if let c = b.cor { x["cor"] = c }
    if let h = b.chapeu { x["chapeu"] = h }
    o["braco"] = x
  }
  if let r = a.reuniao {
    o["reuniao"] = [
      "estado": r.estado.rawValue, "titulo": r.titulo, "decorrido": r.decorrido, "nivel": r.nivel,
      "chamada": r.chamada, "falas": r.falas.map { ["eu": $0.eu, "texto": $0.texto] },
    ] as [String: Any]
  }
  if let c = a.convite {
    var x: [String: Any] = ["id": c.id, "motivo": c.motivo.rawValue, "titulo": c.titulo, "link": c.link]
    if let d = c.detalhe { x["detalhe"] = d }
    o["convite"] = x
  }
  if let f = a.ultimaFalha { o["falha"] = f.rawValue }
  if let u = a.ultimoResultado { o["resultado"] = ["id": u.id, "resultado": u.resultado.rawValue] }
  let d = (try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys])) ?? Data("{}".utf8)
  return String(decoding: d, as: UTF8.self)
}
