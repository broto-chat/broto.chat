# Lançar uma versão

Uma versão sai de uma tag `v*` na `main`. O pipeline `.github/workflows/lancamento.yml` empacota
tudo e publica a release. Para conferir uma release depois de publicada, veja
[verificar-lancamento.md](verificar-lancamento.md).

## Passo a passo

1. **PR da versão**, a partir da `main` atualizada, mudando:
   - `version` no `package.json` da raiz e no `apps/desktop/package.json` (os dois iguais). A versão
     do servidor vem do `package.json` da raiz, que o `bun build --compile` embute no binário;
   - a linha do workspace `@broto/desktop` no `bun.lock`;
   - uma entrada nova em `apps/server/src/notasVersao.ts`, com até três frases curtas que a pessoa
     lê depois de atualizar (sem travessão).
   - se a pessoa precisa fazer algo depois de atualizar (atualizar o servidor, conectar um app de
     novo), um passo em `PASSOS` no mesmo arquivo, com um `tipo` (passos do mesmo tipo em versões
     seguidas aparecem uma vez, o da versão mais nova) e, se houver, o caminho no app em `ir`.
   - em `packages/tipos/src/versoes.ts`, `VERSAO_MINIMA_APP` sobe só quando o servidor passa a mandar
     algo que o app antigo não entende, e `VERSAO_MINIMA_SERVIDOR` só quando o app passa a depender
     de algo novo do servidor. Servidor antigo, sem o campo `versaoMinimaApp`, não bloqueia o app.
2. **Merge do PR.**
3. **Só depois do merge, a tag**, no commit em que a versão já mudou:

   ```sh
   git checkout main && git pull --ff-only
   grep '"version"' package.json        # tem que mostrar a versão nova
   git tag v0.2.18 && git push origin v0.2.18
   ```

A tag criada antes do merge aponta para um commit com a versão antiga, e o primeiro passo do
pipeline recusa ("a tag bate com a versão do app"). A tag não pode ser apagada: suba a versão
seguinte.

Mais de três tags enviadas de uma vez não disparam o pipeline; envie uma por vez.

Só admin cria tag `v*`, e uma tag de versão não pode ser apagada nem movida
([seguranca-do-repositorio.md](seguranca-do-repositorio.md)). Se o pipeline recusar a tag, ou o
lançamento sair errado, suba a versão seguinte (PR da versão de novo, com a próxima `v*`).

4. **Aprove o job do Mac** na página do run (Review deployments › `lancamento-mac`). Sem a
   aprovação, o Mac não sai e a release continua em rascunho até o Mac falhar ou ser aprovado.

## O que o pipeline faz

| Job | O que sai | Quando |
|---|---|---|
| `servidor-e-pc` | Servidor para VPS (x64 e arm64), app de Windows e Linux (`.zip`), instalador do Windows (`-setup.exe`), `.deb`, SBOM. Sobe o servidor do próprio pacote e confere `/api/health`. | Sempre |
| `imagem` | Imagem Docker `ghcr.io/broto-chat/broto-chat` (amd64 e arm64), com a versão e `latest`. O `HEALTHCHECK` roda `bun scripts/healthcheck.ts` (a imagem slim não tem curl): falha se `/api/health` não der 200 com o campo `publico` ou se a ponte MCP der 404. Sem credencial a ponte responde 401, o esperado; só 404 indica rota ausente. | Sempre; só publica em tag |
| `mac` | App de Mac (`.zip` e `.dmg`, Apple Silicon e Intel), com o ajudante do notch. Com os segredos da Apple, assinado e notarizado (ADR 0043); sem eles, ad-hoc. | Sempre; pode falhar sem travar o resto |
| `publica` | Cria a release em rascunho com os arquivos, o `SHA256SUMS`, o atestado de procedência de cada arquivo e as notas: primeiro "Instalar" (`scripts/notasDeInstalacao.ts`), depois as notas que o GitHub gera. | Em tag, depois de `servidor-e-pc` |
| `publica-mac` | Põe os arquivos do Mac na release, com atestado, e refaz o `SHA256SUMS`. | Em tag, se o `mac` deu certo |
| `finaliza` | Publica o rascunho. Depois disso a release é imutável. | Em tag, depois do `publica-mac` dar certo ou ficar de fora |

Os `.zip` são os que o app baixa para se atualizar sozinho; os instaladores (`.dmg`,
`-setup.exe`, `.deb`) são o que a pessoa baixa na primeira vez (ADR 0129).

Teste de fumaça sem publicar: aba Actions › lançamento › **Run workflow**.

## Quando algo falha

| Sintoma | Causa e o que fazer |
|---|---|
| `servidor-e-pc` para em "a tag bate com a versão do app" | A tag foi criada antes do merge da versão. A tag não pode ser apagada: suba a versão seguinte. |
| `mac` fica em "Waiting" | Espera a aprovação no ambiente `lancamento-mac` (passo 4). |
| A release ficou em rascunho | O `publica-mac` falhou no meio. Veja o log; para publicar sem o Mac, rode `gh release edit <tag> --draft=false` depois de conferir o `SHA256SUMS` do rascunho. |
| Um workflow nem começa ("not allowed to be used") | Uma action fora da lista do repositório. Veja "Pôr uma action nova" em [seguranca-do-repositorio.md](seguranca-do-repositorio.md). |
| `imagem` falha com `permission_denied: read_package` | O pacote `broto-chat` no GitHub não dá escrita a este repositório. Na página do pacote › Package settings › Manage Actions access, adicione `broto-chat/broto-chat` com o papel Write e rode de novo. |
| `imagem` falha ao baixar o BuildKit ("authentication required") | O Docker Hub recusou o download anônimo. Rode o job de novo. O builder já baixa as imagens pelo espelho `mirror.gcr.io`, o que evita a maioria dessas recusas. |
| `mac` fica na fila sem começar | Fila das máquinas de Mac do GitHub. Espere ou cancele e rode de novo. Se não sair, confira em Settings › Actions da organização se as máquinas do GitHub estão liberadas. |
| `mac` falha em "assinatura da Apple ligada?" | Há `MAC_TEAM_ID` sem os segredos da Apple: numa tag, o Mac não sai ad-hoc por engano. Ponha os segredos no ambiente `lancamento-mac` ou tire a variável. |

## Depois de publicar

- O app de computador e os servidores `vps` acham a versão nova sozinhos: avisam e instalam de
  madrugada, se nenhum agente estiver trabalhando.
- Se a versão nova do app de computador não abre direito, ele volta sozinho para a anterior e
  recusa a desfeita: a madrugada não a baixa de novo. Em Este computador, "tentar de novo" tira a
  recusa e instala. A página conta a volta ao servidor do workspace uma vez só.
- Instalações de antes da 0.2.15 ainda procuram o repositório antigo e precisam de uma
  atualização à mão, uma vez: no Mac e no Windows, baixando o instalador; numa VPS, com
  `curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sudo sh -s -- --atualizar`.
