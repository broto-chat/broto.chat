import type { Context } from 'hono'
import { setCookie } from 'hono/cookie'

export const keepReason = (c: Context, text: string, secure: boolean) =>
  setCookie(c, 'broto_link_error', text.slice(0, 300), { secure, sameSite: 'Lax', path: '/', maxAge: 60 })
