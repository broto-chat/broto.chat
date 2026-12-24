import { describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { canSwap } from '../src/main/update/swapFolder'
import { installationNotes } from './installationNotes'
import { controlDeb, installerNames, scriptNsis } from './installers'

describe('instaladores', () => {
  test('names the release and the instructions use', () => {
    const n = installerNames('0.2.17')
    expect(n.windows).toBe('broto.chat-0.2.17-windows-x64-setup.exe')
    expect(n.mac('arm64')).toBe('broto.chat-0.2.17-mac-arm64.dmg')
    expect(n.linux).toBe('broto.chat-0.2.17-linux-amd64.deb')
  })

  test('Windows: per user, app in a subfolder and the uninstaller outside it', () => {
    const s = scriptNsis({
      versao: '0.2.17',
      pastaDoAppEmpacotado: '/b/pacote/broto.chat-win32-x64',
      icone: '/r/broto.ico',
      saida: '/b/setup.exe',
    })
    expect(s).toContain('RequestExecutionLevel user')
    expect(s).toContain('InstallDir "$LOCALAPPDATA\\Programs\\broto.chat"')
    expect(s).toContain('SetOutPath "$INSTDIR\\app"')
    expect(s).toContain('File /r "/b/pacote/broto.chat-win32-x64/*"')
    expect(s).toContain('WriteUninstaller "$INSTDIR\\Desinstalar broto.chat.exe"')
    expect(s).toContain('VIProductVersion "0.2.17.0"')
    // the person's data stays on uninstall
    expect(s).not.toContain('APPDATA\\broto.chat')
  })

  test('a path with quotes or $ does not break the script', () => {
    const s = scriptNsis({
      versao: '1.0.0',
      pastaDoAppEmpacotado: 'C:\\a"b$c',
      icone: 'i.ico',
      saida: 's.exe',
    })
    expect(s).toContain('File /r "C:\\a$\\"b$$c\\*"')
  })

  test('Linux: package with the version and the Electron dependencies', () => {
    const c = controlDeb('0.2.17', 300000)
    expect(c).toContain('Package: broto-chat')
    expect(c).toContain('Version: 0.2.17')
    expect(c).toContain('Installed-Size: 300000')
    expect(c).toMatch(/Depends: .*libnss3/)
  })

  test('notes: right files and the Mac step only without notarization', () => {
    const without = installationNotes('v0.2.17', false)
    expect(without).toContain('broto.chat-0.2.17-mac-arm64.dmg')
    expect(without).toContain('broto.chat-0.2.17-windows-x64-setup.exe')
    expect(without).toContain('sudo apt install ./broto.chat-0.2.17-linux-amd64.deb')
    expect(without).toContain('Open Anyway')
    expect(without).not.toContain('—')
    const using = installationNotes('v0.2.17', true)
    expect(using).not.toContain('Open Anyway')
  })
})

describe('the update only replaces a folder that belongs to the person', () => {
  test('a writable folder can; a folder that does not exist cannot', () => {
    const d = temporaryFolder('broto-troca-')
    expect(canSwap(d)).toBe(true)
    expect(canSwap(join(d, 'nao', 'existe'))).toBe(false)
    rmSync(d, { recursive: true, force: true })
  })
})
