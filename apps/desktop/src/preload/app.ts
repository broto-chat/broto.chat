import { contextBridge, ipcRenderer } from 'electron'

const request =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`broto:pc:${channel}`, ...args)

function exposeStart() {
  contextBridge.exposeInMainWorld('brotoInicio', {
    plataforma: process.platform,
    info: () => ipcRenderer.invoke('broto:inicio:info'),
    comando: (way: string, domain: string) => ipcRenderer.invoke('broto:inicio:comando', way, domain),
    usaAqui: () => ipcRenderer.invoke('broto:inicio:local'),
    entra: (address: string) => ipcRenderer.invoke('broto:inicio:entra', address),
    nuvem: () => ipcRenderer.invoke('broto:inicio:nuvem'),
    nuvemAberta: () => ipcRenderer.invoke('broto:inicio:nuvem-aberta'),
    procura: () => ipcRenderer.invoke('broto:inicio:procura'),
    copia: (t: string) => ipcRenderer.invoke('broto:inicio:copia', t),
    abreLink: (url: string) => ipcRenderer.invoke('broto:inicio:link', url),
    progresso: (f: (step: string) => void) => {
      ipcRenderer.on('broto:inicio:progresso', (_e, p: string) => f(p))
    },
  })
}

function exposeApp() {
  contextBridge.exposeInMainWorld('brotoApp', {
    plataforma: process.platform,
    marca: (n: number) => ipcRenderer.send('broto:marca', n),
    reuniao: {
      estado: (e: unknown) => ipcRenderer.send('broto:reuniao:estado', e),
    },
    servidor: {
      lista: request('servidores') as () => Promise<{ atual: string | null; lista: string[] }>,
      troca: request('troca-servidor') as (target: string) => Promise<{ ok: boolean; erro?: string }>,
    },
    som: {
      comeca: () => ipcRenderer.invoke('broto:som:comeca') as Promise<boolean>,
      para: () => ipcRenderer.invoke('broto:som:para') as Promise<void>,
      aoEstado: (f: (e: unknown) => void) => {
        const h = (_: unknown, e: unknown) => f(e)
        ipcRenderer.on('broto:som:estado', h)
        return () => ipcRenderer.removeListener('broto:som:estado', h)
      },
      aoAudio: (f: (ms: number, pcm: Uint8Array) => void) => {
        const h = (_: unknown, ms: number, pcm: Uint8Array) => f(ms, pcm)
        ipcRenderer.on('broto:som:audio', h)
        return () => ipcRenderer.removeListener('broto:som:audio', h)
      },
    },
    entradaLocal: {
      bilhete: request('entrada-local-bilhete') as () => Promise<string | null>,
    },
    computador: {
      estado: request('estado'),
      ouve: (f: () => void) => {
        const h = () => f()
        ipcRenderer.on('broto:pc:mudou', h)
        return () => ipcRenderer.removeListener('broto:pc:mudou', h)
      },
      pedePermissao: request('permissao'),
      abreAjustesDoSistema: request('ajustes-sistema'),
      muda: request('muda'),
      alcance: request('alcance'),
      copiaAgora: request('copia'),
      restaura: request('restaura'),
      escolheOutraPasta: request('outra-pasta'),
      procuraAtualizacao: request('procura-atualizacao'),
      atualizaAgora: request('atualiza'),
      tentaAtualizacaoDeNovo: request('tenta-de-novo'),
      reinicia: request('reinicia'),
      ligaMaquina: request('liga-maquina'),
      esqueceMaquina: request('esquece-maquina'),
      paraTodas: request('para-todas'),
      trocaModo: request('troca-modo'),
      abre: request('abre'),
    },
  })

  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.dataset.app = process.platform === 'darwin' ? 'mac' : 'desktop'
  })
}

if (window.location.protocol === 'file:') exposeStart()
else exposeApp()
