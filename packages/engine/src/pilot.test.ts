import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { MapFunction } from '@broto/types/contract'
import { temporaryFolder } from '@broto/types/temporary'
import { findChrome } from './explorer'
import { addressBase, currentRoute, describeStep, describeTarget, drive, measureRound } from './pilot'

const hasChrome = (() => {
  try {
    return !!findChrome(process.env.CHROME)
  } catch {
    return false
  }
})()

const folder = temporaryFolder('broto-piloto-')
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))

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

const fn: MapFunction = {
  id: 'ajustes',
  nome: 'Ajustes',
  rota: '/ajustes',
  oQue: 'x',
  pilotagem: {
    comoChegar: ['Configurações', 'Nome do time'],
    passos: [
      { clicar: { role: 'button', name: 'Configurações' } },
      { esperar: { role: 'heading', name: 'Ajustes' } },
      { digitar: 'Broto', em: { label: 'Nome do time' } },
      { retrato: 'nome' },
    ],
    efeito: { oQue: 'O nome aparece.', rota: '/ajustes', ver: [{ text: 'Nome: Broto' }] },
  },
}

describe('piloto', () => {
  test('describes steps and targets for whoever reads the result', () => {
    expect(describeStep({ clicar: { role: 'button', name: 'Ajustes' } })).toBe('click button "Ajustes"')
    expect(describeStep({ digitar: 'oi', em: { label: 'Mensagem' } })).toBe('type "oi" in label "Mensagem"')
    expect(describeStep({ tecla: 'Enter' })).toBe('press Enter')
    expect(describeStep({ retrato: 'fim' })).toBe('screenshot fim')
    expect(describeTarget({ action: 'enviar' })).toBe('data-acao "enviar"')
    expect(describeTarget({ text: 'Olá' })).toBe('text "Olá"')
  })

  test('the route strips the workspace and prefers the one the page says', () => {
    expect(currentRoute('http://localhost:3000/w/ws1/caixa?x=1')).toBe('/caixa')
    expect(currentRoute('http://localhost:3000/w/ws1')).toBe('/')
    expect(currentRoute('file:///a/demo.html#/', '/w/ws1/ajustes/geral')).toBe('/ajustes/geral')
    expect(addressBase({ endereco: 'web/app.html#{route}', raiz: '/r' })).toBe(
      'file:///r/web/app.html#{route}',
    )
    expect(addressBase({ endereco: 'http://localhost:5173{route}' })).toBe('http://localhost:5173{route}')
  })

  test.skipIf(!hasChrome)(
    'pilota uma função: clica, digita, tira retrato e confere o efeito',
    async () => {
      writeFileSync(join(folder, 'app.html'), APP)
      const output = join(folder, 'saida')
      const r = await drive({ endereco: join(folder, 'app.html#{route}'), funcao: fn, saida: output })
      expect(r.passos.map((p) => [p.ok, p.erro ?? null])).toEqual([
        [true, null],
        [true, null],
        [true, null],
        [true, null],
      ])
      expect(r.efeito).toEqual({ oQue: 'O nome aparece.', ok: true, faltou: [] })
      expect(r.ok).toBe(true)
      expect(r.retratos.map((a) => a.slice(output.length + 1))).toEqual([
        'ajustes-01-nome.png',
        'ajustes-02-fim.png',
      ])
      for (const a of r.retratos) expect(readFileSync(a).subarray(1, 4).toString()).toBe('PNG')

      const wrong = await drive({
        endereco: join(folder, 'app.html#{route}'),
        funcao: {
          ...fn,
          pilotagem: { ...fn.pilotagem, passos: [{ clicar: { text: 'Não existe' } }] },
        } as MapFunction,
        saida: output,
      })
      expect(wrong.ok).toBe(false)
      expect(wrong.passos[0]?.erro).toBe('could not find text "Não existe"')
      expect(existsSync(join(output, 'ajustes-01-nome.png'))).toBe(false)
    },
    40_000,
  )

  test.skipIf(!hasChrome)(
    'mede abertura, digitação e memória numa rodada',
    async () => {
      writeFileSync(join(folder, 'app.html'), APP)
      const r = await measureRound({
        endereco: join(folder, 'app.html#{route}'),
        rodadas: 1,
        abertura: { rota: '/', pronta: { role: 'button', name: 'Pede você' } },
        conversaLonga: { rota: '/', campo: { label: 'Mensagem para' }, teclas: 8 },
      })
      expect(r.aberturaMs).toBeGreaterThan(0)
      expect(r.digitacaoMs).toBeGreaterThanOrEqual(0)
      expect(r.digitacaoP90Ms).toBeGreaterThanOrEqual(r.digitacaoMs)
      expect(r.memoriaJsBytes).toBeGreaterThan(100_000)
    },
    40_000,
  )
})
