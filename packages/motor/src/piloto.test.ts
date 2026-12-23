import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FuncaoDoMapa } from '@broto/tipos/contrato'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { achaChrome } from './explorador'
import { baseDoEndereco, descreveAlvo, descrevePasso, medeRodada, pilota, rotaAtual } from './piloto'

const temChrome = (() => {
  try {
    return !!achaChrome(process.env.CHROME)
  } catch {
    return false
  }
})()

const pasta = pastaTemporaria('broto-piloto-')
process.on('exit', () => rmSync(pasta, { recursive: true, force: true }))

const APP = `<!doctype html><html><body><main id="m"></main><script>
const ir = (r) => { document.documentElement.dataset.rota = '/w/ws1' + (r === '/' ? '' : r); desenha(r) }
function desenha(r) {
  const m = document.getElementById('m')
  if (r === '/ajustes') {
    m.innerHTML = '<h1>Ajustes</h1><label>Nome do time <input id="n"></label><p id="eco"></p>'
    document.getElementById('n').oninput = (e) => { document.getElementById('eco').textContent = 'Nome: ' + e.target.value }
  } else {
    m.innerHTML = '<button aria-label="Configurações">⚙</button><button>Pede você 2</button><textarea aria-label="Mensagem para Ana"></textarea><script>x</' + 'script>'
    m.querySelector('button').onclick = () => ir('/ajustes')
  }
}
ir(location.hash.slice(1) || '/')
</script></body></html>`

const funcao: FuncaoDoMapa = {
  id: 'ajustes',
  nome: 'Ajustes',
  rota: '/ajustes',
  oQue: 'x',
  pilotagem: {
    comoChegar: ['Configurações', 'Nome do time'],
    passos: [
      { clicar: { papel: 'button', nome: 'Configurações' } },
      { esperar: { papel: 'heading', nome: 'Ajustes' } },
      { digitar: 'Broto', em: { rotulo: 'Nome do time' } },
      { retrato: 'nome' },
    ],
    efeito: { oQue: 'O nome aparece.', rota: '/ajustes', ver: [{ texto: 'Nome: Broto' }] },
  },
}

describe('piloto', () => {
  test('describes steps and targets for whoever reads the result', () => {
    expect(descrevePasso({ clicar: { papel: 'button', nome: 'Ajustes' } })).toBe('click button "Ajustes"')
    expect(descrevePasso({ digitar: 'oi', em: { rotulo: 'Mensagem' } })).toBe('type "oi" in label "Mensagem"')
    expect(descrevePasso({ tecla: 'Enter' })).toBe('press Enter')
    expect(descrevePasso({ retrato: 'fim' })).toBe('screenshot fim')
    expect(descreveAlvo({ acao: 'enviar' })).toBe('data-acao "enviar"')
    expect(descreveAlvo({ texto: 'Olá' })).toBe('text "Olá"')
  })

  test('the route strips the workspace and prefers the one the page says', () => {
    expect(rotaAtual('http://localhost:3000/w/ws1/caixa?x=1')).toBe('/caixa')
    expect(rotaAtual('http://localhost:3000/w/ws1')).toBe('/')
    expect(rotaAtual('file:///a/demo.html#/', '/w/ws1/ajustes/geral')).toBe('/ajustes/geral')
    expect(baseDoEndereco({ endereco: 'web/app.html#{rota}', raiz: '/r' })).toBe(
      'file:///r/web/app.html#{rota}',
    )
    expect(baseDoEndereco({ endereco: 'http://localhost:5173{rota}' })).toBe('http://localhost:5173{rota}')
  })

  test.skipIf(!temChrome)(
    'pilota uma função: clica, digita, tira retrato e confere o efeito',
    async () => {
      writeFileSync(join(pasta, 'app.html'), APP)
      const saida = join(pasta, 'saida')
      const r = await pilota({ endereco: join(pasta, 'app.html#{rota}'), funcao, saida })
      expect(r.passos.map((p) => [p.ok, p.erro ?? null])).toEqual([
        [true, null],
        [true, null],
        [true, null],
        [true, null],
      ])
      expect(r.efeito).toEqual({ oQue: 'O nome aparece.', ok: true, faltou: [] })
      expect(r.ok).toBe(true)
      expect(r.retratos.map((a) => a.slice(saida.length + 1))).toEqual([
        'ajustes-01-nome.png',
        'ajustes-02-fim.png',
      ])
      for (const a of r.retratos) expect(readFileSync(a).subarray(1, 4).toString()).toBe('PNG')

      const errada = await pilota({
        endereco: join(pasta, 'app.html#{rota}'),
        funcao: {
          ...funcao,
          pilotagem: { ...funcao.pilotagem, passos: [{ clicar: { texto: 'Não existe' } }] },
        } as FuncaoDoMapa,
        saida,
      })
      expect(errada.ok).toBe(false)
      expect(errada.passos[0]?.erro).toBe('could not find text "Não existe"')
      expect(existsSync(join(saida, 'ajustes-01-nome.png'))).toBe(false)
    },
    40_000,
  )

  test.skipIf(!temChrome)(
    'mede abertura, digitação e memória numa rodada',
    async () => {
      writeFileSync(join(pasta, 'app.html'), APP)
      const r = await medeRodada({
        endereco: join(pasta, 'app.html#{rota}'),
        rodadas: 1,
        abertura: { rota: '/', pronta: { papel: 'button', nome: 'Pede você' } },
        conversaLonga: { rota: '/', campo: { rotulo: 'Mensagem para' }, teclas: 8 },
      })
      expect(r.aberturaMs).toBeGreaterThan(0)
      expect(r.digitacaoMs).toBeGreaterThanOrEqual(0)
      expect(r.digitacaoP90Ms).toBeGreaterThanOrEqual(r.digitacaoMs)
      expect(r.memoriaJsBytes).toBeGreaterThan(100_000)
    },
    40_000,
  )
})
