// App welcome: choose where broto.chat runs. Talks to the app through window.brotoInicio.
const app = window.brotoInicio
const $ = (s) => document.querySelector(s)
const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches
// reduced motion: the big Broto does not follow the mouse
if (reduzido) $('#abertura broto-pet')?.removeAttribute('follow')

// ---- the garden: Brotos of several colors floating, the distant ones smaller and blurred

const CORES = ['ouro', 'bleu', 'vert', 'violet', 'orange', 'rose', 'turquoise', 'ambre']
const EXPRESSOES = ['heureux', 'curieux', 'neutre', 'attentif', 'timide', 'fier', 'somnolent']
const sorteio = (() => {
  // fixed seed: the garden is the same every time it opens
  let s = 7
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
})()
const jardim = $('.jardim')
for (let i = 0; i < 22; i++) {
  const longe = sorteio()
  const b = document.createElement('broto-pet')
  const tam = Math.round(18 + (1 - longe) * 30)
  b.setAttribute('size', String(tam))
  b.setAttribute('color', CORES[i % CORES.length])
  b.setAttribute('expression', EXPRESSOES[i % EXPRESSOES.length])
  b.setAttribute('frozen', String((i * 0.37) % 3))
  // outside the middle, where the card sits
  let x = sorteio() * 100
  if (x > 32 && x < 68) x = x < 50 ? x - 30 : x + 30
  b.style.left = `${x}%`
  b.style.top = `${4 + sorteio() * 88}%`
  b.style.setProperty('--o', String(0.25 + (1 - longe) * 0.5))
  b.style.setProperty('--b', `${(longe * 1.6).toFixed(1)}px`)
  b.style.setProperty('--t', `${10 + sorteio() * 10}s`)
  b.style.setProperty('--d', `${-sorteio() * 10}s`)
  b.style.setProperty('--x', `${Math.round((sorteio() - 0.5) * 40)}px`)
  b.style.setProperty('--y', `${Math.round(-12 - sorteio() * 30)}px`)
  jardim.append(b)
}

// ---- screens

let info = { comando: '', erro: '', anterior: '' }
function mostra(tela) {
  for (const s of document.querySelectorAll('[data-tela]')) s.hidden = s.dataset.tela !== tela
  const foco = document.querySelector(`[data-tela="${tela}"] input`)
  foco?.focus()
  if (tela === 'servidor') procura()
}
for (const b of document.querySelectorAll('[data-volta]')) b.addEventListener('click', () => mostra('boas'))

const erro = (id, texto) => {
  const e = $(id)
  e.textContent = texto || ''
  e.hidden = !texto
}

// ---- this computer

const ORDEM = ['pasta', 'servidor', 'pronto']
app.progresso((p) => {
  const i = ORDEM.indexOf(p)
  for (const li of document.querySelectorAll('#passos li')) {
    const j = ORDEM.indexOf(li.dataset.passo)
    li.className = j < i ? 'feito' : j === i ? 'agora' : ''
  }
})
async function usaAqui() {
  mostra('local')
  erro('#erro-local', '')
  $('#local-tenta').hidden = true
  const r = await app.usaAqui()
  if (!r.ok) {
    erro('#erro-local', tx('couldNotStart', { erro: r.erro }))
    $('#local-tenta').hidden = false
    for (const li of document.querySelectorAll('#passos li.agora')) li.className = ''
  }
}
$('#op-local').addEventListener('click', usaAqui)
$('#local-tenta').addEventListener('click', usaAqui)

// ---- on a server

const campo = $('#endereco')
campo.addEventListener('input', () => {
  $('#entra').disabled = !campo.value.trim()
})
async function entra(endereco) {
  erro('#erro-servidor', '')
  $('#entra').disabled = true
  $('#entra').textContent = tx('entering')
  const r = await app.entra(endereco)
  $('#entra').textContent = tx('enter')
  $('#entra').disabled = false
  if (!r.ok) erro('#erro-servidor', r.erro)
  return r
}
$('#form-servidor').addEventListener('submit', (e) => {
  e.preventDefault()
  if (campo.value.trim()) entra(campo.value)
})
const vazio = (texto) => {
  const li = document.createElement('li')
  li.className = 'vazio'
  li.textContent = texto
  return li
}
async function procura() {
  const ul = $('#lista-encontrados')
  ul.replaceChildren(vazio(tx('searchingNetwork')))
  const achados = await app.procura()
  ul.replaceChildren()
  if (!achados.length) {
    ul.append(vazio(tx('nonNearby')))
    return
  }
  for (const a of achados) {
    const li = document.createElement('li')
    const nome = document.createElement('span')
    nome.className = 'nome'
    nome.innerHTML = '<strong></strong><small></small>'
    nome.querySelector('strong').textContent = a.nome
    nome.querySelector('small').textContent = a.aqui ? tx('runningHere') : a.endereco
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'botao pequeno'
    b.textContent = tx('use')
    b.addEventListener('click', () => {
      campo.value = a.endereco
      entra(a.endereco)
    })
    li.append(nome, b)
    ul.append(li)
  }
}
$('#procura').addEventListener('click', procura)
$('#op-servidor').addEventListener('click', () => mostra('servidor'))
$('#ir-servidor').addEventListener('click', () => mostra('servidor'))

// ---- cloud

// until the cloud opens, the card stays visible but disabled, with "coming soon"
if (app.nuvemAberta)
  app
    .nuvemAberta()
    .then((aberta) => {
      if (aberta) return
      const b = $('#op-nuvem')
      b.disabled = true
      b.classList.add('em-breve')
      const selo = document.createElement('em')
      selo.className = 'selo'
      selo.textContent = tx('soon')
      b.querySelector('strong').append(' ', selo)
      b.querySelector('small').textContent = tx('cloudNotOpen')
    })
    .catch(() => {})

$('#op-nuvem').addEventListener('click', async () => {
  erro('#erro-boas', '')
  const b = $('#op-nuvem')
  b.disabled = true
  const r = await app.nuvem()
  b.disabled = false
  if (!r.ok) erro('#erro-boas', r.erro)
})

// ---- install on a server

for (const id of ['#ver-instalar', '#ver-instalar-2'])
  $(id).addEventListener('click', () => mostra('instalar'))
const copiado = (b) => {
  const antes = b.textContent
  b.textContent = tx('copied')
  setTimeout(() => {
    b.textContent = antes
  }, 1400)
}
// the way to reach the server decides the command: without a domain or Tailscale, only an SSH tunnel gets there
let jeito = 'dominio'
let pronto = { comando: '', instrucoes: '' }
const atualizaComando = async () => {
  $('#campo-dominio').hidden = jeito !== 'dominio'
  for (const b of document.querySelectorAll('#jeitos button'))
    b.setAttribute('aria-pressed', String(b.dataset.jeito === jeito))
  const r = await app.comando(jeito, $('#dominio').value)
  $('#antes').textContent = r.antes ?? ''
  $('#depois').textContent = r.depois ?? ''
  const falta = 'erro' in r
  pronto = falta ? { comando: '', instrucoes: '' } : { comando: r.comando, instrucoes: r.instrucoes }
  $('#comando').textContent = falta ? tx('typeDomain') : r.comando
  $('#copia-comando').disabled = falta
  $('#copia-instrucoes').disabled = falta
  const mostraErro = falta && $('#dominio').value.trim() !== ''
  $('#erro-dominio').hidden = !mostraErro
  $('#erro-dominio').textContent = mostraErro ? r.erro : ''
}
const montaJeitos = (jeitos) => {
  const caixa = $('#jeitos')
  caixa.replaceChildren()
  for (const j of jeitos) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'jeito'
    b.dataset.jeito = j.id
    const nome = document.createElement('strong')
    nome.textContent = j.nome
    const resumo = document.createElement('small')
    resumo.textContent = j.resumo
    b.append(nome, resumo)
    b.addEventListener('click', () => {
      jeito = j.id
      atualizaComando()
      if (jeito === 'dominio') $('#dominio').focus()
    })
    caixa.append(b)
  }
}
$('#dominio').addEventListener('input', () => atualizaComando())
$('#copia-comando').addEventListener('click', (e) => {
  if (!pronto.comando) return
  app.copia(pronto.comando)
  copiado(e.currentTarget)
})
$('#copia-instrucoes').addEventListener('click', (e) => {
  if (!pronto.instrucoes) return
  app.copia(pronto.instrucoes)
  copiado(e.currentTarget)
})

// ---- did not reach the usual one

$('#outro-lugar').addEventListener('click', () => mostra('boas'))
$('#tenta-anterior').addEventListener('click', async (e) => {
  e.currentTarget.disabled = true
  const r = await app.entra(info.anterior)
  e.currentTarget.disabled = false
  if (!r.ok) $('#erro-texto').textContent = r.erro
})

// ---- start: the intro and then the card
;(async () => {
  info = await app.info()
  montaJeitos(info.jeitos ?? [])
  atualizaComando()
  const achados = await app.procura().catch(() => [])
  const aqui = achados.find((a) => a.aqui)
  if (aqui) {
    $('#achado').hidden = false
    $('#achado-usa').addEventListener('click', () => {
      mostra('servidor')
      campo.value = aqui.endereco
      entra(aqui.endereco)
    })
  }
  setTimeout(
    () => {
      $('#abertura').classList.add('sai')
      $('#cena').hidden = false
      if (info.erro) {
        $('#erro-texto').textContent = info.erro
        mostra('erro')
      } else mostra('boas')
    },
    reduzido ? 0 : 1500,
  )
})()
