// The notch page: just the right arm. It draws the scene the helper sends and returns
// what the person did through the WKWebView bridge. No network, no storage, no secrets. User text
// goes in through textContent, never as HTML.
//
// The elements are created once and only change class, position and text: the text field keeps its
// focus and what was typed when a new scene arrives.
;(() => {
  const raiz = document.getElementById('ilha')
  let cena = null
  let geo = null
  let relogio = null

  const el = (tag, cls, texto) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (texto !== undefined) e.textContent = texto
    return e
  }
  // on Mac, the helper's WKWebView; on Windows, the app window
  const manda = (msg) => {
    const p = window.webkit?.messageHandlers?.acao
    if (p) p.postMessage(msg)
    else window.brotoNotchPonte?.manda(msg)
  }
  const semMovimento = () => !cena || cena.movimento.tipo === 'parado' || cena.reduz === true
  const texto = (e, t) => {
    if (e.textContent !== t) e.textContent = t
  }
  const attr = (e, k, v) => {
    if (v === null || v === undefined) {
      if (e.hasAttribute(k)) e.removeAttribute(k)
    } else if (e.getAttribute(k) !== v) e.setAttribute(k, v)
  }

  const TEXTOS = {
    en: {
      needsYou: 'Needs you',
      needsYouOne: '1 needs you',
      needsYouMany: '{n} need you',
      meeting: 'Meeting',
      meetings: 'Meetings',
      close: 'Close',
      askLabel: 'Ask your right hand something',
      askPlaceholder: 'Ask {nome} something',
      send: 'Send to {nome}',
      secretNo: 'This looks like a password or key and will not be sent.',
      secretWarn: 'Do not type passwords or keys here. Secrets belong in the vault.',
      allCaughtUp: 'All caught up.',
      nothingWaiting: 'Nothing waiting for you. Want to ask {nome} something?',
      kindApproval: 'asks for approval',
      kindQuestion: 'question',
      kindReview: 'asks for review',
      resultChanged: 'The request changed. Check it again.',
      resultError: 'Could not do it from here; opening the app.',
      openApp: 'Open in the app',
      refuse: 'Refuse',
      approve: 'Approve',
      position: '{i} of {n}',
      hello: 'Hi. This is {nome}. What do you need?',
      answering: '{nome} is answering',
      refusedNote: 'That looked like a password or key and was not sent.',
      sendFailed: 'Could not send from here. ',
      chatWith: 'Chat with {nome}',
      openNotch: "Open {nome}'s notch",
      working: '{n} working',
      notes: 'notes…',
      recording: 'Recording',
      finishing: 'Finishing',
      writingNotes: 'Writing the notes',
      callEnded: 'The call seems to be over. I stop recording in 30 s.',
      noCallSound: 'No call sound: only your voice is captured.',
      onCalendar: 'On your calendar',
      callDetected: 'Call detected',
      micInUse: 'The microphone is in use. Want to transcribe?',
      recordMeeting: 'Record a meeting',
      meetingNote: 'Broto listens to you and to the call sound, no bot, and writes the notes at the end.',
      you: 'You',
      others: 'Others',
      keepRecording: 'Keep recording',
      openNotes: 'Open notes',
      finish: 'Finish',
      dontAskFor: "Don't ask for {app}",
      notNow: 'Not now',
      justRecord: 'Just record',
      joinAndRecord: 'Join and record',
      record: 'Record',
      recordMeetingButton: 'Record meeting',
      inviteCalendar: 'On your calendar · hover to record',
      inviteEnded: 'Is the meeting over? · stopping in 30 s',
      inviteCall: 'Call detected · record?',
    },
    'pt-BR': {
      needsYou: 'Pede você',
      needsYouOne: '1 pede você',
      needsYouMany: '{n} pedem você',
      meeting: 'Reunião',
      meetings: 'Reuniões',
      close: 'Fechar',
      askLabel: 'Pedir algo para o braço direito',
      askPlaceholder: 'Pedir algo para {nome}',
      send: 'Enviar para {nome}',
      secretNo: 'Isso parece uma senha ou chave e não vai ser enviado.',
      secretWarn: 'Não digite senhas nem chaves aqui. Segredos ficam no cofre.',
      allCaughtUp: 'Tudo em dia.',
      nothingWaiting: 'Nada esperando por você. Quer pedir algo para {nome}?',
      kindApproval: 'pede aprovação',
      kindQuestion: 'pergunta',
      kindReview: 'pede revisão',
      resultChanged: 'O pedido mudou. Confira de novo.',
      resultError: 'Não deu daqui; abrindo no app.',
      openApp: 'Abrir no app',
      refuse: 'Recusar',
      approve: 'Aprovar',
      position: '{i} de {n}',
      hello: 'Oi. Aqui é {nome}. Do que você precisa?',
      answering: '{nome} está respondendo',
      refusedNote: 'Isso parecia uma senha ou chave e não foi enviado.',
      sendFailed: 'Não deu para enviar daqui. ',
      chatWith: 'Conversa com {nome}',
      openNotch: 'Abrir o notch de {nome}',
      working: '{n} trabalhando',
      notes: 'notas…',
      recording: 'Gravando',
      finishing: 'Terminando',
      writingNotes: 'Escrevendo as notas',
      callEnded: 'A chamada parece ter acabado. Paro de gravar em 30 s.',
      noCallSound: 'Sem o som da chamada: só a sua voz entra.',
      onCalendar: 'Na sua agenda',
      callDetected: 'Chamada identificada',
      micInUse: 'O microfone está em uso. Quer transcrever?',
      recordMeeting: 'Gravar uma reunião',
      meetingNote: 'O broto ouve você e o som da chamada, sem robô, e escreve as notas no fim.',
      you: 'Você',
      others: 'Outros',
      keepRecording: 'Continuar gravando',
      openNotes: 'Abrir notas',
      finish: 'Terminar',
      dontAskFor: 'Não perguntar para {app}',
      notNow: 'Agora não',
      justRecord: 'Só gravar',
      joinAndRecord: 'Entrar e gravar',
      record: 'Gravar',
      recordMeetingButton: 'Gravar reunião',
      inviteCalendar: 'Na sua agenda · passe o mouse para gravar',
      inviteEnded: 'A reunião acabou? · paro em 30 s',
      inviteCall: 'Chamada identificada · gravar?',
    },
  }
  const lingua = () => (cena?.idioma === 'pt-BR' ? 'pt-BR' : 'en')
  const tx = (chave, dados) =>
    TEXTOS[lingua()][chave].replace(/\{(\w+)\}/g, (todo, k) => (k in (dados || {}) ? String(dados[k]) : todo))
  const comArtigo = (nome) => (lingua() === 'pt-BR' && nome === 'Seiva' ? 'a Seiva' : nome)

  // The same "looks like a secret" rule as the app (packages/types, segredo.ts), only to warn before
  // sending. The app decides, and checks again.
  const SEGREDOS = [
    /\bsk-ant-[A-Za-z0-9_-]{8,}/,
    /\bsk-[A-Za-z0-9_-]{16,}/,
    /\bgh[pousr]_[A-Za-z0-9]{16,}/,
    /\bgithub_pat_[A-Za-z0-9_]{16,}/,
    /\bxox[abprs]-[A-Za-z0-9-]{8,}/,
    /\bAKIA[0-9A-Z]{12,}/,
    /\bAIza[0-9A-Za-z_-]{20,}/,
    /\b(authorization\s*:|bearer\s+[A-Za-z0-9._~+/=-]{8,})/i,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/,
    /\b(senha|password|passwd|token|chave|secret|api[ _-]?key)\s*[:=]\s*\S+/i,
    /\b(minha senha|a senha|my password|the password)\s+(é|e|eh|is)\s+\S+/i,
  ]
  function pareceSegredo(t) {
    if (SEGREDOS.some((r) => r.test(t))) return true
    for (const m of t.matchAll(/\d[\d -]{11,}\d/g)) {
      const d = m[0].replace(/[ -]/g, '')
      if (d.length < 13 || d.length > 19) continue
      let soma = 0
      let dobra = false
      for (let i = d.length - 1; i >= 0; i--) {
        let n = d.charCodeAt(i) - 48
        if (dobra) {
          n *= 2
          if (n > 9) n -= 9
        }
        soma += n
        dobra = !dobra
      }
      if (soma % 10 === 0) return true
    }
    for (const m of t.matchAll(/[A-Za-z0-9_+/=-]{32,}/g)) {
      const p = m[0]
      if (/^(ag|ok|ex)_/.test(p)) continue
      const classes =
        Number(/[A-Z]/.test(p)) + Number(/[a-z]/.test(p)) + Number(/\d/.test(p)) + Number(/[_+/=-]/.test(p))
      if (classes >= 3) return true
    }
    return false
  }

  // ---- stroke icons, drawn here (no outside files) ----
  const SVG = 'http://www.w3.org/2000/svg'
  function icone(formas, tam = 15, cheio = false) {
    const s = document.createElementNS(SVG, 'svg')
    s.setAttribute('viewBox', '0 0 24 24')
    s.setAttribute('width', String(tam))
    s.setAttribute('height', String(tam))
    s.setAttribute('aria-hidden', 'true')
    s.setAttribute('fill', cheio ? 'currentColor' : 'none')
    if (!cheio) {
      s.setAttribute('stroke', 'currentColor')
      s.setAttribute('stroke-width', '2')
      s.setAttribute('stroke-linecap', 'round')
      s.setAttribute('stroke-linejoin', 'round')
    }
    for (const d of formas) {
      const p = document.createElementNS(SVG, 'path')
      p.setAttribute('d', d)
      s.appendChild(p)
    }
    return s
  }
  const CAIXA = ['M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M4 13h4.5l1 2h5l1-2H20']
  const BALAO = [
    'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.6 3.7A.9.9 0 0 1 4 19V5.5z',
  ]
  const SOBE = ['M6 15l6-6 6 6']
  const MIC = ['M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3']
  const ENVIA = ['M12 19V5M6 11l6-6 6 6']

  function broto(cor, tam, papel, chapeu) {
    const b = document.createElement('broto-pet')
    b.setAttribute('color', cor || 'ouro')
    if (chapeu) b.setAttribute('acessorio', chapeu)
    b.setAttribute('size', String(tam))
    b.setAttribute('state', 'idle')
    b.setAttribute('semente', `notch-${papel}`)
    b.dataset.papel = papel
    return b
  }

  // ---- the island: created once ----
  const recorte = el('div', 'recorte')
  raiz.appendChild(recorte)

  // the right arm: a single actor, traveling from the notch ear to the card
  const seiva = el('div', 'seiva')
  const brilho = el('div', 'brilho')
  const botaoSeiva = el('button', 'botaoSeiva')
  botaoSeiva.type = 'button'
  const petSeiva = broto('ouro', 96, 'braco')
  botaoSeiva.appendChild(petSeiva)
  const selo = el('span', 'selo')
  seiva.append(brilho, botaoSeiva, selo)
  recorte.appendChild(seiva)

  const conta = el('span', 'conta')
  recorte.appendChild(conta)

  // recording a meeting: the dot and little bars on the left ear, the time on the right
  const rec = el('div', 'rec')
  rec.setAttribute('aria-hidden', 'true')
  const recPonto = el('span', 'recPonto')
  const recBarras = el('span', 'barras')
  for (let i = 0; i < 4; i++) recBarras.appendChild(el('span'))
  rec.append(recPonto, recBarras)
  recorte.appendChild(rec)
  const tempoRec = el('span', 'tempoRec')
  recorte.appendChild(tempoRec)

  const aviso = el('div', 'aviso')
  const avisoNome = el('span', 'avisoNome')
  const avisoTexto = el('span', 'avisoTexto')
  aviso.append(avisoNome, avisoTexto)
  recorte.appendChild(aviso)

  // the open strip: the two tabs left of the notch, "working" and close on the right
  const topo = el('div', 'topo')
  const abas = el('div', 'abas')
  const abaPede = el('button', 'aba')
  abaPede.type = 'button'
  abaPede.appendChild(icone(CAIXA))
  const abaConversa = el('button', 'aba')
  abaConversa.type = 'button'
  abaConversa.appendChild(icone(BALAO, 15, true))
  const abaReuniao = el('button', 'aba')
  abaReuniao.type = 'button'
  abaReuniao.appendChild(icone(MIC))
  abas.append(abaPede, abaConversa, abaReuniao)
  const direita = el('div', 'topoDireita')
  const trabalhando = el('span', 'trabalhando')
  const fecha = el('button', 'fecha')
  fecha.type = 'button'
  fecha.appendChild(icone(SOBE, 14))
  direita.append(trabalhando, fecha)
  topo.append(abas, direita)
  recorte.appendChild(topo)

  // without a notch (Windows), there is no strip on top: the tabs and close sit below the right arm
  const comandos = el('div', 'comandos')
  const abaPede2 = abaPede.cloneNode(true)
  const abaConversa2 = abaConversa.cloneNode(true)
  const abaReuniao2 = abaReuniao.cloneNode(true)
  const fecha2 = fecha.cloneNode(true)
  comandos.append(abaPede2, abaConversa2, abaReuniao2, fecha2)
  recorte.appendChild(comandos)

  // the "pede" tab (asks you): the current request, the queue of who is asking, and the "all caught up" state
  const vistaPede = el('div', 'vista')
  const cartaoPede = el('div', 'cartao')
  const atual = el('div', 'atual')
  const linhaQuem = el('div', 'quem')
  const petQuem = broto('gris', 20, 'quem')
  const nomeQuem = el('span', 'nomeQuem')
  const tipoQuem = el('span', 'tipoQuem')
  const posicao = el('span', 'posicao')
  linhaQuem.append(petQuem, nomeQuem, tipoQuem, posicao)
  const titulo = el('div', 'titulo')
  const resultado = el('div', 'resultado')
  const botoes = el('div', 'botoes')
  atual.append(linhaQuem, titulo, resultado, botoes)
  const vazio = el('div', 'vazio')
  const tudoEmDia = el('div', 'tudoEmDia')
  vazio.append(tudoEmDia)
  const subVazio = el('div', 'subVazio')
  vazio.appendChild(subVazio)
  cartaoPede.append(atual, vazio)
  const fila = el('div', 'fila')
  vistaPede.append(cartaoPede, fila)
  recorte.appendChild(vistaPede)

  // the conversation tab: this session's lines
  const vistaConversa = el('div', 'vista')
  const cartaoConversa = el('div', 'cartao conversa')
  const falas = el('div', 'falas')
  cartaoConversa.appendChild(falas)
  vistaConversa.appendChild(cartaoConversa)
  recorte.appendChild(vistaConversa)

  // the meeting tab: recording (time, sound, the latest lines), the invite to record, or record a new one
  const vistaReuniao = el('div', 'vista')
  const cartaoReuniao = el('div', 'cartao reuniao')
  const reuniaoCorpo = el('div', 'reuniaoCorpo')
  const reuniaoCabeca = el('div', 'reuniaoCabeca')
  const reuniaoPonto = el('span', 'recPonto')
  const reuniaoEstado = el('span', 'reuniaoEstado')
  const reuniaoTempo = el('span', 'reuniaoTempo')
  reuniaoCabeca.append(reuniaoPonto, reuniaoEstado, reuniaoTempo)
  const reuniaoTitulo = el('div', 'reuniaoTitulo')
  const ondas = el('div', 'barras grandes')
  ondas.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < 14; i++) ondas.appendChild(el('span'))
  const reuniaoFalas = el('div', 'reuniaoFalas')
  reuniaoFalas.setAttribute('aria-live', 'polite')
  const reuniaoNota = el('div', 'reuniaoNota')
  const reuniaoBotoes = el('div', 'botoes')
  reuniaoCorpo.append(reuniaoCabeca, reuniaoTitulo, ondas, reuniaoFalas, reuniaoNota, reuniaoBotoes)
  cartaoReuniao.appendChild(reuniaoCorpo)
  vistaReuniao.appendChild(cartaoReuniao)
  recorte.appendChild(vistaReuniao)

  // the ask field: just one, below the two tabs, always at hand with the notch open
  const campo = el('form', 'campo')
  const rotuloCampo = el('label', 'soLeitor')
  rotuloCampo.htmlFor = 'pedir'
  const entrada = el('input')
  entrada.id = 'pedir'
  entrada.type = 'text'
  entrada.autocomplete = 'off'
  entrada.spellcheck = false
  entrada.maxLength = 1000
  const envia = el('button', 'envia')
  envia.type = 'submit'
  envia.appendChild(icone(ENVIA, 16))
  const nota = el('div', 'nota')
  campo.append(rotuloCampo, entrada, envia, nota)
  recorte.appendChild(campo)
  entrada.addEventListener('pointerdown', () => manda({ tipo: 'foco', sim: true }))
  entrada.addEventListener('focus', () => manda({ tipo: 'foco', sim: true }))
  entrada.addEventListener('blur', () => manda({ tipo: 'foco', sim: false }))
  entrada.addEventListener('input', () => {
    avisaTexto()
    atualizaCampo()
  })
  campo.addEventListener('submit', (e) => {
    e.preventDefault()
    const t = entrada.value.trim()
    if (!t || pareceSegredo(t) || cena?.falando || !cena?.braco) return
    manda({ tipo: 'falar', texto: t })
    entrada.value = ''
    avisaTexto()
    atualizaCampo()
  })
  // with text typed, the notch does not collapse when the mouse leaves (the text would be lost); empty, it collapses
  let temTexto = false
  function avisaTexto() {
    const tem = entrada.value.trim() !== ''
    if (tem === temTexto) return
    temTexto = tem
    manda({ tipo: 'texto', tem })
  }
  function atualizaCampo() {
    const nome = cena?.braco?.nome || 'Seiva'
    const digitado = entrada.value
    const segredo = pareceSegredo(digitado)
    const ocupado = !!cena?.falando
    attr(entrada, 'placeholder', tx('askPlaceholder', { nome: comArtigo(nome) }))
    entrada.disabled = ocupado || !cena?.braco
    envia.disabled = ocupado || !digitado.trim() || segredo || !cena?.braco
    attr(envia, 'aria-label', tx('send', { nome: comArtigo(nome) }))
    campo.classList.toggle('segredo', segredo)
    texto(nota, tx(segredo ? 'secretNo' : 'secretWarn'))
  }

  // ---- the current request ----
  let atualId = null
  let comemorandoAte = 0
  const ROTULO_TIPO = { aprovacao: 'kindApproval', pergunta: 'kindQuestion', abrir: 'kindReview' }
  const SELO = { aprovacao: '!', pergunta: '?', abrir: '✓' }
  const RESULTADO = { mudou: 'resultChanged', erro: 'resultError' }

  function pilula(a) {
    const b = el('button', `pilula${a.principal ? ' principal' : ''}`)
    b.type = 'button'
    b.appendChild(el('span', '', a.rotulo))
    if (a.tecla) b.appendChild(el('span', 'tecla', a.tecla))
    b.disabled = !!a.desligado
    b.onclick = a.faz
    return b
  }

  // the actions of each request, with the keys that work while the panel has focus
  function acoesDe(p) {
    const tipo = p.tipo || 'aprovacao'
    const abre = {
      rotulo: tx('openApp'),
      tecla: '↵',
      principal: true,
      faz: () => manda({ tipo: 'abrir', id: p.id }),
    }
    const recusa = {
      rotulo: tx('refuse'),
      tecla: 'N',
      faz: () => manda({ tipo: 'recusar', id: p.id }),
      desligado: !p.podeDecidir,
    }
    if (tipo === 'pergunta')
      return (p.opcoes || []).map((o, k) => ({
        rotulo: o,
        tecla: String(k + 1),
        faz: () => manda({ tipo: 'responder', id: p.id, opcao: k }),
        desligado: !p.podeDecidir,
      }))
    if (tipo === 'abrir') return [abre]
    if (!p.podePermitir) return [abre, recusa]
    return [
      recusa,
      {
        rotulo: tx('approve'),
        tecla: 'Y',
        principal: true,
        faz: () => manda({ tipo: 'permitir', id: p.id }),
        desligado: !p.podeDecidir,
      },
    ]
  }

  function pedidoDaVez() {
    const lista = cena?.pedidos || []
    return lista.find((p) => p.id === atualId) || lista[0] || null
  }

  let assinaturaPedido = ''
  function desenhaPedidos() {
    const lista = cena.pedidos || []
    const p = pedidoDaVez()
    atualId = p ? p.id : null
    vazio.hidden = !!p
    atual.hidden = !p
    cartaoPede.classList.toggle('comFila', lista.length > 0)
    fila.hidden = lista.length === 0
    texto(tudoEmDia, tx('allCaughtUp'))
    texto(subVazio, tx('nothingWaiting', { nome: comArtigo(cena.braco?.nome || 'Seiva') }))
    cartaoPede.dataset.tipo = p ? p.tipo || 'aprovacao' : 'vazio'
    if (p) {
      attr(petQuem, 'color', p.cor || 'gris')
      attr(petQuem, 'acessorio', p.chapeu)
      texto(nomeQuem, p.agente)
      texto(tipoQuem, tx(ROTULO_TIPO[p.tipo || 'aprovacao']))
      texto(posicao, lista.length > 1 ? tx('position', { i: lista.indexOf(p) + 1, n: lista.length }) : '')
      texto(titulo, p.texto)
      titulo.title = p.texto
      const chaveResultado =
        cena.resultado && cena.resultado.id === p.id ? RESULTADO[cena.resultado.resultado] : null
      const r = chaveResultado ? tx(chaveResultado) : ''
      texto(resultado, r)
      resultado.hidden = !r
      // the buttons are only rebuilt when the request or what can be done changes
      const assinatura = JSON.stringify([p.id, p.tipo, p.opcoes, p.podePermitir, p.podeDecidir, lingua()])
      if (assinatura !== assinaturaPedido) {
        assinaturaPedido = assinatura
        botoes.replaceChildren(...acoesDe(p).map(pilula))
      }
    } else assinaturaPedido = ''
    // the queue: a small Broto per request, in the color of who is asking; the current one lit
    const visiveis = lista.slice(0, 7)
    const chaves = visiveis.map((x) => `${x.id}:${x.cor}:${x.chapeu}`).join('|')
    if (fila.dataset.chaves !== chaves) {
      fila.dataset.chaves = chaves
      fila.replaceChildren(
        ...visiveis.map((x) => {
          const b = el('button', 'mini')
          b.type = 'button'
          b.dataset.id = x.id
          b.setAttribute('aria-label', `${x.agente}: ${x.texto}`)
          b.appendChild(broto(x.cor || 'gris', 26, `fila-${x.agente}`, x.chapeu))
          b.onclick = () => {
            atualId = x.id
            desenha()
          }
          return b
        }),
      )
    }
    for (const b of fila.children) b.classList.toggle('on', b.dataset.id === atualId)
  }

  // ---- the conversation ----
  function desenhaConversa() {
    const lista = cena.conversa || []
    const nome = cena.braco?.nome || 'Seiva'
    const chave = JSON.stringify([lista, cena.falando, cena.falha, nome, lingua()])
    if (falas.dataset.chave === chave) return
    falas.dataset.chave = chave
    const linhas = []
    if (!lista.length && !cena.falando)
      linhas.push(el('div', 'fala dela', tx('hello', { nome: comArtigo(nome) })))
    for (const f of lista) linhas.push(el('div', `fala ${f.eu ? 'minha' : 'dela'}`, f.texto))
    if (cena.falando) {
      const d = el('div', 'fala dela pensando')
      d.setAttribute('aria-label', tx('answering', { nome }))
      d.append(el('span'), el('span'), el('span'))
      linhas.push(d)
    }
    if (cena.falha === 'recusada') linhas.push(el('div', 'avisoFala', tx('refusedNote')))
    if (cena.falha === 'erro') {
      const d = el('div', 'avisoFala')
      d.append(el('span', '', tx('sendFailed')))
      const b = el('button', 'link', tx('openApp'))
      b.type = 'button'
      b.onclick = () => manda({ tipo: 'abrir', id: null })
      d.appendChild(b)
      linhas.push(d)
    }
    falas.replaceChildren(...linhas)
    falas.scrollTop = falas.scrollHeight
  }

  // ---- motion: a few frames per second freeze the Broto in a moment that advances ----
  let movimentoAntes = ''
  function ritmo(mov) {
    const chave = JSON.stringify(mov)
    if (chave === movimentoAntes && raiz.querySelectorAll('broto-pet:not([data-visto])').length === 0) return
    movimentoAntes = chave
    for (const b of raiz.querySelectorAll('broto-pet')) {
      b.dataset.visto = '1'
      if (mov.tipo === 'cheio') attr(b, 'frozen', null)
      else if (!b.hasAttribute('frozen')) b.setAttribute('frozen', '0')
    }
    if (relogio) {
      clearInterval(relogio)
      relogio = null
    }
    if (mov.tipo !== 'quadros') return
    const inicio = performance.now()
    relogio = setInterval(
      () => {
        const t = ((performance.now() - inicio) / 1000).toFixed(2)
        for (const b of raiz.querySelectorAll('broto-pet')) b.setAttribute('frozen', t)
      },
      Math.max(50, Math.round(1000 / (mov.fps || 4))),
    )
  }

  // ---- the gaze follows the mouse (the person can turn it off) ----
  const ALCANCE_PT = 320
  let mouse = null
  let repouso = false
  function olha() {
    const livre = repouso || !mouse || cena?.prefs?.olhosSeguem === false || cena?.vista === 'recolhido'
    for (const b of raiz.querySelectorAll('broto-pet')) {
      if (livre) {
        attr(b, 'look', null)
        continue
      }
      const r = b.getBoundingClientRect()
      const lim = (v) => Math.max(-1, Math.min(1, v))
      const x = lim((mouse.x - (r.left + r.width / 2)) / ALCANCE_PT)
      const y = lim((mouse.y - (r.top + r.height / 2)) / ALCANCE_PT)
      attr(b, 'look', `${x.toFixed(2)},${y.toFixed(2)}`)
    }
  }
  document.addEventListener('mousemove', (e) => {
    mouse = { x: e.clientX, y: e.clientY }
    olha()
  })

  // ---- keyboard: only arrives here with the panel in focus ----
  document.addEventListener('keydown', (e) => {
    if (cena?.vista !== 'aberto') return
    if (e.key === 'Escape') {
      e.preventDefault()
      manda({ tipo: 'fechar' })
      return
    }
    if (e.target instanceof HTMLInputElement || cena.aba === 'conversa') return
    const p = pedidoDaVez()
    if (!p) return
    const tecla = e.key === 'Enter' ? '↵' : e.key.toUpperCase()
    const a = acoesDe(p).find((x) => x.tecla === tecla && !x.desligado)
    if (a) {
      e.preventDefault()
      a.faz()
    }
  })

  // ---- gestures: only from the mascot catalog, and the person picks how many ----
  const GESTO_DO_AVISO = { pedido: 'percebe-alerta', entrega: 'orgulhoso', falha: 'murcha' }
  // with reduced motion only the look gestures remain
  const CALMOS = new Set(['percebe-alerta', 'espera-resposta', 'varre-sala', 'piscada-dupla'])
  function gesto(b, nome, deAviso) {
    const nivel = cena?.prefs?.reacoes || 'todas'
    if (repouso || nivel === 'nenhuma' || (nivel === 'poucas' && !deAviso)) return
    if ((semMovimento() || cena?.reduz) && !CALMOS.has(nome)) return
    if (typeof b.reage === 'function') b.reage(nome)
  }
  let avisoVisto = ''
  function gestosDaCena(abriu) {
    const a = cena.aviso
    const chave = a ? `${a.reacao}|${a.texto}` : ''
    if (cena.vista === 'aviso' && a && chave !== avisoVisto) gesto(petSeiva, GESTO_DO_AVISO[a.reacao], true)
    avisoVisto = chave
    if (!abriu) return
    // opened: with nothing asking, it looks around the room; with a request, whoever asks waits for the answer
    if (!(cena.pedidos || []).length) gesto(petSeiva, 'varre-sala')
    else gesto(petQuem, 'espera-resposta', true)
  }
  // a click on the body: double blink; three in a row: angry
  let cliques = []
  // the closed island opens with a click, without waiting for the mouse to stop over it
  raiz.addEventListener('click', (e) => {
    if (cena && cena.vista !== 'aberto' && !(e.target instanceof HTMLInputElement))
      manda({ tipo: 'abreNotch' })
  })
  // right click on the closed island removes the notch; it comes back in Settings › This computer
  raiz.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (cena && cena.vista !== 'aberto') manda({ tipo: 'esconder' })
  })
  botaoSeiva.addEventListener('click', () => {
    const t = Date.now()
    cliques = [...cliques.filter((x) => t - x < 1700), t]
    if (cliques.length >= 3) {
      cliques = []
      gesto(petSeiva, 'bravo')
    } else if (cliques.length === 1) gesto(petSeiva, 'piscada-dupla')
  })

  for (const b of [abaPede, abaPede2]) b.onclick = () => manda({ tipo: 'aba', aba: 'pede' })
  for (const b of [abaConversa, abaConversa2]) b.onclick = () => manda({ tipo: 'aba', aba: 'conversa' })
  for (const b of [abaReuniao, abaReuniao2]) b.onclick = () => manda({ tipo: 'aba', aba: 'reuniao' })
  for (const b of [fecha, fecha2]) b.onclick = () => manda({ tipo: 'fechar' })

  // without a notch, the page tells that the mouse entered the island (on Mac, the helper measures it itself)
  raiz.addEventListener('mouseenter', () => {
    if (geo?.solta) manda({ tipo: 'mouse', dentro: true })
  })
  raiz.addEventListener('mouseleave', () => {
    if (geo?.solta) manda({ tipo: 'mouse', dentro: false })
  })

  // ---- the scene ----
  let vistaAntes = null
  let pedidosAntes = new Set()
  let areaAntes = 0

  /** m:ss (or h:mm:ss) from seconds */
  const tempoDe = (s) => {
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const ss = String(s % 60).padStart(2, '0')
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
  }
  // each bar has its height relative to the volume; the current one comes from the app (0 to 10)
  const PESOS = [0.5, 0.8, 1, 0.7, 0.45, 0.9, 0.6, 1, 0.75, 0.5, 0.85, 0.65, 0.95, 0.55]
  function barras(caixa, nivel) {
    const n = Math.max(0, Math.min(10, nivel || 0)) / 10
    caixa.childNodes.forEach((b, i) => {
      const peso = PESOS[(i + Math.floor(Date.now() / 300)) % PESOS.length]
      b.style.setProperty('--altura', String(Math.max(0.15, Math.min(1, n * peso * 1.6))))
    })
  }
  const ESTADO_REUNIAO = { gravando: 'recording', terminando: 'finishing', escrevendo: 'writingNotes' }
  const estadoReuniao = (e) => (ESTADO_REUNIAO[e] ? tx(ESTADO_REUNIAO[e]) : '')
  let assinaturaReuniao = ''
  function desenhaReuniao() {
    const r = cena.reuniao
    const c = cena.convite
    const modo = r ? 'gravando' : c ? 'convite' : 'nova'
    cartaoReuniao.dataset.modo = r ? r.estado : modo
    reuniaoCabeca.hidden = false
    reuniaoPonto.hidden = !r
    ondas.hidden = !r || r.estado !== 'gravando'
    reuniaoFalas.hidden = !r || !r.falas.length
    if (r) {
      texto(reuniaoEstado, estadoReuniao(r.estado))
      texto(reuniaoTempo, tempoDe(r.decorrido))
      texto(reuniaoTitulo, r.titulo)
      barras(ondas, r.nivel)
      texto(
        reuniaoNota,
        c?.motivo === 'fim'
          ? tx('callEnded')
          : r.estado === 'gravando' && !r.chamada
            ? tx('noCallSound')
            : '',
      )
    } else if (c) {
      texto(reuniaoEstado, tx(c.motivo === 'agenda' ? 'onCalendar' : 'callDetected'))
      texto(reuniaoTempo, '')
      texto(reuniaoTitulo, c.titulo)
      texto(reuniaoNota, c.detalhe || (c.motivo === 'chamada' ? tx('micInUse') : ''))
    } else {
      texto(reuniaoEstado, tx('meetings'))
      texto(reuniaoTempo, '')
      texto(reuniaoTitulo, tx('recordMeeting'))
      texto(reuniaoNota, tx('meetingNote'))
    }
    reuniaoNota.hidden = !reuniaoNota.textContent
    // the lines and buttons only change when what they show changes
    const falasAgora = r ? r.falas.map((f) => `${f.eu ? 1 : 0}${f.texto}`).join('|') : ''
    const assinatura = `${lingua()}|${modo}|${r?.estado || ''}|${c?.id || ''}|${c?.link || ''}|${c?.app || ''}|${falasAgora}`
    if (assinatura === assinaturaReuniao) return
    assinaturaReuniao = assinatura
    reuniaoFalas.replaceChildren(
      ...(r?.falas || []).map((f) => {
        const p = el('p', f.eu ? 'eu' : 'outros')
        p.append(el('span', 'quemFala', tx(f.eu ? 'you' : 'others')), document.createTextNode(f.texto))
        return p
      }),
    )
    const acoes = r
      ? [
          ...(c?.motivo === 'fim'
            ? [{ rotulo: tx('keepRecording'), faz: () => manda({ tipo: 'dispensar', id: c.id }) }]
            : [{ rotulo: tx('openNotes'), faz: () => manda({ tipo: 'abrirReuniao' }) }]),
          ...(r.estado === 'gravando'
            ? [{ rotulo: tx('finish'), principal: true, faz: () => manda({ tipo: 'terminar' }) }]
            : []),
        ]
      : c
        ? [
            ...(c.app
              ? [
                  {
                    rotulo: tx('dontAskFor', { app: c.app }),
                    faz: () => manda({ tipo: 'ignorar', id: c.id }),
                  },
                ]
              : []),
            { rotulo: tx('notNow'), faz: () => manda({ tipo: 'dispensar', id: c.id }) },
            ...(c.link
              ? [
                  { rotulo: tx('justRecord'), faz: () => manda({ tipo: 'gravar', id: c.id, entrar: false }) },
                  {
                    rotulo: tx('joinAndRecord'),
                    principal: true,
                    faz: () => manda({ tipo: 'gravar', id: c.id, entrar: true }),
                  },
                ]
              : [
                  {
                    rotulo: tx('record'),
                    principal: true,
                    faz: () => manda({ tipo: 'gravar', id: c.id, entrar: false }),
                  },
                ]),
          ]
        : [
            {
              rotulo: tx('recordMeetingButton'),
              principal: true,
              faz: () => manda({ tipo: 'gravar', id: null, entrar: false }),
            },
          ]
    reuniaoBotoes.replaceChildren(...acoes.map(pilula))
  }

  function desenha() {
    if (!cena || !geo) return
    const { area } = geo
    const temNotch = !!geo.temNotch
    const vista = cena.vista
    const aberta = vista === 'aberto'
    const solta = !!geo.solta
    // floating, there is no notch strip: the content starts right at the top of the island
    const faixa = solta ? 6 : geo.ilha ? geo.ilha.h : 32
    const naConversa = cena.aba === 'conversa'
    const naReuniao = cena.aba === 'reuniao'
    const lista = cena.pedidos || []
    const nome = cena.braco?.nome || 'Seiva'

    // celebrates when a request decided from here leaves the list
    const agora = new Set(lista.map((p) => p.id))
    const r = cena.resultado
    if (r?.resultado === 'feita' && pedidosAntes.has(r.id) && !agora.has(r.id))
      comemorandoAte = Date.now() + 1400
    pedidosAntes = agora
    const feliz = Date.now() < comemorandoAte

    // growing uses a spring; shrinking is direct and faster
    const tamanho = area.w * area.h
    const rumo = tamanho >= areaAntes ? 'cresce' : 'encolhe'
    areaAntes = tamanho
    const forma = temNotch ? 'comNotch' : vista === 'recolhido' ? 'pilula' : 'solta'
    const reu = cena.reuniao
    const gravando = !!reu
    raiz.className = `${forma} ${vista} ${rumo}${solta ? ' flutua' : ''}${semMovimento() ? ' semMovimento' : ''}${gravando ? ' gravando' : ''}`
    raiz.style.top = `${solta ? area.y : 0}px`
    raiz.style.left = `${area.x}px`
    raiz.style.width = `${area.w}px`
    raiz.style.height = `${area.h}px`
    raiz.style.setProperty('--faixa', `${faixa}px`)

    // the right arm: on the left ear, below the notch in the notice, on the card when open
    let x
    let y
    let lado
    if (aberta) {
      const cartao = area.h - faixa - 4 - 10
      x = 44
      y = faixa + 4 + Math.max(0, (cartao - 96) / 2)
      lado = 96
    } else if (vista === 'aviso') {
      lado = 34
      x = 16
      y = faixa + (area.h - faixa - lado) / 2
    } else {
      const alto = solta ? area.h : faixa
      lado = Math.max(14, Math.min(24, alto - 8))
      x = temNotch ? 12 : solta ? 10 : 8
      y = (alto - lado) / 2
    }
    seiva.style.transform = `translate(${x}px, ${y}px) scale(${lado / 96})`
    const p = pedidoDaVez()
    const tipo = p ? p.tipo || 'aprovacao' : ''
    const atento = aberta && !naConversa && !naReuniao && !!p
    attr(petSeiva, 'color', cena.braco?.cor || 'ouro')
    attr(petSeiva, 'acessorio', cena.braco?.chapeu)
    attr(petSeiva, 'state', feliz ? 'respondeu' : 'idle')
    attr(petSeiva, 'expression', feliz ? 'heureux' : atento ? 'attentif' : 'neutre')
    botaoSeiva.setAttribute('aria-label', aberta ? nome : tx('openNotch', { nome }))
    seiva.dataset.tom = feliz ? 'feliz' : atento ? tipo : 'calmo'
    selo.hidden = !atento || feliz
    texto(selo, p ? SELO[tipo] : '')
    selo.dataset.tipo = tipo

    // collapsed recording: the dot and little bars in place of the right arm, the time in the "pede" slot
    rec.hidden = !(vista === 'recolhido' && gravando)
    tempoRec.hidden = rec.hidden
    if (reu) {
      rec.dataset.estado = reu.estado
      barras(recBarras, reu.estado === 'gravando' ? reu.nivel : 0)
      texto(tempoRec, reu.estado === 'gravando' ? tempoDe(reu.decorrido) : tx('notes'))
      tempoRec.setAttribute(
        'aria-label',
        `${estadoReuniao(reu.estado)} ${reu.titulo}, ${tempoDe(reu.decorrido)}`,
      )
    }
    // collapsed: the "pede" count on the right ear
    conta.hidden = !(vista === 'recolhido' && cena.pedeVoce > 0 && !gravando)
    texto(conta, String(cena.pedeVoce || 0))
    conta.setAttribute(
      'aria-label',
      cena.pedeVoce === 1 ? tx('needsYouOne') : tx('needsYouMany', { n: cena.pedeVoce }),
    )

    // notice: only the right arm speaks, just below the notch; the invite to record speaks for it
    const c = cena.convite
    aviso.hidden = !(vista === 'aviso' && (cena.aviso || c))
    if (c) {
      texto(
        avisoNome,
        tx(c.motivo === 'agenda' ? 'inviteCalendar' : c.motivo === 'fim' ? 'inviteEnded' : 'inviteCall'),
      )
      const t = c.detalhe ? `${c.titulo} · ${c.detalhe}` : c.titulo
      texto(avisoTexto, t)
      avisoTexto.title = t
      aviso.dataset.reacao = 'convite'
    } else if (cena.aviso) {
      texto(avisoNome, nome)
      texto(avisoTexto, cena.aviso.texto)
      avisoTexto.title = cena.aviso.texto
      aviso.dataset.reacao = cena.aviso.reacao
    }

    // open: tabs, "working" and the two views
    for (const b of [abaPede, abaPede2]) b.classList.toggle('on', !naConversa && !naReuniao)
    for (const b of [abaConversa, abaConversa2]) b.classList.toggle('on', naConversa)
    for (const b of [abaReuniao, abaReuniao2]) {
      b.classList.toggle('on', naReuniao)
      b.classList.toggle('aoVivo', gravando)
    }
    abaReuniao.setAttribute('aria-pressed', String(naReuniao))
    for (const b of [abaPede, abaPede2]) b.setAttribute('aria-label', tx('needsYou'))
    for (const b of [abaReuniao, abaReuniao2]) b.setAttribute('aria-label', tx('meeting'))
    for (const b of [fecha, fecha2]) b.setAttribute('aria-label', tx('close'))
    rotuloCampo.textContent = tx('askLabel')
    document.documentElement.lang = lingua()
    for (const b of [abaConversa, abaConversa2])
      b.setAttribute('aria-label', tx('chatWith', { nome: comArtigo(nome) }))
    comandos.inert = !(aberta && solta)
    abaPede.setAttribute('aria-pressed', String(!naConversa && !naReuniao))
    abaConversa.setAttribute('aria-pressed', String(naConversa))
    const n = cena.braco?.trabalhando || 0
    texto(trabalhando, n ? tx('working', { n }) : '')
    vistaPede.classList.toggle('on', aberta && !naConversa && !naReuniao)
    vistaConversa.classList.toggle('on', aberta && naConversa)
    vistaReuniao.classList.toggle('on', aberta && naReuniao)
    vistaPede.inert = !(aberta && !naConversa && !naReuniao)
    vistaConversa.inert = !(aberta && naConversa)
    vistaReuniao.inert = !(aberta && naReuniao)
    topo.inert = !aberta
    campo.inert = !aberta

    desenhaPedidos()
    desenhaConversa()
    desenhaReuniao()
    // collapsed: the typed text does not wait for later
    if (vista === 'recolhido' && vistaAntes !== 'recolhido') {
      entrada.value = ''
      temTexto = false
      entrada.blur()
    }
    atualizaCampo()
    // the element may have just changed: the gesture comes in the next frame
    const abriu = aberta && vistaAntes !== 'aberto'
    requestAnimationFrame(() => gestosDaCena(abriu))
    vistaAntes = vista
    ritmo(cena.movimento)
    olha()
  }

  // what the helper calls
  window.brotoNotch = {
    aplica(c, g) {
      cena = c
      geo = g
      desenha()
    },
    // Swift sends the mouse (panel points, y down) at 30 frames per second at most
    mouse(x, y) {
      mouse = { x, y }
      olha()
    },
    // screen idle or locked: the Broto stops
    repouso(r) {
      repouso = !!r
      if (repouso) for (const b of raiz.querySelectorAll('broto-pet')) b.setAttribute('frozen', '0')
      else if (cena) {
        movimentoAntes = ''
        ritmo(cena.movimento)
      }
    },
    // a mascot catalog gesture on the right arm (the app may request it)
    reage(gesto) {
      if (typeof petSeiva.reage === 'function' && cena?.prefs?.reacoes !== 'nenhuma') petSeiva.reage(gesto)
    },
  }
})()
