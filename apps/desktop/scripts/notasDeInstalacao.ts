import { nomesDosInstaladores } from './instaladores'

export function notasDeInstalacao(tag: string, macAssinado: boolean): string {
  const v = tag.replace(/^v/, '')
  const n = nomesDosInstaladores(v)
  const mac = macAssinado
    ? `**Mac**: baixe \`${n.mac('arm64')}\` (Apple Silicon, M1 em diante) ou \`${n.mac('x64')}\` (Intel). Abra o arquivo, arraste o broto.chat para Aplicativos e abra.`
    : `**Mac**: baixe \`${n.mac('arm64')}\` (Apple Silicon, M1 em diante) ou \`${n.mac('x64')}\` (Intel).

1. Abra o arquivo baixado e arraste o broto.chat para Aplicativos.
2. Abra o app. O macOS avisa que não pôde verificar o app: clique em **Concluído** (não em Mover para o Lixo).
3. Logo depois, abra **Ajustes do Sistema › Privacidade e Segurança**, desça até Segurança e clique em **Abrir Mesmo Assim**. Confirme com o Touch ID ou a senha.

O botão só aparece logo depois de tentar abrir o app, por cerca de uma hora. Se ele não aparecer, ou se o macOS disser que o app está danificado, cole isto no Terminal e abra de novo:

\`\`\`sh
xattr -dr com.apple.quarantine /Applications/broto.chat.app
\`\`\``
  return `## Instalar

O app ainda está em beta: ${macAssinado ? 'o instalador do Windows ainda não tem assinatura da Microsoft' : 'o Mac ainda não é notarizado pela Apple e o instalador do Windows ainda não tem assinatura da Microsoft'}, então a primeira abertura pede uma confirmação. Depois disso, ele abre direto e se atualiza sozinho.

${mac}

**Windows**: baixe \`${n.windows}\` e abra. Se o navegador perguntar, escolha **Manter**. Quando aparecer "O Windows protegeu o computador", clique em **Mais informações** e depois em **Executar assim mesmo**. O instalador não pede administrador e cria o atalho no menu Iniciar e na área de trabalho.

**Linux** (Debian, Ubuntu e derivados): baixe \`${n.linux}\` e rode \`sudo apt install ./${n.linux}\`. Para os agentes usarem a tela: sessão X11 e \`sudo apt install xdotool imagemagick\`.

**Servidor (VPS)**: \`curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sudo sh\`, ou a imagem \`ghcr.io/broto-chat/broto-chat:${v}\`.

Os arquivos \`.zip\` são os que o app baixa sozinho para se atualizar. Para conferir um download: \`SHA256SUMS\` (como conferir: docs/verificar-lancamento.md).

`
}

if (import.meta.main) {
  const tag = process.argv[2]
  if (!tag) throw new Error('uso: notasDeInstalacao.ts <tag> [--assinado]')
  process.stdout.write(notasDeInstalacao(tag, process.argv.includes('--assinado')))
}
