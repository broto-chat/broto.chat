# Como conferir um lançamento

Cada release do GitHub (tag `v*`) traz os instaladores (`.dmg`, `-setup.exe`, `.deb`), os `.zip`
que o app baixa para se atualizar, o servidor para VPS e, além deles:

- `SHA256SUMS`: o SHA-256 de cada arquivo da release. O app de computador e o `instalar.sh` recusam o que não bate.
- `broto-chat.cdx.json`: o SBOM, a lista de todas as dependências de terceiros com versão e hash (formato CycloneDX 1.5), gerado do `bun.lock` da tag.

## Conferir os arquivos baixados

Na pasta com os arquivos e o `SHA256SUMS` da mesma release:

```sh
# Linux
sha256sum --check --ignore-missing SHA256SUMS
# Mac
shasum -a 256 --check --ignore-missing SHA256SUMS
```

Cada arquivo tem que sair `OK`. Qualquer `FAILED` quer dizer: não instale.

## Conferir de onde veio (atestado de procedência)

Cada arquivo da release e a imagem Docker têm um atestado do GitHub, assinado com Sigstore, que
diz de qual repositório, workflow e commit ele saiu. Com o [GitHub CLI](https://cli.github.com):

```sh
gh attestation verify broto.chat-0.2.20-windows-x64-setup.exe --repo broto-chat/broto-chat
gh attestation verify oci://ghcr.io/broto-chat/broto-chat:0.2.20 --repo broto-chat/broto-chat
```

Tem que sair `Verification succeeded!`. Um arquivo sem atestado, ou com atestado de outro
repositório, não saiu do nosso lançamento: não instale. Os lançamentos feitos antes do ADR 0146
não têm atestado.

O atestado também vem dentro da release (ADR 0168): `broto-chat.intoto.jsonl` cobre os arquivos de
Windows, Linux e servidor, e `broto-chat-mac.intoto.jsonl` os do Mac. Com ele a conferência não
precisa da API do GitHub:

```sh
gh attestation verify broto.chat-0.2.20-windows-x64-setup.exe --repo broto-chat/broto-chat --bundle broto-chat.intoto.jsonl
```

## Conferir a assinatura do SHA256SUMS

Quando o lançamento traz `SHA256SUMS.minisig` (ADR 0072), a soma foi assinada com a chave do projeto.
Com o [minisign](https://jedisct1.github.io/minisign/) e a chave pública do projeto:

```sh
minisign -Vm SHA256SUMS -P <chave pública>
```

Sem `SHA256SUMS.minisig`, o lançamento ainda não é assinado (a chave está por gerar): vale só a soma.

## Conferir a assinatura do app de Mac

Quando o lançamento sai com Developer ID (ADR 0043), o app vem assinado pelo time do broto.chat e
notarizado pela Apple, com o ajudante do notch dentro:

```sh
codesign --verify --deep --strict broto.chat.app
codesign -dv broto.chat.app 2>&1 | grep TeamIdentifier
spctl --assess --type execute --verbose broto.chat.app   # "accepted, source=Notarized Developer ID"
xcrun stapler validate broto.chat.app
```

Enquanto a assinatura é ad-hoc (ADR 0020), o `TeamIdentifier` sai `not set` e o `spctl` recusa:
isso é esperado. A atualização automática do app faz as mesmas conferências antes de trocar de
versão, e recusa um app de outro time ou sem a assinatura que o atual tem.

## Liberar a versão do app aos poucos

O app de computador só traz sozinho a versão onde ela já foi liberada (ADR 0194). Cada instalação
tem um número de 0 a 99, sorteado uma vez e guardado só nela. A release traz `liberacao.json` com o
percentual liberado:

```json
{ "percentual": 25 }
```

Com 25, só as instalações de número 0 a 24 veem a versão e instalam de madrugada. O workflow
publica com 100, ou com a variável `LIBERACAO_INICIAL` do repositório (Settings, Secrets and
variables, Actions, Variables). Para começar sempre devagar, ponha `LIBERACAO_INICIAL` em `10`.

### Segurar uma versão

Ninguém mais recebe a versão sozinho:

```sh
echo '{"percentual": 0}' > liberacao.json
gh release upload v0.2.40 liberacao.json --clobber --repo broto-chat/broto-chat
```

Quem já instalou fica com ela. Para tirar de quem já tem, publique uma versão nova com a correção.

### Subir o percentual

O mesmo comando com o número novo, por exemplo 10, depois 50, depois 100:

```sh
echo '{"percentual": 50}' > liberacao.json
gh release upload v0.2.40 liberacao.json --clobber --repo broto-chat/broto-chat
```

Confira o que ficou publicado:

```sh
gh release download v0.2.40 --pattern liberacao.json --output - --repo broto-chat/broto-chat
```

O app lê o arquivo de novo a cada 6 horas e instala na madrugada seguinte.

- Buscar à mão, **Atualizar agora** e **Tentar de novo** ignoram o percentual.
- Release sem `liberacao.json` vale para todos (100).
- Arquivo malformado, ou percentual fora de 0 a 100, também vale 100: libera. Segurar exige
  `{"percentual": 0}` escrito certo, por isso confira depois de subir.
- O `liberacao.json` fica fora do `SHA256SUMS` e da proveniência porque muda depois da publicação.
- Pré-lançamentos e rascunhos não chegam ao app: ele só lê a release marcada como mais recente.

## Conferir as dependências

O SBOM serve para saber o que vai dentro de uma versão e cruzar com avisos de vulnerabilidade, sem baixar o código:

```sh
# quantas dependências e quais
jq '.components | length' broto-chat.cdx.json
jq -r '.components[] | "\(.name) \(.version)"' broto-chat.cdx.json
```

Ele também serve para ferramentas que leem CycloneDX (por exemplo `osv-scanner --sbom broto-chat.cdx.json` ou `grype sbom:broto-chat.cdx.json`).

Para gerar o mesmo SBOM a partir do código, sem rede: `bun scripts/sbom.ts [saida.cdx.json]` (padrão `broto-chat.cdx.json`). Pacotes do próprio repositório (`workspace:`, `link:`, `file:`) ficam de fora: não são de terceiros.

## Vulnerabilidades no CI

O job `auditoria de dependências` do CI roda `bun audit --audit-level=high` em todo PR, na main e toda segunda. Vulnerabilidade alta ou crítica derruba o CI.

Exceção só com registro: abra uma issue explicando por que o aviso não se aplica (ou até quando fica), e acrescente `--ignore <ID do aviso>` ao comando no `.github/workflows/ci.yml`, com um comentário apontando para a issue. Sem issue, sem exceção.

## Conferir que o servidor sobe (pós-subida)

O lançamento só publica se o servidor empacotado sobe de verdade. O teste de fumaça sobe o binário numa porta e numa pasta de dados temporárias e confere:

- `/api/health` responde 200 e traz o campo `publico`;
- `/api/mcp/ponte` responde diferente de 404;
- o nome da agente principal (Seiva), depois de um cadastro;
- o front servido é o da `main`: o `broto-pet.js` traz as reações do Broto (`acompanha-digitacao`, `espiadinha`, `le-mensagem`).

Cada conferência imprime `ok` ou `FALHA` com o que faltou, e o script sai com erro se algo falhar. Ele não cria tag nem release. Nenhum zip ou binário é dado como bom sem passar por ele.

```sh
bun run smoke:release <caminho do broto-servidor> [pasta da interface]
```

Na CI, o job `servidor-e-pc` do lançamento roda isso no servidor x64 extraído do `.tar.gz`. Para gerar e conferir na sua máquina: `bun scripts/build-release.ts [pasta de saída]`. Ele faz o build da interface, compila o servidor para a máquina atual (padrão `build/release`) e roda o teste de fumaça. Não publica nada, não cria tag nem release.
