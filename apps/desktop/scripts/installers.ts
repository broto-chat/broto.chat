import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { $ } from 'bun'
import { ARCHS_MAC, chaveDaNotarizacao } from './notarizaMac'

const aqui = resolve(import.meta.dir, '..')
const build = join(aqui, 'build')
const recursos = join(aqui, 'resources')
const pkg = JSON.parse(readFileSync(join(aqui, 'package.json'), 'utf8')) as {
  version: string
  productName: string
  description: string
}

export const nomesDosInstaladores = (versao: string) => ({
  windows: `broto.chat-${versao}-windows-x64-setup.exe`,
  mac: (arch: string) => `broto.chat-${versao}-mac-${arch}.dmg`,
  linux: `broto.chat-${versao}-linux-amd64.deb`,
})

const entreAspasNsis = (t: string) => `"${t.replace(/\$/g, '$$$$').replace(/"/g, '$\\"')}"`

export function scriptNsis(o: {
  versao: string
  pastaDoAppEmpacotado: string
  icone: string
  saida: string
}): string {
  const nome = 'broto.chat'
  const chave = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\broto.chat'
  const versaoComQuatroNumeros = `${o.versao.split('-')[0]}.0`
  return `Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user
Name ${entreAspasNsis(nome)}
OutFile ${entreAspasNsis(o.saida)}
InstallDir "$LOCALAPPDATA\\Programs\\broto.chat"
BrandingText ${entreAspasNsis(`${nome} ${o.versao}`)}
VIProductVersion ${entreAspasNsis(versaoComQuatroNumeros)}
VIAddVersionKey "ProductName" ${entreAspasNsis(nome)}
VIAddVersionKey "ProductVersion" ${entreAspasNsis(o.versao)}
VIAddVersionKey "FileVersion" ${entreAspasNsis(o.versao)}
VIAddVersionKey "FileDescription" ${entreAspasNsis(`${nome} installer`)}
VIAddVersionKey "CompanyName" ${entreAspasNsis(nome)}
VIAddVersionKey "LegalCopyright" ${entreAspasNsis('broto.chat · AGPL-3.0')}

!include "MUI2.nsh"
!define MUI_ICON ${entreAspasNsis(o.icone)}
!define MUI_UNICON ${entreAspasNsis(o.icone)}
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\\app\\broto.chat.exe"
!define MUI_FINISHPAGE_RUN_TEXT "$(RunNow)"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "PortugueseBR"
LangString RunNow \${LANG_ENGLISH} "Open broto.chat now"
LangString RunNow \${LANG_PORTUGUESEBR} "Abrir o broto.chat agora"

; close the running app (and its server) before replacing the files
!macro FechaApp
  nsExec::Exec 'taskkill /IM "broto.chat.exe" /T'
  Sleep 2000
  nsExec::Exec 'taskkill /IM "broto.chat.exe" /T /F'
  nsExec::Exec 'taskkill /IM "broto-servidor.exe" /F'
  Sleep 500
!macroend

Section "broto.chat" principal
  SectionIn RO
  !insertmacro FechaApp
  ; the app folder is replaced whole: no leftover files from an old version
  RMDir /r "$INSTDIR\\app"
  RMDir /r "$INSTDIR\\app.anterior"
  RMDir /r "$INSTDIR\\app.quebrada"
  SetOutPath "$INSTDIR\\app"
  File /r ${entreAspasNsis(`${o.pastaDoAppEmpacotado}${o.pastaDoAppEmpacotado.includes('/') ? '/' : '\\'}*`)}
  SetOutPath "$INSTDIR"
  File /oname=broto.ico ${entreAspasNsis(o.icone)}
  WriteUninstaller "$INSTDIR\\Desinstalar broto.chat.exe"
  CreateShortcut "$SMPROGRAMS\\broto.chat.lnk" "$INSTDIR\\app\\broto.chat.exe" "" "$INSTDIR\\broto.ico" 0
  CreateShortcut "$DESKTOP\\broto.chat.lnk" "$INSTDIR\\app\\broto.chat.exe" "" "$INSTDIR\\broto.ico" 0
  WriteRegStr HKCU "${chave}" "DisplayName" ${entreAspasNsis(nome)}
  WriteRegStr HKCU "${chave}" "DisplayVersion" ${entreAspasNsis(o.versao)}
  WriteRegStr HKCU "${chave}" "Publisher" ${entreAspasNsis(nome)}
  WriteRegStr HKCU "${chave}" "DisplayIcon" "$INSTDIR\\broto.ico"
  WriteRegStr HKCU "${chave}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${chave}" "UninstallString" '"$INSTDIR\\Desinstalar broto.chat.exe"'
  WriteRegStr HKCU "${chave}" "URLInfoAbout" "https://github.com/broto-chat/broto.chat"
  WriteRegDWORD HKCU "${chave}" "NoModify" 1
  WriteRegDWORD HKCU "${chave}" "NoRepair" 1
SectionEnd

; uninstalling removes the program and the shortcuts; the data (%APPDATA%\\broto.chat) stays
Section "Uninstall"
  !insertmacro FechaApp
  Delete "$SMPROGRAMS\\broto.chat.lnk"
  Delete "$DESKTOP\\broto.chat.lnk"
  RMDir /r "$INSTDIR\\app"
  RMDir /r "$INSTDIR\\app.anterior"
  RMDir /r "$INSTDIR\\app.quebrada"
  Delete "$INSTDIR\\broto.ico"
  Delete "$INSTDIR\\Desinstalar broto.chat.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${chave}"
SectionEnd
`
}

export function controlDeb(versao: string, tamanhoKb: number): string {
  return `Package: broto-chat
Version: ${versao}
Section: utils
Priority: optional
Architecture: amd64
Maintainer: broto.chat <noreply@broto.chat>
Homepage: https://github.com/broto-chat/broto.chat
Installed-Size: ${tamanhoKb}
Depends: libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libxtst6, libgbm1, libasound2 | libasound2t64, xdg-utils
Recommends: libsecret-1-0, xdotool, imagemagick
Description: ${pkg.description}
 AI agent manager that runs on your computer, with Broto
 showing what each agent is doing.
`
}

const DESKTOP = `[Desktop Entry]
Name=broto.chat
Comment=Your AI agents, on your computer
Comment[pt_BR]=Seus agentes de IA, no seu computador
Exec=/opt/broto.chat/broto.chat %U
Icon=broto.chat
Terminal=false
Type=Application
Categories=Office;Development;
StartupWMClass=broto.chat
`

async function windows() {
  const versao = pkg.version
  const pasta = join(build, 'pacote', 'broto.chat-win32-x64')
  if (!existsSync(join(pasta, 'broto.chat.exe')))
    throw new Error('missing the Windows app: run PLATAFORMA=windows ARCH=x64 bun run scripts/empacota.ts')
  const saida = join(build, nomesDosInstaladores(versao).windows)
  const nsi = join(build, 'instalador-windows.nsi')
  writeFileSync(
    nsi,
    scriptNsis({ versao, pastaDoAppEmpacotado: pasta, icone: join(recursos, 'broto.ico'), saida }),
  )
  rmSync(saida, { force: true })
  await $`makensis -V2 -INPUTCHARSET UTF8 ${nsi}`
  console.log(`pronto: ${saida}`)
}

async function mac(identidade: string) {
  const versao = pkg.version
  const chave = identidade !== '-' ? chaveDaNotarizacao() : null
  for (const arch of ARCHS_MAC) {
    const app = join(build, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app')
    if (!existsSync(app)) throw new Error(`missing the Mac app ${arch}: run empacota.ts`)
    const palco = join(build, `dmg-${arch}`)
    rmSync(palco, { recursive: true, force: true })
    mkdirSync(palco, { recursive: true })
    await $`ditto ${app} ${join(palco, 'broto.chat.app')}`
    symlinkSync('/Applications', join(palco, 'Applications'))
    const dmg = join(build, nomesDosInstaladores(versao).mac(arch))
    rmSync(dmg, { force: true })
    await $`hdiutil create -volname broto.chat -srcfolder ${palco} -fs HFS+ -format UDZO -ov ${dmg}`
    rmSync(palco, { recursive: true, force: true })
    if (identidade !== '-') await $`codesign --force --sign ${identidade} --timestamp ${dmg}`
    if (chave) {
      const r = await $`xcrun notarytool submit ${dmg} ${chave} --wait --timeout 1h --output-format json`
        .nothrow()
        .quiet()
      if (!r.stdout.toString().includes('"Accepted"'))
        throw new Error(`Apple did not notarize the dmg ${arch}`)
      await $`xcrun stapler staple ${dmg}`
      await $`xcrun stapler validate ${dmg}`
    }
    console.log(`pronto: ${dmg}`)
  }
}

async function linux() {
  const versao = pkg.version
  const pasta = join(build, 'pacote', 'broto.chat-linux-x64')
  if (!existsSync(join(pasta, 'broto.chat')))
    throw new Error('missing the Linux app: run PLATAFORMA=linux ARCH=x64 bun run scripts/empacota.ts')
  const raiz = join(build, 'deb')
  rmSync(raiz, { recursive: true, force: true })
  cpSync(pasta, join(raiz, 'opt', 'broto.chat'), { recursive: true, verbatimSymlinks: true })
  mkdirSync(join(raiz, 'usr', 'bin'), { recursive: true })
  symlinkSync('/opt/broto.chat/broto.chat', join(raiz, 'usr', 'bin', 'broto.chat'))
  mkdirSync(join(raiz, 'usr', 'share', 'applications'), { recursive: true })
  writeFileSync(join(raiz, 'usr', 'share', 'applications', 'broto.chat.desktop'), DESKTOP)
  const icones = join(raiz, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps')
  mkdirSync(icones, { recursive: true })
  cpSync(join(recursos, 'icon.png'), join(icones, 'broto.chat.png'))
  const tamanho = Number((await $`du -sk ${raiz}`.text()).split(/\s+/)[0]) || 0
  mkdirSync(join(raiz, 'DEBIAN'), { recursive: true })
  writeFileSync(join(raiz, 'DEBIAN', 'control'), controlDeb(versao, tamanho))
  const postinst = join(raiz, 'DEBIAN', 'postinst')
  writeFileSync(
    postinst,
    `#!/bin/sh
set -e
if [ -f /opt/broto.chat/chrome-sandbox ]; then
  chown root:root /opt/broto.chat/chrome-sandbox
  chmod 4755 /opt/broto.chat/chrome-sandbox
fi
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q /usr/share/icons/hicolor || true
exit 0
`,
  )
  chmodSync(postinst, 0o755)
  const deb = join(build, nomesDosInstaladores(versao).linux)
  rmSync(deb, { force: true })
  await $`dpkg-deb --root-owner-group --build ${raiz} ${deb}`
  rmSync(raiz, { recursive: true, force: true })
  console.log(`pronto: ${deb}`)
}

if (import.meta.main) {
  const qual = process.argv[2]
  if (qual === 'windows') await windows()
  else if (qual === 'mac') {
    const i = process.argv.indexOf('--identidade')
    await mac((i > 0 && process.argv[i + 1]) || '-')
  } else if (qual === 'linux') await linux()
  else throw new Error('usage: bun run scripts/instaladores.ts windows|mac|linux')
}
