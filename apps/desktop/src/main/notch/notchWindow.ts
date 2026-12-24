import { join } from 'node:path'
import { BrowserWindow, ipcMain, screen, systemPreferences } from 'electron'
import type { NotchProcess } from './notch'
import { FLOATING_MEASURES, NotchHelper, readPageRequest } from './notchHelper'

export function windowProcess(webFolder: string, preload: string): NotchProcess {
  let reader: (piece: string) => void = () => {}
  let onExit: () => void = () => {}
  let left = false
  const pending: string[] = []
  const output = (line: string) => {
    if (left) return
    pending.push(line)
    queueMicrotask(() => {
      while (pending.length) reader(pending.shift() as string)
    })
  }

  const { w, h } = FLOATING_MEASURES.janela
  const islands = new Map<string, Island>()
  interface Island {
    janela: BrowserWindow
    carregada: boolean
    teclado: boolean
    ultima: string | null
  }

  const drawIn = (who: string) => {
    const i = islands.get(who)
    if (!i || i.janela.isDestroyed()) return
    i.ultima = `window.brotoNotch && window.brotoNotch.aplica(${JSON.stringify(helper.scene(who))}, ${JSON.stringify(helper.geo(who))})`
    if (i.carregada) void i.janela.webContents.executeJavaScript(i.ultima, true).catch(() => {})
    const keyboard = helper.keyboard(who)
    if (keyboard !== i.teclado) {
      i.teclado = keyboard
      i.janela.setFocusable(keyboard)
      if (keyboard) i.janela.focus()
      else i.janela.blur()
    }
  }

  const helper = new NotchHelper({
    saida: output,
    muda: () => {
      for (const who of islands.keys()) drawIn(who)
    },
    telas: () => redo(),
  })

  const createIsland = (who: string) => {
    const janela = new BrowserWindow({
      width: w,
      height: h,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      focusable: false,
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      webPreferences: {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        partition: 'notch',
      },
    })
    janela.setAlwaysOnTop(true, 'screen-saver')
    janela.setIgnoreMouseEvents(true, { forward: true })
    janela.webContents.on('will-navigate', (e) => e.preventDefault())
    janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    const island: Island = { janela, carregada: false, teclado: false, ultima: null }
    islands.set(who, island)
    janela.webContents.once('did-finish-load', () => {
      island.carregada = true
      drawIn(who)
      janela.showInactive()
    })
    janela.on('closed', () => {
      if (islands.get(who) === island) islands.delete(who)
    })
    void janela.loadFile(join(webFolder, 'notch.html'))
  }

  const receive = (e: Electron.IpcMainEvent, m: unknown) => {
    const who = [...islands].find(
      ([, i]) => !i.janela.isDestroyed() && i.janela.webContents === e.sender,
    )?.[0]
    if (who === undefined) return
    const p = readPageRequest(m)
    if (!p) return
    const janela = (islands.get(who) as Island).janela
    if (p.tipo === 'mouse') janela.setIgnoreMouseEvents(!p.dentro, { forward: true })
    helper.age(p, who)
  }
  ipcMain.on('broto:notch:acao', receive)

  const redo = () => {
    if (left) return
    const chosen = helper.telas
    const screens = screen.getAllDisplays().filter((d) => chosen === null || chosen.includes(d.id))
    const want = new Set(screens.map((d) => String(d.id)))
    for (const [who, i] of islands)
      if (!want.has(who)) {
        islands.delete(who)
        if (!i.janela.isDestroyed()) i.janela.close()
      }
    for (const d of screens) {
      const who = String(d.id)
      if (!islands.has(who)) createIsland(who)
      const { janela } = islands.get(who) as Island
      const area = d.workArea
      janela.setBounds({ x: Math.round(area.x + (area.width - w) / 2), y: area.y, width: w, height: h })
    }
  }
  redo()
  screen.on('display-metrics-changed', redo)
  screen.on('display-added', redo)
  screen.on('display-removed', redo)

  const reduce = () =>
    helper.changeReduce(systemPreferences.getAnimationSettings().prefersReducedMotion === true)

  const closeEverything = () => {
    for (const i of islands.values()) if (!i.janela.isDestroyed()) i.janela.close()
    islands.clear()
  }
  const exit = () => {
    if (left) return
    left = true
    ipcMain.removeListener('broto:notch:acao', receive)
    screen.removeListener('display-metrics-changed', redo)
    screen.removeListener('display-added', redo)
    screen.removeListener('display-removed', redo)
    closeEverything()
    onExit()
  }

  queueMicrotask(() => {
    reduce()
    helper.start()
  })

  return {
    write: (text) => {
      for (const line of text.split('\n')) {
        helper.receive(line)
        if (helper.encerrado) exit()
      }
    },
    onRead: (fn) => {
      reader = fn
    },
    onExit: (fn) => {
      onExit = fn
      if (left) fn()
    },
    encerra: exit,
  }
}
