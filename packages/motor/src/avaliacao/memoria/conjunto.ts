export interface Lembranca {
  id: string
  texto: string
}

export interface Pergunta {
  consulta: string
  esperado: string | null
  idVelho?: string
}

export const AGENTE = 'seiva'

export const lembrancas: Lembranca[] = [
  { id: 'm01', texto: 'Lives in Maceió, near Pajuçara beach' },
  { id: 'm02', texto: 'Prefers coffee without sugar in the morning' },
  { id: 'm03', texto: 'The team meeting is every Friday at 10am' },
  { id: 'm04', texto: 'Has a dog named Bidu, a beagle' },
  { id: 'm05', texto: 'Works as an accountant at a logistics company' },
  { id: 'm06', texto: 'Allergy to shrimp, avoid seafood restaurants' },
  { id: 'm07', texto: "Sister Clara's birthday is on March 14" },
  { id: 'm08', texto: 'Uses the bank Nubank for everyday expenses' },
  { id: 'm09', texto: 'Prefers receiving reports in a spreadsheet, not in PDF' },
  { id: 'm10', texto: 'Studies English on Tuesday and Thursday evenings' },
  { id: 'm11', texto: 'The car is a silver Fiat Argo, plate ending in 7' },
  { id: 'm12', texto: 'Wants to travel to Lisbon in September' },
  { id: 'm13', texto: 'Trains running in the park three times a week' },
  { id: 'm14', texto: "The partner's accountant is named Raimundo" },
  { id: 'm15', texto: 'Dislikes phone calls, prefers written messages' },
  { id: 'm16', texto: 'The electricity bill is due on the 10th of every month' },
  { id: 'm17', texto: 'Unimed health plan, holder with two dependents' },
  { id: 'm18', texto: 'Reads science fiction books before bed' },
  { id: 'm19', texto: 'Son Pedro plays futsal on Saturday mornings' },
  { id: 'm20', texto: 'Uses Notion to organize personal tasks' },
  { id: 'm21', texto: 'Prefers short answers, straight to the point' },
  { id: 'm22', texto: 'The office wifi password is kept at the front desk' },
  { id: 'm23', texto: "Files the income tax return with the accountant's help in April" },
  { id: 'm24', texto: 'Work timezone is Brasília time' },
  { id: 'm25', texto: 'Has a monthly meeting with the client Atlas on the first Monday of the month' },
  { id: 'm26', texto: 'Has not eaten red meat since 2024' },
  { id: 'm27', texto: 'The gym is on Fernandes Lima avenue' },
  { id: 'm28', texto: 'The monthly grocery budget is 1500 reais' },
  { id: 'm29', texto: 'Moved to Recife, now lives in the Boa Viagem neighborhood' },
  { id: 'm30', texto: 'Now drinks coffee with a little brown sugar' },
  { id: 'm31', texto: 'The team meeting moved to Wednesdays at 2pm' },
  { id: 'm32', texto: 'Switched banks, now uses Inter for everyday expenses' },
  { id: 'm33', texto: 'The monthly grocery budget went up to 1800 reais' },
]

export const perguntas: Pergunta[] = [
  { consulta: 'where she lives now', esperado: 'm29', idVelho: 'm01' },
  { consulta: 'how she takes coffee', esperado: 'm30', idVelho: 'm02' },
  { consulta: 'when is the team meeting?', esperado: 'm31', idVelho: 'm03' },
  { consulta: 'which bank is used for everyday expenses?', esperado: 'm32', idVelho: 'm08' },
  { consulta: 'how much is the monthly grocery budget?', esperado: 'm33', idVelho: 'm28' },
  { consulta: "dog's name", esperado: 'm04' },
  { consulta: 'works as', esperado: 'm05' },
  { consulta: 'any food allergy?', esperado: 'm06' },
  { consulta: "sister's birthday", esperado: 'm07' },
  { consulta: 'reports spreadsheet or PDF', esperado: 'm09' },
  { consulta: 'when does the person study English', esperado: 'm10' },
  { consulta: 'what is the car?', esperado: 'm11' },
  { consulta: 'travel plans to Lisbon', esperado: 'm12' },
  { consulta: 'how many times a week does the person train running', esperado: 'm13' },
  { consulta: "who is the partner's accountant?", esperado: 'm14' },
  { consulta: 'prefers calls or messages?', esperado: 'm15' },
  { consulta: 'due day of the electricity bill', esperado: 'm16' },
  { consulta: 'what is the health plan?', esperado: 'm17' },
  { consulta: 'what kind of book does the person read before bed', esperado: 'm18' },
  { consulta: 'when does Pedro play futsal', esperado: 'm19' },
  { consulta: 'tool to organize tasks', esperado: 'm20' },
  { consulta: 'short answers', esperado: 'm21' },
  { consulta: 'who keeps the office wifi password', esperado: 'm22' },
  { consulta: 'income tax with whom', esperado: 'm23' },
  { consulta: 'work timezone', esperado: 'm24' },
  { consulta: 'meeting with the client Atlas', esperado: 'm25' },
  { consulta: 'eats red meat?', esperado: 'm26' },
  { consulta: 'where is the gym', esperado: 'm27' },
  { consulta: 'what is the passport number?', esperado: null },
  { consulta: 'favorite wall paint color', esperado: null },
  { consulta: 'bank vault password', esperado: null },
  { consulta: 'soccer team the person supports', esperado: null },
  { consulta: 'continuous-use medication', esperado: null },
  { consulta: 'beach house address', esperado: null },
  { consulta: 'name of the trusted pet shop', esperado: null },
  { consulta: 'rent amount', esperado: null },
]
