import { nomesDosInstaladores } from './instaladores'

export function notasDeInstalacao(tag: string, macAssinado: boolean): string {
  const v = tag.replace(/^v/, '')
  const n = nomesDosInstaladores(v)
  const mac = macAssinado
    ? `**Mac**: download \`${n.mac('arm64')}\` (Apple Silicon, M1 and later) or \`${n.mac('x64')}\` (Intel). Open the file, drag broto.chat to Applications and open it.`
    : `**Mac**: download \`${n.mac('arm64')}\` (Apple Silicon, M1 and later) or \`${n.mac('x64')}\` (Intel).

1. Open the downloaded file and drag broto.chat to Applications.
2. Open the app. macOS warns that it could not verify the app: click **Done** (not Move to Trash).
3. Right after, open **System Settings › Privacy & Security**, scroll down to Security and click **Open Anyway**. Confirm with Touch ID or your password.

The button only shows up right after you try to open the app, for about an hour. If it does not show up, or if macOS says the app is damaged, paste this in Terminal and open it again:

\`\`\`sh
xattr -dr com.apple.quarantine /Applications/broto.chat.app
\`\`\``
  return `## Install

The app is still in beta: ${macAssinado ? 'the Windows installer is not signed by Microsoft yet' : 'the Mac app is not notarized by Apple yet and the Windows installer is not signed by Microsoft yet'}, so the first launch asks for a confirmation. After that it opens right away and updates itself.

${mac}

**Windows**: download \`${n.windows}\` and open it. If the browser asks, choose **Keep**. When "Windows protected your PC" shows up, click **More info** and then **Run anyway**. The installer does not ask for an administrator and creates the shortcut in the Start menu and on the desktop.

**Linux** (Debian, Ubuntu and derivatives): download \`${n.linux}\` and run \`sudo apt install ./${n.linux}\`. For the agents to use the screen: X11 session and \`sudo apt install xdotool imagemagick\`.

**Server (VPS)**: \`curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sudo sh\`, or the image \`ghcr.io/broto-chat/broto-chat:${v}\`.

The \`.zip\` files are the ones the app downloads by itself to update. To check a download: \`SHA256SUMS\` (how to check: docs/verificar-lancamento.md).

`
}

if (import.meta.main) {
  const tag = process.argv[2]
  if (!tag) throw new Error('usage: notasDeInstalacao.ts <tag> [--assinado]')
  process.stdout.write(notasDeInstalacao(tag, process.argv.includes('--assinado')))
}
