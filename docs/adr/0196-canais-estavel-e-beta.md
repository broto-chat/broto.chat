# 0196. Canais estável e beta

Data: 20/12/2026 · Estado: aceito

## Contexto

Toda versão publicada chegava a todo mundo. O time de desenvolvimento precisa rodar a versão
seguinte antes das pessoas, sem arriscar quem só quer o produto firme.

## Decisão

- Duas faixas: estável (`v0.3.0`) e beta (`v0.3.0-beta.1`). Tag com sufixo depois do hífen é beta.
- O fluxo de lançamento marca a release de beta como pré-lançamento e não move a tag `latest` da
  imagem. A release estável continua sendo a "mais nova" do GitHub, então o instalador e o app
  sem canal escolhido nunca veem um beta.
- Servidor (VPS): `instalar.sh --canal beta` grava `CANAL=beta` no ambiente. No beta, o instalador
  e o atualizador usam a release publicada mais recente, pré-lançamento incluso. Sem `--canal`, vale
  o que já estava guardado. `--atualizar --canal C` troca o canal.
- App de computador: o canal fica em Ajustes › O app (estável por padrão). Trocar de canal muda a
  busca (`/releases/latest` ou a lista de releases) e esquece a versão que estava "pronta".
- A ordem de versões segue o semver: `0.3.0-beta.1` vem antes de `0.3.0`, `beta.2` depois de
  `beta.1`. Quem está no beta recebe a estável assim que ela passa a beta.
- Criar tag ou release continua sendo do Enrick. Beta não pula nenhuma conferência: soma SHA-256,
  assinatura do Mac e volta automática valem igual.

## Consequências

Voltar do beta para o estável não faz downgrade sozinho: a pessoa fica na versão que tem até a
estável passá-la. A volta automática do app e do servidor continua protegendo uma beta que não abre.
