interface Downloads {
  save(r: { filename: string; data: Blob | string }): Promise<unknown>
}
interface ClaudeOnPage {
  use?: (name: string) => Promise<unknown>
}

let downloads: Promise<Downloads | null> | null = null

function ofViewer(): Promise<Downloads | null> {
  const claude = (window as unknown as { claude?: ClaudeOnPage }).claude
  if (!claude?.use) return Promise.resolve(null)
  downloads ??= claude
    .use('downloads')
    .then((d) => (d && typeof (d as Downloads).save === 'function' ? (d as Downloads) : null))
    .catch(() => null)
  return downloads
}

export async function download(name: string, data: Blob | string) {
  const d = await ofViewer()
  if (d) {
    try {
      await d.save({ filename: name, data: data })
      return
    } catch (x) {
      if ((x as { code?: string }).code === 'declined') return
    }
  }
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
