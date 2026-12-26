export const withoutTrailingSlashes = (text: string) => {
  let end = text.length
  while (end > 0 && text[end - 1] === '/') end--
  return text.slice(0, end)
}
