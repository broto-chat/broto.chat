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
import { ARCHS_MAC, notarizationKey } from './notarizaMac'

const here = resolve(import.meta.dir, '..')
const build = join(here, 'build')
const resources = join(here, 'resources')
const pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')) as {
  version: string
  productName: string
  description: string
}

export const installerNames = (version: string) => ({
  windows: `broto.chat-${version}-windows-x64-setup.exe`,
  mac: (arch: string) => `broto.chat-${version}-mac-${arch}.dmg`,
  linux: `broto.chat-${version}-linux-amd64.deb`,
})

const nsisQuoted = (t: string) => `"${t.replace(/\$/g, '$$$$').replace(/"/g, '$\\"')}"`

export function scriptNsis(o: {
  versao: string
  pastaDoAppEmpacotado: string
  icone: string
  saida: string
}): string {
  const name = 'broto.chat'
  const key = 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\broto.chat'
  const versionWithFourNumbers = `${o.versao.split('-')[0]}.0`
  return `Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user
Name ${nsisQuoted(name)}
OutFile ${nsisQuoted(o.saida)}
InstallDir "$LOCALAPPDATA\\Programs\\broto.chat"
BrandingText ${nsisQuoted(`${name} ${o.versao}`)}
VIProductVersion ${nsisQuoted(versionWithFourNumbers)}
VIAddVersionKey "ProductName" ${nsisQuoted(name)}
VIAddVersionKey "ProductVersion" ${nsisQuoted(o.versao)}
VIAddVersionKey "FileVersion" ${nsisQuoted(o.versao)}
VIAddVersionKey "FileDescription" ${nsisQuoted(`${name} installer`)}
VIAddVersionKey "CompanyName" ${nsisQuoted(name)}
VIAddVersionKey "LegalCopyright" ${nsisQuoted('broto.chat · AGPL-3.0')}

!include "MUI2.nsh"
!define MUI_ICON ${nsisQuoted(o.icone)}
!define MUI_UNICON ${nsisQuoted(o.icone)}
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
  File /r ${nsisQuoted(`${o.pastaDoAppEmpacotado}${o.pastaDoAppEmpacotado.includes('/') ? '/' : '\\'}*`)}
  SetOutPath "$INSTDIR"
  File /oname=broto.ico ${nsisQuoted(o.icone)}
  WriteUninstaller "$INSTDIR\\Desinstalar broto.chat.exe"
  CreateShortcut "$SMPROGRAMS\\broto.chat.lnk" "$INSTDIR\\app\\broto.chat.exe" "" "$INSTDIR\\broto.ico" 0
  CreateShortcut "$DESKTOP\\broto.chat.lnk" "$INSTDIR\\app\\broto.chat.exe" "" "$INSTDIR\\broto.ico" 0
  WriteRegStr HKCU "${key}" "DisplayName" ${nsisQuoted(name)}
  WriteRegStr HKCU "${key}" "DisplayVersion" ${nsisQuoted(o.versao)}
  WriteRegStr HKCU "${key}" "Publisher" ${nsisQuoted(name)}
  WriteRegStr HKCU "${key}" "DisplayIcon" "$INSTDIR\\broto.ico"
  WriteRegStr HKCU "${key}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${key}" "UninstallString" '"$INSTDIR\\Desinstalar broto.chat.exe"'
  WriteRegStr HKCU "${key}" "URLInfoAbout" "https://github.com/broto-chat/broto.chat"
  WriteRegDWORD HKCU "${key}" "NoModify" 1
  WriteRegDWORD HKCU "${key}" "NoRepair" 1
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
  DeleteRegKey HKCU "${key}"
SectionEnd
`
}

export function controlDeb(version: string, sizeKb: number): string {
  return `Package: broto-chat
Version: ${version}
Section: utils
Priority: optional
Architecture: amd64
Maintainer: broto.chat <noreply@broto.chat>
Homepage: https://github.com/broto-chat/broto.chat
Installed-Size: ${sizeKb}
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
  const version = pkg.version
  const folder = join(build, 'pacote', 'broto.chat-win32-x64')
  if (!existsSync(join(folder, 'broto.chat.exe')))
    throw new Error('missing the Windows app: run PLATAFORMA=windows ARCH=x64 bun run scripts/empacota.ts')
  const output = join(build, installerNames(version).windows)
  const nsi = join(build, 'instalador-windows.nsi')
  writeFileSync(
    nsi,
    scriptNsis({
      versao: version,
      pastaDoAppEmpacotado: folder,
      icone: join(resources, 'broto.ico'),
      saida: output,
    }),
  )
  rmSync(output, { force: true })
  await $`makensis -V2 -INPUTCHARSET UTF8 ${nsi}`
  console.log(`pronto: ${output}`)
}

async function mac(identity: string) {
  const version = pkg.version
  const key = identity !== '-' ? notarizationKey() : null
  for (const arch of ARCHS_MAC) {
    const app = join(build, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app')
    if (!existsSync(app)) throw new Error(`missing the Mac app ${arch}: run empacota.ts`)
    const palco = join(build, `dmg-${arch}`)
    rmSync(palco, { recursive: true, force: true })
    mkdirSync(palco, { recursive: true })
    await $`ditto ${app} ${join(palco, 'broto.chat.app')}`
    symlinkSync('/Applications', join(palco, 'Applications'))
    const dmg = join(build, installerNames(version).mac(arch))
    rmSync(dmg, { force: true })
    await $`hdiutil create -volname broto.chat -srcfolder ${palco} -fs HFS+ -format UDZO -ov ${dmg}`
    rmSync(palco, { recursive: true, force: true })
    if (identity !== '-') await $`codesign --force --sign ${identity} --timestamp ${dmg}`
    if (key) {
      const r = await $`xcrun notarytool submit ${dmg} ${key} --wait --timeout 1h --output-format json`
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
  const version = pkg.version
  const folder = join(build, 'pacote', 'broto.chat-linux-x64')
  if (!existsSync(join(folder, 'broto.chat')))
    throw new Error('missing the Linux app: run PLATAFORMA=linux ARCH=x64 bun run scripts/empacota.ts')
  const root = join(build, 'deb')
  rmSync(root, { recursive: true, force: true })
  cpSync(folder, join(root, 'opt', 'broto.chat'), { recursive: true, verbatimSymlinks: true })
  mkdirSync(join(root, 'usr', 'bin'), { recursive: true })
  symlinkSync('/opt/broto.chat/broto.chat', join(root, 'usr', 'bin', 'broto.chat'))
  mkdirSync(join(root, 'usr', 'share', 'applications'), { recursive: true })
  writeFileSync(join(root, 'usr', 'share', 'applications', 'broto.chat.desktop'), DESKTOP)
  const icons = join(root, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps')
  mkdirSync(icons, { recursive: true })
  cpSync(join(resources, 'icon.png'), join(icons, 'broto.chat.png'))
  const size = Number((await $`du -sk ${root}`.text()).split(/\s+/)[0]) || 0
  mkdirSync(join(root, 'DEBIAN'), { recursive: true })
  writeFileSync(join(root, 'DEBIAN', 'control'), controlDeb(version, size))
  const postinst = join(root, 'DEBIAN', 'postinst')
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
  const deb = join(build, installerNames(version).linux)
  rmSync(deb, { force: true })
  await $`dpkg-deb --root-owner-group --build ${root} ${deb}`
  rmSync(root, { recursive: true, force: true })
  console.log(`pronto: ${deb}`)
}

if (import.meta.main) {
  const which = process.argv[2]
  if (which === 'windows') await windows()
  else if (which === 'mac') {
    const i = process.argv.indexOf('--identidade')
    await mac((i > 0 && process.argv[i + 1]) || '-')
  } else if (which === 'linux') await linux()
  else throw new Error('usage: bun run scripts/instaladores.ts windows|mac|linux')
}
