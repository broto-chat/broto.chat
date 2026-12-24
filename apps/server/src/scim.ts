import { random } from './sso'

export const hashTokenScim = (t: string) => new Bun.CryptoHasher('sha256').update(t).digest('hex')
export const newTokenScim = () => `scim_${random(32)}`
