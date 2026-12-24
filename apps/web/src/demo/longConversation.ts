const OLD_UTTERANCES = [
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

export function generalOldUtterances<A>(
  voices: readonly [A, ...A[]],
  day: number,
  hour: number,
  total = 160,
) {
  return Array.from({ length: total }, (_, i) => ({
    autor: voices[i % voices.length] ?? voices[0],
    texto: OLD_UTTERANCES[i % OLD_UTTERANCES.length] ?? '',
    atras: 30 * day - i * 4 * hour,
  }))
}
