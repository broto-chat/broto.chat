import { contextBridge, ipcRenderer } from 'electron'

const pede =
  (canal: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`broto:pc:${canal}`, ...args)

function expoeInicio() {
  contextBridge.exposeInMainWorld('brotoInicio', {
    plataforma: process.platform,
    info: () => ipcRenderer.invoke('broto:inicio:info'),
    comando: (jeito: string, dominio: string) => ipcRenderer.invoke('broto:inicio:comando', jeito, dominio),
    usaAqui: () => ipcRenderer.invoke('broto:inicio:local'),
    entra: (endereco: string) => ipcRenderer.invoke('broto:inicio:entra', endereco),
    nuvem: () => ipcRenderer.invoke('broto:inicio:nuvem'),
    nuvemAberta: () => ipcRenderer.invoke('broto:inicio:nuvem-aberta'),
    procura: () => ipcRenderer.invoke('broto:inicio:procura'),
    copia: (t: string) => ipcRenderer.invoke('broto:inicio:copia', t),
    abreLink: (url: string) => ipcRenderer.invoke('broto:inicio:link', url),
    progresso: (f: (passo: string) => void) => {
      ipcRenderer.on('broto:inicio:progresso', (_e, p: string) => f(p))
    },
  })
}

function expoeApp() {
  contextBridge.exposeInMainWorld('brotoApp', {
    plataforma: process.platform,
    marca: (n: number) => ipcRenderer.send('broto:marca', n),
    reuniao: {
      estado: (e: unknown) => ipcRenderer.send('broto:reuniao:estado', e),
    },
    servidor: {
      lista: pede('servidores') as () => Promise<{ atual: string | null; lista: string[] }>,
      troca: pede('troca-servidor') as (alvo: string) => Promise<{ ok: boolean; erro?: string }>,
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
      bilhete: pede('entrada-local-bilhete') as () => Promise<string | null>,
    },
    computador: {
      estado: pede('estado'),
      ouve: (f: () => void) => {
        const h = () => f()
        ipcRenderer.on('broto:pc:mudou', h)
        return () => ipcRenderer.removeListener('broto:pc:mudou', h)
      },
      pedePermissao: pede('permissao'),
      abreAjustesDoSistema: pede('ajustes-sistema'),
      muda: pede('muda'),
      alcance: pede('alcance'),
      copiaAgora: pede('copia'),
      restaura: pede('restaura'),
      escolheOutraPasta: pede('outra-pasta'),
      procuraAtualizacao: pede('procura-atualizacao'),
      atualizaAgora: pede('atualiza'),
      tentaAtualizacaoDeNovo: pede('tenta-de-novo'),
      reinicia: pede('reinicia'),
      ligaMaquina: pede('liga-maquina'),
      esqueceMaquina: pede('esquece-maquina'),
      paraTodas: pede('para-todas'),
      trocaModo: pede('troca-modo'),
      abre: pede('abre'),
    },
  })

  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.dataset.app = process.platform === 'darwin' ? 'mac' : 'desktop'
  })
}

if (window.location.protocol === 'file:') expoeInicio()
else expoeApp()
