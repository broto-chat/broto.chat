import { useInterval } from '../../ganchos/time'
import type { Funcao, RotaDaFuncao } from '../funcao'
import { useAppMeeting } from './appMeeting'
import { MeetingReminder, Meetings, StartingMeetingNotice } from './Meetings'
import { resendSaved } from './recordMeeting'

const screen: RotaDaFuncao['tela'] = (p) => <Meetings id={p.id} />

export const funcao: Funcao = {
  ids: ['reunioes', 'reuniao'],
  paginas: [{ nome: 'reunioes', prefixos: ['/reunioes'] }],
  rotas: [
    { padrao: '/reunioes', tela: screen },
    { padrao: '/reunioes/:id', tela: screen },
  ],
  faixas: [StartingMeetingNotice, MeetingReminder],
  useNaCasca: () => {
    useAppMeeting()
    useInterval(() => void resendSaved().catch(() => 0), 120_000, true)
  },
}
