const FALAS_ANTIGAS = [
  'Good morning, team. Today the focus is closing the settings screens.',
  'I pushed the composer fix for mobile. If you can, test it on the iPhone.',
  "This week's spend stayed within the limit, with room to spare.",
  'I reviewed the onboarding copy and cut two long sentences.',
  "Thursday's meeting moved to 3 pm.",
  'I left the customer research notes in the library.',
  "Yesterday's deploy went through without errors. I'll keep an eye on the logs today.",
  'Does anyone know if the beta already has the final guest list?',
  'I closed three tasks on the board and opened a new one for dark mode.',
  "I updated the pricing spreadsheet with this month's numbers.",
  'The Android test went well, only the keyboard covers the send button.',
  "Agreed, I'll go ahead with version B of the announcement.",
]

export function falasAntigasDoGeral<A>(vozes: readonly [A, ...A[]], dia: number, hora: number, total = 160) {
  return Array.from({ length: total }, (_, i) => ({
    autor: vozes[i % vozes.length] ?? vozes[0],
    texto: FALAS_ANTIGAS[i % FALAS_ANTIGAS.length] ?? '',
    atras: 30 * dia - i * 4 * hora,
  }))
}
