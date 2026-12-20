# 0073. Avisos no celular por Web Push, sem dependência nova

- Status: aceito
- Data: 2026-12-15
- Tarefa: #478
- Relacionado: [0069](0069-rotina-ao-conectar-um-app.md) (avisos por e-mail seguem a mesma regra)

## Contexto

Com o pareamento por QR (#475, #481) o celular entra no broto.chat como app instalado. Falta o
aviso quando o app está fechado: pedido de ok, menção, falha e entrega. Hoje só há e-mail.

## Decisão

**O servidor manda Web Push direto aos serviços dos navegadores, com `node:crypto`, sem biblioteca.**

- Chaves VAPID (RFC 8292): par P-256 gerado na primeira vez e guardado no estado do servidor com a
  chave privada cifrada pela mesma cifra dos outros segredos. A API só entrega a pública
  (`GET /api/push/chave`). Se o segredo mestre mudar, nasce um par novo e os aparelhos se inscrevem de novo.
- Corpo cifrado em `aes128gcm` (RFC 8188 e 8291), conferido contra o vetor do apêndice A do RFC.
- Uma inscrição por aparelho, presa à pessoa (`push_inscricoes`, apaga junto com a conta). O mesmo
  endereço passa para quem inscreveu por último. `POST` e `DELETE /api/push/inscricoes`.
- **O endereço vem do cliente**, então só vale https, sem porta e sem usuário, em serviço de push
  conhecido (FCM, Mozilla, Apple, Windows). Nunca vira pedido a IP interno; o envio não segue
  redirecionamento e tem 10 s de limite. Inscrição que o serviço diz morta (404, 410) é apagada.
- Entra na mesma regra do e-mail (`porEmail`): preferência por tipo, visibilidade do que o aviso
  mostra (#698), horário de silêncio. O aviso leva só título, uma linha e o caminho; o texto longo
  fica no app.

## Consequências

- Nenhuma dependência nova, nenhuma chave de terceiros: o servidor do próprio usuário avisa o aparelho dele.
- Falta a tela (permitir avisos, listar e tirar aparelhos) e o `push` no `sw.js`: vão em issue de
  front, depois do desenho da Duda.
- iOS só recebe com o app na tela inicial; o serviço da Apple exige o `sub` do VAPID como https.

## Notas

- O aviso leva no `url` só um caminho do próprio broto, e avisos com a mesma `etiqueta` (o tipo
  do aviso) se substituem no aparelho.
- O JWT do VAPID vale 12 h. O corpo vai num registro só, terminado pelo delimitador de último
  registro (0x02) do RFC 8188.
