export const isBrotoHat = (url: string) => /\/chapeus\/[^/?#]+\.json(?:[?#].*)?$/.test(url)

export const withoutHat = () => Promise.resolve(new Response(null, { status: 404 }))
