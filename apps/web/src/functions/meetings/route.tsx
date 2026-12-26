import { useInterval } from '../../hooks/teamPackage'
import type { AppFunction, FunctionRoute } from '../appFunction'
import { useAppMeeting } from './appMeeting'
import { MeetingReminder, Meetings, StalledRecordingNotice, StartingMeetingNotice } from './Meetings'
import { resendSaved } from './recordMeeting'

const screen: FunctionRoute['tela'] = (p) => <Meetings id={p.id} />

export const appFunction: AppFunction = {
  ids: ['reunioes', 'reuniao'],
  paginas: [{ nome: 'reunioes', prefixos: ['/reunioes'] }],
  rotas: [
    { padrao: '/reunioes', tela: screen },
    { padrao: '/reunioes/:id', tela: screen },
  ],
  faixas: [StalledRecordingNotice, StartingMeetingNotice, MeetingReminder],
  useNaCasca: () => {
    useAppMeeting()
    useInterval(() => void resendSaved().catch(() => 0), 120_000, true)
  },
}
