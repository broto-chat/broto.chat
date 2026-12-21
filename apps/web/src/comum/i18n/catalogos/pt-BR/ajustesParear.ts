import type { ajustesParear as en } from '../en/ajustesParear'

export const ajustesParear: Record<keyof typeof en, string> = {
  'settings.pairPhone.title': 'Parear celular',
  'settings.pairPhone.hint':
    'Aponte a câmera do celular para o QR. Ele vale 2 minutos e só uma vez. O celular entra na sua conta por 30 dias e você o vê (e pode tirar) em Sessões abertas.',
  'settings.pairPhone.qrLabel': 'QR para parear o celular',
  'settings.pairPhone.validFor': 'Vale por mais {tempo}.',
  'settings.pairPhone.hide': 'Esconder',
  'settings.pairPhone.generating': 'Gerando…',
  'settings.pairPhone.show': 'Mostrar QR',
  'settings.pairPhone.unreachable':
    'O celular não alcança este servidor: ele só é visto neste computador. Libere o acesso pela rede (ou por um endereço seu) e gere o QR de novo.',
  'settings.pairPhone.openReach': 'Abrir Este computador › Alcançar',
  'settings.pairPhone.error': 'Não consegui gerar o QR agora.',
}
