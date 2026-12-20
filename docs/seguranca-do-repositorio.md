# Segurança do repositório

O que protege o código, os lançamentos e as dependências do broto.chat no GitHub, onde cada coisa
fica configurada e como mexer nela. O porquê está no [ADR 0146](adr/0146-seguranca-do-repositorio.md).
Para relatar uma falha, veja o [SECURITY.md](../SECURITY.md).

Quase tudo aqui é configuração do GitHub, fora do código: mudar exige ser admin do repositório e
fica registrado no log de auditoria da organização. Quem mexer atualiza esta página no mesmo dia.

## Em uma linha

Nada chega à `main` sem PR e CI verde, nenhuma versão publicada pode ser trocada, o pipeline de
lançamento só roda código que conhecemos e preso por SHA, e cada arquivo publicado tem um atestado
de onde e como foi feito.

## A branch `main`

Ruleset **main protegida** (Settings › Rules › Rulesets):

| Regra | O que faz |
|---|---|
| Sem apagar | Ninguém apaga a `main`. |
| Sem force push | O histórico da `main` só cresce. |
| PR obrigatório | Toda mudança entra por PR, com as conversas resolvidas. Merge commit ou squash. |
| Checagens obrigatórias | O PR só entra com as checagens abaixo verdes, vindas do GitHub Actions. |
| CodeQL | Alerta de segurança alto ou crítico do CodeQL barra o PR. |

Checagens obrigatórias: `lint`, `typecheck`, `test`, `auditoria de dependências`,
`migrações ida e volta`, `fronteiras entre pacotes`, `contrato do projeto`,
`licenças das dependências`, `varredura de segredos`, `revisão de dependências` e
`workflows seguros`. Elas ficam presas ao GitHub Actions: um status com o mesmo nome vindo de
outro lugar não conta.

"Prints das telas" e "notch" não são obrigatórias porque só rodam quando certos arquivos mudam.
Como obrigatórias, travariam os PRs em que não rodam.

O PR pede 0 aprovações: hoje só há uma pessoa mantendo, e o GitHub não deixa o autor aprovar o
próprio PR. Quando entrar a segunda pessoa com escrita, sobe para 1 aprovação, com revisão de quem
está no `.github/CODEOWNERS`.

**Exceção:** o papel de admin pode fazer o merge de um PR com checagem vermelha (por exemplo, um
aviso de vulnerabilidade sem correção publicada). Mesmo o admin não faz push direto na `main`.
Toda exceção leva o motivo na descrição do PR.

## Tags de versão

Uma tag `v*` dispara o lançamento, então ela é protegida em dois rulesets:

- **tags de versão imutáveis**: tag `v*` não pode ser apagada, movida nem reescrita, por ninguém.
  Uma versão publicada nunca passa a apontar para outro código.
- **só admin cria tag de versão**: quem tem só escrita no repositório não dispara um lançamento.

Errou a tag antes de o lançamento publicar? Crie a próxima versão; a tag errada fica.

## Lançamento

O `.github/workflows/lancamento.yml` é o pipeline mais sensível: publica o que as pessoas instalam.

- **Permissão mínima por job.** O padrão do workflow é só leitura. Só `publica`, `publica-mac` e
  `finaliza` escrevem na release, e só `imagem` escreve no registro de pacotes.
- **Sem cache no build de lançamento.** Um cache envenenado por outro workflow não entra no que é
  publicado: as dependências vêm do `bun.lock`, baixadas na hora.
- **Atestado de procedência** (SLSA, assinado pelo GitHub com Sigstore) para cada arquivo da
  release e para a imagem Docker. Ele prova que o arquivo saiu deste repositório, deste workflow e
  de qual commit. Como conferir: [verificar-lancamento.md](verificar-lancamento.md).
- **Release imutável.** A release nasce como rascunho, recebe os arquivos do Mac e só é publicada
  no fim, pelo job `finaliza`. Depois de publicada, o GitHub não deixa trocar nem acrescentar
  arquivo (Settings › General › Releases › immutable releases).
- **Ambiente `lancamento-mac`** (Settings › Environments): guarda os segredos da Apple, só aceita
  tags `v*` e pede a aprovação de enrick-dev em cada lançamento, sem exceção para admin. O teste de
  fumaça (Run workflow) não entra nele.

## GitHub Actions

Settings › Actions › General:

- **Só actions conhecidas.** As do GitHub (`actions/*`, `github/*`) e uma lista fechada:
  `oven-sh/setup-bun`, `pnpm/action-setup`, as `docker/*` do build da imagem e
  `ossf/scorecard-action`. Qualquer outra é recusada antes de rodar.
- **Action presa por SHA**, com a versão no comentário (`@<sha> # v7.0.1`). O GitHub recusa uma
  action presa por tag. O Dependabot sobe o SHA e o comentário juntos.
- **Token só de leitura** por padrão, e o Actions não aprova PR.
- **PR de quem é de fora** (fork) só roda o CI depois que alguém de dentro aprova, em todo PR, não
  só no primeiro. Antes de aprovar, leia o diff de `.github/`, `scripts/` e `package.json`.
- **Checkout sem credencial guardada** (`persist-credentials: false`): o token não fica no
  `.git/config` para um passo seguinte ou um artefato levar.
- O job **workflows seguros** roda o [zizmor](https://docs.zizmor.sh) em todo PR e acusa action sem
  SHA, permissão larga, credencial persistida, injeção de expressão num `run` e cache em
  lançamento.

### Pôr uma action nova

1. Prefira uma do GitHub ou um passo com `run`.
2. Se for de terceiros: leia o código, inclua o padrão `dono/nome@*` em Settings › Actions ›
   General › Allow specified actions, e atualize a lista acima.
3. Prenda pelo SHA do commit da versão, com a versão no comentário.
4. Dê ao job só a permissão que ela usa.

## Segredos

- **Varredura de segredos com bloqueio no push** (Settings › Code security): um push com token ou
  chave conhecida é recusado antes de chegar ao GitHub. O que já está no histórico vira alerta em
  Security › Secret scanning.
- O job **varredura de segredos** do CI cobre os padrões nossos (chave de IA, chave privada).
  Ele roda `bun scripts/varrer-segredos.ts` (sem rede) sobre os arquivos versionados, menos
  imagens, fontes, zips e lockfiles, e sai com 1 se achar algo. Imprime só o arquivo, a linha e a
  regra, nunca o trecho achado. Chave de IA falsa só é aceita em `*.test.ts`; os outros padrões
  valem também nos testes. Os padrões ficam montados em pedaços para o script não acusar a si
  mesmo.
- Segredo de lançamento fica no ambiente `lancamento-mac` ou no repositório, nunca no código, e
  nenhuma action de terceiros recebe um segredo.

Vazou um segredo? Revogue primeiro (na Apple, no provedor), depois troque no GitHub, depois limpe.
Apagar o commit não basta: o repositório é público e já foi clonado.

## Dependências

| Camada | Quando | O que barra |
|---|---|---|
| `revisão de dependências` | Em todo PR | Dependência nova ou atualizada com vulnerabilidade moderada ou pior. |
| `auditoria de dependências` | Em todo PR, na `main` e toda segunda | Vulnerabilidade alta ou crítica em qualquer dependência do `bun.lock`. |
| `licenças das dependências` | Em todo PR | Licença incompatível com a AGPL-3.0. |
| Dependabot | Alerta na hora, PR de versão toda segunda | Abre PR de correção para vulnerabilidade conhecida. |

O job `licenças das dependências` roda `bun install && bun scripts/licencas.ts`, sem rede: lê o
`package.json` de cada pacote em `node_modules/.bun` e sai com 1 se alguma licença não está na
lista do script (permissivas e copyleft que a AGPL-3.0 aceita no mesmo programa). Licença não
declarada é recusada. Numa expressão SPDX, `A OR B` passa se uma passa e `A AND B` só se todas
passam. Um pacote só entra em `LIBERADOS` (liberado à mão) com o motivo e a justificativa na issue
que trouxe a dependência.

As regras dos PRs do Dependabot estão no [AGENTS.md](../AGENTS.md).

## Análise de código

- **CodeQL** em todo PR, na `main` e toda segunda. Alerta alto ou crítico barra o PR.
- **OpenSSF Scorecard** na `main` e toda segunda: nota do repositório em proteção de branch,
  actions presas, permissões e dependências. O resultado fica em Security › Code scanning e em
  [scorecard.dev](https://scorecard.dev/viewer/?uri=github.com/broto-chat/broto-chat).

## Relato de falhas

O relato privado está ligado (Security › Report a vulnerability). Os prazos de resposta estão no
[SECURITY.md](../SECURITY.md). Corrija num fork privado do advisory e publique o advisory junto
com a versão.

## Contas

- **2FA obrigatório na organização** (Organization › Settings › Authentication security). Quem
  entra sem 2FA é removido até ligar.
- Permissão padrão de membro: só leitura. Escrita é dada por repositório.

## Conferir que está tudo ligado

```sh
R=repos/broto-chat/broto-chat
gh api $R/rules/branches/main --jq '.[].type'           # deletion, non_fast_forward, pull_request, required_status_checks, code_scanning
gh api $R/rulesets --jq '.[].name'                      # os três rulesets
gh api $R/actions/permissions                           # allowed_actions: selected, sha_pinning_required: true
gh api $R/actions/permissions/fork-pr-contributor-approval   # all_external_contributors
gh api $R/environments/lancamento-mac --jq '[.protection_rules[].type]'
gh api $R --jq .security_and_analysis                   # secret_scanning e push_protection: enabled
gh api $R/immutable-releases                            # enabled: true
gh api orgs/broto-chat --jq .two_factor_requirement_enabled
```
